const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  REASSIGNMENT_PROMPT_MESSAGE,
  validateCashPaymentRecord,
  validateCashConfirmation,
  validateReassignmentDecision,
  isShiftValid,
  isLessonTypeValid,
} = require('../features.js');
const { buildSlots, findOverlap, isWithinShift, ONE_HOUR_MINUTES } = require('../schedule.js');

describe('feature updates pure helpers', () => {
  it('enforces exact reassignment consent prompt text and decision validation', () => {
    assert.equal(
      REASSIGNMENT_PROMPT_MESSAGE,
      'Your driving lesson instructor has been proposed for reassignment. Are you comfortable with the new instructor?',
    );
    assert.deepEqual(validateReassignmentDecision('accept'), {
      ok: true,
      decision: 'accept',
      nextStatus: 'accepted',
    });
    assert.deepEqual(validateReassignmentDecision('decline'), {
      ok: true,
      decision: 'decline',
      nextStatus: 'declined',
    });
    assert.equal(validateReassignmentDecision('maybe').ok, false);
  });

  it('supports morning, evening, and both shifts cleanly', () => {
    assert.equal(ONE_HOUR_MINUTES, 60);
    assert.equal(isShiftValid('morning'), true);
    assert.equal(isShiftValid('evening'), true);
    assert.equal(isShiftValid('both'), true);
    assert.equal(isShiftValid('night'), false);

    assert.equal(isWithinShift('morning', 360, 420), true);
    assert.equal(isWithinShift('morning', 750, 810), false);
    assert.equal(isWithinShift('evening', 780, 840), true);
    assert.equal(isWithinShift('evening', 720, 780), false);
    assert.equal(isWithinShift('both', 360, 420), true);
    assert.equal(isWithinShift('both', 780, 840), true);
    assert.equal(isWithinShift('both', 1140, 1200), true);
    assert.equal(isWithinShift('both', 1170, 1230), false);
  });

  it('prevents overlapping bookings for learners as well as instructors and vehicles', () => {
    const existing = [
      { id: 'l1', date: '2026-12-25', start_time: '09:00', end_time: '10:00', instructor: 'i1', vehicle: 'v1', learner: 'u1', status: 'booked' },
    ];
    // Same learner, different instructor and vehicle, overlapping 09:30-10:30
    const overlap = findOverlap(
      { date: '2026-12-25', start_time: '09:30', end_time: '10:30', instructor: 'i2', vehicle: 'v2', learner: 'u1' },
      existing,
    );
    assert.equal(overlap?.id, 'l1');

    // buildSlots marks slot taken for learner who already has a lesson at that time
    const slots = buildSlots({
      date: '2026-12-25',
      lessonMinutes: 60,
      vehicleType: 'car',
      learnerId: 'u1',
      instructors: [
        { id: 'i1', name: 'Meena', gender: 'female', shift: 'both', vehicle_types: ['car'], active: true },
        { id: 'i2', name: 'Ravi', gender: 'male', shift: 'both', vehicle_types: ['car'], active: true },
      ],
      vehicles: [
        { id: 'v1', reg_no: 'MH12 AB 1234', type: 'car', dual_control: true, status: 'available' },
        { id: 'v2', reg_no: 'MH12 CD 5678', type: 'car', dual_control: true, status: 'available' },
      ],
      lessons: existing,
    });
    assert.equal(slots.find((s) => s.start === '09:00').status, 'taken');
    assert.equal(slots.find((s) => s.start === '09:30').status, 'taken');
    assert.equal(slots.find((s) => s.start === '10:00').status, 'free');
    assert.equal(slots.find((s) => s.start === '10:00').end, '11:00');
  });

  it('validates cash payment recording and confirmation and prevents duplicates', () => {
    assert.equal(
      validateCashPaymentRecord({ learnerId: 'u1', amount: 3500, paidDate: '2026-12-25', reference: 'RCPT-1', existingRef: false }).ok,
      true,
    );
    assert.equal(
      validateCashPaymentRecord({ learnerId: 'u1', amount: 3500, paidDate: '2026-12-25', reference: 'RCPT-1', existingRef: true }).ok,
      false,
    );
    assert.equal(
      validateCashPaymentRecord({ learnerId: 'u1', amount: 0, paidDate: '2026-12-25', reference: 'RCPT-2' }).ok,
      false,
    );
    assert.equal(
      validateCashPaymentRecord({
        learnerId: 'u1',
        amount: 5000,
        paidDate: '2026-12-25',
        reference: 'RCPT-3',
        enrollment: { learner: 'u1', amount_total: 7500, amount_paid: 4000 },
      }).ok,
      false,
    );

    assert.equal(
      validateCashConfirmation({ payment: { method: 'cash', status: 'pending', reference: '' }, reference: 'RCPT-10' }).ok,
      true,
    );
    assert.equal(
      validateCashConfirmation({ payment: { method: 'cash', status: 'paid', reference: 'RCPT-10' }, reference: 'RCPT-10' }).ok,
      false,
    );
    assert.equal(
      validateCashConfirmation({ payment: { method: 'upi', status: 'pending' }, reference: 'RCPT-11' }).ok,
      false,
    );
  });

  it('validates lesson types', () => {
    assert.equal(isLessonTypeValid('regular'), true);
    assert.equal(isLessonTypeValid('refresher'), true);
    assert.equal(isLessonTypeValid('practice'), true);
    assert.equal(isLessonTypeValid('trial'), true);
    assert.equal(isLessonTypeValid('unknown'), false);
  });
});
