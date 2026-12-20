// Pure client-side validation for learner registration.
// Reuses the exact name, email, and 10-digit Indian mobile rules from EnquiryForm.jsx.

import { BormValidationError, friendlyError } from '../borm/errors.js';

export const PHONE_REGEX = /^[6-9]\d{9}$/;
export const EMAIL_REGEX = /^\S+@\S+\.\S+$/;
export const MIN_PASSWORD_LENGTH = 8;

// PocketBase returns HTTP 400 "Failed to authenticate." for bad email/password.
export function loginErrorMessage(err) {
  if (err instanceof BormValidationError || err?.status === 400) {
    return 'Incorrect email or password.';
  }
  return friendlyError(err);
}

export function validateRegistration(form = {}) {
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

  return errors;
}
