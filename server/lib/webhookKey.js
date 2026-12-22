import { createHmac, timingSafeEqual } from 'crypto';
import { JWT_SECRET } from './secret.js';

/** Part of the inbound message URLs shown to the owner in Settings, so strangers can't post fake messages. */
export const webhookKey = () =>
  createHmac('sha256', JWT_SECRET).update('inbound-webhooks').digest('hex').slice(0, 32);

export function requireWebhookKey(req, res, next) {
  const given = Buffer.from(String(req.query.key ?? ''));
  const key   = Buffer.from(webhookKey());
  if (given.length !== key.length || !timingSafeEqual(given, key))
    return res.status(403).json({ error: 'Invalid webhook key' });
  next();
}
