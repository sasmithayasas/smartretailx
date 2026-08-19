'use strict';
const express = require('express');
const router = express.Router();
const { pool } = require('../lib/db');
const jwt = require('jsonwebtoken');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

try {
  if (getApps().length === 0) initializeApp();
} catch (err) {
  console.warn("Firebase Admin Init Warning:", err.message);
}

// ? Auth + RBAC Middleware ?
async function authenticate(req, res, next) {
  const auth = req.headers['authorization'];
  if (!auth) return res.status(401).json({ error: 'Authorization required' });
  const token = auth.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Authorization required' });

  try {
    const decodedToken = await getAuth().verifyIdToken(token);
    req.user = decodedToken;
    return next();
  } catch (firebaseErr) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
      return next();
    } catch (jwtErr) {
      return res.status(401).json({ error: 'Invalid token signature' });
    }
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    let userRole = 'user';
    if (req.user) {
      if (req.user.admin === true) userRole = 'admin';
      else if (req.user.role) userRole = req.user.role;
    }

    if (!roles.includes(userRole)) {
      return res.status(403).json({
        error: "Forbidden: requires role [], got []"
      });
    }
    next();
  };
}

/**
 * @swagger
 * tags:
 *   name: Inventory
 *   description: Inventory stock management
 */

/**
 * @swagger
 * /api/v1/inventory:
 *   get:
 *     summary: List all inventory records
 *     tags: [Inventory]
 *     responses:
 *       200:
 *         description: Array of inventory items
 */
router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM inventory ORDER BY sku');
    res.json({ inventory: result.rows, count: result.rowCount });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /api/v1/inventory/{sku}:
 *   get:
 *     summary: Get inventory for a specific SKU
 *     tags: [Inventory]
 *     parameters:
 *       - in: path
 *         name: sku
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Inventory record
 *       404:
 *         description: SKU not found
 */
router.get('/:sku', async (req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM inventory WHERE sku = $1', [req.params.sku]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'SKU not found' });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /api/v1/inventory:
 *   post:
 *     summary: Upsert inventory for a SKU (admin only)
 *     tags: [Inventory]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [sku]
 *             properties:
 *               sku: { type: string, example: LAPT-001 }
 *               stock_level: { type: integer, example: 100 }
 *               low_stock_threshold: { type: integer, example: 10 }
 *     responses:
 *       201:
 *         description: Inventory upserted
 */
router.post('/', authenticate, requireRole('admin', 'manager'), async (req, res, next) => {
  try {
    const { sku, stock_level, low_stock_threshold } = req.body;
    if (!sku) return res.status(400).json({ error: 'sku is required' });

    const result = await pool.query(
      'INSERT INTO inventory (sku, stock_level, low_stock_threshold) VALUES ($1, $2, $3) ON CONFLICT (sku) DO UPDATE SET stock_level = EXCLUDED.stock_level, low_stock_threshold = EXCLUDED.low_stock_threshold RETURNING *',
      [sku, stock_level || 0, low_stock_threshold || 5]
    );
    
    const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');
    const sns = new SNSClient({ region: process.env.AWS_REGION || 'ap-south-1', ...(process.env.SNS_ENDPOINT && { endpoint: process.env.SNS_ENDPOINT }) });
    await sns.send(new PublishCommand({
      TopicArn: process.env.SNS_TOPIC_ARN,
      Message: JSON.stringify({ eventType: 'StockUpdated', sku: result.rows[0].sku, stock: result.rows[0].stock_level })
    })).catch(console.warn);

    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;

