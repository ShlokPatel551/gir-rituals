-- One row per attempt to pay a bill. The bill is only marked paid when the payment is verified.
CREATE TABLE IF NOT EXISTS bill_payments (
  id                  TEXT PRIMARY KEY,
  bill_id             TEXT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  user_id             INTEGER NOT NULL REFERENCES users(id),
  wallet_applied      REAL NOT NULL DEFAULT 0,
  amount_due          REAL NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending',
  razorpay_order_id   TEXT UNIQUE,
  razorpay_payment_id TEXT,
  created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at        DATETIME
);
CREATE INDEX IF NOT EXISTS idx_bill_payments_bill ON bill_payments(bill_id);

-- Days a subscription was paused or cancelled, so they are not billed. to_date NULL = still stopped.
CREATE TABLE IF NOT EXISTS subscription_pauses (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  from_date       DATE NOT NULL,
  to_date         DATE
);
CREATE INDEX IF NOT EXISTS idx_sub_pauses_sub ON subscription_pauses(subscription_id);
INSERT INTO subscription_pauses (subscription_id, from_date)
  SELECT id, date('now') FROM subscriptions WHERE status = 'paused';

-- Admin roles are now required to be explicit; existing admins without one were treated as owners.
UPDATE users SET admin_role = 'owner' WHERE is_admin = 1 AND admin_role IS NULL;
