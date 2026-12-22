import nodemailer from 'nodemailer';
import twilio from 'twilio';
import { getCred } from './credentials.js';
import { internationalPhone } from './phone.js';

// ── Lazy enable checks (evaluated at send time, not module load) ────
const isEmailEnabled = () => !!(getCred('SMTP_USER') && process.env.SMTP_PASS);
const isSmsEnabled   = () => !!(getCred('TWILIO_SID') && getCred('TWILIO_TOKEN') && getCred('TWILIO_PHONE'));
const isWaEnabled    = () => !!(getCred('TWILIO_SID') && getCred('TWILIO_TOKEN') && getCred('TWILIO_WHATSAPP_FROM'));

export const canEmailCode = () => isEmailEnabled();
export const canPhoneCode = () => isSmsEnabled() || isWaEnabled();

/** Where sign-up codes go: 'phone', 'email', or null when nothing is connected to send them. */
export function signupCodeChannel() {
  if (canPhoneCode()) return 'phone';
  if (canEmailCode()) return 'email';
  return process.env.NODE_ENV === 'production' ? null : 'phone'; // development shows the code on screen
}

// ── Singletons — recreated if credentials change ───────────────────
let _mailer    = null;
let _mailerUser = null;

function getMailer() {
  const user = process.env.SMTP_USER;
  if (!_mailer || _mailerUser !== user) {
    _mailer     = nodemailer.createTransport({
      host:   process.env.SMTP_HOST || 'smtp.gmail.com',
      port:   parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth:   { user, pass: process.env.SMTP_PASS },
    });
    _mailerUser = user;
  }
  return _mailer;
}

let _twilioClient = null;
let _twilioSid    = null;

function getTwilio() {
  const sid   = getCred('TWILIO_SID');
  const token = getCred('TWILIO_TOKEN');
  if (!_twilioClient || _twilioSid !== sid) {
    _twilioClient = twilio(sid, token);
    _twilioSid    = sid;
  }
  return _twilioClient;
}

// ── Channel senders ────────────────────────────────────────────────
async function sendEmail(to, code) {
  await getMailer().sendMail({
    from:    `"Gir Rituals" <${process.env.SMTP_USER}>`,
    to,
    subject: `Your Gir Rituals OTP: ${code}`,
    text:    `Your one-time password is ${code}. It expires in 5 minutes. Do not share it with anyone.`,
    html:    `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
        <h2 style="color:#4a7c59">Gir Rituals</h2>
        <p>Your one-time password is:</p>
        <div style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#2d5a3d;padding:16px 0">${code}</div>
        <p style="color:#666;font-size:14px">Expires in 5 minutes. Never share this with anyone.</p>
      </div>`,
  });
}

async function sendSms(to, code) {
  await getTwilio().messages.create({
    body: `Your Gir Rituals OTP is ${code}. Valid for 5 minutes. Do not share.`,
    from: getCred('TWILIO_PHONE'),
    to: internationalPhone(to),
  });
}

async function sendWhatsApp(to, code) {
  await getTwilio().messages.create({
    body: `Your Gir Rituals OTP is *${code}*. Valid for 5 minutes. Do not share.`,
    from: `whatsapp:${getCred('TWILIO_WHATSAPP_FROM')}`,
    to:   `whatsapp:${internationalPhone(to)}`,
  });
}

/**
 * Send OTP to all configured channels. Fails gracefully per channel.
 * Returns { email, sms, whatsapp } booleans indicating delivery success.
 */
export async function deliverOtp({ email, phone, code, log }) {
  const results = { email: false, sms: false, whatsapp: false };
  const errors  = [];
  const sends   = [];

  if (isEmailEnabled() && email) {
    sends.push(
      sendEmail(email, code)
        .then(() => { results.email = true; })
        .catch(err => { errors.push(`email: ${err.message}`); })
    );
  }

  if (isSmsEnabled() && phone) {
    sends.push(
      sendSms(phone, code)
        .then(() => { results.sms = true; })
        .catch(err => { errors.push(`sms: ${err.message}`); })
    );
  }

  if (isWaEnabled() && phone) {
    sends.push(
      sendWhatsApp(phone, code)
        .then(() => { results.whatsapp = true; })
        .catch(err => { errors.push(`whatsapp: ${err.message}`); })
    );
  }

  await Promise.all(sends);

  if (log) {
    log.info({ results, errors: errors.length ? errors : undefined }, `OTP delivered to ${email || phone}`);
  }

  const anySent = results.email || results.sms || results.whatsapp;
  if (!anySent) {
    throw new Error(`OTP delivery failed: ${errors.join('; ') || 'nothing is connected to send it'}`);
  }

  return results;
}

export { isEmailEnabled as EMAIL_ENABLED, isSmsEnabled as SMS_ENABLED, isWaEnabled as WA_ENABLED };
