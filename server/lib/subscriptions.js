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

// Delivery plans a customer can choose. Keep in sync with src/lib/plans.js
export const PLANS = {
  daily:     'daily',
  alternate: 'alternate-day',
  weekend:   'weekend',
};

// Delivery windows a customer can choose. Keep in sync with src/lib/plans.js
export const DELIVERY_TIMES = {
  '6-7': '6:00 – 7:00 AM',
  '7-8': '7:00 – 8:00 AM',
  '8-9': '8:00 – 9:00 AM',
};

const MAX_DAYS_AHEAD = 60; // keep in sync with src/lib/plans.js

/** Check the plan a customer chose and fill in the defaults. Throws a 400 error if it is not valid. */
export function readPlan({ frequency = 'daily', startDate = indiaDate(1), deliveryTime = '6-7' }) {
  const bad = (message) => Object.assign(new Error(message), { status: 400 });
  if (typeof frequency !== 'string' || !Object.hasOwn(PLANS, frequency))
    throw bad('Choose a daily, alternate-day or weekend plan');
  if (typeof deliveryTime !== 'string' || !Object.hasOwn(DELIVERY_TIMES, deliveryTime))
    throw bad('Choose a delivery time');
  if (typeof startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || isNaN(new Date(startDate))
      || startDate < indiaDate(1) || startDate > indiaDate(MAX_DAYS_AHEAD))
    throw bad(`Choose a start day from tomorrow up to ${MAX_DAYS_AHEAD} days ahead`);
  return { frequency, startDate, deliveryTime };
}

/** The confirmation a customer gets, with the date and time of the first delivery. */
export function startMessage(productName, { frequency, startDate, deliveryTime }) {
  let first = startDate;
  while (!isDue({ frequency, start_date: startDate }, first))
    first = new Date(utc(first) + 86400000).toISOString().slice(0, 10);
  const day = first === indiaDate(1) ? 'tomorrow' : `on ${first.split('-').reverse().join('/')}`;
  return `Your ${PLANS[frequency]} ${productName} delivery starts ${day}, ${DELIVERY_TIMES[deliveryTime]}.`;
}

const utc = (date) => Date.parse(`${date}T00:00:00Z`);

// Whether the plan has a delivery on this day. Alternate days are counted from the start day.
function isDue(sub, date) {
  if (sub.frequency === 'weekend') return [0, 6].includes(new Date(utc(date)).getUTCDay());
  if (sub.frequency === 'alternate')
    return Math.round((utc(date) - utc(sub.start_date || '2026-01-01')) / 86400000) % 2 === 0;
  return true;
}

export function daysInMonth(period) {
  const [year, month] = period.split('-').map(Number);
  return new Date(year, month, 0).getDate(); // month is 1-based
}

/**
 * Every delivery day of a month (YYYY-MM) since the subscription started, as { date, status, billable }.
 * status is 'delivered', 'paused' or 'active'. Days marked paused, or while the subscription was
 * stopped, are not billable; a day marked delivered always is. Used for both bills and the
 * customer's schedule, so the two agree. sub needs id, start_date and frequency.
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
    if (!isDue(sub, date) && mark !== 'delivered') continue; // not a day of this plan
    const stopped = mark === 'paused' || pauses.some(p => p.from_date <= date && (!p.to_date || date <= p.to_date));
    const status  = mark === 'delivered' ? 'delivered' : stopped ? 'paused' : 'active';
    days.push({ date, status, billable: status !== 'paused' });
  }
  return days;
}
