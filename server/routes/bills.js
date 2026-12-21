import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const bills = db.prepare('SELECT * FROM bills WHERE user_id=? ORDER BY rowid DESC').all(req.user.id);
  res.json(bills.map(b => ({
    id: b.id, period: b.period, amount: b.amount, status: b.status,
    dueDate: b.due_date, paidDate: b.paid_date, method: b.payment_method,
    lineItems: db.prepare('SELECT * FROM bill_items WHERE bill_id=?').all(b.id),
  })));
});

// Bills are paid through /api/payments, which verifies the payment first.

export default router;
