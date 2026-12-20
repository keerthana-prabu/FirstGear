// Pure CommonJS helpers for FirstGear feature updates:
// - Instructor reassignment learner consent workflow
// - Cash payment validation and confirmation
// - Lesson status & reschedule helpers
// No PocketBase globals so these run directly in Node unit tests.

const REASSIGNMENT_PROMPT_MESSAGE =
  'Your driving lesson instructor has been proposed for reassignment. Are you comfortable with the new instructor?';

const VALID_PAYMENT_TYPES = ['course', 'extra', 'refresher', 'licence_service'];
const VALID_LESSON_TYPES = ['regular', 'refresher', 'practice', 'trial'];
const VALID_SHIFTS = ['morning', 'evening', 'both'];

function normStr(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

function validateCashPaymentRecord({ learnerId, amount, paidDate, reference, type = 'course', enrollment = null, existingRef = false }) {
  if (!normStr(learnerId)) {
    return { ok: false, message: 'Please select a learner.' };
  }
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return { ok: false, message: 'Payment amount must be greater than zero.' };
  }
  const dateStr = normStr(paidDate);
  if (dateStr && !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return { ok: false, message: 'Payment date must be in YYYY-MM-DD format.' };
  }
  const refStr = normStr(reference);
  if (!refStr) {
    return { ok: false, message: 'Please enter a payment reference or receipt number.' };
  }
  if (existingRef) {
    return { ok: false, message: 'A payment with this reference number already exists.' };
  }
  const paymentType = normStr(type) || 'course';
  if (!VALID_PAYMENT_TYPES.includes(paymentType)) {
    return { ok: false, message: 'Invalid payment type.' };
  }
  if (enrollment) {
    if (enrollment.learner && enrollment.learner !== normStr(learnerId)) {
      return { ok: false, message: 'Selected enrollment does not belong to this learner.' };
    }
    const total = Number(enrollment.amount_total) || 0;
    const paid = Number(enrollment.amount_paid) || 0;
    const due = Math.max(0, total - paid);
    if (total > 0 && numAmount > due) {
      return { ok: false, message: `Amount exceeds remaining balance of ${due}.` };
    }
  }
  return {
    ok: true,
    learnerId: normStr(learnerId),
    amount: Math.round(numAmount * 100) / 100,
    paidDate: dateStr || new Date().toISOString().slice(0, 10),
    reference: refStr,
    type: paymentType,
  };
}

function validateCashConfirmation({ payment, reference, existingRef = false }) {
  if (!payment) {
    return { ok: false, status: 404, message: 'Payment record not found.' };
  }
  if (payment.method !== 'cash') {
    return { ok: false, status: 400, message: 'Only cash payments require cash receipt confirmation.' };
  }
  if (payment.status === 'paid') {
    return { ok: false, status: 409, message: 'This cash payment has already been confirmed.' };
  }
  if (payment.status === 'cancelled') {
    return { ok: false, status: 400, message: 'Cancelled payments cannot be confirmed.' };
  }
  const refStr = normStr(reference) || normStr(payment.reference);
  if (existingRef) {
    return { ok: false, status: 409, message: 'A payment with this reference number already exists.' };
  }
  return {
    ok: true,
    reference: refStr,
  };
}

function validateReassignmentDecision(decision) {
  const d = normStr(decision).toLowerCase();
  if (d !== 'accept' && d !== 'decline') {
    return { ok: false, message: 'Decision must be accept or decline.' };
  }
  return { ok: true, decision: d, nextStatus: d === 'accept' ? 'accepted' : 'declined' };
}

function isShiftValid(shift) {
  return VALID_SHIFTS.includes(normStr(shift));
}

function isLessonTypeValid(lessonType) {
  return VALID_LESSON_TYPES.includes(normStr(lessonType));
}

module.exports = {
  REASSIGNMENT_PROMPT_MESSAGE,
  VALID_PAYMENT_TYPES,
  VALID_LESSON_TYPES,
  VALID_SHIFTS,
  validateCashPaymentRecord,
  validateCashConfirmation,
  validateReassignmentDecision,
  isShiftValid,
  isLessonTypeValid,
};
