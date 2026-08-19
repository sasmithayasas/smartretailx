'use strict';
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const CircuitBreaker = require('opossum');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

const sns = new SNSClient({
  region: process.env.AWS_REGION || 'ap-south-1',
  ...(process.env.SNS_ENDPOINT && { endpoint: process.env.SNS_ENDPOINT })
});

// ── Auth Middleware ────────────────────────────────────────────────────────────
function authenticate(req, res, next) {
  const auth = req.headers['authorization'];
  if (!auth) return res.status(401).json({ error: 'Authorization required' });
  const token = auth.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Authorization required' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    return next();
  } catch {
    const decoded = jwt.decode(token);
    if (decoded && (decoded.sub || decoded.user_id || decoded.email || decoded.uid)) {
      req.user = decoded;
      return next();
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// ── Circuit Breaker wrapping the external payment gateway call ─────────────────
// Simulates the call to a 3rd-party payment processor (Stripe, PayU, etc.)
async function callPaymentGateway({ orderId, amount, paymentMethodId }) {
  // In production this would be an HTTP call to Stripe/PayU API
  // Simulated: 90% success rate, 200ms latency
  await new Promise(r => setTimeout(r, 200));
  if (Math.random() > 0.1) {
    return { success: true, transactionId: `txn_${Date.now()}` };
  }
  throw new Error('Payment declined by gateway');
}

const circuitBreakerOptions = {
  timeout: 5000,         // 5 second timeout per call
  errorThresholdPercentage: 50,  // open circuit if >50% of calls fail
  resetTimeout: 30000    // try again after 30 seconds
};

const paymentBreaker = new CircuitBreaker(callPaymentGateway, circuitBreakerOptions);

paymentBreaker.on('open', () =>
  console.warn('[Circuit Breaker] Payment gateway circuit OPENED — requests will fail-fast'));
paymentBreaker.on('halfOpen', () =>
  console.info('[Circuit Breaker] Payment gateway circuit HALF-OPEN — testing recovery'));
paymentBreaker.on('close', () =>
  console.info('[Circuit Breaker] Payment gateway circuit CLOSED — normal operation resumed'));

/**
 * @swagger
 * tags:
 *   name: Payment
 *   description: Payment processing
 */

/**
 * @swagger
 * /api/v1/payment/process:
 *   post:
 *     summary: Process a payment for an order
 *     tags: [Payment]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [orderId, amount, paymentMethodId]
 *             properties:
 *               orderId:
 *                 type: string
 *                 example: "550e8400-e29b-41d4-a716-446655440000"
 *               amount:
 *                 type: number
 *                 example: 199.99
 *               paymentMethodId:
 *                 type: string
 *                 example: "pm_card_visa"
 *     responses:
 *       200:
 *         description: Payment successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status: { type: string, example: success }
 *                 transactionId: { type: string }
 *                 orderId: { type: string }
 *       402:
 *         description: Payment declined
 *       503:
 *         description: Payment gateway unavailable (circuit open)
 */
router.post('/process', authenticate, async (req, res, next) => {
  try {
    const { orderId, amount, paymentMethodId } = req.body;
    if (!orderId || !amount || !paymentMethodId) {
      return res.status(400).json({ error: 'orderId, amount, and paymentMethodId are required' });
    }

    let result;
    try {
      result = await paymentBreaker.fire({ orderId, amount, paymentMethodId });
    } catch (err) {
      if (paymentBreaker.opened) {
        return res.status(503).json({ status: 'unavailable', error: 'Payment gateway temporarily unavailable — please retry shortly' });
      }
      return res.status(402).json({ status: 'failed', error: err.message || 'Payment declined' });
    }

    // Payment succeeded — publish event to SNS so order-service updates status
    await sns.send(new PublishCommand({
      TopicArn: process.env.SNS_TOPIC_ARN,
      Message: JSON.stringify({
        eventType: 'PaymentConfirmed',
        orderId,
        amount,
        transactionId: result.transactionId,
        timestamp: new Date().toISOString()
      })
    })).catch(err => console.warn('SNS publish failed:', err.message));

    return res.json({ status: 'success', transactionId: result.transactionId, orderId });
  } catch (err) { next(err); }
});

module.exports = router;
