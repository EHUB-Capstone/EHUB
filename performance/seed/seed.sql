-- Dữ liệu GIẢ cỡ một học kỳ, chỉ dành cho database ehub_perf của stack đo hiệu năng.
-- 600 sinh viên, 20 lớp, 120 nhóm/project, 10 giảng viên, 15 mentor, 360 bài nộp, 360 đánh giá, ~12.500 thông báo.
-- Chạy sau `--initialize-database`, trong một transaction. Chạy lại không tạo trùng.
\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

SELECT current_database() = 'ehub_perf' AS is_perf,
       EXISTS (SELECT 1 FROM users WHERE normalized_email = 'perf.lecturer01@example.com') AS seeded \gset
\if :is_perf
\else
  \echo 'LOI: seed nay chi duoc chay tren database ehub_perf.'
  \quit
\endif
\if :seeded
  \echo 'Du lieu perf da ton tai, khong lam gi.'
  \quit
\endif

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Học kỳ hiện tại là FA2026.
-- Chỉ được có một học kỳ Active, nên phải đóng SP2026 trước khi mở FA2026.
UPDATE semesters SET status = 'Completed', completed_at_utc = now(), completion_reason = 'Perf seed'
WHERE code IN ('SP2026', 'SU2026');
UPDATE semesters SET status = 'Active' WHERE code = 'FA2026';

-- ===== Tài khoản =====
-- Mật khẩu ban đầu là chuỗi ngẫu nhiên không ai biết; run.ps1 gán mật khẩu do người chạy chọn.
CREATE TEMP TABLE p_secret ON COMMIT DROP AS SELECT crypt(gen_random_uuid()::text, gen_salt('bf', 11)) AS hash;

CREATE TEMP TABLE p_user ON COMMIT DROP AS
SELECT 'Admin'::text AS role, 1 AS n, gen_random_uuid() AS id, 'perf.admin@example.com'::text AS email
UNION ALL SELECT 'Lecturer', g, gen_random_uuid(), format('perf.lecturer%s@example.com', lpad(g::text, 2, '0')) FROM generate_series(1, 10) g
UNION ALL SELECT 'Mentor', g, gen_random_uuid(), format('perf.mentor%s@example.com', lpad(g::text, 2, '0')) FROM generate_series(1, 15) g
UNION ALL SELECT 'Student', g, gen_random_uuid(), format('perf.student%s@example.com', lpad(g::text, 3, '0')) FROM generate_series(1, 600) g;

INSERT INTO users (id, full_name, email, normalized_email, password_hash, status, is_email_verified, created_at, is_deleted)
SELECT u.id, format('Perf %s %s', u.role, u.n), u.email, u.email, s.hash, 'Active', true, now(), false
FROM p_user u CROSS JOIN p_secret s;

INSERT INTO user_roles (user_id, role_id, assigned_at)
SELECT u.id, r.id, now() FROM p_user u JOIN roles r ON r.name = u.role;

CREATE TEMP TABLE p_student ON COMMIT DROP AS
SELECT n, id AS user_id, gen_random_uuid() AS id, email, 'PERF' || lpad(n::text, 4, '0') AS roll,
       (ARRAY['BIT_SE', 'BIT_AI', 'BBA_MKT'])[1 + n % 3] AS major,
       (n - 1) / 30 + 1 AS class_n,          -- 30 sinh viên mỗi lớp
       (n - 1) / 5 + 1 AS team_n,            -- 5 sinh viên mỗi nhóm
       (n - 1) % 5 AS seat
FROM p_user WHERE role = 'Student';

INSERT INTO students (id, roll_number, normalized_roll_number, full_name, email, program_group, user_id, status, created_at, is_deleted, major_code)
SELECT id, roll, roll, format('Perf Student %s', n), email, 'Standard', user_id, 'Active', now(), false, major FROM p_student;

INSERT INTO semester_staff_assignments (id, semester_id, user_id, role, status, created_at, is_deleted)
SELECT gen_random_uuid(), s.id, u.id, u.role, 'Active', now(), false
FROM p_user u CROSS JOIN semesters s WHERE s.code = 'FA2026' AND u.role IN ('Lecturer', 'Mentor');

INSERT INTO mentor_profiles (id, user_id, expertise, bio, organization, status, created_at, is_deleted, job_title, mentor_type)
SELECT gen_random_uuid(), id, ARRAY['Startup', 'Product'], 'Mentor giả dùng cho đo hiệu năng.', 'Perf Org',
       'Active', now(), false, 'Advisor', 'Enterprise'
