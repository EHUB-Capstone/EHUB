import { runFlow, perEndpointThresholds, summary, COMMON_OPTIONS } from './lib.js';

export { setup } from './lib.js';

export const options = {
  ...COMMON_OPTIONS,
  stages: [
    { duration: '2m', target: 50 },
    { duration: '10m', target: 50 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
    rejected_401: ['count<1'],
    rejected_429: ['count<1'],
    ...perEndpointThresholds(),
  },
};

export default function (data) {
  runFlow(data);
}

export const handleSummary = summary('load');
