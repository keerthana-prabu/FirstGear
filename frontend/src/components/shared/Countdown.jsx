// Big "days left" tile (owner: Member B, A reviews).
// Props only, it fetches nothing. The licence page passes the date and the tone.
//   targetDate : the date we count to (Date or string)
//   label      : small text above the number, e.g. "Test eligible"
//   tone       : neutral (grey) | success (green) | warning (amber) | danger (red)

import { differenceInCalendarDays } from 'date-fns';
import { toDate } from '../../lib/licenceHelpers';

// Tailwind needs full class names written out, so we keep them in a lookup table.
const toneClasses = {
  neutral: 'border-border bg-background text-muted',
  success: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-danger/30 bg-danger/10 text-danger',
};

export default function Countdown({ targetDate, label, tone = 'neutral' }) {
  const days = differenceInCalendarDays(toDate(targetDate), new Date());
  const abs = Math.abs(days);

  // What the big text says
  let text;
  if (days > 0) text = `${days} ${days === 1 ? 'day' : 'days'} left`;
  else if (days === 0) text = 'Today';
  else text = `${abs} ${abs === 1 ? 'day' : 'days'} ago`;

  return (
    <div className={`rounded-xl border p-4 text-center ${toneClasses[tone] || toneClasses.neutral}`}>
      {label && <p className="text-sm font-medium">{label}</p>}
      <p className="mt-1 text-3xl font-bold">{text}</p>
    </div>
  );
}
