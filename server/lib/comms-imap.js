import { ImapFlow } from 'imapflow';
import db from '../db.js';
import { findOrCreateConv, storeInbound } from './commsInbox.js';

let _polling = false;
const _stored = new Set(); // emails already saved, in case marking them as seen fails

function extractText(text) {
  return (text || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

/** The message's text part, or its HTML part when there is no plain text. */
function textPart(node, type = 'text/plain') {
  if (!node) return null;
  if (node.type === type && node.disposition !== 'attachment') return node.part || '1';
  for (const child of node.childNodes || []) {
    const found = textPart(child, type);
    if (found) return found;
  }
  return null;
}

async function readBody(client, uid, structure) {
  const part = textPart(structure) || textPart(structure, 'text/html');
  if (!part) return '';
  const { content } = await client.download(uid, part, { uid: true, maxBytes: 200_000 });
  if (!content) return '';
  const chunks = [];
  for await (const c of content) chunks.push(c);
  return extractText(Buffer.concat(chunks).toString('utf8')).slice(0, 2000);
}

async function pollInbox(log) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return;

  const client = new ImapFlow({
    host:   process.env.IMAP_HOST || 'imap.gmail.com',
    port:   parseInt(process.env.IMAP_PORT || '993'),
    secure: true,
    auth:   { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    logger: false,
  });

  // A dropped connection is reported as an event, which would stop the server if nobody listened
  client.on('error', err => log?.warn({ err: err.message }, 'IMAP connection error'));

  try {
    await client.connect();
    await readInbox(client, log);
    await client.logout();
  } catch (err) {
    if (log) log.warn({ err: err.message }, 'IMAP poll error');
    try { await client.logout(); } catch {}
  }
}

export async function readInbox(client, log) {
  await client.mailboxOpen('INBOX');

  // Fetch emails from last 24h that we haven't processed
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const messages = await client.search({ since, seen: false }, { uid: true }) || [];

  for (const uid of messages) {
    if (_stored.has(uid)) continue;
    const msg = await client.fetchOne(uid, { envelope: true, bodyStructure: true }, { uid: true });
    if (!msg) continue;

    const fromEmail = msg.envelope?.from?.[0]?.address?.toLowerCase();
    if (!fromEmail) continue;

    // Skip our own emails
    if (fromEmail === process.env.SMTP_USER?.toLowerCase()) continue;

    // Match sender email to a customer
    const user = db.prepare('SELECT * FROM users WHERE LOWER(email)=? AND is_admin=0').get(fromEmail);
    if (!user) {
      if (log) log.debug({ fromEmail }, 'IMAP: email from unknown sender, skipping');
      continue;
    }

    const body = await readBody(client, uid, msg.bodyStructure);
    if (!body) continue;

    // Find or create a conversation for this customer (email channel)
    const conv = findOrCreateConv(user.client_id, 'email');

    storeInbound(conv.id, body);
    _stored.add(uid);

    // Mark email as seen so we don't re-process
    await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });

    if (log) log.info({ fromEmail, convId: conv.id }, 'IMAP: new inbound email stored');
  }
}

export function startImapPoller(log, intervalMs = 30_000) {
  if (_polling) return;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    if (log) log.info('IMAP poller disabled — SMTP_USER/PASS not set');
    return;
  }
  _polling = true;
  if (log) log.info(`IMAP poller started (every ${intervalMs / 1000}s)`);
  pollInbox(log);
  setInterval(() => pollInbox(log), intervalMs);
}
