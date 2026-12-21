import db from '../db.js';
import { notify } from './notify.js';
import { indiaDate } from './dates.js';

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate(); // month is 1-based
}

export function previousMonthPeriod() {
  const [year, month] = indiaDate().split('-').map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}

// Subscriptions that ran during a period. Cancelled ones count up to the day they were stopped.
const BILLABLE = `(s.status IN ('active','paused')
    OR (s.status='cancelled' AND EXISTS (SELECT 1 FROM subscription_pauses sp WHERE sp.subscription_id=s.id)))`;

// Days to charge for: every day since the start date, except days marked paused or while
// the subscription was stopped. A day marked delivered is always charged.
function billableDays(sub, period, totalDays) {
  const marked = new Map(
    db.prepare('SELECT date, LOWER(status) AS status FROM deliveries WHERE subscription_id=? AND date LIKE ?')
      .all(sub.id, `${period}-%`).map(d => [d.date, d.status])
  );
  const pauses = db.prepare('SELECT from_date, to_date FROM subscription_pauses WHERE subscription_id=?').all(sub.id);

  let days = 0;
  for (let d = 1; d <= totalDays; d++) {
    const date = `${period}-${String(d).padStart(2, '0')}`;
    if (sub.start_date && date < sub.start_date) continue;
    const status  = marked.get(date);
    const stopped = status === 'paused' || pauses.some(p => p.from_date <= date && (!p.to_date || date <= p.to_date));
    if (status === 'delivered' || !stopped) days++;
  }
  return days;
}

export function generateBillsForPeriod(period, logger) {
  const [year, month] = period.split('-').map(Number);
  const totalDays = daysInMonth(year, month);
  const lastDay   = `${period}-${String(totalDays).padStart(2, '0')}`;
  const label     = new Date(year, month - 1, 1)
    .toLocaleString('en-IN', { month: 'long', year: 'numeric' });

  // GST from app_settings (defaults to 0 if not configured)
  const settingRows = db.prepare('SELECT key, value FROM app_settings').all();
  const settings    = Object.fromEntries(settingRows.map(r => [r.key, r.value]));
  const cgst = parseFloat(settings.gst_cgst || '0');
  const sgst = parseFloat(settings.gst_sgst || '0');

  const results = { period, label, created: 0, skipped: 0, errors: [] };

  const users = db.prepare(`
    SELECT DISTINCT u.id, u.first_name, u.last_name
    FROM users u
    JOIN subscriptions s ON s.user_id = u.id
    WHERE u.is_admin = 0
      AND ${BILLABLE}
      AND (s.start_date IS NULL OR s.start_date <= ?)
  `).all(lastDay);

  for (const user of users) {
    // Skip if bill already exists for this user + period
    if (db.prepare('SELECT id FROM bills WHERE user_id=? AND period=?').get(user.id, period)) {
      results.skipped++;
      continue;
    }

    // Get all subscriptions for this user active in the period
    const subs = db.prepare(`
      SELECT s.id, s.quantity, s.start_date,
             p.name AS product_name, p.price, p.unit
      FROM subscriptions s
      JOIN products p ON p.id = s.product_id
      WHERE s.user_id = ?
        AND ${BILLABLE}
        AND (s.start_date IS NULL OR s.start_date <= ?)
    `).all(user.id, lastDay);

    const lineItems = [];
    let subtotal = 0;

    for (const sub of subs) {
      const activeDays = billableDays(sub, period, totalDays);
      if (activeDays <= 0) continue;

      const lineAmount = Math.round(activeDays * sub.quantity * sub.price);
      subtotal += lineAmount;

      lineItems.push({
        description: `${sub.product_name} (${activeDays} days × ${sub.quantity} ${sub.unit} × ₹${sub.price})`,
        qty:    activeDays,
        rate:   Math.round(sub.quantity * sub.price * 100) / 100,
        amount: lineAmount,
      });
    }

    if (lineItems.length === 0) { results.skipped++; continue; }

    let totalAmount = subtotal;
    if (cgst > 0) {
      const a = Math.round(subtotal * cgst / 100);
      lineItems.push({ description: `CGST (${cgst}%)`, qty: 1, rate: a, amount: a });
      totalAmount += a;
    }
    if (sgst > 0) {
      const a = Math.round(subtotal * sgst / 100);
      lineItems.push({ description: `SGST (${sgst}%)`, qty: 1, rate: a, amount: a });
      totalAmount += a;
    }

    const billId  = `BILL-${Date.now()}-${user.id}`;
    const dueDate = lastDay;

    try {
      db.transaction(() => {
        db.prepare(
          'INSERT INTO bills (id,user_id,period,amount,status,due_date) VALUES (?,?,?,?,?,?)'
        ).run(billId, user.id, period, totalAmount, 'unpaid', dueDate);

        const ins = db.prepare(
          'INSERT INTO bill_items (bill_id,description,qty,rate,amount) VALUES (?,?,?,?,?)'
        );
        for (const it of lineItems) ins.run(billId, it.description, it.qty, it.rate, it.amount);

        db.prepare(`
          INSERT OR IGNORE INTO statement_entries
            (id,user_id,date,type,description,amount,credit,month)
          VALUES (?,?,?,?,?,?,0,?)
        `).run(`stmt-${billId}`, user.id, dueDate, 'bill', `Bill for ${label}`, totalAmount, period);
      })();

      notify(
        user.id,
        'Bill Generated',
        `Your ${label} bill of ₹${totalAmount.toLocaleString('en-IN')} is ready. Due: ${dueDate}.`,
        '/bills'
      );
      results.created++;
    } catch (err) {
      logger?.error?.({ err }, `auto-billing failed for user ${user.id}`);
      results.errors.push({ userId: user.id, error: err.message });
    }
  }

  logger?.info?.(results, 'auto-billing run complete');
  return results;
}

// Bills the previous month during the first three days of each month (India time).
// Checks hourly, so a restart or outage on the 1st doesn't skip a month; customers
// already billed for the period are skipped.
export function scheduleMonthlyBilling(logger) {
  function check() {
    if (Number(indiaDate().slice(8)) > 3) return;
    try {
      generateBillsForPeriod(previousMonthPeriod(), logger);
    } catch (err) {
      logger?.error?.({ err }, 'scheduled auto-billing error');
    }
  }
  check();
  setInterval(check, 60 * 60 * 1000);
  logger?.info?.('monthly billing scheduler started');
}
