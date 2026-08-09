'use strict';
const express = require('express');
const router = express.Router();
const { pool } = require('../lib/db');

// Basic CRUD for inventory
router.get('/:sku', async (req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM inventory WHERE sku = $1', [req.params.sku]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'SKU not found' });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const { sku, stock_level, low_stock_threshold } = req.body;
    if (!sku) return res.status(400).json({ error: 'sku is required' });

    const result = await pool.query(
      'INSERT INTO inventory (sku, stock_level, low_stock_threshold) VALUES ($1, $2, $3) ON CONFLICT (sku) DO UPDATE SET stock_level = EXCLUDED.stock_level, low_stock_threshold = EXCLUDED.low_stock_threshold RETURNING *',
      [sku, stock_level || 0, low_stock_threshold || 5]
    );
    
    // Broadcast the stock update for CQRS (Catalogue Service will listen to this)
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