FROM p_user WHERE role = 'Mentor';

-- ===== Lớp: 10 lớp EXE101 và 10 lớp EXE201, mỗi giảng viên 2 lớp =====
CREATE TEMP TABLE p_class ON COMMIT DROP AS
SELECT g AS n, gen_random_uuid() AS id, c.id AS course_id,
       format('%s_%s', c.code, lpad(g::text, 2, '0')) AS code,
       format('fa2026-%s-%s', lower(c.code), lpad(g::text, 2, '0')) AS slug,
       (SELECT id FROM p_user WHERE role = 'Lecturer' AND n = (g - 1) % 10 + 1) AS lecturer_id,
       s.id AS semester_id
FROM generate_series(1, 20) g
JOIN courses c ON c.code = CASE WHEN g <= 10 THEN 'EXE101' ELSE 'EXE201' END
JOIN semesters s ON s.code = 'FA2026';

INSERT INTO classes (id, class_code, class_index, semester_id, course_id, room, schedule_json, is_enrollment_major_locked,
                     status, created_by_id, created_at, is_deleted, primary_lecturer_id, slug)
SELECT k.id, k.code, k.n, k.semester_id, k.course_id, 'DE-C201',
       '[{"dayOfWeek":1,"slotNumber":1,"room":null}]'::jsonb, false, 'Active', a.id, now(), false, k.lecturer_id, k.slug
FROM p_class k CROSS JOIN p_user a WHERE a.role = 'Admin';

INSERT INTO class_lecturers (class_id, lecturer_id, is_primary, assigned_at, assigned_by_id)
SELECT k.id, k.lecturer_id, true, now(), a.id FROM p_class k CROSS JOIN p_user a WHERE a.role = 'Admin';

INSERT INTO class_checkpoint_schedules (id, class_id, checkpoint_id, start_date_utc, end_date_utc, reopen_count, created_at, is_deleted)
SELECT gen_random_uuid(), k.id, cp.id,
       now() - interval '60 days' + (cp.checkpoint_number - 1) * interval '20 days',
       now() - interval '40 days' + (cp.checkpoint_number - 1) * interval '20 days', 0, now(), false
FROM p_class k JOIN checkpoints cp ON cp.course_id = k.course_id AND cp.class_id IS NULL AND NOT cp.is_deleted;

INSERT INTO class_students (class_id, student_id, member_code, enrollment_status, created_at, updated_at,
                            counts_toward_course_semester_limit, course_id, major_code_at_enrollment,
                            major_verification_status, major_verified_at_utc, major_verified_by_user_id, semester_id)
SELECT k.id, s.id, s.roll, 'Active', now(), now(), true, k.course_id, s.major, 'Matched', now(), k.lecturer_id, k.semester_id
FROM p_student s JOIN p_class k ON k.n = s.class_n;

-- ===== 120 nhóm và project =====
CREATE TEMP TABLE p_team ON COMMIT DROP AS
SELECT g AS n, gen_random_uuid() AS id, gen_random_uuid() AS project_id, k.id AS class_id, k.course_id, k.lecturer_id,
       (SELECT user_id FROM p_student s WHERE s.team_n = g AND s.seat = 0) AS leader_id
FROM generate_series(1, 120) g JOIN p_class k ON k.n = (g - 1) / 6 + 1;

INSERT INTO teams (id, class_id, team_code, team_name, status, created_by_id, created_at, is_deleted, description, team_lineage_id)
SELECT id, class_id, 'PERF-' || lpad(n::text, 3, '0'), 'Perf Team ' || n, 'Active', lecturer_id, now(), false,
       'Nhóm giả dùng cho đo hiệu năng.', gen_random_uuid()
FROM p_team;

INSERT INTO team_members (team_id, student_id, class_id, role_in_team, joined_at, created_by_id, counts_toward_active_team)
SELECT t.id, s.id, t.class_id, CASE WHEN s.seat = 0 THEN 'Leader' ELSE 'Member' END, now(), t.lecturer_id, true
FROM p_student s JOIN p_team t ON t.n = s.team_n;

INSERT INTO projects (id, team_id, name, description, problem, solution, startup_field, business_model, technology,
                      target_users, status, is_high_potential, created_by_id, submitted_at, created_at, is_deleted,
                      project_lineage_id, is_awarded, is_internally_funded)
