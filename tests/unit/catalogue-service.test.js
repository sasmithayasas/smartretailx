const request = require('supertest');
const jwt = require('jsonwebtoken');

// 1. Mock the db initialization and pool
jest.mock('../../services/catalogue-service/lib/db', () => ({
  pool: {
    query: jest.fn(),
  },
  initDb: jest.fn().mockResolvedValue(true)
}));

// 2. Import the app
const app = require('../../services/catalogue-service/index');
const { pool } = require('../../services/catalogue-service/lib/db');

describe('Catalogue Service API', () => {
  let token;

  beforeAll(() => {
    // Generate a valid dummy token for authentication
    token = jwt.sign({ sub: 'admin123', email: 'admin@example.com' }, process.env.JWT_SECRET || 'dev-secret');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/catalogue', () => {
    it('should return a list of products', async () => {
      const mockProducts = [
        { product_id: '1', sku: 'LAPT-001', name: 'Premium Laptop', price: '999.99' },
        { product_id: '2', sku: 'Mous-002', name: 'Wireless Mouse', price: '49.99' }
      ];

      pool.query.mockResolvedValueOnce({
        rows: mockProducts,
        rowCount: 2
      });

      const response = await request(app).get('/api/v1/catalogue?limit=10');

      expect(response.status).toBe(200);
      expect(response.body.products).toHaveLength(2);
      expect(response.body.count).toBe(2);
      expect(pool.query).toHaveBeenCalledWith('SELECT * FROM products LIMIT $1', [10]);
    });
  });

  describe('POST /api/v1/catalogue', () => {
    it('should create a new product', async () => {
      const newProduct = {
        sku: 'HEAD-001',
        name: 'Noise Cancelling Headphones',
        price: 199.99,
        unit: 'each',
        category: 'Electronics',
        description: 'Great headphones'
      };

      pool.query.mockResolvedValueOnce({
        rows: [{ product_id: '3', ...newProduct }],
        rowCount: 1
      });

      const response = await request(app)
        .post('/api/v1/catalogue')
        .set('Authorization', `Bearer ${token}`)
        .send(newProduct);

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('product_id', '3');
      expect(response.body).toHaveProperty('sku', 'HEAD-001');
    });

    it('should return 400 if required fields are missing', async () => {
      const response = await request(app)
        .post('/api/v1/catalogue')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Missing SKU' });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/are required/);
    });

    it('should return 401 if unauthorized', async () => {
      const response = await request(app)
        .post('/api/v1/catalogue')
        .send({ sku: 'TEST', name: 'Test', price: 10, unit: 'each', category: 'Test' });

      expect(response.status).toBe(401);
    });
  });
});
