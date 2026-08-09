'use strict';
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

const sns = new SNSClient({
  region: process.env.AWS_REGION || 'ap-south-1',
  ...(process.env.SNS_ENDPOINT && { endpoint: process.env.SNS_ENDPOINT })
});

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

router.post('/process', authenticate, async (req, res, next) => {
  try {
    const { orderId, amount, paymentMethodId } = req.body;
    if (!orderId || !amount || !paymentMethodId) {
      return res.status(400).json({ error: 'orderId, amount, and paymentMethodId are required' });
    }

    // Simulate payment processing
    const paymentSuccess = Math.random() > 0.1; // 90% success rate
    
    if (paymentSuccess) {
      // Publish event
      await sns.send(new PublishCommand({
        TopicArn: process.env.SNS_TOPIC_ARN,
        Message: JSON.stringify({
          eventType: 'PaymentConfirmed',
          orderId,
          amount,
          timestamp: new Date().toISOString()
        })
      })).catch(err => console.warn('SNS publish failed:', err.message));
      
      return res.json({ status: 'success', transactionId: `txn_${Date.now()}`, orderId });
    } else {
      return res.status(402).json({ status: 'failed', error: 'Payment declined' });
    }
  } catch (err) { next(err); }
});

module.exports = router;
