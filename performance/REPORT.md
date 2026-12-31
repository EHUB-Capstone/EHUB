# Báo cáo test hiệu năng E-HUB (môi trường local)

Ngày đo: 12/12/2026. Công cụ: k6 v2.4.0 (API và trình duyệt). Mỗi bài chạy **một lần**.

## 1. Kết luận

- **Đạt toàn bộ tiêu chí.** Load 50 VU: p95 = 20 ms (ngưỡng 1000 ms), 0% lỗi.
- **Ổn định tới 400 VU** (khoảng 190 request/giây): p95 dưới 300 ms, 0% lỗi ở cả hai lần chạy.
- **Bắt đầu quá tải ở khoảng 600 VU:** p95 của cả bậc là 1,24 giây (vượt mức 1 giây của bài load), lúc cao điểm lên 2 giây. Thông lượng không vượt được khoảng 300 request/giây.
- **Vượt ngưỡng dừng ở 800 VU:** p95 3,07 giây, bài stress tự dừng. Hệ thống chậm dần chứ không báo lỗi hay sập.
- **Giới hạn là 4 CPU, chủ yếu do PostgreSQL** (khoảng 2,8 CPU, backend khoảng 1,1). RAM còn dư nhiều và máy đo không phải điểm nghẽn.
- **Tải trang đạt:** chậm nhất 839 ms (yêu cầu ≤ 3 giây), đo trên localhost.

Các con số này không suy thẳng ra được cho VPS. Xem mục 7.

## 2. Cấu hình đo

| Thành phần | Giá trị |
| --- | --- |
| Máy | Intel Core Ultra 5 225H (14 luồng), 14,9 GB RAM, Windows 11 Pro |
| Docker | 29.2.1, máy ảo có 14 CPU và 7,2 GB RAM |
| Giới hạn container | Ba container dùng chung 4 CPU logic (`cpuset 0-3`); backend 4 GB, PostgreSQL 2,5 GB, frontend 256 MB |
| Backend | .NET 10, build Release, `ASPNETCORE_ENVIRONMENT=Production`, pool tối đa 50 kết nối |
| Database | PostgreSQL 18 + pgvector 0.8.6, cấu hình mặc định (`shared_buffers` 128 MB, `max_connections` 100) |
| k6 | Chạy trên cùng máy, gọi thẳng backend ở cổng 5226 (không qua nginx) |

Stack đo tách khỏi môi trường dev ([docker-compose.perf.yml](docker-compose.perf.yml)). Email, Cloudinary, R2 và Gemini dùng giá trị giả và bị chặn đường ra ngoài.

## 3. Dữ liệu

Dữ liệu giả ([seed/seed.sql](seed/seed.sql)), database 27 MB:

| Loại | Số lượng |
| --- | --- |
| Sinh viên / giảng viên / mentor | 600 / 10 / 15 |
| Lớp (EXE101, EXE201) | 20 |
| Nhóm và project | 120 |
| Bài nộp / đánh giá | 360 / 360 |
| Chi tiết đánh giá / feedback | 1.800 / 1.440 |
| Buổi mentoring | 480 |
| Thông báo | 12.520 |

## 4. API đã test

Mỗi VU đi lần lượt qua các API của vai mình, nghỉ 1–3 giây sau mỗi request. Cứ 10 VU có 1 giảng viên. Đăng nhập bằng 30 tài khoản sinh viên và 10 tài khoản giảng viên.

| Mã | Vai | API (GET) | Response | Load p95 | Stress p95 / p99 |
| --- | --- | --- | --- | --- | --- |
| S1 | Student | `/api/classes/my-classes?scope=Current` | 2 KB | 12 ms | 64 / 299 ms |
| S2 | Student | `/api/classes/my-class-detail/{lớp}` | 36 KB | 25 ms | 258 / 1075 ms |
| S3 | Student | `/api/workspace/teams/{teamId}` | 3 KB | 17 ms | 154 / 477 ms |
| S4 | Student | `/api/workspace/checkpoints/teams/{teamId}` | 16 KB | 18 ms | 156 / 763 ms |
| S5 | Student | `/api/teams/{teamId}/feedback-overview` | 7 KB | 16 ms | 122 / 570 ms |
| L1 | Lecturer | `/api/dashboard/academic-overview` | 3 KB | 16 ms | 119 / 604 ms |
| L2 | Lecturer | `/api/classes/{classId}/teams` | 20 KB | 20 ms | 173 / 601 ms |
| L3 | Lecturer | `/api/lecturer/checkpoints` | 40 KB | 12 ms | 95 / 529 ms |

Cột stress tính gộp mọi bậc tải. `my-class-detail` chậm nhất ở đuôi (p99 hơn 1 giây), là chỗ nên xem đầu tiên nếu cần tối ưu.

## 5. Kết quả

CPU tính theo phần trăm của một lõi, nên trần của stack là 400%. Ghi dạng trung bình (đỉnh). RAM là mức cao nhất. Ở bài stress, req/s là trung bình cả bậc (gồm 1 phút tăng tải và 3 phút giữ), còn CPU chỉ lấy trong 3 phút giữ.

