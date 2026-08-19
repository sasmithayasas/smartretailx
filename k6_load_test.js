import http from 'k6/http';
import { check, sleep } from 'k6';

// Test configuration
export const options = {
  stages: [
    { duration: '30s', target: 50 },  // Ramp-up to 50 concurrent users over 30 seconds
    { duration: '1m', target: 50 },   // Stay at 50 users for 1 minute (Load Test)
    { duration: '30s', target: 150 }, // Spike to 150 users (Stress Test)
    { duration: '30s', target: 0 },   // Ramp-down to 0 users
  ],
  thresholds: {
    // We expect 95% of requests to complete within 500ms
    http_req_duration: ['p(95)<500'],
    // We expect less than 1% of requests to fail
    http_req_failed: ['rate<0.01'],
  },
};

// The actual test scenario running for each user
export default function () {
  const url = 'https://catalogue.yasasretail.cfd/api/v1/catalogue';
  
  const res = http.get(url);

  // Validate that the request was successful
  check(res, {
    'status is 200': (r) => r.status === 200,
    'transaction time OK': (r) => r.timings.duration < 500,
  });

  // Small delay between requests to simulate real user behaviour
  sleep(1);
}
