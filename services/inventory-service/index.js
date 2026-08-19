'use strict';
require('dotenv').config();

// ── AWS X-Ray Distributed Tracing ─────────────────────────────────────────────
const AWSXRay = require('aws-xray-sdk');
AWSXRay.middleware.setDefaultName('inventory-service');
AWSXRay.setContextMissingStrategy('LOG_ERROR');

const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const { initDb } = require('./lib/db');
const inventoryRoutes = require('./routes/inventory');
const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = require('@aws-sdk/client-sqs');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');
const { pool } = require('./lib/db');

const app = express();
// X-Ray: trace incoming requests
app.use(AWSXRay.express.openSegment('inventory-service'));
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

// ── Swagger ─────────────────────────────────────────────────────────────────────
const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: { title: 'SmartRetailX – Inventory Service', version: '1.0.0' },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }
    }
  },
  apis: ['./routes/*.js'],
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.get('/', (req, res) => res.json({ status: 'ok', service: 'inventory-service', docs: '/api-docs', api: '/api/v1/inventory' }));
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'inventory-service' }));
app.use('/api/v1/inventory', inventoryRoutes);

app.use(AWSXRay.express.closeSegment());

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

const sqs = new SQSClient({ region: process.env.AWS_REGION || 'ap-south-1', ...(process.env.SQS_ENDPOINT && { endpoint: process.env.SQS_ENDPOINT }) });
const sns = new SNSClient({ region: process.env.AWS_REGION || 'ap-south-1', ...(process.env.SNS_ENDPOINT && { endpoint: process.env.SNS_ENDPOINT }) });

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
        // If it's an SNS notification via SQS, the actual message is in body.Message
        const event = body.Message ? JSON.parse(body.Message) : body;
        
        if (event.eventType === 'OrderPlaced') {
          console.log('Processing OrderPlaced event for inventory deduction');
          for (const item of event.items) {
            const result = await pool.query(
              'UPDATE inventory SET stock_level = stock_level - $1 WHERE sku = $2 RETURNING *',
              [item.quantity, item.productId || item.sku]
            );
            if (result.rowCount > 0) {
              const stock = result.rows[0].stock_level;
              const sku = result.rows[0].sku;
              
              // Broadcast the updated stock for CQRS
              await sns.send(new PublishCommand({
                TopicArn: process.env.SNS_TOPIC_ARN,
                Message: JSON.stringify({ eventType: 'StockUpdated', sku, stock })
              })).catch(console.warn);

              if (stock < result.rows[0].low_stock_threshold) {
                await sns.send(new PublishCommand({
                  TopicArn: process.env.SNS_TOPIC_ARN,
                  Message: JSON.stringify({ eventType: 'LowStock', sku, stock })
                })).catch(console.warn);
              }
            }
          }
        }

        await sqs.send(new DeleteMessageCommand({ QueueUrl: process.env.SQS_QUEUE_URL, ReceiptHandle: msg.ReceiptHandle }));
      }
    }
  } catch (err) {
    console.error('Error polling SQS:', err);
  }
  setTimeout(pollSQS, 1000);
}

const PORT = process.env.PORT || 3004;
if (require.main === module) {
  initDb().then(() => {
    app.listen(PORT, () => console.log(`Inventory Service running on port ${PORT}`));
    if (process.env.SQS_QUEUE_URL) pollSQS();
  }).catch(err => { console.error('DB init failed:', err); process.exit(1); });
}

module.exports = app;
