import { indiaDate } from "./format";

export const MAX_DAYS_AHEAD = 60; // keep in sync with server/lib/subscriptions.js

// Same plans and rules as server/lib/subscriptions.js, which decides deliveries and bills
export const PLANS = [
  { key: "daily",     name: "Daily Ritual",     desc: "Every morning",               perMonth: 30 },
  { key: "alternate", name: "Alternate Days",   desc: "Every second day",            perMonth: 15 },
  { key: "weekend",   name: "Weekend Wellness", desc: "Every Saturday and Sunday",   perMonth: 8 },
];

export const DELIVERY_TIMES = [
  { key: "6-7", label: "6:00 – 7:00 AM", short: "6–7 AM" },
  { key: "7-8", label: "7:00 – 8:00 AM", short: "7–8 AM" },
  { key: "8-9", label: "8:00 – 9:00 AM", short: "8–9 AM" },
];

// Subscriptions made before customers could choose a time have none
export const timeOf = (key) => DELIVERY_TIMES.find(t => t.key === key) ?? { label: "Morning", short: "Morning" };

export const planOf = (key) => PLANS.find(p => p.key === key) ?? PLANS[0];

const utc = (date) => Date.parse(`${date}T00:00:00Z`);

function isDue(plan, startDate, date) {
  if (plan === "weekend") return [0, 6].includes(new Date(utc(date)).getUTCDay());
  if (plan === "alternate") return Math.round((utc(date) - utc(startDate)) / 86400000) % 2 === 0;
  return true;
}

/** A start day that has gone by, for example in an old cart, becomes tomorrow. */
export function startFrom(date) {
  const tomorrow = indiaDate(1);
  return date > tomorrow ? date : tomorrow;
}

/** Every delivery day of a month (YYYY-MM) for a plan that starts on startDate. */
export function deliveryDays(plan, startDate, month) {
  const [year, m] = month.split("-").map(Number);
  return Array.from({ length: new Date(year, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)
    .filter(date => date >= startDate && isDue(plan, startDate, date));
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
