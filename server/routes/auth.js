import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createPublicKey, randomBytes, randomInt, createHash } from 'crypto';
import db from '../db.js';
import { notify } from '../lib/notify.js';
import { requireAuth } from '../middleware/auth.js';
import { JWT_SECRET as SECRET } from '../lib/secret.js';
import { deliverOtp, canEmailCode, canPhoneCode } from '../lib/otp.js';
import { asyncRoute } from '../lib/asyncRoute.js';

const router = Router();

const REFRESH_COOKIE = 'gir_refresh_token';
const ADMIN_REFRESH_COOKIE = 'gir_admin_refresh_token';
const cookieFor = (req) => (req.body?.admin === true ? ADMIN_REFRESH_COOKIE : REFRESH_COOKIE);

function refreshCookieOpts(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge,
    path: '/api/auth',
  };
}

const TTL_SHORT  = 1  * 24 * 60 * 60 * 1000; // 1 day  — no remember me
const TTL_LONG   = 30 * 24 * 60 * 60 * 1000; // 30 days — remember me

const OTP_MAX_ATTEMPTS = 5;

// ── Password strength ──────────────────────────────────────────────
// Same rule as the sign-up, reset and change password screens
function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters';
  if (!/[0-9]/.test(password))        return 'Password must contain at least one number';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must contain at least one special character';
  return null;
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const newCode = () => String(randomInt(100000, 1000000));
const CODES_OFF = 'Codes cannot be sent right now. Please contact us for help.';

// ── Token helpers ──────────────────────────────────────────────────
function makeAccessToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: '15m' });
}

function issueRefreshToken(userId, isAdmin = false, ttlMs = TTL_LONG, req = null) {
  const token = randomBytes(32).toString('hex');
  const hash  = createHash('sha256').update(token).digest('hex');
  const exp   = new Date(Date.now() + ttlMs).toISOString();
  const ua    = req?.headers?.['user-agent']?.slice(0, 255) || null;
  const ip    = req?.ip || null;
  db.prepare(
    'INSERT INTO refresh_tokens (user_id, token_hash, is_admin, expires_at, user_agent, ip_address) VALUES (?,?,?,?,?,?)'
  ).run(userId, hash, isAdmin ? 1 : 0, exp, ua, ip);
  return token;
}

function revokeAllUserTokens(userId, exceptRawToken = '') {
  const keep = createHash('sha256').update(exceptRawToken).digest('hex');
  db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE user_id=? AND revoked=0 AND token_hash<>?').run(userId, keep);
}

// Customer sessions never carry admin rights, even for staff accounts. Admins sign in via /api/admin/login.
function buildUserPayload(user, addresses = []) {
  const billing  = addresses.find(a => a.type === 'billing')  || {};
  const delivery = addresses.find(a => a.type === 'delivery') || {};
  return {
    id: user.id,
    clientId: user.client_id,
    firstName: user.first_name,
    lastName: user.last_name,
    email: user.email,
    phone: user.phone || '',
    walletBalance: user.wallet_balance,
    isAdmin: false,
    role: 'customer',
    billingAddress:  { street: billing.street  || '', city: billing.city  || '', state: billing.state  || '', pinCode: billing.pin_code  || '' },
    deliveryAddress: { street: delivery.street || '', city: delivery.city || '', state: delivery.state || '', pinCode: delivery.pin_code || '' },
  };
}

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { email, password, rememberMe = false } = req.body;
  if (!text(email) || typeof password !== 'string' || !password) return res.status(400).json({ error: 'Email and password required' });

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if (!user || !bcrypt.compareSync(password, user.password_hash))
    return res.status(401).json({ error: 'Incorrect email or password' });

  const ttl      = rememberMe ? TTL_LONG : TTL_SHORT;
  const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(user.id);
  const payload   = buildUserPayload(user, addresses);
  const refresh   = issueRefreshToken(user.id, false, ttl, req);
  res.cookie(REFRESH_COOKIE, refresh, refreshCookieOpts(ttl));
  res.json({ token: makeAccessToken(payload), user: payload });
});

