const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  computeGst,
  isValidPaymentMethod,
  resolveEnrolAmount,
  validateProfileCreate,
  validateProfileUpdate,
  validateLicenceCreate,
  validateLicenceUpdate,
} = require('../security.js');

describe('security payment helpers', () => {
  it('computes GST inclusive amount matching frontend splitGst', () => {
    assert.equal(computeGst(5250), 800.85);
    assert.equal(computeGst(3750), 572.03);
    assert.equal(computeGst(7500), 1144.07);
  });

  it('validates allowed payment methods', () => {
    assert.equal(isValidPaymentMethod('upi'), true);
    assert.equal(isValidPaymentMethod('card'), true);
    assert.equal(isValidPaymentMethod('cash'), true);
    assert.equal(isValidPaymentMethod('crypto'), false);
    assert.equal(isValidPaymentMethod(''), false);
  });

  it('resolves full/half enrolment amounts and rejects tampering or per_lesson courses', () => {
    const car = { price: 7500, price_type: 'fixed' };
    const odd = { price: 7501, price_type: 'fixed' };
    const refresher = { price: 500, price_type: 'per_lesson' };

    assert.deepEqual(resolveEnrolAmount(car, { plan: 'full' }), { ok: true, plan: 'full', amount: 7500, total: 7500 });
    assert.deepEqual(resolveEnrolAmount(car, { plan: 'half' }), { ok: true, plan: 'half', amount: 3750, total: 7500 });
    assert.deepEqual(resolveEnrolAmount(odd, { plan: 'half', amount: 3751 }), { ok: true, plan: 'half', amount: 3751, total: 7501 });
    assert.deepEqual(resolveEnrolAmount(car, { amount: 3750 }), { ok: true, plan: 'half', amount: 3750, total: 7500 });

    assert.equal(resolveEnrolAmount(car, { plan: 'full', amount: 1 }).ok, false);
    assert.equal(resolveEnrolAmount(car, { plan: 'half', amount: 100 }).ok, false);
    assert.equal(resolveEnrolAmount(car, { amount: 1 }).ok, false);
    assert.equal(resolveEnrolAmount(car, { plan: 'quarter' }).ok, false);
    assert.equal(resolveEnrolAmount(refresher, { plan: 'full' }).ok, false);
  });
});

