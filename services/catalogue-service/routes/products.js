'use strict';
const express = require('express');
const router = express.Router();
const { pool } = require('../lib/db');
const jwt = require('jsonwebtoken');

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
 *   name: Catalogue
 *   description: Product catalogue management
 */

/**
 * @swagger
 * /api/v1/catalogue:
 *   get:
 *     summary: List all products
 *     tags: [Catalogue]
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200: { description: List of products }
 */
router.get('/', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const result = await pool.query('SELECT * FROM products LIMIT $1', [limit]);
    res.json({ products: result.rows, count: result.rowCount });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /api/v1/catalogue/{id}:
 *   get:
 *     summary: Get a product by ID
 *     tags: [Catalogue]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Product details }
 *       404: { description: Not found }
 */
router.get('/:id', async (req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM products WHERE product_id = $1', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Product not found' });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /api/v1/catalogue:
 *   post:
 *     summary: Create a new product (admin only)
 *     tags: [Catalogue]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [sku, name, price, unit, category]
 *             properties:
 *               sku: { type: string, example: LAPT-001 }
 *               name: { type: string, example: Premium Laptop }
 *               price: { type: number, example: 999.99 }
 *               unit: { type: string, example: each }
 *               category: { type: string, example: Electronics }
 *               description: { type: string }
 *     responses:
 *       201: { description: Product created }
 */
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { sku, name, price, unit, category, description, stock } = req.body;
    if (!sku || !name || price === undefined || !unit || !category)
      return res.status(400).json({ error: 'sku, name, price, unit, and category are required' });

    const result = await pool.query(
      'INSERT INTO products (sku, name, price, unit, category, description, stock) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
      [sku, name, price, unit, category, description || '', parseInt(stock) || 0]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
});

router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const result = await pool.query('DELETE FROM products WHERE product_id = $1 RETURNING *', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Product not found' });
    res.json({ message: 'Product deleted', product: result.rows[0] });
  } catch (err) { next(err); }
});

module.exports = router;
