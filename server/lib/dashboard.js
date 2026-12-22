import db from '../db.js';
import { indiaDate } from './dates.js';
import { subscriptionDays } from './subscriptions.js';

// Stored times are UTC; this turns one into India time
const IST = (column) => `datetime(${column},'+330 minutes')`;

// Money received: paid bills and completed one-time checkouts, by India date
const INCOME = `
  SELECT date(paid_date) AS day, amount FROM bills WHERE status='paid'
  UNION ALL
  SELECT date(${IST('completed_at')}) AS day, total AS amount FROM checkouts WHERE status='completed'`;

const count  = (sql, ...args) => db.prepare(`SELECT COUNT(*) AS c FROM ${sql}`).get(...args).c;
const income = (from, to) => db.prepare(
  `SELECT COALESCE(SUM(amount),0) AS r FROM (${INCOME}) WHERE day BETWEEN ? AND ?`
).get(from, to).r;

function deliveryCounts(from, to) {
  const totals = { delivered: 0, pending: 0, paused: 0 };
  for (const sub of db.prepare("SELECT id, start_date, frequency FROM subscriptions WHERE status IN ('active','paused')").all())
    for (const day of subscriptionDays(sub, to.slice(0, 7)))
      if (day.date >= from && day.date <= to) totals[day.status === 'active' ? 'pending' : day.status]++;
  return totals;
}

function recentActivity() {
  return db.prepare(`
    SELECT 'payment' AS type, b.paid_date AS at, u.first_name||' '||u.last_name AS name,
           b.period||' bill' AS detail, b.amount AS amount
      FROM bills b JOIN users u ON u.id=b.user_id WHERE b.status='paid' AND b.paid_date IS NOT NULL
    UNION ALL
    SELECT CASE WHEN o.status='cancelled' THEN 'cancelled' ELSE 'order' END, ${IST('o.created_at')},
           u.first_name||' '||u.last_name, o.product_name, o.total
      FROM orders o JOIN users u ON u.id=o.user_id
    UNION ALL
    SELECT 'customer', ${IST('created_at')}, first_name||' '||last_name, client_id, NULL FROM users WHERE is_admin=0
    ORDER BY at DESC LIMIT 6
  `).all();
}

/** Everything the admin dashboard and the notification bell show. */
export function dashboardFigures() {
  const today = indiaDate();
  const month = `${today.slice(0, 7)}-01`;
  const overdue = db.prepare(
    "SELECT COUNT(*) AS count, COALESCE(SUM(amount),0) AS amount FROM bills WHERE status='unpaid' AND due_date < ?"
  ).get(today);
  const unpaid = db.prepare(
    "SELECT COUNT(*) AS count, COALESCE(SUM(amount),0) AS amount FROM bills WHERE status='unpaid'"
  ).get();

  return {
    today,
    totalCustomers:      count('users WHERE is_admin=0'),
    newCustomersToday:   count(`users WHERE is_admin=0 AND date(${IST('created_at')})=?`, today),
    newCustomersMonth:   count(`users WHERE is_admin=0 AND date(${IST('created_at')})>=?`, month),
    activeSubscriptions: count("subscriptions WHERE status='active'"),
    pausedSubscriptions: count("subscriptions WHERE status='paused'"),
    totalOrders:         count('orders'),
    ordersToDeliver:     count("orders WHERE status NOT IN ('delivered','completed','cancelled')"),
    unreadMessages:      db.prepare('SELECT COALESCE(SUM(unread_count),0) AS c FROM comms_conversations').get().c,
    deliveriesToday:     deliveryCounts(today, today),
    deliveriesMonth:     deliveryCounts(month, today),
    revenueToday:        income(today, today),
    revenueMonth:        income(month, today),
    totalRevenue:        income('0000-01-01', today),
    last7Days:           Array.from({ length: 7 }, (_, i) => {
      const day = indiaDate(i - 6);
      return { date: day, amount: income(day, day) };
    }),
    pendingBills: unpaid.count,
    unpaid, overdue,
    activity: recentActivity(),
  };
}