| Bài | VU | p95 | p99 | Lỗi | req/s | CPU backend | CPU PostgreSQL | RAM backend / PG | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Smoke | 2 | 30 ms | – | 0% | 1,9 | 3% (14%) | 2% (17%) | 271 / 47 MB | Đạt (100% check) |
| Load | 50 | 20 ms | – | 0% | 22 | 12% (17%) | 18% (26%) | 235 / 64 MB | Đạt |
| Stress | 50 | 20 ms | 30 ms | 0% | 22 | 13% (17%) | 18% (23%) | 223 / 63 MB | Đạt |
| Stress | 100 | 24 ms | 32 ms | 0% | 47 | 27% (35%) | 43% (58%) | 232 / 83 MB | Đạt |
| Stress | 200 | 103 ms | 1548 ms | 0% | 92 | 56% (128%) | 113% (299%) | 305 / 300 MB | Đạt, có đỉnh trễ |
| Stress | 300 | 43 ms | 376 ms | 0% | 143 | 65% (101%) | 143% (225%) | 311 / 286 MB | Đạt |
| Stress | 400 | 237 ms | 583 ms | 0% | 190 | 81% (116%) | 196% (290%) | 317 / 299 MB | Đạt |

Không có lỗi 401 hay 429 trong smoke, load và stress. Backend không ghi dòng lỗi nào trong các lần chạy đạt; không container nào khởi động lại hay hết bộ nhớ.

### Stress bậc cao (lần chạy riêng: 400 → 1600 VU)

Cùng cách tăng bậc, cùng dữ liệu và 40 tài khoản; k6 bỏ body response để nhẹ máy. Ngưỡng dừng: p95 > 3000 ms hoặc lỗi > 5%.

| VU | p95 | p99 | Lỗi | req/s trung bình | CPU backend | CPU PostgreSQL | RAM backend / PG | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 400 | 271 ms | 622 ms | 0% | 173 | 86% (122%) | 209% (293%) | 278 / 344 MB | Đạt |
| 600 | 1243 ms | 1951 ms | 0% | 250 | 109% (120%) | 280% (291%) | 357 / 382 MB | Đạt ngưỡng dừng, nhưng đã quá tải |
| 800 (dừng sau khoảng 80 giây) | 3068 ms | 3694 ms | 0% | khoảng 250 | 112% (119%) | 287% (294%) | 412 / 393 MB | **Không đạt**, tự dừng |
| 1000 – 1600 | – | – | – | – | – | – | – | Không chạy |

Số liệu 800 VU chủ yếu nằm trong đoạn tăng tải, chưa phải trạng thái giữ ổn định. Tổng cộng 121.049 check đạt, k6 không ghi nhận request lỗi nào.

Máy đo không phải điểm nghẽn: k6 dùng dưới 30% của một lõi và khoảng 0,8 GB RAM; CPU toàn máy trung bình khoảng 40% (đỉnh 70%); RAM trống của máy luôn trên 1,3 GB.

### Tải trang (ms, trung vị / cao nhất qua 3 lần)

| Trang | Kết quả | Trang | Kết quả |
| --- | --- | --- | --- |
| `/login` | 635 / 681 | `/lecturer` | 468 / 489 |
| `/student/classes` | 404 / 476 | `/lecturer/classes` | 456 / 474 |
| `/student/classes/{lớp}` | 497 / 515 | `/classes/{lớp}` | 500 / 580 |
| `/student/team` | 454 / 475 | `/evaluation-grading` (giảng viên) | 466 / 616 |
| `/student/workspace` | 518 / 778 | | |
| `/evaluation-grading` (sinh viên) | 451 / 839 | | |

Mọi trang đều dưới 3 giây. Hai trang có request trả lỗi, cả hai đều không phải lỗi hiệu năng:

- `/login`: `POST /api/auth/refresh-token` trả 401 vì chưa đăng nhập.
- `/student/workspace`: `GET /api/teams/{id}/project-direction` trả 404 vì dữ liệu giả không tạo project direction.

## 6. Bậc tải bắt đầu quá tải và nguyên nhân nghi ngờ

### Diễn biến khi quá tải

Lấy từ log request của backend và `docker stats`, gộp theo khoảng 30 giây ở lần chạy bậc cao:

| Giai đoạn | req/s | p95 phía server | CPU backend + PostgreSQL (trần 400%) |
| --- | --- | --- | --- |
| Giữ 400 VU | 188 – 198 | 32 – 514 ms | 230 – 390% |
| Giữ 600 VU | 213 – 287 | 293 – 2045 ms | khoảng 380 – 400% |
| Đang lên 800 VU | 188 – 297 | 544 – 3717 ms | khoảng 390 – 400% |

Từ 600 VU, stack dùng gần hết 4 CPU liên tục, độ trễ dao động mạnh và thêm người dùng không làm tăng thông lượng.

