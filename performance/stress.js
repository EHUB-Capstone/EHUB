import exec from 'k6/execution';
import { runFlow, perEndpointThresholds, summary, COMMON_OPTIONS } from './lib.js';

export { setup } from './lib.js';

// Mặc định 50 -> 400 VU. Đặt STRESS_LEVELS (ví dụ "400,600,800") để đẩy cao hơn, tìm điểm quá tải.
const HIGH = Boolean(__ENV.STRESS_LEVELS);
const LEVELS = HIGH ? __ENV.STRESS_LEVELS.split(',').map(Number) : [50, 100, 200, 300, 400];
// Mỗi bậc: tăng 1 phút rồi giữ 3 phút.
const LEVEL_SECONDS = 240;

function levelThresholds() {
  const thresholds = {};
  for (const level of LEVELS) {
    // Ngưỡng riêng cho từng bậc để biết bậc nào bắt đầu quá tải (số liệu cộng dồn cả bài sẽ che mất).
    thresholds[`http_req_duration{level:${level}}`] = [
      { threshold: 'p(95)<3000', abortOnFail: true, delayAbortEval: '90s' },
    ];
    thresholds[`http_req_failed{level:${level}}`] = [
      { threshold: 'rate<=0.05', abortOnFail: true, delayAbortEval: '90s' },
    ];
    thresholds[`http_reqs{level:${level}}`] = ['count>=0'];
  }
  return thresholds;
}

export const options = {
  ...COMMON_OPTIONS,
  // Ở tải cao, bỏ body response để k6 (chạy cùng máy) bớt tốn CPU/RAM.
  discardResponseBodies: HIGH,
  stages: LEVELS.flatMap((level) => [
    { duration: '1m', target: level },
    { duration: '3m', target: level },
  ]),
  thresholds: { ...levelThresholds(), ...perEndpointThresholds() },
};

export default function (data) {
  const elapsed = exec.instance.currentTestRunDuration / 1000;
  const level = LEVELS[Math.min(Math.floor(elapsed / LEVEL_SECONDS), LEVELS.length - 1)];
  runFlow(data, { level: String(level) });
}

export const handleSummary = summary(HIGH ? 'stress-high' : 'stress');
