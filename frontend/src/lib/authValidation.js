// Pure client-side validation for learner registration.
// Reuses the exact name, email, and 10-digit Indian mobile rules from EnquiryForm.jsx.

import { BormValidationError, friendlyError } from '../borm/errors.js';
import { MIN_LEARNER_AGE, AGE_RESTRICTION_MESSAGE } from './constants.js';

export const PHONE_REGEX = /^[6-9]\d{9}$/;
export const EMAIL_REGEX = /^\S+@\S+\.\S+$/;
export const MIN_PASSWORD_LENGTH = 8;

const IST_OFFSET_MS = 330 * 60 * 1000;

export function todayIST(referenceDate = new Date()) {
  const ist = new Date(referenceDate.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(value) {
  const raw = String(value === undefined || value === null ? '' : value).trim().slice(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return { date: raw, year, month, day };
}

export function calculateExactAge(dobValue, referenceDate = new Date()) {
  const birth = parseISODate(dobValue);
  if (!birth) return NaN;
  const todayStr =
    typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
      ? referenceDate.slice(0, 10)
      : todayIST(referenceDate instanceof Date ? referenceDate : new Date(referenceDate));
  const today = parseISODate(todayStr);
  if (!today) return NaN;

  let age = today.year - birth.year;
  if (today.month < birth.month || (today.month === birth.month && today.day < birth.day)) {
    age -= 1;
  }
  return age;
}

export function validateLearnerDob(dobValue, referenceDate = new Date(), { required = true } = {}) {
  const raw = String(dobValue === undefined || dobValue === null ? '' : dobValue).trim();
  if (!raw) {
    if (!required) return { ok: true, age: null, reason: '', message: '' };
    return { ok: false, age: null, reason: 'missing', message: `Please enter your date of birth. ${AGE_RESTRICTION_MESSAGE}` };
  }
  const birth = parseISODate(raw);
  if (!birth) {
    return { ok: false, age: null, reason: 'invalid', message: 'Please enter a valid date of birth (YYYY-MM-DD).' };
  }
  const todayStr =
    typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
      ? referenceDate.slice(0, 10)
      : todayIST(referenceDate instanceof Date ? referenceDate : new Date(referenceDate));
  if (birth.date > todayStr) {
    return { ok: false, age: null, reason: 'future', message: 'Date of birth cannot be in the future.' };
  }
  const age = calculateExactAge(birth.date, todayStr);
  if (age < MIN_LEARNER_AGE) {
    return { ok: false, age, reason: 'underage', message: AGE_RESTRICTION_MESSAGE };
  }
  return { ok: true, age, dob: birth.date, reason: '', message: '' };
}

// PocketBase returns HTTP 400 "Failed to authenticate." for bad email/password.
export function loginErrorMessage(err) {
  if (err instanceof BormValidationError || err?.status === 400) {
    return 'Incorrect email or password.';
  }
  return friendlyError(err);
}

export function validateRegistration(form = {}, referenceDate = new Date()) {
  const errors = {};
  const name = String(form.name || '').trim();
  const phone = String(form.phone || '').trim();
  const email = String(form.email || '').trim();
  const password = String(form.password || '');
  const passwordConfirm = String(form.passwordConfirm || '');

  if (name.length < 2) errors.name = 'Please enter your name';
  if (!EMAIL_REGEX.test(email)) errors.email = 'Enter a valid email';
  if (!PHONE_REGEX.test(phone)) errors.phone = 'Enter a 10-digit mobile number';
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (passwordConfirm !== password) errors.passwordConfirm = 'Passwords do not match';

  const dobCheck = validateLearnerDob(form.dob, referenceDate, { required: true });
  if (!dobCheck.ok) {
    errors.dob = dobCheck.message;
  }

  if (form.hasLicence) {
    const licNo = String(form.licenceNumber || '').trim();
    const exp = parseISODate(form.licenceExpiry);
    const todayStr =
      typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
        ? referenceDate.slice(0, 10)
        : todayIST(referenceDate instanceof Date ? referenceDate : new Date(referenceDate));
    if (licNo.length < 4) {
      errors.licenceNumber = 'Enter your valid driving licence number';
    }
    if (!exp) {
      errors.licenceExpiry = 'Enter your driving licence expiry date';
    } else if (exp.date < todayStr) {
      errors.licenceExpiry = 'Your driving licence has expired';
    }
  }

  return errors;
}
