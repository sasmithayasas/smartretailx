'use strict';
require('dotenv').config();

// ── AWS X-Ray Distributed Tracing ─────────────────────────────────────────────
const AWSXRay = require('aws-xray-sdk');
AWSXRay.middleware.setDefaultName('order-service');
AWSXRay.setContextMissingStrategy('LOG_ERROR'); // Don't crash if X-Ray daemon isn't running locally

const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = require('@aws-sdk/client-sqs');
const { docClient, TABLE_NAME, initDb } = require('./lib/db');
const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const orderRoutes = require('./routes/orders');

const app = express();

// X-Ray: trace incoming requests
app.use(AWSXRay.express.openSegment('order-service'));

app.use(cors({ origin: ['https://dashboard.yasasretail.cfd', 'http://dashboard.yasasretail.cfd', 'http://localhost:8888', 'http://localhost'], credentials: true }));
app.use(express.json());

// ── Prometheus Metrics ────────────────────────────────────────────────────────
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

// ── Swagger ───────────────────────────────────────────────────────────────────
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

// ── SSE — Real-time event stream ──────────────────────────────────────────────
// Clients connect here to receive live push notifications about order & stock events
const sseClients = new Set();

app.get('/api/v1/events/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders();
  res.write('data: {"type":"connected"}\n\n');

  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

// Exported so the SQS consumer can broadcast events to all SSE clients
function broadcastSSE(eventData) {
  const payload = `data: ${JSON.stringify(eventData)}\n\n`;
  sseClients.forEach(client => {
    try { client.write(payload); } catch (_) { sseClients.delete(client); }
  });
}

// ── Routes ────────────────────────────────────────────────────────────────────
app.get('/', (req, res) => res.json({ status: 'ok', service: 'order-service', docs: '/api-docs', api: '/api/v1/orders' }));
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'order-service' }));
app.use('/api/v1/orders', orderRoutes);

app.use(AWSXRay.express.closeSegment());

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

// ── SQS Consumer: PaymentConfirmed ────────────────────────────────────────────
const sqs = new SQSClient({
  region: process.env.AWS_REGION || 'ap-south-1',
  ...(process.env.SQS_ENDPOINT && { endpoint: process.env.SQS_ENDPOINT })
});

async function pollOrderQueue() {
  if (!process.env.ORDER_QUEUE_URL) return;
  try {
    const data = await sqs.send(new ReceiveMessageCommand({
      QueueUrl: process.env.ORDER_QUEUE_URL,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: 20
    }));

    if (data.Messages) {
      for (const msg of data.Messages) {
        try {
          const body = JSON.parse(msg.Body);
          // SNS wraps the message payload in a nested Message field
          const event = body.Message ? JSON.parse(body.Message) : body;

          if (event.eventType === 'PaymentConfirmed') {
            console.log(`PaymentConfirmed received for order ${event.orderId} — updating status to 'paid'`);
            await docClient.send(new UpdateCommand({
              TableName: TABLE_NAME,
              Key: { orderId: event.orderId },
              UpdateExpression: 'SET #st = :s, updatedAt = :u',
              ExpressionAttributeNames: { '#st': 'status' },
              ExpressionAttributeValues: {
                ':s': 'paid',
                ':u': new Date().toISOString()
              }
            }));
            // Push real-time update to any connected dashboard clients
            broadcastSSE({ type: 'ORDER_UPDATED', orderId: event.orderId, status: 'paid' });
          }
        } catch (parseErr) {
          console.warn('Failed to process SQS message:', parseErr.message);
        }
        await sqs.send(new DeleteMessageCommand({
          QueueUrl: process.env.ORDER_QUEUE_URL,
          ReceiptHandle: msg.ReceiptHandle
        }));
      }
    }
  } catch (err) {
    console.error('Error polling order SQS queue:', err.message);
  }
  setTimeout(pollOrderQueue, 1000);
}

// ── Server Start ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3003;
if (require.main === module) {
  initDb().then(() => {
    app.listen(PORT, () => console.log(`Order Service running on port ${PORT}`));
    if (process.env.ORDER_QUEUE_URL) {
      console.log('Starting PaymentConfirmed SQS consumer...');
      pollOrderQueue();
    }
  }).catch(err => { console.error('DB init failed:', err); process.exit(1); });
}

module.exports = { app, broadcastSSE };