// POST /api/auth/register
router.post('/register', (req, res) => {
  const { password, billingAddress, deliveryAddress } = req.body;
  const firstName = text(req.body.firstName), lastName = text(req.body.lastName), phone = text(req.body.phone);
  const email     = text(req.body.email).toLowerCase();
  if (!email || !password)      return res.status(400).json({ error: 'Email and password required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  if (!firstName || !lastName) return res.status(400).json({ error: 'First and last name are required' });

  const pwErr = validatePassword(password);
  if (pwErr) return res.status(400).json({ error: pwErr });

  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email))
    return res.status(409).json({ error: 'Email already registered' });

  const chars    = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const clientId = 'GR' + Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const hash     = bcrypt.hashSync(password, 10);

  const { lastInsertRowid: uid } = db.prepare(
    'INSERT INTO users (client_id,first_name,last_name,email,phone,password_hash) VALUES (?,?,?,?,?,?)'
  ).run(clientId, firstName, lastName, email, phone, hash);

  const ia = db.prepare('INSERT INTO addresses (user_id,type,street,city,state,pin_code) VALUES (?,?,?,?,?,?)');
  if (billingAddress)  ia.run(uid, 'billing',  text(billingAddress.street),  text(billingAddress.city),  text(billingAddress.state),  text(billingAddress.pinCode));
  if (deliveryAddress) ia.run(uid, 'delivery', text(deliveryAddress.street), text(deliveryAddress.city), text(deliveryAddress.state), text(deliveryAddress.pinCode));

  const newUser   = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(uid);
  const payload   = buildUserPayload(newUser, addresses);
  const refresh   = issueRefreshToken(uid, false, TTL_LONG, req);
  notify(uid, 'Welcome to Gir Rituals!', `Hello ${firstName}, your ritual sanctuary is ready. Explore our pure A2 dairy products and start your daily ritual.`, '/home');
  res.cookie(REFRESH_COOKIE, refresh, refreshCookieOpts(TTL_LONG));
  res.status(201).json({ token: makeAccessToken(payload), user: payload });
});

// POST /api/auth/refresh  — uses HttpOnly cookie
router.post('/refresh', (req, res) => {
  const cookie   = cookieFor(req);
  const rawToken = req.cookies?.[cookie];
  if (!rawToken) return res.status(401).json({ error: 'No refresh token' });

  const hash   = createHash('sha256').update(rawToken).digest('hex');
  const stored = db.prepare('SELECT * FROM refresh_tokens WHERE token_hash=?').get(hash);

  // An admin login never opens the customer pages, or the other way round
  if (!stored || !!stored.is_admin !== (cookie === ADMIN_REFRESH_COOKIE)) {
    res.clearCookie(cookie, { path: '/api/auth' });
    return res.status(401).json({ error: 'Invalid refresh token' });
  }

  // Token reuse detection: if already revoked, someone may have stolen it — invalidate all sessions
  if (stored.revoked) {
    revokeAllUserTokens(stored.user_id);
    res.clearCookie(cookie, { path: '/api/auth' });
    return res.status(401).json({ error: 'Token reuse detected. All sessions have been revoked.' });
  }

  if (new Date(stored.expires_at) < new Date()) {
    db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE id=?').run(stored.id);
    return res.status(401).json({ error: 'Refresh token expired' });
  }

  const user = db.prepare('SELECT * FROM users WHERE id=?').get(stored.user_id);
  if (!user) return res.status(401).json({ error: 'User not found' });
  if (stored.is_admin && !user.is_admin) {
    db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE id=?').run(stored.id);
    return res.status(401).json({ error: 'Admin access has been removed' });
  }

  // Token rotation: revoke old, issue new with same TTL
  db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE id=?').run(stored.id);
  // SQLite stores created_at in UTC without a timezone marker
  const originalTtl = new Date(stored.expires_at) - new Date(stored.created_at.replace(' ', 'T') + 'Z');
  const newRaw  = randomBytes(32).toString('hex');
  const newHash = createHash('sha256').update(newRaw).digest('hex');
  const exp     = new Date(Date.now() + originalTtl).toISOString();
  const ua      = req.headers?.['user-agent']?.slice(0, 255) || null;
  const ip      = req.ip || null;
  db.prepare(
    'INSERT INTO refresh_tokens (user_id, token_hash, is_admin, expires_at, user_agent, ip_address) VALUES (?,?,?,?,?,?)'
  ).run(stored.user_id, newHash, stored.is_admin, exp, ua, ip);
  res.cookie(cookie, newRaw, refreshCookieOpts(originalTtl));

  let payload;
  if (stored.is_admin) {
    payload = { id: user.id, email: user.email, name: `${user.first_name} ${user.last_name}`, isAdmin: true, role: 'admin', adminRole: user.admin_role };
  } else {
    const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(user.id);
    payload = buildUserPayload(user, addresses);
  }

  res.json({ token: makeAccessToken(payload) });
});

// POST /api/auth/logout  — revokes refresh token and clears cookie
router.post('/logout', (req, res) => {
  const cookie   = cookieFor(req);
  const rawToken = req.cookies?.[cookie];
  if (rawToken) {
    const hash = createHash('sha256').update(rawToken).digest('hex');
    db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE token_hash=?').run(hash);
  }
  res.clearCookie(cookie, { path: '/api/auth' });
  res.json({ success: true });
});

