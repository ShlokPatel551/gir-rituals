import db from '../db.js';

// Maps env var name → app_settings key
const ENV_TO_DB = {
  TWILIO_SID:            'twilio_account_sid',
  TWILIO_TOKEN:          'twilio_auth_token',
  TWILIO_WHATSAPP_FROM:  'twilio_whatsapp_from',
  TWILIO_PHONE:          'twilio_sms_from',
  MSG91_AUTH_KEY:        'msg91_auth_key',
  MSG91_WHATSAPP_NUMBER: 'msg91_whatsapp_number',
};

let _cache   = {};
let _cacheTs = 0;
const CACHE_TTL = 30_000; // re-read DB at most every 30 s

function getDbSettings() {
  const now = Date.now();
  if (now - _cacheTs < CACHE_TTL) return _cache;
  try {
    const rows = db.prepare('SELECT key, value FROM app_settings').all();
    _cache   = Object.fromEntries(rows.map(r => [r.key, r.value || '']));
    _cacheTs = now;
  } catch {
    // DB not ready at startup — return stale cache
  }
  return _cache;
}

/**
 * Get a credential. Checks env var first; falls back to app_settings DB value.
 * Returns undefined (not '') when the credential is absent so callers can !! it.
 */
export function getCred(envKey) {
  const envVal = process.env[envKey];
  if (envVal) return envVal;
  const dbKey = ENV_TO_DB[envKey];
  if (!dbKey) return undefined;
  const dbVal = getDbSettings()[dbKey];
  return dbVal || undefined;
}

/** Force the settings cache to refresh on next call (call after admin saves settings). */
export function invalidateCredCache() { _cacheTs = 0; }