### Nguyên nhân nghi ngờ

**Bằng chứng đo được:** hết CPU. PostgreSQL chiếm khoảng 70% CPU của cả stack. RAM còn dư, toàn bộ dữ liệu nằm gọn trong bộ nhớ. Trong các mẫu, nhiều nhất 39 truy vấn chạy cùng lúc trên pool 50, nên pool không phải thứ hết trước (mẫu 5 giây một lần có thể bỏ sót).

**Suy đoán, chưa kiểm chứng:** PostgreSQL tốn CPU vì mỗi request chạy nhiều truy vấn nối tiếp (ví dụ handler xem checkpoint chạy khoảng 9 truy vấn khi người xem là sinh viên), và một số response lớn. `my-class-detail` có p99 cao nhất. Chưa bật `pg_stat_statements` nên chưa biết truy vấn nào tốn nhất.

### Đỉnh trễ nhất thời ở 200 VU (lần chạy đầu)

**Đỉnh trễ ở 200 VU** (p99 1,5 giây, chậm nhất 5,5 giây). Ở cuối đoạn tăng từ 100 lên 200 VU, số kết nối database nhảy từ 10 lên 50, có lúc 34 truy vấn chạy cùng lúc, CPU PostgreSQL lên hơn 300% và cả stack chạm trần 4 CPU. Nhiều khả năng đỉnh trễ xảy ra lúc đó, do mở hàng loạt kết nối mới cộng với đợt request dồn; k6 không lưu độ trễ theo thời gian nên chưa xác nhận được. Bậc 300 có p95 43 ms dù tải cao hơn, nên đây không giống quá tải kéo dài.

### Việc nên làm tiếp

1. Bật `pg_stat_statements` trên stack đo rồi xem các truy vấn tốn CPU nhất, bắt đầu từ `my-class-detail` và checkpoint.
2. Tối ưu các truy vấn đó, rồi chạy lại đúng lần stress bậc cao để so sánh.
3. Thử đặt `Minimum Pool Size` cho chuỗi kết nối trên stack đo và xem đỉnh trễ ở 200 VU có giảm không.

## 7. Hạn chế của phép đo

- **Không phải VPS:** CPU laptop khác vCPU của VPS; `cpuset` trong máy ảo Docker không bảo đảm đúng 4 lõi vật lý. RAM cấp cho ba container khoảng 6,75 GB, chưa đủ 8 GB.
- **k6 chạy cùng máy** nên tranh tài nguyên với stack đo.
- **Không có mạng thật:** không TLS, không độ trễ internet, API không đi qua nginx. Ngoài thực tế sẽ chậm hơn, nhất là tải trang.
- **Lạc quan do cache:** 400 VU chỉ dùng 40 tài khoản nên dữ liệu được đọc lặp lại.
- **Dữ liệu nhỏ và giả** (27 MB); chưa có proposal, project direction, tag, file thật.
- **Chỉ đo đọc.** Chưa đo đăng nhập đồng thời (mỗi lần đăng nhập tốn khoảng 110 ms do bcrypt), nộp bài, chat realtime, tải file, AI hay dịch vụ ngoài. Mỗi trang thật còn gọi thêm API ngoài 8 API này.
- **Ít lần chạy, thời gian ngắn:** chỉ bậc 400 VU được đo hai lần (p95 237 và 271 ms); các bậc khác một lần. Mỗi bậc giữ 3 phút, chưa có soak test.
- **VU không phải số người dùng đăng ký:** mỗi VU gửi request liên tục, nghỉ 1–3 giây, nên nặng hơn một người dùng thật đang đọc trang.
- **CPU/RAM lấy mẫu khoảng 5 giây một lần**, có thể bỏ sót đỉnh ngắn; `docker stats` đôi khi báo hơi quá 400%.
- **Tải trang** tính tới lúc request cuối kết thúc; trừ `/login`, các trang đo sau khi đăng nhập nên cache trình duyệt đã ấm.

## 8. Ghi chú ngoài phạm vi đo

Trang `/student` (dashboard sinh viên) gọi `GET /api/dashboard/student`, nhưng tôi không tìm thấy route này ở backend. Đây là kết luận từ đọc code, chưa chạy trang để xác nhận, nên dashboard sinh viên không nằm trong bài test. Nên kiểm tra riêng.

Khi client ngắt kết nối giữa chừng, backend ghi thành lỗi 500 `Unhandled exception` (`OperationCanceledException`). Lúc k6 dừng bài stress bậc cao, log nhận 391 dòng 500 như vậy trong khoảng 2 giây, dù không phải lỗi hệ thống. Ngoài thực tế, người dùng chuyển trang giữa chừng cũng có thể làm log lỗi bị nhiễu; nên xử lý riêng loại exception này.

## 9. Chạy lại

Xem [README.md](README.md). Lần stress bậc cao: `performance\run.ps1 -Only stress -Levels "400,600,800,1000,1300,1600"`. Số liệu thô nằm trong `performance/results/` trên máy đo (không commit).