// POST /api/auth/otp/send
router.post('/otp/send', asyncRoute(async (req, res) => {
  const identifier = text(req.body.identifier);
  if (!identifier) return res.status(400).json({ error: 'Identifier required' });
  if (process.env.NODE_ENV === 'production' && !(identifier.includes('@') ? canEmailCode() : canPhoneCode()))
    return res.status(503).json({ error: CODES_OFF });
  const code      = newCode();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM otps WHERE identifier = ?').run(identifier);
  db.prepare('INSERT INTO otps (identifier,code,expires_at) VALUES (?,?,?)').run(identifier, code, expiresAt);

  const isEmail = identifier.includes('@');
  const resp = { success: true };
  try {
    await deliverOtp({ email: isEmail ? identifier : null, phone: isEmail ? null : identifier, code });
  } catch {
    // Delivery failed — fall back to logging in dev, hard-fail in production
    if (process.env.NODE_ENV === 'production') {
      return res.status(502).json({ error: 'Could not send OTP. Please try again.' });
    }
    req.log?.warn(`OTP delivery failed for ${identifier} — showing in response (dev only)`);
    resp.code = code;
  }
  if (process.env.NODE_ENV !== 'production' && !resp.code) resp.code = code;
  res.json(resp);
}));

// POST /api/auth/otp/verify
router.post('/otp/verify', (req, res) => {
  const { code } = req.body;
  const identifier = text(req.body.identifier);
  const otp = db.prepare('SELECT * FROM otps WHERE identifier=? AND used=0 ORDER BY created_at DESC LIMIT 1').get(identifier);
  if (!otp)                                  return res.status(400).json({ error: 'No OTP found' });
  if (otp.attempts >= OTP_MAX_ATTEMPTS)      return res.status(429).json({ error: 'Too many attempts. Request a new OTP.' });
  if (new Date(otp.expires_at) < new Date()) return res.status(400).json({ error: 'OTP expired' });
  if (otp.code !== String(code)) {
    db.prepare('UPDATE otps SET attempts=attempts+1 WHERE id=?').run(otp.id);
    const remaining = OTP_MAX_ATTEMPTS - (otp.attempts + 1);
    return res.status(400).json({ error: `Invalid OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.` });
  }
  db.prepare('UPDATE otps SET used=1 WHERE id=?').run(otp.id);
  res.json({ success: true });
});

// POST /api/auth/google  — verifies access token with Google, never trusts client-supplied email
router.post('/google', asyncRoute(async (req, res) => {
  const { accessToken } = req.body;
  if (typeof accessToken !== 'string' || !accessToken) return res.status(400).json({ error: 'Access token required' });
  const googleClientId = process.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if (!googleClientId) return res.status(503).json({ error: 'Google sign-in is not configured' });

  let info;
  try {
    // The token must have been issued to this app, not to some other site using Google sign-in
    const t = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
    if (!t.ok || (await t.json()).aud !== googleClientId)
      return res.status(401).json({ error: 'Invalid Google access token' });

    const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!r.ok) return res.status(401).json({ error: 'Invalid Google access token' });
    info = await r.json();
  } catch {
    return res.status(502).json({ error: 'Could not reach Google to verify token' });
  }

  const email = info.email?.toLowerCase().trim();
  if (!email)            return res.status(400).json({ error: 'Email not provided by Google' });
  if (!info.email_verified) return res.status(401).json({ error: 'Google email not verified' });

  const firstName = info.given_name  || info.name?.split(' ')[0] || 'User';
  const lastName  = info.family_name || info.name?.split(' ').slice(1).join(' ') || '';

  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    const chars    = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const clientId = 'GR' + Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    const { lastInsertRowid: uid } = db.prepare(
      'INSERT INTO users (client_id,first_name,last_name,email,phone,password_hash) VALUES (?,?,?,?,?,?)'
    ).run(clientId, firstName, lastName, email, '', '');
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  }
  const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(user.id);
  const payload   = buildUserPayload(user, addresses);
  const refresh   = issueRefreshToken(user.id, false, TTL_LONG, req);
  res.cookie(REFRESH_COOKIE, refresh, refreshCookieOpts(TTL_LONG));
  res.json({ token: makeAccessToken(payload), user: payload });
}));

