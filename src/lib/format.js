const INDIA = "Asia/Kolkata";

/** "₹2,450" or "₹73.50": Indian digit grouping, paise only when there are any. */
export function rupees(amount) {
  const n = Number(amount) || 0;
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** Today in India as YYYY-MM-DD, whatever timezone the device is in. */
export function indiaDate(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toLocaleDateString("en-CA", { timeZone: INDIA });
}

/** The last moment of an offer's end date, India time. null when it has no end date. */
export function offerEnd(validUntil) {
  const d = validUntil ? new Date(`${validUntil}T23:59:59+05:30`) : null;
  return d && !isNaN(d) ? d : null;
}

/** The server stores times as UTC "YYYY-MM-DD HH:MM:SS" without saying so. */
export function parseDate(value) {
  if (!value) return null;
  const text = String(value);
  const d = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(text) ? `${text.replace(" ", "T")}Z` : text);
  return isNaN(d) ? null : d;
}

/** "31 May 2026" in India time. Text that is not a date is returned as it is. */
export function formatDate(value, options = { day: "numeric", month: "short", year: "numeric" }) {
  const d = parseDate(value);
  return d ? d.toLocaleDateString("en-IN", { timeZone: INDIA, ...options }) : value || "—";
}

export function formatTime(value) {
  const d = parseDate(value);
  return d ? d.toLocaleTimeString("en-IN", { timeZone: INDIA, hour: "numeric", minute: "2-digit" }) : "";
}
