import { runFlow, perEndpointThresholds, summary, COMMON_OPTIONS } from './lib.js';

export { setup } from './lib.js';

export const options = {
  ...COMMON_OPTIONS,
  vus: 2,
  duration: '1m',
  thresholds: {
    checks: ['rate==1'],
    rejected_401: ['count<1'],
    rejected_429: ['count<1'],
    ...perEndpointThresholds(),
  },
};

export default function (data) {
  runFlow(data);
}

export const handleSummary = summary('smoke');