// POST /api/auth/apple
router.post('/apple', asyncRoute(async (req, res) => {
  const { identityToken, firstName, lastName } = req.body;
  if (typeof identityToken !== 'string' || !identityToken) return res.status(400).json({ error: 'Identity token required' });
  const appleClientId = process.env.VITE_APPLE_CLIENT_ID;
  if (!appleClientId) return res.status(503).json({ error: 'Apple sign-in is not configured' });

  try {
    const keysRes = await fetch('https://appleid.apple.com/auth/keys');
    const { keys } = await keysRes.json();
    const headerB64 = identityToken.split('.')[0];
    const header    = JSON.parse(Buffer.from(headerB64, 'base64').toString('utf8'));
    const jwk       = keys.find(k => k.kid === header.kid);
    if (!jwk) return res.status(400).json({ error: 'No matching Apple public key' });

    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const pem       = publicKey.export({ type: 'spki', format: 'pem' });
    const decoded   = jwt.verify(identityToken, pem, {
      algorithms: ['RS256'], audience: appleClientId, issuer: 'https://appleid.apple.com',
    });
    // Only trust the email inside the signed token, never one sent by the browser
    const email = decoded.email?.toLowerCase().trim();
    if (!email || String(decoded.email_verified) !== 'true') return res.status(400).json({ error: 'Email not provided by Apple' });

    let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      const chars    = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const clientId = 'GR' + Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
      const { lastInsertRowid: uid } = db.prepare(
        'INSERT INTO users (client_id,first_name,last_name,email,phone,password_hash) VALUES (?,?,?,?,?,?)'
      ).run(clientId, firstName || 'User', lastName || '', email, '', '');
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
    }

    const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(user.id);
    const payload   = buildUserPayload(user, addresses);
    const refresh   = issueRefreshToken(user.id, false, TTL_LONG, req);
    res.cookie(REFRESH_COOKIE, refresh, refreshCookieOpts(TTL_LONG));
    res.json({ token: makeAccessToken(payload), user: payload });
  } catch (err) {
    console.error('Apple auth error:', err.message);
    res.status(401).json({ error: 'Apple authentication failed' });
  }
}));

// POST /api/auth/forgot-password
router.post('/forgot-password', asyncRoute(async (req, res) => {
  const key = text(req.body.email).toLowerCase();
  if (!key) return res.status(400).json({ error: 'Email required' });
  if (process.env.NODE_ENV === 'production' && !canEmailCode() && !canPhoneCode())
    return res.status(503).json({ error: CODES_OFF });

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(key);
  if (!user) return res.status(404).json({ error: 'No account found with this email' });

  const code      = newCode();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM otps WHERE identifier = ?').run(key);
  db.prepare('INSERT INTO otps (identifier,code,expires_at) VALUES (?,?,?)').run(key, code, expiresAt);

  // Only the last 4 digits: anyone who knows the email address can call this
  const resp = { success: true, phone: canPhoneCode() ? (user.phone || '').slice(-4) : '' };
  try {
    await deliverOtp({ email: key, phone: user.phone || null, code });
  } catch {
    if (process.env.NODE_ENV === 'production') {
      return res.status(502).json({ error: 'Could not send OTP. Please try again.' });
    }
    resp.code = code;
  }
  if (process.env.NODE_ENV !== 'production' && !resp.code) resp.code = code;
  res.json(resp);
}));

// POST /api/auth/reset-password
router.post('/reset-password', (req, res) => {
  const { email, code, newPassword } = req.body;
  if (!text(email) || !code || !newPassword) return res.status(400).json({ error: 'Email, code, and new password required' });

  const pwErr = validatePassword(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const key = email.toLowerCase().trim();
  const otp = db.prepare('SELECT * FROM otps WHERE identifier=? AND used=0 ORDER BY created_at DESC LIMIT 1').get(key);
  if (!otp)                                  return res.status(400).json({ error: 'No OTP found. Request a new one.' });
  if (otp.attempts >= OTP_MAX_ATTEMPTS)      return res.status(429).json({ error: 'Too many attempts. Request a new OTP.' });
  if (new Date(otp.expires_at) < new Date()) return res.status(400).json({ error: 'OTP expired' });
  if (otp.code !== String(code)) {
    db.prepare('UPDATE otps SET attempts=attempts+1 WHERE id=?').run(otp.id);
    return res.status(400).json({ error: 'Invalid OTP' });
  }
  db.prepare('UPDATE otps SET used=1 WHERE id=?').run(otp.id);
  db.prepare('UPDATE users SET password_hash=? WHERE email=?').run(bcrypt.hashSync(newPassword, 10), key);
  const user = db.prepare('SELECT id FROM users WHERE email=?').get(key);
  if (user) revokeAllUserTokens(user.id); // sign out every device
  res.json({ success: true });
});

// POST /api/auth/change-password
router.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || !currentPassword || !newPassword) return res.status(400).json({ error: 'Current and new password required' });

  const pwErr = validatePassword(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user || !user.password_hash || !bcrypt.compareSync(currentPassword, user.password_hash))
    return res.status(401).json({ error: 'Current password is incorrect' });

  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(newPassword, 10), user.id);
  revokeAllUserTokens(user.id, req.cookies?.[REFRESH_COOKIE]); // sign out every other device
  res.json({ success: true });
});

export default router;
