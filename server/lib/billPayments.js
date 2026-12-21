import { randomBytes } from 'crypto';
import db from '../db.js';
import { notify } from './notify.js';
import { indiaDate } from './dates.js';
import { completeCheckout } from './checkout.js';

export function createBillPayment(bill, { walletApplied, amountDue, razorpayOrderId = null }) {
  const id = `BP-${Date.now()}-${randomBytes(3).toString('hex')}`;
  db.prepare(
    'INSERT INTO bill_payments (id,bill_id,user_id,wallet_applied,amount_due,razorpay_order_id) VALUES (?,?,?,?,?,?)'
  ).run(id, bill.id, bill.user_id, walletApplied, amountDue, razorpayOrderId);
  return id;
}

/**
 * Mark the bill paid for a verified payment. Safe to call twice.
 * If the bill was already paid, or the wallet credit has since been spent,
 * the money received is added to the wallet instead. Returns the final status.
 */
export function completeBillPayment(id, paymentId = null) {
  const bp = db.prepare('SELECT * FROM bill_payments WHERE id=?').get(id);
  if (bp.status !== 'pending') return bp.status;

  const bill = db.prepare('SELECT * FROM bills WHERE id=?').get(bp.bill_id);
  const { wallet_balance: balance } = db.prepare('SELECT wallet_balance FROM users WHERE id=?').get(bp.user_id);
  const status = bill.status === 'paid' || balance < bp.wallet_applied ? 'credited' : 'completed';
  const method = paymentId ? 'Razorpay' : 'Wallet';

  db.transaction(() => {
    if (status === 'credited') {
      db.prepare('UPDATE users SET wallet_balance=wallet_balance+? WHERE id=?').run(bp.amount_due, bp.user_id);
    } else {
      db.prepare("UPDATE bills SET status='paid', paid_date=?, payment_method=? WHERE id=?")
        .run(indiaDate(), method, bill.id);
      db.prepare('UPDATE users SET wallet_balance=wallet_balance-? WHERE id=?').run(bp.wallet_applied, bp.user_id);
    }
    db.prepare('UPDATE bill_payments SET status=?, razorpay_payment_id=?, completed_at=CURRENT_TIMESTAMP WHERE id=?')
      .run(status, paymentId, bp.id);
  })();

  if (status === 'credited')
    notify(bp.user_id, 'Payment Added to Wallet', `Your payment of ₹${bp.amount_due} could not be applied to the bill and was added to your wallet.`, '/bills');
  else
    notify(bp.user_id, 'Bill Paid Successfully', `Your ${bill.period} bill of ₹${bill.amount} has been paid via ${method}.`, '/bills');
  return status;
}

/** Complete whatever a captured Razorpay order was for. Returns false if the order isn't ours. */
export function settleRazorpayOrder(orderId, paymentId) {
  const checkout = db.prepare('SELECT id FROM checkouts WHERE razorpay_order_id=?').get(orderId);
  if (checkout) { completeCheckout(checkout.id, paymentId); return true; }
  const bp = db.prepare('SELECT id FROM bill_payments WHERE razorpay_order_id=?').get(orderId);
  if (bp) { completeBillPayment(bp.id, paymentId); return true; }
  return false;
}
