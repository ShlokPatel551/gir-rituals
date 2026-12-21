import Razorpay from 'razorpay';
import { createHmac, timingSafeEqual } from 'crypto';

export const razorpayConfigured = () =>
  !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

/** Outside production, payments complete without charging when Razorpay has no keys. */
export const canSkipPayment = () => !razorpayConfigured() && process.env.NODE_ENV !== 'production';

export async function createRazorpayOrder(amount, userId) {
  if (!razorpayConfigured())
    throw Object.assign(new Error('Online payment is not available right now'), { status: 503 });
  const client = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  try {
    return await client.orders.create({
      amount: Math.round(amount * 100), // paise
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`,
      notes: { userId: String(userId) },
    });
  } catch (err) {
    console.error('Razorpay order failed:', err?.error?.description || err?.message || err);
    throw Object.assign(new Error('Could not start the payment. Please try again.'), { status: 502 });
  }
}

function matches(secret, data, signature) {
  if (!secret || typeof signature !== 'string') return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(data).digest('hex'));
  const actual   = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const verifyPaymentSignature = (orderId, paymentId, signature) =>
  matches(process.env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`, signature);

export const verifyWebhookSignature = (rawBody, signature) =>
  matches(process.env.RAZORPAY_WEBHOOK_SECRET, rawBody, signature);
