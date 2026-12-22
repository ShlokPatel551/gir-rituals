import { indiaDate } from './dates.js';

/**
 * What an offer or banner's status is today. Drafts and ones ended by an admin stay as they are;
 * the rest start and end by their dates (the end date itself is still included).
 */
export function promoStatus({ status, start_date: start, end_date: end }, today = indiaDate()) {
  if (status !== 'active' && status !== 'upcoming') return status;
  if (end && end < today) return 'expired';
  if (start) return start > today ? 'upcoming' : 'active';
  return status;
}
