import http from 'k6/http';
import { sleep, check } from 'k6';
import { Rate } from 'k6/metrics';

const errorRate = new Rate('error_rate');

// ── CONFIGURATION ─────────────────────────────────────────────────────────
// Update BASE_URL to your live API Gateway URL before running
const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:3002';

export const options = {
  scenarios: {
    // Scenario 1: Constant load — 50 concurrent users for 60s
    constant_load: {
      executor: 'constant-vus',
      vus: 50,
      duration: '60s',
      startTime: '0s',
    },
    // Scenario 2: Ramp up — gradually increasing users
    ramp_up: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '60s', target: 50 },
        { duration: '30s', target: 0 },
      ],
      startTime: '70s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    error_rate: ['rate<0.05'],
  },
};

export default function () {
  // GET /api/v1/products
  const productsRes = http.get(`${BASE_URL}/api/v1/products`, {
    tags: { endpoint: 'list_products' },
  });

  const ok = check(productsRes, {
    'products status 200': (r) => r.status === 200,
    'products has body': (r) => r.body.length > 0,
    'latency < 500ms': (r) => r.timings.duration < 500,
  });

  errorRate.add(!ok);
  sleep(Math.random() * 2 + 0.5);

  // GET single product (if any returned)
  try {
    const data = JSON.parse(productsRes.body);
    if (data.products && data.products.length > 0) {
      const pid = data.products[0].productId;
      const singleRes = http.get(`${BASE_URL}/api/v1/products/${pid}`, {
        tags: { endpoint: 'get_product' },
      });
      check(singleRes, { 'single product 200': (r) => r.status === 200 });
    }
  } catch (_) {}

  sleep(1);
}
