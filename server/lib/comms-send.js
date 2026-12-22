import nodemailer from 'nodemailer';
import twilio    from 'twilio';
import { getCred } from './credentials.js';
import { internationalPhone } from './phone.js';

// ── Lazy enable checks ─────────────────────────────────────────────
const isMsg91Enabled   = () => !!(getCred('MSG91_AUTH_KEY') && getCred('MSG91_WHATSAPP_NUMBER'));
const isTwilioWaEnabled = () => !!(getCred('TWILIO_SID') && getCred('TWILIO_TOKEN') && getCred('TWILIO_WHATSAPP_FROM'));
const isSmsEnabled      = () => !!(getCred('TWILIO_SID') && getCred('TWILIO_TOKEN') && getCred('TWILIO_PHONE'));
const isEmailEnabled    = () => !!(process.env.SMTP_USER && process.env.SMTP_PASS);

// ── Twilio singleton — recreated if credentials change ─────────────
let _twilio    = null;
let _twilioSid = null;

function getTwilio() {
  const sid   = getCred('TWILIO_SID');
  const token = getCred('TWILIO_TOKEN');
  if (!_twilio || _twilioSid !== sid) {
    _twilio    = twilio(sid, token);
    _twilioSid = sid;
  }
  return _twilio;
}

// ── Nodemailer singleton ───────────────────────────────────────────
let _mailer     = null;
let _mailerUser = null;

function getMailer() {
  const user = process.env.SMTP_USER;
  if (!_mailer || _mailerUser !== user) {
    _mailer = nodemailer.createTransport({
      host:   process.env.SMTP_HOST   || 'smtp.gmail.com',
      port:   parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth:   { user, pass: process.env.SMTP_PASS },
    });
    _mailerUser = user;
  }
  return _mailer;
}

// ── MSG91 WhatsApp ─────────────────────────────────────────────────
async function sendWhatsAppMsg91(to, body) {
  const phone = internationalPhone(to).replace(/\D/g, '');
  const r = await fetch('https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', authkey: getCred('MSG91_AUTH_KEY') },
    body: JSON.stringify({
      integrated_number: getCred('MSG91_WHATSAPP_NUMBER'),
      content_type: 'text',
      payload: {
        messaging_product: 'whatsapp',
        recipient_type:    'individual',
        to:                phone,
        type:              'text',
        text:              { body },
      },
    }),
  });
  if (!r.ok) throw new Error(`MSG91 WhatsApp error ${r.status}: ${await r.text()}`);
}

// ── Twilio WhatsApp ────────────────────────────────────────────────
async function sendWhatsAppTwilio(to, body) {
  await getTwilio().messages.create({
    body,
    from: `whatsapp:${getCred('TWILIO_WHATSAPP_FROM')}`,
    to:   `whatsapp:${internationalPhone(to)}`,
  });
}

// ── Unified send ───────────────────────────────────────────────────
export async function sendCommsMessage({ channel, to, body, subject }) {
  switch (channel) {

    case 'whatsapp':
      if (isMsg91Enabled())    return sendWhatsAppMsg91(to, body);
      if (isTwilioWaEnabled()) return sendWhatsAppTwilio(to, body);
      throw new Error('No WhatsApp provider configured. Set MSG91_AUTH_KEY or TWILIO credentials in Settings or .env');

    case 'sms':
      if (!isSmsEnabled()) throw new Error('No SMS provider configured. Set TWILIO_SID/TOKEN/PHONE in Settings or .env');
      await getTwilio().messages.create({
        body, from: getCred('TWILIO_PHONE'), to: internationalPhone(to),
      });
      return;

    case 'email':
      if (!isEmailEnabled()) throw new Error('No email provider configured (set SMTP_USER/PASS in .env)');
      await getMailer().sendMail({
        from:    `"Gir Rituals" <${process.env.SMTP_USER}>`,
        to,
        subject: subject || 'Message from Gir Rituals',
        text:    body,
        html:    `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
            <h3 style="color:#7B5233;margin:0 0 16px">Gir Rituals</h3>
            <p style="line-height:1.7;color:#333">${body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>
            <p style="color:#999;font-size:12px;margin-top:32px;border-top:1px solid #eee;padding-top:12px">
              Reply directly to this email to continue your conversation with our team.
            </p>
          </div>`,
        replyTo: process.env.SMTP_USER,
      });
      return;

    default:
      throw new Error(`Unknown channel: ${channel}`);
  }
}

export async function sendBroadcast({ channel, body, recipients }) {
  const errors = [];
  await Promise.allSettled(
    recipients.map(r =>
      sendCommsMessage({ channel, to: r.to, body, subject: r.subject })
        .catch(err => errors.push({ to: r.to, error: err.message }))
    )
  );
  return { sent: recipients.length - errors.length, errors };
}

export const CHANNELS_STATUS = {
  get whatsapp() { return isMsg91Enabled() ? 'msg91' : isTwilioWaEnabled() ? 'twilio' : 'disabled'; },
  get sms()      { return isSmsEnabled()   ? 'twilio' : 'disabled'; },
  get email()    { return isEmailEnabled() ? 'smtp'   : 'disabled'; },
};
