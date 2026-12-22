import db from '../db.js';

/** Compares the last 10 digits, so +91, spaces and dashes don't matter. */
export function findCustomerByPhone(phone) {
  const digits = String(phone).replace(/\D/g, '').slice(-10);
  if (digits.length < 10) return undefined;
  return db.prepare(
    "SELECT * FROM users WHERE substr(REPLACE(REPLACE(phone,' ',''),'-',''),-10)=? AND is_admin=0"
  ).get(digits);
}

export function findOrCreateConv(clientId, channel) {
  let conv = db.prepare(
    'SELECT * FROM comms_conversations WHERE client_id=? AND channel=?'
  ).get(clientId, channel);
  if (!conv) {
    const r = db.prepare(
      'INSERT INTO comms_conversations (client_id, channel, unread_count, status) VALUES (?,?,?,?)'
    ).run(clientId, channel, 0, 'open');
    conv = db.prepare('SELECT * FROM comms_conversations WHERE id=?').get(r.lastInsertRowid);
  }
  return conv;
}

export function storeInbound(convId, body) {
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO comms_messages (conversation_id, direction, body, status, sent_at) VALUES (?,?,?,?,?)'
  ).run(convId, 'in', body, 'delivered', now);
  db.prepare(
    'UPDATE comms_conversations SET last_message=?, last_at=?, unread_count=unread_count+1 WHERE id=?'
  ).run(body.slice(0, 120), now, convId);
}
