import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';
import { indiaDate } from '../lib/dates.js';
import { PLANS, setSubscriptionStatus } from '../lib/subscriptions.js';

const router = Router();
const MAX_DAYS_AHEAD = 60; // keep in sync with src/lib/plans.js

router.get('/', requireAuth, (req, res) => {
  const rows = db.prepare(
    'SELECT s.*,p.name,p.image FROM subscriptions s JOIN products p ON s.product_id=p.id WHERE s.user_id=?'
  ).all(req.user.id);
  res.json(rows.map(s => ({
    id: s.id, productId: s.product_id, productName: s.name, image: s.image,
    quantity: s.quantity, status: s.status === 'paused' ? 'Paused' : 'Pending',
    frequency: s.frequency, startDate: s.start_date,
  })));
});

router.post('/', requireAuth, (req, res) => {
  const tomorrow = indiaDate(1);
  const { productId, quantity = 1, frequency = 'daily', startDate = tomorrow } = req.body;
  if (typeof productId !== 'string' || !productId) return res.status(400).json({ error: 'productId is required' });
  if (typeof frequency !== 'string' || !Object.hasOwn(PLANS, frequency))
    return res.status(400).json({ error: 'Choose a daily, alternate-day or weekend plan' });
  if (typeof startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || isNaN(new Date(startDate))
      || startDate < tomorrow || startDate > indiaDate(MAX_DAYS_AHEAD))
    return res.status(400).json({ error: `Choose a start day from tomorrow up to ${MAX_DAYS_AHEAD} days ahead` });

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100)
    return res.status(400).json({ error: 'Quantity must be between 1 and 100' });

  const product = db.prepare('SELECT * FROM products WHERE id=?').get(productId);
  if (!product || !product.in_stock) return res.status(404).json({ error: 'This product is not available' });

  const address = db.prepare("SELECT street FROM addresses WHERE user_id=? AND type='delivery'").get(req.user.id);
  if (!address?.street) return res.status(400).json({ error: 'Please add a delivery address in your profile first' });

  const existing = db.prepare(
    "SELECT id FROM subscriptions WHERE user_id=? AND product_id=? AND status IN ('active','paused')"
  ).get(req.user.id, productId);
  if (existing) return res.status(409).json({ error: 'Already subscribed to this product' });

  const id = `SUB-${Date.now()}-${req.user.id}`;

  db.prepare(
    'INSERT INTO subscriptions (id, user_id, product_id, quantity, frequency, status, start_date) VALUES (?,?,?,?,?,?,?)'
  ).run(id, req.user.id, productId, quantity, frequency, 'active', startDate);

  notify(req.user.id, 'Subscription Confirmed', `Your ${PLANS[frequency]} ${product.name} delivery starts ${startDate === tomorrow ? 'tomorrow' : `on ${startDate.split('-').reverse().join('/')}`}!`, '/schedule');

  const sub = db.prepare(
    'SELECT s.*,p.name,p.image FROM subscriptions s JOIN products p ON s.product_id=p.id WHERE s.id=?'
  ).get(id);

  res.status(201).json({
    id: sub.id, productId: sub.product_id, productName: sub.name, image: sub.image,
    quantity: sub.quantity, status: 'Pending',
    frequency: sub.frequency, startDate: sub.start_date,
  });
});

router.post('/:id/pause', requireAuth, (req, res) => {
  const sub = db.prepare('SELECT s.*,p.name FROM subscriptions s JOIN products p ON s.product_id=p.id WHERE s.id=? AND s.user_id=?').get(req.params.id, req.user.id);
  if (!sub) return res.status(404).json({ error: 'Subscription not found' });
  if (sub.status === 'cancelled') return res.status(409).json({ error: 'This subscription has been cancelled' });
  setSubscriptionStatus(sub.id, 'paused');
  notify(req.user.id, 'Delivery Paused', `Your ${sub.name} delivery has been paused. Resume anytime from your schedule.`, '/schedule');
  res.json({ success: true });
});

router.post('/:id/resume', requireAuth, (req, res) => {
  const sub = db.prepare('SELECT s.*,p.name FROM subscriptions s JOIN products p ON s.product_id=p.id WHERE s.id=? AND s.user_id=?').get(req.params.id, req.user.id);
  if (!sub) return res.status(404).json({ error: 'Subscription not found' });
  if (sub.status === 'cancelled') return res.status(409).json({ error: 'This subscription has been cancelled' });
  setSubscriptionStatus(sub.id, 'active');
  notify(req.user.id, 'Delivery Resumed', `Your ${sub.name} delivery is active again. See you tomorrow morning!`, '/schedule');
  res.json({ success: true });
});

export default router;
