import db from '../db.js';
import { indiaDate } from './dates.js';

/**
 * Change a subscription's status and record the days it is stopped, for billing.
 * Stopping takes effect today; resuming restarts deliveries tomorrow,
 * unless it was stopped today, in which case the stop is simply undone.
 */
export function setSubscriptionStatus(id, status) {
  const today = indiaDate();
  db.transaction(() => {
    const open = db.prepare(
      'SELECT * FROM subscription_pauses WHERE subscription_id=? AND to_date IS NULL'
    ).get(id);
    if (status === 'active') {
      if (open?.from_date === today) db.prepare('DELETE FROM subscription_pauses WHERE id=?').run(open.id);
      else if (open) db.prepare('UPDATE subscription_pauses SET to_date=? WHERE id=?').run(today, open.id);
    } else if (!open) {
      db.prepare('INSERT INTO subscription_pauses (subscription_id, from_date) VALUES (?,?)').run(id, today);
    }
    db.prepare('UPDATE subscriptions SET status=? WHERE id=?').run(status, id);
  })();
}
