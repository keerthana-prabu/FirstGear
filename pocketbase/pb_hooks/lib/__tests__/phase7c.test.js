const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  validateReassignRequest,
  toSafeLearnerLesson,
  toSafeParentLearnerSummary,
} = require('../phase7c.js');

const BASE_LESSON = {
  id: 'l1',
  date: '2026-12-25',
  start_time: '09:00',
  end_time: '09:45',
  status: 'booked',
  instructor: 'i1',
  vehicle: 'v1',
};

const INST_A = { id: 'i1', shift: 'morning', vehicle_types: ['car', 'scooter'], active: true };
const INST_B = { id: 'i2', shift: 'morning', vehicle_types: ['car'], active: true };
const INST_EVE = { id: 'i3', shift: 'evening', vehicle_types: ['car'], active: true };
const VEH_CAR_1 = { id: 'v1', type: 'car', dual_control: true, status: 'available' };
const VEH_CAR_2 = { id: 'v2', type: 'car', dual_control: true, status: 'available' };
const VEH_SCOOT = { id: 'v3', type: 'scooter', dual_control: false, status: 'available' };

describe('phase7c validateReassignRequest', () => {
  it('accepts valid reassignment preserving duration and moving needs_reschedule to booked', () => {
    const res = validateReassignRequest({
      lesson: { ...BASE_LESSON, status: 'needs_reschedule' },
      body: { instructor: 'i2', vehicle: 'v2' },
      instructor: INST_B,
      vehicle: VEH_CAR_2,
      existingLessons: [BASE_LESSON],
      requiredVehicleType: 'car',
    });
    assert.deepEqual(res, {
      ok: true,
      date: '2026-12-25',
      start_time: '09:00',
      end_time: '10:00',
      instructorId: 'i2',
      vehicleId: 'v2',
      nextStatus: 'booked',
    });
  });

  it('rejects instructor and vehicle conflicts separately', () => {
    const instConflict = validateReassignRequest({
      lesson: BASE_LESSON,
      body: { instructor: 'i2', vehicle: 'v2' },
      instructor: INST_B,
      vehicle: VEH_CAR_2,
      existingLessons: [
        BASE_LESSON,
        { id: 'l2', date: '2026-12-25', start_time: '09:30', end_time: '10:15', status: 'booked', instructor: 'i2', vehicle: 'v9' },
      ],
      requiredVehicleType: 'car',
    });
    assert.equal(instConflict.ok, false);
    assert.equal(instConflict.code, 'slot_taken');
    assert.match(instConflict.message, /instructor/i);

    const vehConflict = validateReassignRequest({
      lesson: BASE_LESSON,
      body: { instructor: 'i2', vehicle: 'v2' },
      instructor: INST_B,
      vehicle: VEH_CAR_2,
      existingLessons: [
        BASE_LESSON,
        { id: 'l3', date: '2026-12-25', start_time: '09:15', end_time: '10:00', status: 'booked', instructor: 'i9', vehicle: 'v2' },
      ],
      requiredVehicleType: 'car',
    });
    assert.equal(vehConflict.ok, false);
    assert.equal(vehConflict.code, 'slot_taken');
    assert.match(vehConflict.message, /vehicle/i);
  });

  it('allows instructor with both shifts in morning and evening slots', () => {
    const instBoth = { id: 'i4', shift: 'both', vehicle_types: ['car'], active: true };
    const morning = validateReassignRequest({
      lesson: BASE_LESSON,
      body: { instructor: 'i4', vehicle: 'v2', start_time: '07:00' },
      instructor: instBoth,
      vehicle: VEH_CAR_2,
    });
    const evening = validateReassignRequest({
      lesson: BASE_LESSON,
      body: { instructor: 'i4', vehicle: 'v2', start_time: '18:00' },
      instructor: instBoth,
      vehicle: VEH_CAR_2,
    });
    assert.equal(morning.ok, true);
    assert.equal(morning.end_time, '08:00');
    assert.equal(evening.ok, true);
    assert.equal(evening.end_time, '19:00');
  });

  it('enforces shift, leave, vehicle type, dual control, and completed status checks', () => {
    assert.equal(
      validateReassignRequest({
        lesson: { ...BASE_LESSON, status: 'completed' },
        body: { instructor: 'i2', vehicle: 'v2' },
        instructor: INST_B,
        vehicle: VEH_CAR_2,
      }).ok,
      false,
    );
    assert.equal(
      validateReassignRequest({
        lesson: BASE_LESSON,
        body: { instructor: 'i3', vehicle: 'v2' },
        instructor: INST_EVE,
        vehicle: VEH_CAR_2,
      }).ok,
      false,
    );
    assert.equal(
      validateReassignRequest({
        lesson: BASE_LESSON,
        body: { instructor: 'i2', vehicle: 'v2' },
        instructor: INST_B,
        vehicle: VEH_CAR_2,
        leaves: [{ instructor: 'i2', from_date: '2026-12-25', to_date: '2026-12-25', status: 'approved' }],
      }).ok,
      false,
    );
    assert.equal(
      validateReassignRequest({
        lesson: BASE_LESSON,
        body: { instructor: 'i1', vehicle: 'v3' },
        instructor: INST_A,
        vehicle: VEH_SCOOT,
        requiredVehicleType: 'car',
      }).ok,
      false,
    );
  });
});

describe('phase7c safe DTO mappers', () => {
  it('toSafeLearnerLesson omits user PII and keeps fallback', () => {
    const out = toSafeLearnerLesson(
      { id: 'l1', date: '2026-12-25', start_time: '09:00', end_time: '09:45', status: 'booked', lesson_no: 2, pickup: true, pickup_address: 'MG Road', email: 'bad@x.com' },
      { instructorName: 'Meena', vehicleLabel: 'Swift (MH12 AB 1234)', course: { name: 'Car Learner', vehicle_type: 'car', lesson_minutes: 45 } },
    );
    assert.equal(out.instructorName, 'Meena');
    assert.equal('email' in out, false);
    assert.equal('phone' in out, false);

    const fb = toSafeLearnerLesson({ id: 'l2', date: '2026-12-25', start_time: '10:00', end_time: '10:45', status: 'booked' }, {});
    assert.equal(fb.instructorName, 'Your instructor');
  });

  it('toSafeParentLearnerSummary computes balanceDue and excludes KYC documents', () => {
    const s = toSafeParentLearnerSummary({
      userId: 'u1',
      name: 'Asha',
      profile: { stage: 'learning', verification_status: 'verified', id_proof: 'secret.pdf', dob: '2000-01-01', address: 'Hidden' },
      enrollment: { id: 'e1', status: 'active', lessons_total: 20, lessons_used: 4, extra_lessons: 0, amount_total: 7500, amount_paid: 3750 },
      courseName: 'Car Learner',
    });
    assert.equal(s.enrollment.balanceDue, 3750);
    assert.equal('id_proof' in s, false);
    assert.equal('dob' in s, false);
    assert.equal('address' in s, false);
  });
});
