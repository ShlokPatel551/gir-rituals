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

// Subscriptions (alias s) that ran during a period. Cancelled ones count up to the day they were stopped.
export const BILLABLE = `(s.status IN ('active','paused')
    OR (s.status='cancelled' AND EXISTS (SELECT 1 FROM subscription_pauses sp WHERE sp.subscription_id=s.id)))`;

export function daysInMonth(period) {
  const [year, month] = period.split('-').map(Number);
  return new Date(year, month, 0).getDate(); // month is 1-based
}

/**
 * Every day of a month (YYYY-MM) since the subscription started, as { date, status, billable }.
 * status is 'delivered', 'paused' or 'active'. Days marked paused, or while the subscription was
 * stopped, are not billable; a day marked delivered always is. Used for both bills and the
 * customer's schedule, so the two agree.
 */
export function subscriptionDays(sub, period) {
  const marked = new Map(
    db.prepare('SELECT date, LOWER(status) AS status FROM deliveries WHERE subscription_id=? AND date LIKE ?')
      .all(sub.id, `${period}-%`).map(d => [d.date, d.status])
  );
  const pauses = db.prepare('SELECT from_date, to_date FROM subscription_pauses WHERE subscription_id=?').all(sub.id);

  const days = [];
  for (let d = 1; d <= daysInMonth(period); d++) {
    const date = `${period}-${String(d).padStart(2, '0')}`;
    if (sub.start_date && date < sub.start_date) continue;
    const mark    = marked.get(date);
    const stopped = mark === 'paused' || pauses.some(p => p.from_date <= date && (!p.to_date || date <= p.to_date));
    const status  = mark === 'delivered' ? 'delivered' : stopped ? 'paused' : 'active';
    days.push({ date, status, billable: status !== 'paused' });
  }
  return days;
}
