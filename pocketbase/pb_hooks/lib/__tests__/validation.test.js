const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  AGE_RESTRICTION_MESSAGE,
  REFRESHER_ELIGIBILITY_MESSAGE,
  INSTRUCTOR_OVERLAP_MESSAGE,
  calculateExactAge,
  validateLearnerDob,
  isRefresherCourse,
  checkRefresherEligibility,
} = require('../validation.js');
const { classifyOverlap, findOverlap } = require('../schedule.js');
const { makeLockId } = require('../slotLock.js');

describe('18+ minimum age validation (backend)', () => {
  const ref = '2026-12-20';

  it('blocks 17yo, 17y364d, future DOB, missing DOB, and invalid calendar date', () => {
    assert.equal(validateLearnerDob('2009-12-20', ref).ok, false);
    assert.equal(validateLearnerDob('2009-12-20', ref).message, AGE_RESTRICTION_MESSAGE);

    assert.equal(calculateExactAge('2008-12-21', ref), 17);
    assert.equal(validateLearnerDob('2008-12-21', ref).ok, false);
    assert.equal(validateLearnerDob('2008-12-21', ref).reason, 'underage');

    assert.equal(validateLearnerDob('2026-12-21', ref).ok, false);
    assert.equal(validateLearnerDob('2026-12-21', ref).reason, 'future');

    assert.equal(validateLearnerDob('', ref).ok, false);
    assert.equal(validateLearnerDob('', ref).reason, 'missing');

    assert.equal(validateLearnerDob('2008-02-30', ref).ok, false);
    assert.equal(validateLearnerDob('2008-02-30', ref).reason, 'invalid');
  });

  it('allows exactly 18yo and older, including PocketBase datetime format', () => {
    assert.equal(validateLearnerDob('2008-12-20', ref).ok, true);
    assert.equal(validateLearnerDob('2008-12-20', ref).age, 18);
    assert.equal(validateLearnerDob('1990-01-01 00:00:00.000Z', ref).ok, true);
  });
});

describe('Refresher eligibility validation (backend)', () => {
  const ref = '2026-12-20';

  it('detects refresher courses by name or per_lesson price type', () => {
    assert.equal(isRefresherCourse({ name: 'Refresher', price_type: 'per_lesson' }), true);
    assert.equal(isRefresherCourse({ name: 'Car Refresher Pack', price_type: 'fixed' }), true);
    assert.equal(isRefresherCourse({ name: 'Car Learner', price_type: 'fixed' }), false);
  });

  it('blocks no licence, checkbox-only, missing expiry, and expired licence', () => {
    assert.equal(checkRefresherEligibility({ profile: null, referenceDate: ref }).ok, false);
    assert.equal(
      checkRefresherEligibility({ profile: { has_licence: false }, referenceDate: ref }).message,
      REFRESHER_ELIGIBILITY_MESSAGE,
    );
    assert.equal(
      checkRefresherEligibility({
        profile: { has_licence: true, licence_number: '', licence_expiry: '2030-01-01' },
        referenceDate: ref,
      }).ok,
      false,
    );
    assert.equal(
      checkRefresherEligibility({
        profile: { has_licence: true, licence_number: 'MH12 2020001234', licence_expiry: '' },
        referenceDate: ref,
      }).ok,
      false,
    );
    assert.equal(
      checkRefresherEligibility({
        profile: { has_licence: true, licence_number: 'MH12 2020001234', licence_expiry: '2026-12-19' },
        referenceDate: ref,
      }).ok,
      false,
    );
  });

  it('allows valid unexpired licence and FirstGear passed test record', () => {
    assert.equal(
      checkRefresherEligibility({
        profile: { has_licence: true, licence_number: 'MH12 2020001234', licence_expiry: '2026-12-20' },
        referenceDate: ref,
      }).ok,
      true,
    );
    assert.equal(
      checkRefresherEligibility({
        licenceRecord: { test_result: 'pass' },
        referenceDate: ref,
      }).ok,
      true,
    );
  });
});

describe('Instructor interval overlap detection', () => {
  const existing = [
    {
      id: 'l1',
      date: '2026-12-25',
      start_time: '11:00',
      end_time: '12:00',
      instructor: 'i1',
      vehicle: 'v1',
      learner: 'u1',
      status: 'booked',
    },
    {
      id: 'l_cancelled',
      date: '2026-12-25',
      start_time: '14:00',
      end_time: '15:00',
      instructor: 'i1',
      vehicle: 'v1',
      learner: 'u1',
      status: 'cancelled_free',
    },
  ];

  it('handles all required 11:00-12:00 overlap cases', () => {
    assert.equal(
      INSTRUCTOR_OVERLAP_MESSAGE,
      'This instructor already has a lesson scheduled during the selected time. Please choose another time or instructor.',
    );

    // 11:00-12:00 vs 11:30-12:30 -> BLOCK
    const hit1 = classifyOverlap(
      { date: '2026-12-25', start_time: '11:30', end_time: '12:30', instructor: 'i1', vehicle: 'v2', learner: 'u2' },
      existing,
    );
    assert.equal(hit1?.type, 'instructor');

    // 11:00-12:00 vs 12:00-13:00 -> ALLOW (back-to-back)
    assert.equal(
      findOverlap(
        { date: '2026-12-25', start_time: '12:00', end_time: '13:00', instructor: 'i1', vehicle: 'v2', learner: 'u2' },
        existing,
      ),
      null,
    );

    // 11:00-12:00 vs 10:30-11:30 -> BLOCK
    const hit2 = classifyOverlap(
      { date: '2026-12-25', start_time: '10:30', end_time: '11:30', instructor: 'i1', vehicle: 'v2', learner: 'u2' },
      existing,
    );
    assert.equal(hit2?.type, 'instructor');

    // 11:00-12:00 vs 11:00-12:00 -> BLOCK
    const hit3 = classifyOverlap(
      { date: '2026-12-25', start_time: '11:00', end_time: '12:00', instructor: 'i1', vehicle: 'v2', learner: 'u2' },
      existing,
    );
    assert.equal(hit3?.type, 'instructor');

    // Different instructor same time -> ALLOW
    assert.equal(
      findOverlap(
        { date: '2026-12-25', start_time: '11:00', end_time: '12:00', instructor: 'i2', vehicle: 'v2', learner: 'u2' },
        existing,
      ),
      null,
    );

    // Same instructor different date -> ALLOW
    assert.equal(
      findOverlap(
        { date: '2026-12-26', start_time: '11:00', end_time: '12:00', instructor: 'i1', vehicle: 'v2', learner: 'u2' },
        existing,
      ),
      null,
    );

    // Cancelled existing lesson does NOT block
    assert.equal(
      findOverlap(
        { date: '2026-12-25', start_time: '14:00', end_time: '15:00', instructor: 'i1', vehicle: 'v2', learner: 'u2' },
        existing,
      ),
      null,
    );
  });

  it('produces deterministic 15-char slot lock ids', () => {
    const a = makeLockId('inst:i1:2026-12-25');
    const b = makeLockId('inst:i1:2026-12-25');
    const c = makeLockId('inst:i2:2026-12-25');
    assert.equal(a.length, 15);
    assert.equal(a, b);
    assert.notEqual(a, c);
  });
});
