import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateRegistration, loginErrorMessage } from '../authValidation.js';
import { BormNetworkError, BormValidationError, BormForbiddenError } from '../../borm/errors.js';

describe('validateRegistration', () => {
  const valid = {
    name: 'Asha Kulkarni',
    phone: '9876543210',
    email: 'asha@example.com',
    password: 'password123',
    passwordConfirm: 'password123',
  };

  it('returns empty errors object for valid registration', () => {
    assert.deepEqual(validateRegistration(valid), {});
  });

  it('flags missing/short name, bad email, bad phone, short password, and mismatch', () => {
    const errors = validateRegistration({
      name: 'A',
      phone: '1234567890',
      email: 'not-an-email',
      password: 'short',
      passwordConfirm: 'different',
    });
    assert.ok(errors.name);
    assert.ok(errors.phone);
    assert.ok(errors.email);
    assert.ok(errors.password);
    assert.ok(errors.passwordConfirm);
  });

  it('rejects 9-digit and 11-digit phone numbers', () => {
    assert.ok(validateRegistration({ ...valid, phone: '987654321' }).phone);
    assert.ok(validateRegistration({ ...valid, phone: '98765432101' }).phone);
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
