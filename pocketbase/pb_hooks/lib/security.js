// Pure security validation helpers for Phase 7A (CommonJS, no PocketBase globals).
// Tested directly under Node via `npm run test:hooks`.

const ALLOWED_PAYMENT_METHODS = ['upi', 'card', 'cash'];
const DEFAULT_GST_RATE = 0.18;

const LEARNER_PROFILE_KYC_FILES = ['id_proof', 'address_proof', 'photo'];
const LEARNER_PROFILE_ADMIN_ONLY_FIELDS = ['user', 'parent', 'stage', 'reject_reason'];
const LICENCE_ADMIN_ONLY_FIELDS = ['learner', 'll_applied_date', 'll_issue_date', 'test_result', 'marked_by'];
const LICENCE_RESULTS = ['pending', 'pass', 'fail'];

function hasOwn(obj, key) {
  return Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function computeGst(amount, rate = DEFAULT_GST_RATE) {
  return round2((Number(amount) * rate) / (1 + rate));
}

function isValidPaymentMethod(method) {
  return ALLOWED_PAYMENT_METHODS.includes(String(method || '').trim());
}

// Compute and verify the allowed initial payment amount for a course enrolment.
// Rejects per_lesson courses and tampered client amounts.
function resolveEnrolAmount(course, { plan, amount } = {}) {
  if (!course) return { ok: false, message: 'Course not found.' };
  if (course.price_type === 'per_lesson') {
    return { ok: false, message: 'Refresher lessons are paid per lesson, not as a course enrolment.' };
  }
  const price = Number(course.price);
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, message: 'Course has an invalid price.' };
  }

  const fullAmount = price;
  const halfAmount = Math.ceil(price / 2);
  const rawPlan = plan === undefined || plan === null || plan === '' ? '' : String(plan).trim();
  const hasAmount = amount !== undefined && amount !== null && amount !== '';
  const numAmount = hasAmount ? Number(amount) : NaN;

  if (rawPlan) {
    if (rawPlan !== 'full' && rawPlan !== 'half') {
      return { ok: false, message: 'Payment plan must be full or half.' };
    }
    const expected = rawPlan === 'half' ? halfAmount : fullAmount;
    if (hasAmount && numAmount !== expected) {
      return { ok: false, message: 'Payment amount does not match the selected plan.' };
    }
    return { ok: true, plan: rawPlan, amount: expected, total: fullAmount };
  }

  if (hasAmount) {
    if (numAmount === fullAmount) {
      return { ok: true, plan: 'full', amount: fullAmount, total: fullAmount };
    }
    if (numAmount === halfAmount) {
      return { ok: true, plan: 'half', amount: halfAmount, total: fullAmount };
    }
    return { ok: false, message: 'Payment amount must be either the full price or half price.' };
  }

  return { ok: true, plan: 'full', amount: fullAmount, total: fullAmount };
}

function normStr(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

function validateProfileCreate({ body, authId }) {
  const b = body || {};
  if (hasOwn(b, 'user') && normStr(b.user) && normStr(b.user) !== normStr(authId)) {
    return { ok: false, message: 'You can only create your own learner profile.' };
  }
  if (hasOwn(b, 'parent') && normStr(b.parent) !== '') {
    return { ok: false, message: 'Only an admin can assign a parent account.' };
  }
  if (hasOwn(b, 'verification_status')) {
    const v = normStr(b.verification_status);
    if (v !== '' && v !== 'pending') {
      return { ok: false, message: 'Only an admin can approve or reject a profile.' };
    }
  }
  if (hasOwn(b, 'reject_reason') && normStr(b.reject_reason) !== '') {
    return { ok: false, message: 'Only an admin can set a rejection reason.' };
  }
  if (hasOwn(b, 'stage')) {
    const s = normStr(b.stage);
    if (s !== '' && s !== 'documents_pending') {
      return { ok: false, message: 'Only an admin can change the learner stage.' };
    }
  }
  return { ok: true };
}

function validateProfileUpdate({ original, next, body, hasNewKycFile = false }) {
  const b = body || {};
  const orig = original || {};
  const nxt = next || {};

  for (const field of LEARNER_PROFILE_ADMIN_ONLY_FIELDS) {
    if (normStr(nxt[field]) !== normStr(orig[field])) {
      return { ok: false, message: `Only an admin can modify ${field}.` };
    }
    if (hasOwn(b, field) && normStr(b[field]) !== normStr(orig[field])) {
      return { ok: false, message: `Only an admin can modify ${field}.` };
    }
  }

  const origStatus = normStr(orig.verification_status);
  const nextStatus = normStr(nxt.verification_status);
  if (nextStatus !== origStatus) {
    if (nextStatus === 'verified' || nextStatus === 'rejected') {
      return { ok: false, message: 'Only an admin can approve or reject a profile.' };
    }
    // Only allow moving back to pending if re-submitting after rejection or uploading new docs.
    if (nextStatus !== 'pending' || (origStatus !== 'rejected' && !hasNewKycFile)) {
      return { ok: false, message: 'Only an admin can change verification status.' };
    }
  }
  if (hasOwn(b, 'verification_status')) {
    const bodyStatus = normStr(b.verification_status);
    if (bodyStatus !== origStatus && (bodyStatus === 'verified' || bodyStatus === 'rejected')) {
      return { ok: false, message: 'Only an admin can approve or reject a profile.' };
    }
  }

  const resetToPending = origStatus === 'rejected' || Boolean(hasNewKycFile);
  return { ok: true, resetToPending };
}

function validateLicenceCreate({ body, authId }) {
  const b = body || {};
  if (hasOwn(b, 'learner') && normStr(b.learner) && normStr(b.learner) !== normStr(authId)) {
    return { ok: false, message: 'You can only create your own licence record.' };
  }
  if (hasOwn(b, 'll_applied_date') && normStr(b.ll_applied_date) !== '') {
    return { ok: false, message: 'Only an admin can set learner licence dates.' };
  }
  if (hasOwn(b, 'll_issue_date') && normStr(b.ll_issue_date) !== '') {
    return { ok: false, message: 'Only an admin can set learner licence dates.' };
  }
  if (hasOwn(b, 'marked_by') && normStr(b.marked_by) !== '') {
    return { ok: false, message: 'Only an admin can set marked_by.' };
  }
  if (hasOwn(b, 'test_result')) {
    const r = normStr(b.test_result);
    if (r !== '' && r !== 'pending') {
      return { ok: false, message: 'Only an admin can record licence test results.' };
    }
  }
  return { ok: true };
}

function validateLicenceUpdate({ original, next, body }) {
  const b = body || {};
  const orig = original || {};
  const nxt = next || {};

  for (const field of LICENCE_ADMIN_ONLY_FIELDS) {
    if (normStr(nxt[field]) !== normStr(orig[field])) {
      return { ok: false, message: `Only an admin can modify ${field}.` };
    }
    if (hasOwn(b, field) && normStr(b[field]) !== normStr(orig[field])) {
      return { ok: false, message: `Only an admin can modify ${field}.` };
    }
  }
  return { ok: true };
}

module.exports = {
  ALLOWED_PAYMENT_METHODS,
  DEFAULT_GST_RATE,
  LEARNER_PROFILE_KYC_FILES,
  LEARNER_PROFILE_ADMIN_ONLY_FIELDS,
  LICENCE_ADMIN_ONLY_FIELDS,
  LICENCE_RESULTS,
  computeGst,
  isValidPaymentMethod,
  resolveEnrolAmount,
  validateProfileCreate,
  validateProfileUpdate,
  validateLicenceCreate,
  validateLicenceUpdate,
};
