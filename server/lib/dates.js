// Calendar dates (YYYY-MM-DD) in India, whatever timezone the server runs in.
export function indiaDate(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000)
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}
