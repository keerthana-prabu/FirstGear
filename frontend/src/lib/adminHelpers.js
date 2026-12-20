// Pure helpers for admin management pages.

import { differenceInCalendarDays, startOfDay } from 'date-fns';
import { toDate } from './licenceHelpers.js';

export const EXPIRY_WARNING_DAYS = 30;

// Returns { state, tone, label } for RC, insurance, PUC, and service due dates.
export function expiryBadge(value, today = new Date()) {
  if (!value) return { state: 'none', tone: 'neutral', label: 'Not set' };
  const target = startOfDay(toDate(value));
  if (Number.isNaN(target.getTime())) return { state: 'none', tone: 'neutral', label: 'Invalid date' };

  const days = differenceInCalendarDays(target, startOfDay(today));
  if (days < 0) {
    return { state: 'expired', tone: 'danger', label: `Expired ${Math.abs(days)}d ago` };
  }
  if (days <= EXPIRY_WARNING_DAYS) {
    return { state: 'expiring_soon', tone: 'warning', label: days === 0 ? 'Due today' : `Due in ${days}d` };
  }
  return { state: 'ok', tone: 'success', label: `OK (${days}d)` };
}

export function sortPendingFirst(requests = []) {
  const rank = (s) => (s === 'pending' ? 0 : s === 'approved' ? 1 : 2);
  return [...requests].sort((a, b) => rank(a.status) - rank(b.status));
}
