const request = require('supertest');
const jwt = require('jsonwebtoken');

// 1. Mock the db initialization
jest.mock('uuid', () => ({
  v4: () => 'abc-123'
}));
jest.mock('../../services/order-service/lib/db', () => ({
  pool: {
    query: jest.fn(),
  },
  initDb: jest.fn().mockResolvedValue(true),
  docClient: {
    send: jest.fn().mockResolvedValue({})
  },
  TABLE_NAME: 'smartretailx-orders'
}));

// Mock SNSClient
jest.mock('@aws-sdk/client-sns', () => {
  return {
    SNSClient: jest.fn(() => ({
      send: jest.fn().mockResolvedValue({}),
    })),
    PublishCommand: jest.fn(),
  };
});

// 2. Import the app
const app = require('../../services/order-service/index');
const { pool, docClient } = require('../../services/order-service/lib/db');

describe('Order Service API', () => {
  let token;

  beforeAll(() => {
    // Generate a valid dummy token for authentication
    token = jwt.sign({ sub: 'user123', email: 'test@example.com' }, process.env.JWT_SECRET || 'dev-secret');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/orders', () => {
    it('should create an order successfully', async () => {
      const orderPayload = {
        userId: 'user123',
        items: [
          { productId: 'prod1', name: 'Test Product', quantity: 2, price: 50.00 }
        ]
      };

      // Mock the DB response
      pool.query.mockResolvedValueOnce({
        rows: [{
          order_id: 'abc-123',
          user_id: 'user123',
          items: JSON.stringify(orderPayload.items),
          total_amount: '100.00',
          status: 'pending',
          created_at: new Date().toISOString()
        }]
      });

      const response = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .send(orderPayload);

      expect(response.status).toBe(201);
      expect(response.body.message).toBe('Order placed successfully');
      expect(response.body.order).toHaveProperty('orderId', 'abc-123');
      expect(docClient.send).toHaveBeenCalledTimes(1);
    });

    it('should return 400 if items array is empty', async () => {
      const orderPayload = {
        userId: 'user123',
        items: []
      };

      const response = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .send(orderPayload);

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/items array required/);
    });

    it('should return 401 if no authorization header is provided', async () => {
      const response = await request(app)
        .post('/api/v1/orders')
        .send({});

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Authorization required');
    });
  });
});
