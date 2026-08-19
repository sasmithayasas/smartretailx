'use strict';
require('dotenv').config();

// ── AWS X-Ray Distributed Tracing ─────────────────────────────────────────────
const AWSXRay = require('aws-xray-sdk');
AWSXRay.middleware.setDefaultName('catalogue-service');
AWSXRay.setContextMissingStrategy('LOG_ERROR');

const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const catalogueRoutes = require('./routes/products');

const app = express();
// X-Ray: trace incoming requests
app.use(AWSXRay.express.openSegment('catalogue-service'));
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
    info: { title: 'SmartRetailX – Catalogue Service', version: '1.0.0' },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }
    }
  },
  apis: ['./routes/*.js'],
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/', (req, res) => res.json({ status: 'ok', service: 'catalogue-service', docs: '/api-docs', api: '/api/v1/catalogue' }));
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'catalogue-service' }));
app.use('/api/v1/catalogue', catalogueRoutes);
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

const { initDb, pool } = require('./lib/db');
const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = require('@aws-sdk/client-sqs');

const sqs = new SQSClient({ region: process.env.AWS_REGION || 'ap-south-1', ...(process.env.SQS_ENDPOINT && { endpoint: process.env.SQS_ENDPOINT }) });

async function pollSQS() {
  if (!process.env.SQS_QUEUE_URL) return;
  try {
    const data = await sqs.send(new ReceiveMessageCommand({
      QueueUrl: process.env.SQS_QUEUE_URL,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: 20
    }));

    if (data.Messages) {
      for (const msg of data.Messages) {
        const body = JSON.parse(msg.Body);
        const event = body.Message ? JSON.parse(body.Message) : body;
        
        if (event.eventType === 'StockUpdated') {
          console.log(`Updating catalogue cache for SKU ${event.sku} to stock ${event.stock}`);
          await pool.query(
            'UPDATE products SET stock = $1, updated_at = NOW() WHERE sku = $2',
            [event.stock, event.sku]
          );
        }

        await sqs.send(new DeleteMessageCommand({ QueueUrl: process.env.SQS_QUEUE_URL, ReceiptHandle: msg.ReceiptHandle }));
      }
    }
  } catch (err) {
    console.error('Error polling catalogue SQS:', err);
  }
  setTimeout(pollSQS, 1000);
}

const PORT = process.env.PORT || 3002;
if (require.main === module) {
  initDb().then(() => {
    app.listen(PORT, () => console.log(`Catalogue Service running on port ${PORT}`));
    if (process.env.SQS_QUEUE_URL) pollSQS();
  }).catch(err => { console.error('DB init failed:', err); process.exit(1); });
}
module.exports = app;
