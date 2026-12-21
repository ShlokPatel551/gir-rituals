-- One row per checkout attempt. Orders/subscriptions are only created when it completes.
CREATE TABLE IF NOT EXISTS checkouts (
  id                  TEXT PRIMARY KEY,
  user_id             INTEGER NOT NULL REFERENCES users(id),
  items               TEXT NOT NULL,
  total               REAL NOT NULL,
  wallet_applied      REAL NOT NULL DEFAULT 0,
  amount_due          REAL NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending',
  razorpay_order_id   TEXT UNIQUE,
  razorpay_payment_id TEXT,
  created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at        DATETIME
);
CREATE INDEX IF NOT EXISTS idx_checkouts_user ON checkouts(user_id);
