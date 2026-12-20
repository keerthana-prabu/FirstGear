const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  LATE_CANCEL_HOURS,
  lessonStartIST,
  hoursUntil,
  classifyCancellation,
  validateSkills,
  countCommittedLessons,
  countUsedLessons,
  remainingLessons,
  nextLessonNo,
  lessonsUsedAfterOutcome,
  hasLessonStarted,
} = require('../workflows.js');
const { findFreeCombos, buildSlots } = require('../schedule.js');

describe('workflows cancellation rules', () => {
  it('computes lessonStartIST and hoursUntil explicitly in IST', () => {
    // 2026-12-20 10:00 IST == 2026-12-20 04:30 UTC
    const start = lessonStartIST('2026-12-20', '10:00');
    assert.equal(start.hhmm, '10:00');
    assert.equal(new Date(start.epochMs).toISOString(), '2026-12-20T04:30:00.000Z');
    assert.equal(hoursUntil({ date: '2026-12-20', start_time: '10:00' }, new Date('2026-12-20T01:30:00.000Z')), 3);
  });

  it('classifies exactly 3h as free, <3h as late, and <=0 as not cancellable', () => {
    assert.equal(LATE_CANCEL_HOURS, 3);
    const lesson = { date: '2026-12-20', start_time: '10:00' }; // 04:30 UTC

    const exact3h = classifyCancellation(lesson, new Date('2026-12-20T01:30:00.000Z'));
    assert.equal(exact3h.allowed, true);
    assert.equal(exact3h.status, 'cancelled_free');

    const over3h = classifyCancellation(lesson, new Date('2026-12-20T00:00:00.000Z'));
    assert.equal(over3h.status, 'cancelled_free');

    const justUnder3h = classifyCancellation(lesson, new Date('2026-12-20T01:31:00.000Z'));
    assert.equal(justUnder3h.allowed, true);
    assert.equal(justUnder3h.status, 'cancelled_late');

    const exactStart = classifyCancellation(lesson, new Date('2026-12-20T04:30:00.000Z'));
    assert.equal(exactStart.allowed, false);

    const past = classifyCancellation(lesson, new Date('2026-12-20T05:00:00.000Z'));
    assert.equal(past.allowed, false);
    assert.equal(hasLessonStarted(lesson, new Date('2026-12-20T05:00:00.000Z')), true);
  });
});

describe('workflows validateSkills', () => {
  it('accepts non-empty integer 1..5 map and rejects invalid shapes/values', () => {
    assert.equal(validateSkills({ Braking: 4, Steering: 1, 'Hill start': 5 }).ok, true);
    assert.equal(validateSkills(null).ok, false);
    assert.equal(validateSkills([]).ok, false);
    assert.equal(validateSkills({}).ok, false);
    assert.equal(validateSkills({ '': 3 }).ok, false);
    assert.equal(validateSkills({ Braking: 0 }).ok, false);
    assert.equal(validateSkills({ Braking: 6 }).ok, false);
    assert.equal(validateSkills({ Braking: 3.5 }).ok, false);
    assert.equal(validateSkills({ Braking: '4' }).ok, false);
  });
});

describe('workflows lesson counting & outcomes', () => {
  it('distinguishes committed vs used counts and updates lessons_used per outcome', () => {
    const enrollment = { lessons_total: 10, extra_lessons: 2 };
    const lessons = [
      { status: 'booked' },
      { status: 'completed' },
      { status: 'cancelled_late' },
      { status: 'no_show' },
      { status: 'cancelled_free' },
      { status: 'cancelled_by_school' },
      { status: 'needs_reschedule' },
    ];
    assert.equal(countCommittedLessons(lessons), 4);
    assert.equal(countUsedLessons(lessons), 3);
    assert.equal(remainingLessons(enrollment, lessons), 8);
    assert.equal(nextLessonNo(lessons), 5);

    assert.equal(lessonsUsedAfterOutcome(3, 'completed'), 4);
    assert.equal(lessonsUsedAfterOutcome(3, 'no_show'), 4);
    assert.equal(lessonsUsedAfterOutcome(3, 'cancelled_late'), 4);
    assert.equal(lessonsUsedAfterOutcome(3, 'cancelled_free'), 3);
    assert.equal(lessonsUsedAfterOutcome(3, 'cancelled_by_school'), 3);
    assert.equal(lessonsUsedAfterOutcome(3, 'needs_reschedule'), 3);
  });
});

describe('schedule findFreeCombos and instructor filter', () => {
  const instructors = [
    { id: 'i1', name: 'Meena', gender: 'female', shift: 'morning', vehicle_types: ['car'], active: true },
    { id: 'i2', name: 'Ravi', gender: 'male', shift: 'morning', vehicle_types: ['car'], active: true },
  ];
  const vehicles = [
    { id: 'v1', reg_no: 'MH12 AB 1234', type: 'car', dual_control: true, status: 'available' },
    { id: 'v2', reg_no: 'MH12 CD 5678', type: 'car', dual_control: true, status: 'available' },
  ];

  it('returns all valid instructor+vehicle combos and filters by instructorId', () => {
    const all = findFreeCombos({
      date: '2026-12-22',
      startTime: '09:00',
      lessonMinutes: 45,
      vehicleType: 'car',
      instructors,
      vehicles,
    });
    assert.equal(all.length, 4);
    assert.equal(all[0].instructorId, 'i1');
    assert.equal(all[0].vehicleId, 'v1');

    const onlyRavi = buildSlots({
      date: '2026-12-22',
      lessonMinutes: 45,
      vehicleType: 'car',
      instructorId: 'i2',
      instructors,
      vehicles,
    });
    const free = onlyRavi.filter((s) => s.status === 'free');
    assert.ok(free.length > 0);
    assert.ok(free.every((s) => s.instructorId === 'i2'));
  });
});
