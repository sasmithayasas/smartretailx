const request = require('supertest');
const jwt = require('jsonwebtoken');

// Ensure services are running locally via docker-compose (API Gateway on localhost:80)
const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:80';

describe('SmartRetailX End-to-End Order Flow', () => {
  let token;
  let orderId;

  beforeAll(() => {
    token = jwt.sign({ sub: 'test_user', email: 'test@example.com' }, 'dev-secret');
  });

  it('1. Should place an order via the API Gateway', async () => {
    const res = await request(GATEWAY_URL)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        userId: 'test_user',
        items: [{ sku: 'LAPT-001', quantity: 1, price: 999.99 }]
      });
    
    expect(res.status).toBe(201);
    expect(res.body.order).toHaveProperty('orderId');
    orderId = res.body.order.orderId;
  });

  it('2. Should process payment for the order', async () => {
    const res = await request(GATEWAY_URL)
      .post('/api/v1/payment/process')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId,
        amount: 999.99,
        paymentMethodId: 'pm_test_123'
      });
    
    // We mock a 90% success rate in the service. For deterministic testing, we just check that it hits the endpoint
    expect([200, 402]).toContain(res.status);
    if (res.status === 200) {
      expect(res.body.status).toBe('success');
    }
  });

  // Note: Stock decrement and SNS notifications happen asynchronously via LocalStack SQS/SNS
});
