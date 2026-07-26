const request = require('supertest');
const jwt = require('jsonwebtoken');

// 1. Mock the db initialization and pool
jest.mock('../../services/inventory-service/lib/db', () => ({
  pool: {
    query: jest.fn(),
  },
  initDb: jest.fn().mockResolvedValue(true)
}));

// Mock SQS/SNS
jest.mock('@aws-sdk/client-sqs', () => {
  return {
    SQSClient: jest.fn(),
    ReceiveMessageCommand: jest.fn(),
    DeleteMessageCommand: jest.fn(),
  };
});
jest.mock('@aws-sdk/client-sns', () => {
  return {
    SNSClient: jest.fn(),
    PublishCommand: jest.fn(),
  };
});

// 2. Import the app
const app = require('../../services/inventory-service/index');
const { pool } = require('../../services/inventory-service/lib/db');

describe('Inventory Service API', () => {
  let token;

  beforeAll(() => {
    token = jwt.sign({ sub: 'admin123', email: 'admin@example.com' }, process.env.JWT_SECRET || 'dev-secret');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/inventory/:sku', () => {
    it('should return stock level for a sku', async () => {
      pool.query.mockResolvedValueOnce({
        rows: [{ sku: 'LAPT-001', stock_level: 50, low_stock_threshold: 10 }],
        rowCount: 1
      });

      const response = await request(app).get('/api/v1/inventory/LAPT-001');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('sku', 'LAPT-001');
      expect(response.body).toHaveProperty('stock_level', 50);
    });

    it('should return 404 if sku not found', async () => {
      pool.query.mockResolvedValueOnce({
        rows: [],
        rowCount: 0
      });

      const response = await request(app).get('/api/v1/inventory/NON-EXISTENT');

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('SKU not found');
    });
  });

  describe('POST /api/v1/inventory', () => {
    it('should update or insert stock level', async () => {
      pool.query.mockResolvedValueOnce({
        rows: [{ sku: 'LAPT-001', stock_level: 100 }],
        rowCount: 1
      });

      const response = await request(app)
        .post('/api/v1/inventory')
        .set('Authorization', `Bearer ${token}`)
        .send({ sku: 'LAPT-001', stock_level: 100 });

      expect(response.status).toBe(201);
      expect(response.body.stock_level).toBe(100);
      expect(pool.query).toHaveBeenCalledWith(
        'INSERT INTO inventory (sku, stock_level, low_stock_threshold) VALUES ($1, $2, $3) ON CONFLICT (sku) DO UPDATE SET stock_level = EXCLUDED.stock_level, low_stock_threshold = EXCLUDED.low_stock_threshold RETURNING *',
        ['LAPT-001', 100, 5]
      );
    });
  });
});
