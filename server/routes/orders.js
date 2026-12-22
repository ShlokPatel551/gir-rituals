import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';
import { priceCart, createCheckout, completeCheckout } from '../lib/checkout.js';
import { createRazorpayOrder, canSkipPayment, verifyPaymentSignature } from '../lib/razorpay.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC').all(req.user.id);
  res.json(rows.map(o => ({ id: o.id, productName: o.product_name, qty: o.qty, startDate: o.start_date, status: o.status, total: o.total })));
});

// POST /api/orders/checkout
// Prices the cart. If nothing is due the orders are created immediately,
// otherwise returns a Razorpay order to be paid and then confirmed below.
router.post('/checkout', requireAuth, async (req, res, next) => {
  try {
    const cart    = priceCart(req.user.id, req.body.items);
    const balance = db.prepare('SELECT wallet_balance FROM users WHERE id=?').get(req.user.id)?.wallet_balance ?? 0;
    const walletApplied = req.body.useWallet === true ? Math.min(Math.max(balance, 0), cart.total) : 0;
    const amountDue     = Math.round((cart.total - walletApplied) * 100) / 100;

    if (amountDue === 0 || canSkipPayment()) {
      const checkoutId = createCheckout(req.user.id, cart, { walletApplied, amountDue });
      completeCheckout(checkoutId);
      return res.status(201).json({ checkoutId, completed: true, amountDue });
    }

    const order = await createRazorpayOrder(amountDue, req.user.id);
    const checkoutId = createCheckout(req.user.id, cart, { walletApplied, amountDue, razorpayOrderId: order.id });
    res.status(201).json({
      checkoutId, completed: false, amountDue,
      orderId: order.id, amount: order.amount, currency: order.currency, keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// POST /api/orders/checkout/:id/confirm — verify the payment, then create the orders
router.post('/checkout/:id/confirm', requireAuth, (req, res) => {
  const { razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
  const co = db.prepare('SELECT * FROM checkouts WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!co) return res.status(404).json({ error: 'Checkout not found' });

  if (!co.razorpay_order_id || typeof paymentId !== 'string' || typeof signature !== 'string')
    return res.status(400).json({ error: 'Missing payment fields' });

  // Signed against the Razorpay order stored for this checkout, so another payment can't be reused.
  if (!verifyPaymentSignature(co.razorpay_order_id, paymentId, signature))
    return res.status(400).json({ error: 'Payment verification failed' });

  const credited = completeCheckout(co.id, paymentId) === 'credited';
  res.json({ success: !credited, credited, amount: co.amount_due });
});

router.put('/:id/cancel', requireAuth, (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!o) return res.status(404).json({ error: 'Not found' });
  if (['delivered', 'completed', 'cancelled'].includes(o.status))
    return res.status(409).json({ error: `This order is already ${o.status}` });
  db.prepare('UPDATE orders SET status=? WHERE id=?').run('cancelled', req.params.id);
  notify(req.user.id, 'Order Cancelled', `Your order for "${o.product_name}" has been cancelled. Refund will be processed within 3–5 business days.`, '/orders');
  res.json({ success: true });
});

export default router;
