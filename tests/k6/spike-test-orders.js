import http from 'k6/http';
import { sleep, check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('error_rate');
const orderDuration = new Trend('order_creation_duration');

const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:3003';
const JWT_TOKEN = __ENV.JWT_TOKEN || 'dev-test-token';

export const options = {
  // Spike test — stress test the order service
  scenarios: {
    order_spike: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '20s', target: 10 },   // warm up
        { duration: '30s', target: 50 },   // ramp up
        { duration: '60s', target: 100 },  // spike!
        { duration: '20s', target: 0 },    // scale down
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<2000', 'p(99)<5000'],
    error_rate: ['rate<0.1'],
  },
};

export default function () {
  const payload = JSON.stringify({
    userId: `load-test-user-${__VU}`,
    items: [
      { productId: 'test-prod-001', name: 'Test Product', quantity: 1, price: 29.99 },
    ],
  });

  const res = http.post(`${BASE_URL}/api/v1/orders`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${JWT_TOKEN}`,
    },
    tags: { endpoint: 'place_order' },
  });

  orderDuration.add(res.timings.duration);

  const ok = check(res, {
    'order created 201': (r) => r.status === 201,
    'has orderId': (r) => JSON.parse(r.body).order && JSON.parse(r.body).order.orderId,
  });

  errorRate.add(!ok);
  sleep(Math.random() * 3 + 1);
}
