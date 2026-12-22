import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { indiaDate } from '../lib/dates.js';
import { BILLABLE, subscriptionDays } from '../lib/subscriptions.js';

const router = Router();

// GET /api/schedule?month=YYYY-MM — the customer's subscriptions and what is due each day
router.get('/', requireAuth, (req, res) => {
  const today = indiaDate();
  const month = req.query.month ?? today.slice(0, 7);
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    return res.status(400).json({ error: 'month must be YYYY-MM' });

  const subs = db.prepare(`
    SELECT s.*, p.name, p.price, p.unit FROM subscriptions s
    JOIN products p ON p.id = s.product_id
    WHERE s.user_id=? AND ${BILLABLE} ORDER BY s.id
  `).all(req.user.id);

  const entries = [];
  for (const s of subs) {
    for (const day of subscriptionDays(s, month)) {
      if (s.status === 'cancelled' && day.status === 'paused') continue; // no longer a customer of this item
      const status = day.status !== 'active' ? day.status : day.date < today ? 'unconfirmed' : 'scheduled';
      entries.push({
        date: day.date, subscriptionId: s.id, productId: s.product_id, productName: s.name,
        unit: s.unit, qty: s.quantity, rate: s.price, status, billable: day.billable,
        frequency: s.frequency, deliveryTime: s.delivery_time,
      });
    }
  }

  res.json({
    month, today, entries,
    subscriptions: subs.filter(s => s.status !== 'cancelled').map(s => ({
      id: s.id, productId: s.product_id, productName: s.name, unit: s.unit, quantity: s.quantity, status: s.status,
      frequency: s.frequency, deliveryTime: s.delivery_time,
    })),
  });
});

export default router;
