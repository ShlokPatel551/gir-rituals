import db from '../db.js';
import { notify } from './notify.js';

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate(); // month is 1-based
}

export function previousMonthPeriod() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 7);
}

export function generateBillsForPeriod(period, logger) {
  const [year, month] = period.split('-').map(Number);
  const totalDays = daysInMonth(year, month);
  const firstDay  = `${period}-01`;
  const lastDay   = `${period}-${String(totalDays).padStart(2, '0')}`;
  const label     = new Date(year, month - 1, 1)
    .toLocaleString('en-IN', { month: 'long', year: 'numeric' });

  // GST from app_settings (defaults to 0 if not configured)
  const settingRows = db.prepare('SELECT key, value FROM app_settings').all();
  const settings    = Object.fromEntries(settingRows.map(r => [r.key, r.value]));
  const cgst = parseFloat(settings.gst_cgst || '0');
  const sgst = parseFloat(settings.gst_sgst || '0');

  const results = { period, label, created: 0, skipped: 0, errors: [] };

  // All customers with subscriptions that started on or before the last day of the period
  const users = db.prepare(`
    SELECT DISTINCT u.id, u.first_name, u.last_name
    FROM users u
    JOIN subscriptions s ON s.user_id = u.id
    WHERE u.is_admin = 0
      AND s.status IN ('active', 'paused')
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
        AND s.status IN ('active', 'paused')
        AND (s.start_date IS NULL OR s.start_date <= ?)
    `).all(user.id, lastDay);

    const lineItems = [];
    let subtotal = 0;

    for (const sub of subs) {
      // Count days the subscription was explicitly paused in this period
      const { c: pausedDays } = db.prepare(`
        SELECT COUNT(*) AS c FROM deliveries
        WHERE subscription_id=? AND date>=? AND date<=?
          AND LOWER(status)='paused'
      `).get(sub.id, firstDay, lastDay);

      // If subscription started mid-month, don't charge days before start
      let preStartDays = 0;
      if (sub.start_date && sub.start_date > firstDay) {
        preStartDays = new Date(sub.start_date).getDate() - 1;
      }

      const activeDays = totalDays - pausedDays - preStartDays;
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

// Schedules auto-billing to run on the 1st of every month at 00:05
export function scheduleMonthlyBilling(logger) {
  function msUntilNext1st() {
    const now  = new Date();
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 5, 0);
    return Math.max(next.getTime() - now.getTime(), 60_000);
  }

  function tick() {
    const now = new Date();
    if (now.getDate() === 1) {
      const prev   = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const period = prev.toISOString().slice(0, 7);
      logger?.info?.({ period }, 'running scheduled auto-billing');
      try {
        const result = generateBillsForPeriod(period, logger);
        logger?.info?.(result, 'scheduled auto-billing done');
      } catch (err) {
        logger?.error?.({ err }, 'scheduled auto-billing error');
      }
    }
    setTimeout(tick, msUntilNext1st());
  }

  setTimeout(tick, msUntilNext1st());
  logger?.info?.('monthly billing scheduler started');
}
