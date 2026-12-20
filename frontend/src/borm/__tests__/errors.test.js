import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BormError,
  BormNetworkError,
  BormAuthError,
  BormForbiddenError,
  BormNotFoundError,
  BormValidationError,
  BormConflictError,
  mapSdkError,
  friendlyError,
} from '../errors.js';

describe('errors.mapSdkError', () => {
  it('maps status 0 and isAbort to BormNetworkError', () => {
    const net = mapSdkError({ status: 0, message: 'Failed to fetch' });
    assert.ok(net instanceof BormNetworkError);
    assert.equal(net.status, 0);

    const aborted = mapSdkError({ isAbort: true, message: 'Request aborted' });
    assert.ok(aborted instanceof BormNetworkError);
    assert.equal(aborted.message, 'Request aborted');
  });

  it('maps 401, 403, 404 to corresponding subclasses', () => {
    assert.ok(mapSdkError({ status: 401, response: { message: 'Unauth' } }) instanceof BormAuthError);
    assert.ok(mapSdkError({ status: 403, response: { message: 'Denied' } }) instanceof BormForbiddenError);
    assert.ok(mapSdkError({ status: 404, response: { message: 'Missing' } }) instanceof BormNotFoundError);
  });

  it('maps 400 validation errors with fieldErrors', () => {
    const err = mapSdkError({
      status: 400,
      response: {
        message: 'Failed to create record.',
        data: {
          email: { code: 'validation_invalid_email', message: 'Must be a valid email.' },
          name: { code: 'validation_required', message: 'Cannot be blank.' },
        },
      },
    });
    assert.ok(err instanceof BormValidationError);
    assert.deepEqual(err.fieldErrors, {
      email: 'Must be a valid email.',
      name: 'Cannot be blank.',
    });
  });

  it('detects unique constraint violation and slot_taken as BormConflictError', () => {
    const err = mapSdkError({
      status: 400,
      response: {
        message: 'Failed to create record.',
        data: {
          reg_no: { code: 'validation_not_unique', message: 'Value must be unique.' },
        },
      },
    });
    assert.ok(err instanceof BormConflictError);
    assert.equal(err.code, 'CONFLICT');
    assert.deepEqual(err.fieldErrors, { reg_no: 'Value must be unique.' });

    const slotErr = mapSdkError({
      status: 400,
      response: {
        message: 'This slot was just taken. Please choose another.',
        data: {
          slot: { code: 'slot_taken', message: 'This slot was just taken. Please choose another.' },
        },
      },
    });
    assert.ok(slotErr instanceof BormConflictError);
    assert.equal(slotErr.code, 'CONFLICT');
  });

  it('is idempotent for already-Borm errors', () => {
    const original = new BormNotFoundError('Missing');
    assert.equal(mapSdkError(original), original);
  });

  it('wraps plain Error preserving message and cause', () => {
    const plain = new Error('Nothing left to pay.');
    const mapped = mapSdkError(plain);
    assert.ok(mapped instanceof BormError);
    assert.equal(mapped.message, 'Nothing left to pay.');
    assert.equal(mapped.cause, plain);
  });
});

describe('errors.friendlyError', () => {
  it('handles null and undefined', () => {
    assert.equal(friendlyError(null), 'Something went wrong.');
    assert.equal(friendlyError(undefined), 'Something went wrong.');
  });

  it('handles network error', () => {
    assert.equal(friendlyError(new BormNetworkError()), 'Cannot reach the server. Is PocketBase running?');
    assert.equal(friendlyError({ status: 0 }), 'Cannot reach the server. Is PocketBase running?');
  });

  it('handles 401 and 403', () => {
    assert.equal(friendlyError(new BormAuthError('bad creds')), 'You do not have access. Please log in again.');
    assert.equal(friendlyError({ status: 403 }), 'You do not have access. Please log in again.');
  });

  it('formats validation field errors', () => {
    const bormVal = new BormValidationError('Bad', {
      fieldErrors: { phone: 'Invalid', name: 'Required' },
    });
    assert.equal(friendlyError(bormVal), 'phone: Invalid, name: Required');

    const rawVal = {
      status: 400,
      response: { data: { dob: { message: 'Must be a date' } } },
    };
    assert.equal(friendlyError(rawVal), 'dob: Must be a date');
  });

  it('falls back to server message, err.message, plain Error, then default', () => {
    assert.equal(friendlyError({ response: { message: 'Server says no' } }), 'Server says no');
    assert.equal(friendlyError(new Error('Nothing left to pay.')), 'Nothing left to pay.');
    assert.equal(friendlyError({}), 'Something went wrong.');
  });
});