SELECT project_id, id, 'Perf Project ' || n,
       repeat('Mô tả dự án khởi nghiệp dùng cho đo hiệu năng. ', 5),  -- cột giới hạn 300 ký tự
       repeat('Vấn đề người dùng đang gặp phải trong thực tế. ', 6),
       repeat('Giải pháp nhóm đề xuất để giải quyết vấn đề. ', 6),
       'EdTech', 'Thu phí theo tháng.', 'React, ASP.NET Core, PostgreSQL', 'Sinh viên', 'Approved', false,
       leader_id, now() - interval '50 days', now() - interval '55 days', false, gen_random_uuid(), false, false
FROM p_team;

-- ===== Rubric cho Checkpoint 1-3 (bổ sung những cái chưa được seeder tạo) =====
CREATE TEMP TABLE p_new_rubric ON COMMIT DROP AS
SELECT gen_random_uuid() AS id, cp.id AS checkpoint_id, cp.course_id, format('Perf rubric %s CP%s', c.code, cp.checkpoint_number) AS name
FROM checkpoints cp JOIN courses c ON c.id = cp.course_id
WHERE c.code IN ('EXE101', 'EXE201') AND cp.class_id IS NULL AND cp.checkpoint_number <= 3 AND NOT cp.is_deleted
  AND NOT EXISTS (SELECT 1 FROM rubrics r WHERE r.checkpoint_id = cp.id AND r.class_id IS NULL AND NOT r.is_deleted);

INSERT INTO rubrics (id, name, description, course_id, checkpoint_id, total_weight, status, created_at, is_deleted)
SELECT id, name, 'Rubric giả.', course_id, checkpoint_id, 100, 'Active', now(), false FROM p_new_rubric;

INSERT INTO rubric_criteria (id, rubric_id, key, name, description, max_score, weight, display_order, created_at, is_deleted)
SELECT gen_random_uuid(), r.id, 'criterion' || g, 'Tiêu chí ' || g, 'Mô tả tiêu chí.', 10, 20, g, now(), false
FROM p_new_rubric r CROSS JOIN generate_series(1, 5) g;

-- ===== 360 bài nộp (3 checkpoint mỗi nhóm) kèm nội dung, file, link, feedback =====
CREATE TEMP TABLE p_sub ON COMMIT DROP AS
SELECT gen_random_uuid() AS id, gen_random_uuid() AS eval_id, t.project_id, t.id AS team_id, t.leader_id, t.lecturer_id,
       cp.id AS checkpoint_id, cp.checkpoint_number AS cp_no,
       (SELECT r.id FROM rubrics r WHERE r.checkpoint_id = cp.id AND r.class_id IS NULL AND NOT r.is_deleted ORDER BY r.created_at LIMIT 1) AS rubric_id,
       now() - interval '45 days' + (cp.checkpoint_number - 1) * interval '20 days' AS at
FROM p_team t JOIN checkpoints cp ON cp.course_id = t.course_id AND cp.class_id IS NULL AND cp.checkpoint_number <= 3 AND NOT cp.is_deleted;

INSERT INTO submissions (id, project_id, team_id, checkpoint_id, submitted_by_id, title, description, status, submitted_at, version_number, created_at, is_deleted)
SELECT id, project_id, team_id, checkpoint_id, leader_id, 'Bài nộp checkpoint ' || cp_no,
       'Bài nộp giả.', CASE WHEN cp_no = 3 THEN 'Submitted' ELSE 'Approved' END, at, 1, at, false
FROM p_sub;

INSERT INTO submission_requirement_contents (id, submission_id, requirement_index, content, created_at, is_deleted)
SELECT gen_random_uuid(), s.id, g, repeat('Nội dung trả lời yêu cầu của checkpoint. ', 25), s.at, false
FROM p_sub s CROSS JOIN generate_series(0, 1) g;

INSERT INTO submission_files (id, submission_id, file_name, original_name, file_url, cloudinary_public_id, file_type, mime_type,
                              file_size, version_number, uploaded_by_id, uploaded_at, created_at, is_deleted,
                              preview_status, preview_attempt_count, storage_provider)
SELECT gen_random_uuid(), id, 'report.pdf', 'report.pdf', 'https://perf.invalid/report.pdf', 'perf/report', 'Report', 'application/pdf',
       524288, 1, leader_id, at, at, false, 'None', 0, 'Cloudinary'
