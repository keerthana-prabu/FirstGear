// Small formatting helpers (owner: Member B).
// Matches the blueprint look: "₹7,500" and "Mon, 21 Dec, 7:00 AM".
// Once A's lib/format.js exists, you can swap these for formatMoney / formatDate.

import { format } from 'date-fns';
import { toDate } from './licenceHelpers';

// ₹7,500 (no decimals) or ₹800.85 (decimals only when needed)
export function money(n) {
  const value = Number(n) || 0;
  return (
    '₹' +
    value.toLocaleString('en-IN', {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

export const dateTime = (d) => format(toDate(d), 'EEE, d MMM, h:mm a');
export const dateOnly = (d) => format(toDate(d), 'EEE, d MMM yyyy');

// One Tailwind class string for every text input, so all forms look the same
export const inputClass =
  'w-full rounded-lg border border-border bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none';

// Badge colours by tone (same meaning everywhere)
export const badgeClass = {
  neutral: 'bg-border text-muted',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-danger/10 text-danger',
  info: 'bg-primary/10 text-primary',
};
