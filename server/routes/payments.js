import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import db from '../db.js';
import { createRazorpayOrder, canSkipPayment, verifyPaymentSignature } from '../lib/razorpay.js';
import { createBillPayment, completeBillPayment } from '../lib/billPayments.js';

const router = Router();

// POST /api/payments/create-order
// Starts paying a bill. The amount always comes from the stored bill, never from the client.
router.post('/create-order', requireAuth, async (req, res, next) => {
  try {
    const { billId, useWallet } = req.body;
    if (typeof billId !== 'string') return res.status(400).json({ error: 'billId is required' });
    const bill = db.prepare('SELECT * FROM bills WHERE id=? AND user_id=?').get(billId, req.user.id);
    if (!bill)                  return res.status(404).json({ error: 'Bill not found' });
    if (bill.status === 'paid') return res.status(409).json({ error: 'This bill is already paid' });

    const balance = db.prepare('SELECT wallet_balance FROM users WHERE id=?').get(req.user.id)?.wallet_balance ?? 0;
    const walletApplied = useWallet === true ? Math.min(Math.max(balance, 0), bill.amount) : 0;
    const amountDue     = Math.round((bill.amount - walletApplied) * 100) / 100;

    if (amountDue === 0 || canSkipPayment()) {
      const id = createBillPayment(bill, { walletApplied, amountDue });
      completeBillPayment(id);
      return res.status(201).json({ paymentRef: id, completed: true, amountDue });
    }

    const order = await createRazorpayOrder(amountDue, req.user.id);
    const id = createBillPayment(bill, { walletApplied, amountDue, razorpayOrderId: order.id });
    res.status(201).json({
      paymentRef: id, completed: false, amountDue,
      orderId: order.id, amount: order.amount, currency: order.currency, keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/payments/verify — verify a Razorpay payment and settle the bill it was created for
router.post('/verify', requireAuth, (req, res) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
  if (typeof orderId !== 'string' || typeof paymentId !== 'string' || typeof signature !== 'string')
    return res.status(400).json({ error: 'Missing payment fields' });

  const bp = db.prepare('SELECT * FROM bill_payments WHERE razorpay_order_id=? AND user_id=?').get(orderId, req.user.id);
  if (!bp) return res.status(404).json({ error: 'Payment not found' });
  if (!verifyPaymentSignature(orderId, paymentId, signature))
    return res.status(400).json({ error: 'Payment verification failed' });

  const credited = completeBillPayment(bp.id, paymentId) === 'credited';
  res.json({ success: !credited, credited, amount: bp.amount_due });
});

export default router;
