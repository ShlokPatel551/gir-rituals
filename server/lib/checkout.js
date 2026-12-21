import { randomBytes } from 'crypto';
import db from '../db.js';
import { notify } from './notify.js';
import { indiaDate } from './dates.js';

const GST_RATE = 0.05; // keep in sync with src/lib/cartTotals.js
const MAX_QTY  = 100;

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

const newId = (prefix) => `${prefix}-${Date.now()}-${randomBytes(3).toString('hex')}`;

function activeSubscription(userId, productId) {
  return db.prepare(
    "SELECT id FROM subscriptions WHERE user_id=? AND product_id=? AND status IN ('active','paused')"
  ).get(userId, productId);
}

/**
 * Validate the cart and price it from the database (client prices are never trusted).
 * One-time items ("today") are paid now; "ritual" items become subscriptions, billed monthly.
 */
export function priceCart(userId, rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) throw fail(400, 'Your cart is empty');

  const address = db.prepare("SELECT street FROM addresses WHERE user_id=? AND type='delivery'").get(userId);
  if (!address?.street) throw fail(400, 'Please add a delivery address before checking out');

  const seen  = new Set();
  const items = rawItems.map((raw) => {
    const { productId, quantity, deliveryType = 'today' } = raw ?? {};
    if (typeof productId !== 'string' || seen.has(productId)) throw fail(400, 'Invalid cart item');
    seen.add(productId);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY)
      throw fail(400, `Quantity must be between 1 and ${MAX_QTY}`);
    if (!['today', 'ritual'].includes(deliveryType)) throw fail(400, 'Invalid delivery type');

    const p = db.prepare('SELECT * FROM products WHERE id=?').get(productId);
    if (!p || !p.in_stock) throw fail(409, `${p?.name ?? 'An item in your cart'} is no longer available`);
    if (deliveryType === 'ritual' && activeSubscription(userId, productId))
      throw fail(409, `You already have a daily ritual for ${p.name}. Choose "Just for Today" or remove it from your cart.`);

    return { productId, name: p.name, quantity, deliveryType, lineTotal: p.price * quantity };
  });

  // GST is rounded once on the whole order; the last line absorbs the rounding difference.
  const once     = items.filter(i => i.deliveryType === 'today');
  const subtotal = once.reduce((s, i) => s + i.lineTotal, 0);
  const total    = subtotal + Math.round(subtotal * GST_RATE);
  let remaining  = total;
  once.forEach((item, idx) => {
    item.total = idx === once.length - 1
      ? Math.round(remaining * 100) / 100
      : Math.round(item.lineTotal * (1 + GST_RATE) * 100) / 100;
    remaining -= item.total;
  });

  return { items, total };
}

export function createCheckout(userId, { items, total }, { walletApplied, amountDue, razorpayOrderId = null }) {
  const id = newId('CHK');
  db.prepare(
    'INSERT INTO checkouts (id,user_id,items,total,wallet_applied,amount_due,razorpay_order_id) VALUES (?,?,?,?,?,?,?)'
  ).run(id, userId, JSON.stringify(items), total, walletApplied, amountDue, razorpayOrderId);
  return id;
}

/**
 * Create the orders and subscriptions for a paid checkout. Safe to call twice.
 * If the wallet credit it relied on has since been spent, the money received is
 * added to the wallet instead. Returns 'completed' or 'credited'.
 */
export function completeCheckout(checkoutId, paymentId = null) {
  const co = db.prepare('SELECT * FROM checkouts WHERE id=?').get(checkoutId);
  if (!co) throw fail(404, 'Checkout not found');
  if (co.status !== 'pending') return co.status;

  const { wallet_balance: balance } = db.prepare('SELECT wallet_balance FROM users WHERE id=?').get(co.user_id);
  if (balance < co.wallet_applied) {
    db.transaction(() => {
      db.prepare('UPDATE users SET wallet_balance=wallet_balance+? WHERE id=?').run(co.amount_due, co.user_id);
      db.prepare(
        "UPDATE checkouts SET status='credited', razorpay_payment_id=?, completed_at=CURRENT_TIMESTAMP WHERE id=?"
      ).run(paymentId, co.id);
    })();
    notify(co.user_id, 'Payment Added to Wallet', `Your wallet balance changed before your order was confirmed, so your payment of ₹${co.amount_due} was added to your wallet. Please place the order again.`, '/cart');
    return 'credited';
  }

  const items = JSON.parse(co.items);
  const today = indiaDate();
  const start = indiaDate(1);

  db.transaction(() => {
    for (const item of items) {
      if (item.deliveryType === 'ritual') {
        // May have been created in another tab while this payment was in progress
        if (activeSubscription(co.user_id, item.productId)) continue;
        db.prepare(
          'INSERT INTO subscriptions (id,user_id,product_id,quantity,frequency,status,start_date) VALUES (?,?,?,?,?,?,?)'
        ).run(newId('SUB'), co.user_id, item.productId, item.quantity, 'daily', 'active', start);
      } else {
        db.prepare(
          'INSERT INTO orders (id,user_id,product_name,qty,start_date,status,total) VALUES (?,?,?,?,?,?,?)'
        ).run(newId('ORD'), co.user_id, item.name, item.quantity, today, 'active', item.total);
      }
    }
    if (co.wallet_applied > 0)
      db.prepare('UPDATE users SET wallet_balance=wallet_balance-? WHERE id=?').run(co.wallet_applied, co.user_id);
    db.prepare(
      "UPDATE checkouts SET status='completed', razorpay_payment_id=?, completed_at=CURRENT_TIMESTAMP WHERE id=?"
    ).run(paymentId, co.id);
  })();

  if (items.some(i => i.deliveryType === 'today'))
    notify(co.user_id, 'Order Placed', 'Your order has been placed successfully!', '/orders');
  for (const i of items.filter(x => x.deliveryType === 'ritual'))
    notify(co.user_id, 'Subscription Confirmed', `Your daily ${i.name} delivery starts tomorrow!`, '/schedule');
  return 'completed';
}
