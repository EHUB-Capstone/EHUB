// Đo thời gian tải trang trên bản frontend đã build bằng k6 browser.
// Mật khẩu của tài khoản giả đọc từ biến môi trường PERF_PASSWORD (run.ps1 đặt), không ghi ra file.
import { browser } from 'k6/browser';
import { check, fail } from 'k6';
import { Trend } from 'k6/metrics';
import { FRONTEND_URL } from './config.js';

const pageLoad = new Trend('page_load', true);

const ROLES = {
  student: {
    email: __ENV.PERF_STUDENT_EMAIL || 'perf.student001@example.com',
    pages: [
      ['student-classes', '/student/classes'],
      ['student-class-detail', (ctx) => `/student/classes/${ctx.classSlug}`],
      ['student-team', '/student/team'],
      ['student-workspace', '/student/workspace'],
      ['student-evaluation', '/evaluation-grading'],
    ],
  },
  lecturer: {
    email: __ENV.PERF_LECTURER_EMAIL || 'perf.lecturer01@example.com',
    pages: [
      ['lecturer-dashboard', '/lecturer'],
      ['lecturer-classes', '/lecturer/classes'],
      ['lecturer-class-detail', (ctx) => `/classes/${ctx.classSlug}`],
      ['lecturer-evaluation', '/evaluation-grading'],
    ],
  },
};

const PAGE_NAMES = ['login', ...Object.values(ROLES).flatMap((role) => role.pages.map(([name]) => name))];

export const options = {
  scenarios: {
    pages: {
      executor: 'per-vu-iterations',
      vus: 1,
      iterations: 3,
      maxDuration: '10m',
      options: { browser: { type: 'chromium' } },
    },
  },
  summaryTrendStats: ['med', 'max'],
  thresholds: Object.fromEntries(PAGE_NAMES.map((name) => [`page_load{page:${name}}`, ['max<=3000']])),
};

async function measure(page, name, path) {
  await page.goto(`${FRONTEND_URL}${path}`, { waitUntil: 'networkidle' });
  // Thời điểm request cuối cùng kết thúc, tính từ lúc bắt đầu điều hướng (không cộng khoảng chờ networkidle).
  const result = await page.evaluate(() => {
    const resources = performance.getEntriesByType('resource');
    const navigation = performance.getEntriesByType('navigation')[0];
    return {
      ms: Math.max(navigation.loadEventEnd, ...resources.map((entry) => entry.responseEnd)),
      errors: resources.filter((entry) => entry.responseStatus >= 400).length,
      path: location.pathname,
    };
  });
  pageLoad.add(result.ms, { page: name });
  if (result.errors) console.warn(`${name}: ${result.errors} request trả về lỗi`);
  check(result, {
    [`${name} mở đúng trang`]: (r) => r.path === path,
    [`${name} không có request lỗi`]: (r) => r.errors === 0,
  });
}

export default async function () {
  if (!__ENV.PERF_PASSWORD) fail('Thiếu PERF_PASSWORD trong biến môi trường.');

  for (const [roleName, role] of Object.entries(ROLES)) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      if (roleName === 'student') await measure(page, 'login', '/login');
      else await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });

      // Đăng nhập qua giao diện để trình duyệt nhận refresh cookie.
      await page.locator('#login-email').fill(role.email);
      await page.locator('#login-password').fill(__ENV.PERF_PASSWORD);
      const loginResponse = page.waitForResponse(/\/api\/auth\/login$/);
      await page.locator('button[type="submit"]').click();
      if ((await loginResponse).status() !== 200) fail(`Đăng nhập ${roleName} thất bại.`);
      await page.waitForLoadState('networkidle');

      const ctx = { classSlug: __ENV[`PERF_${roleName.toUpperCase()}_CLASS_SLUG`] };
      for (const [name, target] of role.pages) {
        const path = typeof target === 'function' ? target(ctx) : target;
        if (path.endsWith('undefined')) continue;
        await measure(page, name, path);
      }
    } finally {
      await page.close();
      await context.close();
    }
  }
}

export function handleSummary(data) {
  const lines = ['\n=== pageload (ms, median / max qua 3 lần) ==='];
  for (const name of PAGE_NAMES) {
    const metric = data.metrics[`page_load{page:${name}}`];
    if (!metric || !metric.values.max) continue;
    const ok = Object.values(metric.thresholds || {}).every((t) => t.ok);
    lines.push(`${ok ? '     ' : 'FAIL '}${name}: ${metric.values.med.toFixed(0)} / ${metric.values.max.toFixed(0)}`);
  }
  return {
    stdout: `${lines.join('\n')}\n`,
    [`${__ENV.RESULTS_DIR || 'performance/results'}/pageload.json`]: JSON.stringify(data, null, 2),
  };
}
