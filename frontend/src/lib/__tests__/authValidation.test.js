import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateRegistration,
  validateLearnerDob,
  calculateExactAge,
  loginErrorMessage,
} from '../authValidation.js';
import { checkRefresherEligibility } from '../licenceHelpers.js';
import { AGE_RESTRICTION_MESSAGE, REFRESHER_ELIGIBILITY_MESSAGE } from '../constants.js';
import { BormNetworkError, BormValidationError, BormForbiddenError } from '../../borm/errors.js';

describe('validateRegistration and 18+ age rule', () => {
  const refDate = '2026-12-20';
  const valid = {
    name: 'Asha Kulkarni',
    phone: '9876543210',
    email: 'asha@example.com',
    dob: '2000-01-15',
    password: 'password123',
    passwordConfirm: 'password123',
  };

  it('returns empty errors object for valid adult registration', () => {
    assert.deepEqual(validateRegistration(valid, refDate), {});
  });

  it('blocks 17-year-old, 17y364d, future DOB, and invalid calendar date', () => {
    assert.equal(validateLearnerDob('2009-05-01', refDate).ok, false);
    assert.equal(validateLearnerDob('2009-05-01', refDate).message, AGE_RESTRICTION_MESSAGE);

    // 17 years and 364 days old (turns 18 tomorrow)
    assert.equal(calculateExactAge('2008-12-21', refDate), 17);
    assert.equal(validateLearnerDob('2008-12-21', refDate).ok, false);
    assert.equal(validateLearnerDob('2008-12-21', refDate).message, AGE_RESTRICTION_MESSAGE);

    // Future date of birth
    assert.equal(validateLearnerDob('2027-01-01', refDate).ok, false);
    assert.equal(validateLearnerDob('2027-01-01', refDate).reason, 'future');

    // Invalid calendar date
    assert.equal(validateLearnerDob('2008-02-30', refDate).ok, false);
    assert.equal(validateLearnerDob('2008-02-30', refDate).reason, 'invalid');

    // Leap year boundary: born 2008-02-29 is still 17 on 2026-02-28
    assert.equal(calculateExactAge('2008-02-29', '2026-02-28'), 17);
    assert.equal(validateLearnerDob('2008-02-29', '2026-02-28').ok, false);
  });

  it('allows exactly 18 years old and above 18 years', () => {
    assert.equal(calculateExactAge('2008-12-20', refDate), 18);
    assert.equal(validateLearnerDob('2008-12-20', refDate).ok, true);
    assert.equal(validateLearnerDob('1995-06-15', refDate).ok, true);
  });

  it('flags missing/short name, bad email, bad phone, short password, mismatch, and missing dob', () => {
    const errors = validateRegistration({
      name: 'A',
      phone: '1234567890',
      email: 'not-an-email',
      dob: '',
      password: 'short',
      passwordConfirm: 'different',
    }, refDate);
    assert.ok(errors.name);
    assert.ok(errors.phone);
    assert.ok(errors.email);
    assert.ok(errors.dob);
    assert.ok(errors.password);
    assert.ok(errors.passwordConfirm);
  });

  it('rejects 9-digit and 11-digit phone numbers', () => {
    assert.ok(validateRegistration({ ...valid, phone: '987654321' }, refDate).phone);
    assert.ok(validateRegistration({ ...valid, phone: '98765432101' }, refDate).phone);
  });

  it('validates licence number and expiry when registering as existing licence holder', () => {
    const missing = validateRegistration({ ...valid, hasLicence: true, licenceNumber: '', licenceExpiry: '' }, refDate);
    assert.ok(missing.licenceNumber);
    assert.ok(missing.licenceExpiry);

    const expired = validateRegistration({ ...valid, hasLicence: true, licenceNumber: 'MH12 2020001234', licenceExpiry: '2025-01-01' }, refDate);
    assert.ok(expired.licenceExpiry);

    const ok = validateRegistration({ ...valid, hasLicence: true, licenceNumber: 'MH12 2020001234', licenceExpiry: '2030-01-01' }, refDate);
    assert.deepEqual(ok, {});
  });
});

describe('checkRefresherEligibility (frontend)', () => {
  const refDate = '2026-12-20';

  it('blocks learner without licence, bare checkbox, and expired licence', () => {
    const none = checkRefresherEligibility({ profile: { has_licence: false }, referenceDate: refDate });
    assert.equal(none.ok, false);
    assert.equal(none.message, REFRESHER_ELIGIBILITY_MESSAGE);

    const checkboxOnly = checkRefresherEligibility({ profile: { has_licence: true }, referenceDate: refDate });
    assert.equal(checkboxOnly.ok, false);

    const expired = checkRefresherEligibility({
      profile: { has_licence: true, licence_number: 'MH12 2019001234', licence_expiry: '2026-12-19' },
      referenceDate: refDate,
    });
    assert.equal(expired.ok, false);
    assert.equal(expired.reason, 'expired_licence');
  });

  it('allows valid unexpired licence and school-passed learner', () => {
    const ok = checkRefresherEligibility({
      profile: { has_licence: true, licence_number: 'MH12 2019001234', licence_expiry: '2030-12-20' },
      referenceDate: refDate,
    });
    assert.equal(ok.ok, true);

    const passed = checkRefresherEligibility({ licenceRecord: { test_result: 'pass' }, referenceDate: refDate });
    assert.equal(passed.ok, true);
  });
});

describe('loginErrorMessage', () => {
  it('maps 400 validation errors to friendly credentials message', () => {
    assert.equal(loginErrorMessage(new BormValidationError('Failed to authenticate.')), 'Incorrect email or password.');
    assert.equal(loginErrorMessage({ status: 400, message: 'Bad auth' }), 'Incorrect email or password.');
  });

  it('keeps friendlyError behavior for network and other errors', () => {
    assert.equal(loginErrorMessage(new BormNetworkError()), 'Cannot reach the server. Is PocketBase running?');
    assert.equal(loginErrorMessage(new BormForbiddenError()), 'You do not have access. Please log in again.');
    assert.equal(loginErrorMessage(new Error('Server hiccup')), 'Server hiccup');
  });
});
