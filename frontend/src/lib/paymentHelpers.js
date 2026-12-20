// Payment and invoice maths (owner: Member B). Pure functions, no React, no database.
//
// ASSUMPTION to confirm with the team: the course prices (₹3,500 / ₹7,500 / ₹10,500)
// are GST-INCLUSIVE. So the learner pays exactly the listed price, and the invoice
// shows how much of it is GST. If your team decides GST is added on top, change
// splitGst() only; nothing else needs to change.

// The blueprint wants this in constants.js (A owns it). Until it is there we default to 18%.
export const DEFAULT_GST_RATE = 0.18;

// Rounds to 2 decimals so we never show ₹800.8474576
const round2 = (n) => Math.round(n * 100) / 100;

// Splits a GST-inclusive amount into the base fee and the GST part.
// Example: 5250 at 18% -> gst 800.85, base 4449.15
export function splitGst(amount, rate = DEFAULT_GST_RATE) {
  const gst = round2((amount * rate) / (1 + rate));
  return { base: round2(amount - gst), gst };
}

// How much to pay now and how much later.
// plan = 'full' -> everything now. plan = 'half' -> half now, rest before the test.
// Math.ceil keeps whole rupees: 7501 -> now 3751, later 3750.
export function planPayment(price, plan) {
  if (plan === 'full') return { now: price, later: 0 };
  const now = Math.ceil(price / 2);
  return { now, later: price - now };
}

// Balance still owed on an enrolment. Never negative.
export function balanceDue(enrollment) {
  return Math.max(0, enrollment.amount_total - enrollment.amount_paid);
}

// Booking the RTO test needs the balance cleared.
export function canBookTest(enrollment) {
  return balanceDue(enrollment) === 0;
}

// The lines shown on an invoice.
// amount  = what the learner paid to the school (GST included)
// govtFee = government licence fee, shown separately with NO GST
export function buildInvoiceLines({ amount, govtFee = 0, rate = DEFAULT_GST_RATE }) {
  const { base, gst } = splitGst(amount, rate);
  return {
    schoolFee: base,
    gst,
    govtFee,
    total: round2(amount + govtFee),
  };
}

// Invoice number like FG-2026-0001
export function formatInvoiceNo(year, seq) {
  return `FG-${year}-${String(seq).padStart(4, '0')}`;
}

// Next number after the last one used. A new year restarts at 0001.
// In the real app the SERVER should create the number (two people paying at the same
// moment could otherwise get the same one), and invoice_no should have a unique index.
export function nextInvoiceNo(lastInvoiceNo, year = new Date().getFullYear()) {
  if (!lastInvoiceNo) return formatInvoiceNo(year, 1);
  const [, lastYear, lastSeq] = lastInvoiceNo.split('-');
  if (Number(lastYear) !== year) return formatInvoiceNo(year, 1);
  return formatInvoiceNo(year, Number(lastSeq) + 1);
}
