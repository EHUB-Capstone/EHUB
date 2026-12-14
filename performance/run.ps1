# Chạy bộ test trên stack đo. BẠN chạy script này: nó hỏi mật khẩu cho tài khoản giả,
# đăng nhập, giữ token trong biến môi trường của tiến trình rồi gọi k6. Không in và không ghi mật khẩu/token.
#   powershell -ExecutionPolicy Bypass -File performance\run.ps1            (smoke -> load -> stress -> pageload)
#   powershell -ExecutionPolicy Bypass -File performance\run.ps1 -Only smoke
param(
    [ValidateSet('all', 'smoke', 'load', 'stress', 'pageload')]
    [string]$Only = 'all',
    # Chạy không cần người nhập: sinh mật khẩu ngẫu nhiên cho tài khoản giả, chỉ giữ trong bộ nhớ.
    [switch]$RandomPassword,
    # Bậc tải riêng cho stress, ví dụ -Only stress -Levels "400,600,800". Kết quả ghi ra stress-high.*
    [string]$Levels
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$compose = Join-Path $PSScriptRoot 'docker-compose.perf.yml'
$results = Join-Path $PSScriptRoot 'results'
$baseUrl = 'http://localhost:5226'

# Ghi lại màn hình ra file để xem lại khi lỗi. Mật khẩu (nhập ẩn) và token không bao giờ được in ra.
New-Item -ItemType Directory -Force $results | Out-Null
Start-Transcript -Path (Join-Path $results 'run.log') -Force | Out-Null

$k6 = (Get-Command k6 -ErrorAction SilentlyContinue).Source
if (-not $k6) { $k6 = Join-Path $env:ProgramFiles 'k6\k6.exe' }
if (-not (Test-Path $k6)) { throw 'Chưa cài k6: winget install GrafanaLabs.k6' }

if ((Invoke-WebRequest "$baseUrl/health/ready" -UseBasicParsing).StatusCode -ne 200) { throw 'Backend chưa sẵn sàng. Chạy performance\up.ps1 trước.' }

if ($RandomPassword) {
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $env:PERF_PASSWORD = [Convert]::ToBase64String($bytes)
}
else {
    $secure = Read-Host 'Đặt mật khẩu cho tài khoản giả (ít nhất 12 ký tự, không dùng lại mật khẩu thật)' -AsSecureString
    $env:PERF_PASSWORD = (New-Object System.Net.NetworkCredential('', $secure)).Password
}
if ($env:PERF_PASSWORD.Length -lt 12) { Remove-Item Env:PERF_PASSWORD; throw 'Mật khẩu quá ngắn.' }

# Gán mật khẩu cho mọi tài khoản perf.* trong database giả. Mật khẩu đi qua biến môi trường, không nằm trong lệnh.
@'
\getenv pw PERF_PASSWORD
WITH h AS (SELECT crypt(:'pw', gen_salt('bf', 11)) AS hash)
UPDATE users SET password_hash = h.hash FROM h WHERE normalized_email LIKE 'perf.%@example.com';
'@ | & docker compose -f $compose exec -T -e PERF_PASSWORD postgres psql -U perf -d ehub_perf -v ON_ERROR_STOP=1 -q -f -
if ($LASTEXITCODE -ne 0) { throw 'Không gán được mật khẩu.' }

function Get-Token([string]$email) {
    $body = @{ email = $email; password = $env:PERF_PASSWORD } | ConvertTo-Json
    $response = Invoke-RestMethod "$baseUrl/api/auth/login" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
    return $response.data.accessToken
}

# Token hết hạn sau 30 phút nên đăng nhập lại trước mỗi bài test.
function Set-Tokens {
    # 30 sinh viên rải đều trên 20 lớp và 10 giảng viên.
    $env:STUDENT_TOKENS = (0..29 | ForEach-Object { Get-Token ('perf.student{0:D3}@example.com' -f (1 + $_ * 20)) }) -join ','
    $env:LECTURER_TOKENS = (1..10 | ForEach-Object { Get-Token ('perf.lecturer{0:D2}@example.com' -f $_) }) -join ','
}

function Start-Monitor([string]$name) {
    Start-Job -ArgumentList $compose, (Join-Path $results "$name-resources.csv"), (Join-Path $results "$name-host.csv") -ScriptBlock {
        param($compose, $file, $hostFile)
        # Theo dõi cả máy đo, để không nhầm giới hạn của k6/máy thành giới hạn của hệ thống.
        # cpu của k6 và docker tính theo % một lõi; host_cpu là % toàn máy.
        'time,k6_cpu_percent,k6_mem_mb,docker_backend_cpu_percent,host_cpu_percent,host_free_mb' | Set-Content $hostFile -Encoding utf8
        $previous = @{}
        $clock = [Diagnostics.Stopwatch]::StartNew()
        'time,container,cpu_percent,memory,db_active,db_total' | Set-Content $file -Encoding utf8
        while ($true) {
            $now = Get-Date -Format 'HH:mm:ss'
            $db = (& docker compose -f $compose exec -T postgres psql -U perf -d ehub_perf -tA -F ',' -c "select count(*) filter (where state = 'active'), count(*) from pg_stat_activity where datname = 'ehub_perf'") -join ''
            & docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' |
                Where-Object { $_ -like 'ehub-perf-*' } |
                ForEach-Object { "$now,$_,$db" | Add-Content $file -Encoding utf8 }
            $elapsed = $clock.Elapsed.TotalSeconds; $clock.Restart()
            $used = @{}; $memory = 0
            foreach ($processName in 'k6', 'com.docker.backend') {
                $processes = @(Get-Process $processName -ErrorAction SilentlyContinue)
                $seconds = ($processes | Measure-Object CPU -Sum).Sum
                $used[$processName] = if ($previous.ContainsKey($processName)) { [math]::Max(0, [math]::Round(100 * ($seconds - $previous[$processName]) / $elapsed)) } else { 0 }
                $previous[$processName] = $seconds
                if ($processName -eq 'k6') { $memory = [math]::Round(($processes | Measure-Object WorkingSet64 -Sum).Sum / 1MB) }
            }
            $total = (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
            $free = [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1KB)
            "$now,$($used['k6']),$memory,$($used['com.docker.backend']),$total,$free" | Add-Content $hostFile -Encoding utf8
            Start-Sleep -Seconds 3
        }
    }
}

function Invoke-K6([string]$name, [string]$script = $name) {
    Write-Host "`n>>> $name" -ForegroundColor Cyan
    Set-Tokens
    $started = Get-Date
    $monitor = Start-Monitor $name
    try {
        & $k6 run --no-usage-report "performance/$script.js" | Out-Host
        $code = $LASTEXITCODE
    }
    finally {
        Stop-Job $monitor; Remove-Job $monitor
    }
    "started=$($started.ToString('s'))`nfinished=$((Get-Date).ToString('s'))`nk6_exit_code=$code" |
        Set-Content (Join-Path $results "$name-run.txt") -Encoding utf8
    $errorLines = & docker compose -f $compose logs backend --no-log-prefix --since $started.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') |
        Select-String -Pattern '\b(ERR|FTL)\]' | Select-Object -First 200 | ForEach-Object Line
    # Luôn ghi đè, kể cả khi không có lỗi, để không còn sót log của lần chạy trước.
    [IO.File]::WriteAllLines((Join-Path $results "$name-backend-errors.log"), [string[]]@($errorLines))
    return $code
}

Push-Location $root
try {
    if ($Only -in 'all', 'smoke') {
        if ((Invoke-K6 'smoke') -ne 0) { throw 'Smoke không đạt, dừng tại đây. Xem performance\results.' }
    }
    if ($Only -in 'all', 'load') { Invoke-K6 'load' | Out-Null }
    if ($Only -in 'all', 'stress') {
        if ($Levels) { $env:STRESS_LEVELS = $Levels; Invoke-K6 'stress-high' 'stress' | Out-Null }
        else { Invoke-K6 'stress' | Out-Null }
    }
    if ($Only -in 'all', 'pageload') {
        Write-Host "`n>>> pageload" -ForegroundColor Cyan
        $student = Get-Token 'perf.student001@example.com'
        $lecturer = Get-Token 'perf.lecturer01@example.com'
        $env:PERF_STUDENT_CLASS_SLUG = (Invoke-RestMethod "$baseUrl/api/classes/my-classes?scope=Current" -Headers @{ Authorization = "Bearer $student" }).data.classes[0].slug
        $env:PERF_LECTURER_CLASS_SLUG = (Invoke-RestMethod "$baseUrl/api/classes?pageSize=50" -Headers @{ Authorization = "Bearer $lecturer" }).data.items[0].slug
        & $k6 run --no-usage-report performance/pageload.js
    }
}
finally {
    Pop-Location
    Remove-Item Env:PERF_PASSWORD, Env:STUDENT_TOKENS, Env:LECTURER_TOKENS, Env:PERF_STUDENT_CLASS_SLUG, Env:PERF_LECTURER_CLASS_SLUG, Env:STRESS_LEVELS -ErrorAction SilentlyContinue
}
Write-Host "`nXong. Kết quả nằm trong performance\results\"