describe('security learner_profiles validation', () => {
  it('blocks setting admin/verification fields on create', () => {
    assert.equal(validateProfileCreate({ body: { user: 'u1', dob: '2000-01-01' }, authId: 'u1' }).ok, true);
    assert.equal(validateProfileCreate({ body: { user: 'u1', verification_status: 'pending', stage: 'documents_pending' }, authId: 'u1' }).ok, true);

    assert.equal(validateProfileCreate({ body: { user: 'u2' }, authId: 'u1' }).ok, false);
    assert.equal(validateProfileCreate({ body: { user: 'u1', verification_status: 'verified' }, authId: 'u1' }).ok, false);
    assert.equal(validateProfileCreate({ body: { user: 'u1', verification_status: 'rejected' }, authId: 'u1' }).ok, false);
    assert.equal(validateProfileCreate({ body: { user: 'u1', reject_reason: 'nope' }, authId: 'u1' }).ok, false);
    assert.equal(validateProfileCreate({ body: { user: 'u1', stage: 'documents_verified' }, authId: 'u1' }).ok, false);
    assert.equal(validateProfileCreate({ body: { user: 'u1', parent: 'p1' }, authId: 'u1' }).ok, false);
  });

  it('blocks modifying protected fields on update and computes resetToPending accurately', () => {
    const verified = { user: 'u1', parent: '', verification_status: 'verified', reject_reason: '', stage: 'documents_verified' };
    const rejected = { user: 'u1', parent: '', verification_status: 'rejected', reject_reason: 'Blurry', stage: 'documents_pending' };

    // Address-only edit keeps verified.
    assert.deepEqual(
      validateProfileUpdate({ original: verified, next: { ...verified }, body: { address: 'New' }, hasNewKycFile: false }),
      { ok: true, resetToPending: false },
    );
    // New KYC file resets verified to pending.
    assert.deepEqual(
      validateProfileUpdate({ original: verified, next: { ...verified }, body: { id_proof: 'new.pdf' }, hasNewKycFile: true }),
      { ok: true, resetToPending: true },
    );
    // Updating a rejected profile resets to pending.
    assert.deepEqual(
      validateProfileUpdate({ original: rejected, next: { ...rejected }, body: { address: 'Fixed' }, hasNewKycFile: false }),
      { ok: true, resetToPending: true },
    );

    // Tampering attempts rejected.
    assert.equal(
      validateProfileUpdate({ original: rejected, next: { ...rejected, verification_status: 'verified' }, body: { verification_status: 'verified' } }).ok,
      false,
    );
    assert.equal(
      validateProfileUpdate({ original: verified, next: { ...verified, verification_status: 'rejected' }, body: { verification_status: 'rejected' } }).ok,
      false,
    );
    assert.equal(
      validateProfileUpdate({ original: rejected, next: { ...rejected, reject_reason: '' }, body: { reject_reason: '' } }).ok,
      false,
    );
    assert.equal(
      validateProfileUpdate({ original: verified, next: { ...verified, stage: 'passed' }, body: { stage: 'passed' } }).ok,
      false,
    );
    assert.equal(
      validateProfileUpdate({ original: verified, next: { ...verified, parent: 'p1' }, body: { parent: 'p1' } }).ok,
      false,
    );
    assert.equal(
      validateProfileUpdate({ original: verified, next: { ...verified, user: 'u2' }, body: { user: 'u2' } }).ok,
      false,
    );
  });
});

describe('security licence_records validation', () => {
  it('blocks protected licence fields on create and update', () => {
    assert.equal(validateLicenceCreate({ body: { learner: 'u1', test_date: '2026-12-30', test_result: 'pending' }, authId: 'u1' }).ok, true);
    assert.equal(validateLicenceCreate({ body: { learner: 'u2' }, authId: 'u1' }).ok, false);
    assert.equal(validateLicenceCreate({ body: { learner: 'u1', test_result: 'pass' }, authId: 'u1' }).ok, false);
    assert.equal(validateLicenceCreate({ body: { learner: 'u1', marked_by: 'admin1' }, authId: 'u1' }).ok, false);
    assert.equal(validateLicenceCreate({ body: { learner: 'u1', ll_issue_date: '2026-12-01' }, authId: 'u1' }).ok, false);

    const orig = {
      learner: 'u1',
      ll_applied_date: '2026-11-01',
      ll_issue_date: '2026-11-05',
      test_date: '2026-12-20',
      test_result: 'pending',
      marked_by: '',
    };

    assert.equal(validateLicenceUpdate({ original: orig, next: { ...orig, test_date: '2026-12-25' }, body: { test_date: '2026-12-25' } }).ok, true);
    assert.equal(validateLicenceUpdate({ original: orig, next: { ...orig }, body: { review_rating: 5, review_text: 'Great' } }).ok, true);

    assert.equal(validateLicenceUpdate({ original: orig, next: { ...orig, test_result: 'pass' }, body: { test_result: 'pass' } }).ok, false);
    assert.equal(validateLicenceUpdate({ original: orig, next: { ...orig, marked_by: 'admin1' }, body: { marked_by: 'admin1' } }).ok, false);
    assert.equal(validateLicenceUpdate({ original: orig, next: { ...orig, ll_applied_date: '2026-10-01' }, body: { ll_applied_date: '2026-10-01' } }).ok, false);
    assert.equal(validateLicenceUpdate({ original: orig, next: { ...orig, ll_issue_date: '2026-10-05' }, body: { ll_issue_date: '2026-10-05' } }).ok, false);
    assert.equal(validateLicenceUpdate({ original: orig, next: { ...orig, learner: 'u2' }, body: { learner: 'u2' } }).ok, false);
  });
});
