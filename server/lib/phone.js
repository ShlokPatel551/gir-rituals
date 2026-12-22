/** SMS and WhatsApp need the country code; numbers typed without one are Indian. */
export function internationalPhone(phone) {
  const digits = String(phone).replace(/\D/g, '');
  return digits.length === 10 ? `+91${digits}` : `+${digits}`;
}
