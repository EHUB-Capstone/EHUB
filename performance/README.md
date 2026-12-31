# Test hiệu năng E-HUB (chỉ chạy local)

## Stack đo

`docker-compose.perf.yml` là stack tách riêng (project `ehub-perf`, volume và database riêng), không đụng môi trường dev:

- Backend bản Release, `ASPNETCORE_ENVIRONMENT=Production`, pool 50 kết nối như `docker-compose.production.yml`.
- Ba container dùng chung 4 CPU logic (`cpuset 0-3`). RAM: backend 4 GB, PostgreSQL 2,5 GB, frontend 256 MB.
- Email trỏ tới host `.invalid` nên không gửi đi đâu; AI tóm tắt tắt.
- Giới hạn đăng nhập nâng lên 200 lần / 5 phút để lấy token cho các tài khoản giả.

## Cách chạy

Cần Docker Desktop và k6 (`winget install GrafanaLabs.k6`). Dừng stack dev trước vì trùng cổng 3000 và 5226.

```powershell
powershell -ExecutionPolicy Bypass -File performance\up.ps1
powershell -ExecutionPolicy Bypass -File performance\run.ps1              # smoke -> load -> stress -> pageload
powershell -ExecutionPolicy Bypass -File performance\run.ps1 -Only smoke  # chạy riêng một bài
```

`run.ps1` hỏi mật khẩu cho tài khoản giả, không in và không lưu mật khẩu hay token.
Thêm `-RandomPassword` để chạy không cần nhập: script tự sinh mật khẩu, chỉ giữ trong bộ nhớ.
Kết quả lần đo gần nhất: [REPORT.md](REPORT.md).

Muốn tự chạy k6 bằng token của bạn: đặt `STUDENT_TOKENS` và `LECTURER_TOKENS` (ngăn cách bằng dấu phẩy) rồi
`k6 run --no-usage-report performance/smoke.js`.

Kết quả nằm trong `performance/results/` (không commit): số liệu k6, CPU/RAM và số kết nối database, log lỗi backend.

## Dọn dẹp

```powershell
docker compose -f performance\docker-compose.perf.yml down -v   # xóa cả dữ liệu giả
```
