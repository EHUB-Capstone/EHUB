import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep, fail } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import {
  BASE_URL,
  STUDENT_TOKENS,
  LECTURER_TOKENS,
  LECTURER_EVERY,
  STUDENT_ENDPOINTS,
  LECTURER_ENDPOINTS,
  ALL_ENDPOINTS,
} from './config.js';

// 401 và 429 được đếm riêng và không tính vào http_req_failed (không phải dấu hiệu quá tải).
export const unauthorized = new Counter('rejected_401');
export const rateLimited = new Counter('rejected_429');
const responseBytes = new Trend('response_bytes');
http.setResponseCallback(http.expectedStatuses(200, 401, 429));

function params(token, name, extraTags) {
  return {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    tags: { name, ...extraTags },
    timeout: '30s',
  };
}

function getData(path, token, label) {
  const response = http.get(`${BASE_URL}${path}`, { ...params(token, 'setup'), responseType: 'text' });
  if (response.status !== 200) fail(`setup: ${label} trả về HTTP ${response.status}`);
  return response.json('data');
}

// Lấy classId/teamId thật của từng tài khoản. Không trả token ra khỏi hàm này.
export function setup() {
  if (!STUDENT_TOKENS.length || !LECTURER_TOKENS.length) {
    fail('Thiếu STUDENT_TOKENS hoặc LECTURER_TOKENS trong biến môi trường.');
  }

  const students = STUDENT_TOKENS.map((token) => {
    const classes = getData('/api/classes/my-classes?scope=Current', token, 'my-classes').classes;
    const current = getData('/api/team-workspaces/current', token, 'team-workspaces/current');
    if (!classes.length || !current) fail('setup: tài khoản sinh viên chưa có lớp hoặc nhóm.');
    return { classSlug: classes[0].slug, teamId: current.selectedWorkspace.teamId };
  });

  const lecturers = LECTURER_TOKENS.map((token) => {
    const list = getData('/api/classes?pageSize=50', token, 'classes').items;
    if (!list.length) fail('setup: tài khoản giảng viên chưa được phân công lớp.');
    return { classIds: list.map((item) => item.id) };
  });

  return { students, lecturers };
}

export function runFlow(data, extraTags = {}) {
  const vu = exec.vu.idInTest;
  // Với smoke (2 VU) thì VU số 1 đóng vai giảng viên để cả hai vai đều được kiểm tra.
  const isLecturer = vu % LECTURER_EVERY === 1;
  const pool = isLecturer ? LECTURER_TOKENS : STUDENT_TOKENS;
  const contexts = isLecturer ? data.lecturers : data.students;
  // VU giảng viên có dạng 1, 11, 21... nên phải chia cho LECTURER_EVERY, nếu không tất cả dùng chung một token.
  const index = (isLecturer ? Math.floor(vu / LECTURER_EVERY) : vu) % pool.length;
  const endpoints = isLecturer ? LECTURER_ENDPOINTS : STUDENT_ENDPOINTS;

  for (const endpoint of endpoints) {
    const response = http.get(
      `${BASE_URL}${endpoint.path(contexts[index])}`,
      params(pool[index], endpoint.name, extraTags),
    );
    if (response.status === 401) unauthorized.add(1);
    if (response.status === 429) rateLimited.add(1);
    // Kích thước body để biết API trả dữ liệu thật chứ không phải danh sách rỗng.
    responseBytes.add(response.body ? response.body.length : 0, { name: endpoint.name });
    check(response, { 'status 200': (r) => r.status === 200 }, extraTags);
    sleep(1 + Math.random() * 2);
  }
}

// k6 chỉ xuất số liệu theo tag khi có threshold nhắc tới tag đó.
export function perEndpointThresholds() {
  const thresholds = {};
  for (const endpoint of ALL_ENDPOINTS) {
    thresholds[`http_req_duration{name:${endpoint.name}}`] = ['max>=0'];
    thresholds[`http_req_failed{name:${endpoint.name}}`] = ['rate>=0'];
    thresholds[`response_bytes{name:${endpoint.name}}`] = ['max>=0'];
  }
  return thresholds;
}

export function summary(name) {
  return (data) => {
    delete data.setup_data;
    const lines = [`\n=== ${name} ===`];
    for (const [metric, value] of Object.entries(data.metrics)) {
      if (!/^(http_req_duration|http_req_failed|http_reqs|checks|rejected_|vus_max)/.test(metric)) continue;
      const v = value.values;
      const text = v['p(95)'] !== undefined
        ? `p95=${v['p(95)'].toFixed(0)}ms med=${v.med.toFixed(0)}ms max=${v.max.toFixed(0)}ms`
        : v.rate !== undefined && v.count !== undefined
          ? `count=${v.count} rate=${v.rate.toFixed(1)}/s`
          : v.rate !== undefined
            ? `rate=${(v.rate * 100).toFixed(2)}%`
            : `value=${v.count ?? v.value ?? v.max}`;
      const failed = Object.values(value.thresholds || {}).some((t) => !t.ok);
      lines.push(`${failed ? 'FAIL ' : '     '}${metric}: ${text}`);
    }
    return {
      stdout: `${lines.join('\n')}\n`,
      [`${__ENV.RESULTS_DIR || 'performance/results'}/${name}.json`]: JSON.stringify(data, null, 2),
    };
  };
}

export const COMMON_OPTIONS = {
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: false,
};