FROM p_sub;

INSERT INTO submission_links (id, submission_id, name, url, version_number, submitted_by_id, submitted_at, created_at, is_deleted)
SELECT gen_random_uuid(), id, 'Demo', 'https://perf.invalid/demo', 1, leader_id, at, at, false FROM p_sub;

CREATE TEMP TABLE p_thread ON COMMIT DROP AS
SELECT gen_random_uuid() AS id, s.id AS submission_id, s.lecturer_id, s.leader_id, s.at + g * interval '1 day' AS at
FROM p_sub s CROSS JOIN generate_series(1, 2) g;

INSERT INTO submission_feedbacks (id, submission_id, content, created_by_id, created_at, resolved, is_deleted)
SELECT id, submission_id, 'Nhóm cần bổ sung số liệu khảo sát và làm rõ đối tượng người dùng.', lecturer_id, at, false, false FROM p_thread;

INSERT INTO submission_feedbacks (id, submission_id, parent_feedback_id, content, created_by_id, created_at, resolved, is_deleted)
SELECT gen_random_uuid(), submission_id, id, 'Nhóm đã ghi nhận và sẽ cập nhật ở phiên bản sau.', leader_id, at + interval '2 hours', false, false
FROM p_thread;

-- ===== 360 đánh giá đã công bố =====
INSERT INTO evaluations (id, project_id, submission_id, rubric_id, evaluator_id, evaluator_role, total_score, max_total_score,
                         overall_feedback, strengths, weaknesses, suggestions, status, submitted_at, published_at, created_at, is_deleted)
SELECT eval_id, project_id, id, rubric_id, lecturer_id, 'Lecturer', 40, 50,
       'Ý tưởng rõ ràng, có tính khả thi.', 'Xác định đúng vấn đề.', 'Thiếu số liệu thị trường.', 'Khảo sát thêm người dùng.',
       'Published', at + interval '3 days', at + interval '4 days', at + interval '3 days', false
FROM p_sub;

INSERT INTO evaluation_details (id, evaluation_id, rubric_criterion_id, score, comment, created_at, is_deleted)
SELECT gen_random_uuid(), s.eval_id, c.id, c.max_score * 0.8, 'Nhận xét cho tiêu chí.', s.at, false
FROM p_sub s JOIN rubric_criteria c ON c.rubric_id = s.rubric_id AND NOT c.is_deleted;

-- ===== Mentor =====
CREATE TEMP TABLE p_assign ON COMMIT DROP AS
SELECT gen_random_uuid() AS id, t.id AS team_id, t.project_id, t.lecturer_id, mp.id AS mentor_profile_id
FROM p_team t
JOIN p_user m ON m.role = 'Mentor' AND m.n = (t.n - 1) % 15 + 1
JOIN mentor_profiles mp ON mp.user_id = m.id;

INSERT INTO mentor_assignments (id, mentor_profile_id, team_id, project_id, assigned_by_id, assigned_at, status, note, created_at, is_deleted, slot)
SELECT x.id, x.mentor_profile_id, x.team_id, x.project_id, a.id, now() - interval '50 days', 'Active', 'Phân công giả.', now(), false, 'Enterprise'
FROM p_assign x CROSS JOIN p_user a WHERE a.role = 'Admin';

INSERT INTO mentoring_sessions (id, mentor_assignment_id, lecturer_user_id, title, description, start_at, end_at, location, status, notes, created_at, is_deleted)
SELECT gen_random_uuid(), x.id, x.lecturer_id, 'Buổi mentoring ' || g, 'Trao đổi tiến độ.',
       now() - (g * interval '10 days'), now() - (g * interval '10 days') + interval '1 hour', 'Google Meet', 'Completed', 'Ghi chú.', now(), false
FROM p_assign x CROSS JOIN generate_series(1, 4) g;

-- ===== 20 thông báo mỗi tài khoản =====
INSERT INTO notifications (id, recipient_user_id, recipient_email, type, title, body, data_json, is_read, created_at, is_deleted)
SELECT gen_random_uuid(), u.id, u.email, 'SubmissionEvaluated', 'Thông báo ' || g, 'Nội dung thông báo giả.', '{}',
       g > 5, now() - g * interval '1 day', false
FROM p_user u CROSS JOIN generate_series(1, 20) g;

ANALYZE;
