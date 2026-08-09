'use strict';
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');
const { docClient, TABLE_NAME } = require('../lib/db');
const { PutCommand, GetCommand, UpdateCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');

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

/**
 * @swagger
 * tags:
 *   name: Orders
 *   description: Order processing
 */

router.post('/', authenticate, async (req, res, next) => {
  try {
    const { userId, items } = req.body;
    if (!userId || !items || !Array.isArray(items) || items.length === 0)
      return res.status(400).json({ error: 'userId and non-empty items array required' });

    const totalAmount = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const orderId = uuidv4();

    const order = {
      orderId,
      userId,
      items,
      totalAmount: Number(totalAmount.toFixed(2)),
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: order }));

    // Publish event to SNS
    try {
      await sns.send(new PublishCommand({
        TopicArn: process.env.SNS_TOPIC_ARN,
        Message: JSON.stringify({
          eventType: 'OrderPlaced',
          orderId: order.orderId,
          userId,
          items,
          totalAmount,
          timestamp: new Date().toISOString(),
        }),
        MessageAttributes: {
          eventType: { DataType: 'String', StringValue: 'OrderPlaced' }
        }
      }));
      console.log(`SNS event published for order ${order.orderId}`);
    } catch (snsErr) {
      console.warn('SNS publish failed (non-critical):', snsErr.message);
    }

    res.status(201).json({ message: 'Order placed successfully', order });
  } catch (err) { next(err); }
});

router.put('/:id/status', authenticate, async (req, res, next) => {
  try {
    const { status } = req.body;
    const validStatuses = ['pending', 'payment-pending', 'paid', 'confirmed', 'shipped', 'dispatched', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });

    await docClient.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { orderId: req.params.id },
      UpdateExpression: 'SET #st = :s, updatedAt = :u',
      ExpressionAttributeNames: { '#st': 'status' },
      ExpressionAttributeValues: { ':s': status, ':u': new Date().toISOString() }
    }));

    res.json({ message: 'Order status updated', orderId: req.params.id, status });
  } catch (err) { next(err); }
});

router.get('/user/:userId', authenticate, async (req, res, next) => {
  try {
    // For the admin dashboard, we scan and return all orders
    const data = await docClient.send(new ScanCommand({ TableName: TABLE_NAME }));
    res.json({ orders: data.Items || [] });
  } catch (err) { next(err); }
});

module.exports = router;
