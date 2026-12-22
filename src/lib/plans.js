import { indiaDate } from "./format";

export const MAX_DAYS_AHEAD = 60; // keep in sync with server/routes/rituals.js

// Same plans and rules as server/lib/subscriptions.js, which decides deliveries and bills
export const PLANS = [
  { key: "daily",     name: "Daily Ritual",     desc: "Every morning",               perMonth: 30 },
  { key: "alternate", name: "Alternate Days",   desc: "Every second day",            perMonth: 15 },
  { key: "weekend",   name: "Weekend Wellness", desc: "Every Saturday and Sunday",   perMonth: 8 },
];

export const planOf = (key) => PLANS.find(p => p.key === key) ?? PLANS[0];

const utc = (date) => Date.parse(`${date}T00:00:00Z`);

function isDue(plan, startDate, date) {
  if (plan === "weekend") return [0, 6].includes(new Date(utc(date)).getUTCDay());
  if (plan === "alternate") return Math.round((utc(date) - utc(startDate)) / 86400000) % 2 === 0;
  return true;
}

/** The next delivery day from tomorrow on, for a subscription that starts on startDate. */
export function nextDelivery(plan, startDate) {
  const tomorrow = indiaDate(1);
  const start = startDate || tomorrow;
  const from  = start > tomorrow ? start : tomorrow;
  for (let i = 0; i < 7; i++) {
    const date = new Date(utc(from) + i * 86400000).toISOString().slice(0, 10);
    if (isDue(plan, start, date)) return date;
  }
  return from;
}
