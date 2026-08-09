'use strict';
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const orderRoutes = require('./routes/orders');
const { initDb } = require('./lib/db');

const app = express();
app.use(cors({ origin: ['https://dashboard.yasasretail.cfd', 'http://dashboard.yasasretail.cfd', 'http://localhost:8888', 'http://localhost'], credentials: true }));
app.use(express.json());

// Prometheus Metrics setup
const client = require('prom-client');
const collectDefaultMetrics = client.collectDefaultMetrics;
collectDefaultMetrics({ register: client.register });

const httpRequestDurationMicroseconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'code'],
  buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10]
});

app.use((req, res, next) => {
  const end = httpRequestDurationMicroseconds.startTimer();
  res.on('finish', () => {
    end({ method: req.method, route: req.route ? req.route.path : req.path, code: res.statusCode });
  });
  next();
});

app.get('/metrics', async (req, res) => {
  res.set('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
});

const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: { title: 'SmartRetailX – Order Processing Service', version: '1.0.0' },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }
    }
  },
  apis: ['./routes/*.js'],
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/', (req, res) => res.json({ status: 'ok', service: 'order-service', docs: '/api-docs', api: '/api/v1/orders' }));
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'order-service' }));
app.use('/api/v1/orders', orderRoutes);
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

const PORT = process.env.PORT || 3003;
if (require.main === module) {
  initDb().then(() => {
    app.listen(PORT, () => console.log(`Order Service running on port ${PORT}`));
  }).catch(err => { console.error('DB init failed:', err); process.exit(1); });
}

module.exports = app;
