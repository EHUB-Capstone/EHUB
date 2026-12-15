// Cấu hình dùng chung cho mọi script k6. Token chỉ đọc từ biến môi trường, không ghi vào file.
export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:5226').replace(/\/$/, '');
export const FRONTEND_URL = (__ENV.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');

// Chốt chặn: bộ test này chỉ được phép chạy trên máy local.
for (const url of [BASE_URL, FRONTEND_URL]) {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) {
    throw new Error(`Chỉ được chạy trên localhost, không phải: ${url}`);
  }
}

function tokens(plural, singular) {
  return (__ENV[plural] || __ENV[singular] || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

export const STUDENT_TOKENS = tokens('STUDENT_TOKENS', 'STUDENT_TOKEN');
export const LECTURER_TOKENS = tokens('LECTURER_TOKENS', 'LECTURER_TOKEN');

// Cứ 10 VU thì 1 VU đóng vai giảng viên, còn lại là sinh viên.
export const LECTURER_EVERY = 10;

export const STUDENT_ENDPOINTS = [
  { name: 'S1 my-classes', path: () => '/api/classes/my-classes?scope=Current' },
  { name: 'S2 my-class-detail', path: (ctx) => `/api/classes/my-class-detail/${ctx.classSlug}` },
  { name: 'S3 workspace', path: (ctx) => `/api/workspace/teams/${ctx.teamId}` },
  { name: 'S4 checkpoints', path: (ctx) => `/api/workspace/checkpoints/teams/${ctx.teamId}` },
  { name: 'S5 feedback-overview', path: (ctx) => `/api/teams/${ctx.teamId}/feedback-overview` },
];

export const LECTURER_ENDPOINTS = [
  { name: 'L1 academic-overview', path: () => '/api/dashboard/academic-overview' },
  { name: 'L2 class-teams', path: (ctx) => `/api/classes/${ctx.classIds[(__ITER) % ctx.classIds.length]}/teams` },
  { name: 'L3 lecturer-checkpoints', path: () => '/api/lecturer/checkpoints' },
];

export const ALL_ENDPOINTS = [...STUDENT_ENDPOINTS, ...LECTURER_ENDPOINTS];
