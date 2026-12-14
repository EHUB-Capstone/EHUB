# Dựng stack đo hiệu năng (bản Release, Production), tạo schema và nạp dữ liệu giả.
# Chạy từ bất kỳ đâu:  powershell -ExecutionPolicy Bypass -File performance\up.ps1
$ErrorActionPreference = 'Stop'
$compose = Join-Path $PSScriptRoot 'docker-compose.perf.yml'

function Invoke-Compose {
    & docker compose -f $compose @args
    if ($LASTEXITCODE -ne 0) { throw "docker compose $($args -join ' ') thất bại (mã $LASTEXITCODE)." }
}

# Khóa JWT ngẫu nhiên, chỉ nằm trong bộ nhớ của tiến trình này và container.
$bytes = New-Object byte[] 48
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:PERF_JWT_SECRET = [Convert]::ToBase64String($bytes)

try {
    Invoke-Compose build
    Invoke-Compose up -d --wait postgres
    # Production không tự migrate: chạy đúng lệnh khởi tạo mà bản deploy dùng.
    Invoke-Compose run --rm backend --initialize-database
    Invoke-Compose cp (Join-Path $PSScriptRoot 'seed\seed.sql') postgres:/tmp/seed.sql
    Invoke-Compose exec -T postgres psql -U perf -d ehub_perf -v ON_ERROR_STOP=1 --single-transaction -q -f /tmp/seed.sql
    # --wait: báo lỗi ngay nếu backend không khởi động được.
    Invoke-Compose up -d --wait backend frontend
}
finally {
    Remove-Item Env:PERF_JWT_SECRET -ErrorAction SilentlyContinue
}
Write-Host 'Stack đo đã chạy: API http://localhost:5226, web http://localhost:3000'
