const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  nowInIST,
  todayIST,
  toMinutes,
  toHHMM,
  overlaps,
  buildSlots,
  findOverlap,
} = require('../schedule.js');

const instructors = [
  { id: 'i2', name: 'Ravi Kumar', gender: 'male', shift: 'morning', vehicle_types: ['car', 'scooter'], active: true },
  { id: 'i1', name: 'Meena Patil', gender: 'female', shift: 'morning', vehicle_types: ['car', 'scooter'], active: true },
  { id: 'i3', name: 'Suresh Rao', gender: 'male', shift: 'evening', vehicle_types: ['car'], active: true },
  { id: 'i4', name: 'Inactive', gender: 'female', shift: 'morning', vehicle_types: ['car'], active: false },
];

const vehicles = [
  { id: 'v2', reg_no: 'MH12 CD 5678', type: 'car', dual_control: true, status: 'available' },
  { id: 'v1', reg_no: 'MH12 AB 1234', type: 'car', dual_control: true, status: 'available' },
  { id: 'v3', reg_no: 'MH12 AA 0001', type: 'car', dual_control: false, status: 'available' },
  { id: 'v4', reg_no: 'MH12 XY 4321', type: 'scooter', dual_control: false, status: 'available' },
];

describe('IST and time helpers', () => {
  it('converts UTC timestamp to IST date and minutes explicitly', () => {
    // 2026-12-19 20:00 UTC == 2026-12-20 01:30 IST
    const ref = new Date('2026-12-19T20:00:00.000Z');
    assert.equal(todayIST(ref), '2026-12-20');
    assert.deepEqual(nowInIST(ref), { date: '2026-12-20', minutes: 90, hhmm: '01:30' });
  });

  it('converts HH:MM to minutes and back', () => {
    assert.equal(toMinutes('06:00'), 360);
    assert.equal(toMinutes('13:45'), 825);
    assert.equal(toHHMM(435), '07:15');
    assert.equal(Number.isNaN(toMinutes('25:00')), true);
  });
});

describe('overlaps and findOverlap', () => {
  it('treats touching end-to-start as non-overlapping', () => {
    assert.equal(overlaps(540, 585, 585, 630), false);
    assert.equal(overlaps(585, 630, 540, 585), false);
  });

  it('detects contained and partial overlaps', () => {
    assert.equal(overlaps(540, 600, 550, 590), true);
    assert.equal(overlaps(540, 585, 570, 615), true);
  });

  it('findOverlap checks same date, active status, and matching instructor or vehicle', () => {
    const existing = [
      { id: 'l1', date: '2026-12-22', start_time: '10:00', end_time: '10:45', instructor: 'i1', vehicle: 'v1', status: 'booked' },
      { id: 'l2', date: '2026-12-22', start_time: '11:00', end_time: '11:45', instructor: 'i1', vehicle: 'v1', status: 'cancelled_free' },
    ];
    // Partial overlap with same instructor
    assert.equal(
      findOverlap({ date: '2026-12-22', start_time: '10:30', end_time: '11:15', instructor: 'i1', vehicle: 'v2' }, existing)?.id,
      'l1',
    );
    // Same vehicle overlap with different instructor
    assert.equal(
      findOverlap({ date: '2026-12-22', start_time: '10:15', end_time: '11:00', instructor: 'i2', vehicle: 'v1' }, existing)?.id,
      'l1',
    );
    // Touching slot is allowed
    assert.equal(
      findOverlap({ date: '2026-12-22', start_time: '10:45', end_time: '11:30', instructor: 'i1', vehicle: 'v1' }, existing),
      null,
    );
    // Cancelled lesson does not block
    assert.equal(
      findOverlap({ date: '2026-12-22', start_time: '11:00', end_time: '11:45', instructor: 'i1', vehicle: 'v1' }, existing),
      null,
    );
  });
});

describe('buildSlots', () => {
  const base = {
    date: '2026-12-22',
    lessonMinutes: 45,
    vehicleType: 'car',
    genderPreference: 'any',
    instructors,
    vehicles,
    lessons: [],
    leaves: [],
  };

  it('picks instructors and vehicles deterministically (Meena + MH12 AB 1234)', () => {
    const slots = buildSlots(base);
    const first = slots[0];
    assert.equal(first.start, '06:00');
    assert.equal(first.end, '06:45');
    assert.equal(first.status, 'free');
    assert.equal(first.instructorId, 'i1');
    assert.equal(first.instructorName, 'Meena');
    assert.equal(first.vehicleId, 'v1');
  });

  it('respects shift boundaries (evening instructor only starts at 13:00+)', () => {
    const slots = buildSlots({ ...base, instructors: [instructors[2]] });
    const at1230 = slots.find((s) => s.start === '12:30');
    const at1300 = slots.find((s) => s.start === '13:00');
    const at1930 = slots.find((s) => s.start === '19:30'); // would end 20:15 > 20:00
    assert.equal(at1230.status, 'taken');
    assert.equal(at1300.status, 'free');
    assert.equal(at1930, undefined);
  });

  it('blocks instructor on approved leave only', () => {
    const approved = buildSlots({
      ...base,
      instructors: [instructors[1]],
      leaves: [{ instructor: 'i1', from_date: '2026-12-21 00:00:00.000Z', to_date: '2026-12-23 00:00:00.000Z', status: 'approved' }],
    });
    assert.ok(approved.every((s) => s.status === 'taken'));

    const pending = buildSlots({
      ...base,
      instructors: [instructors[1]],
      leaves: [{ instructor: 'i1', from_date: '2026-12-22', to_date: '2026-12-22', status: 'pending' }],
    });
    assert.equal(pending[0].status, 'free');
  });

  it('applies gender preference and scooter vs car dual-control rule', () => {
    const femaleOnly = buildSlots({ ...base, genderPreference: 'female' });
    assert.equal(femaleOnly[0].instructorName, 'Meena');

    const noDualControl = buildSlots({ ...base, vehicles: [vehicles[2]] });
    assert.ok(noDualControl.every((s) => s.status === 'taken'));

    const scooterSlots = buildSlots({ ...base, vehicleType: 'scooter', lessonMinutes: 30 });
    assert.equal(scooterSlots[0].vehicleId, 'v4');
    assert.equal(scooterSlots[0].end, '06:30');
  });

  it('handles busy instructor and busy vehicle independently', () => {
    const busyMeena = buildSlots({
      ...base,
      lessons: [{ id: 'l1', date: '2026-12-22', start_time: '06:00', end_time: '06:45', instructor: 'i1', vehicle: 'v1', status: 'booked' }],
    });
    // At 06:00 Meena is busy so Ravi + v2 gets 06:00-06:45.
    assert.equal(busyMeena[0].status, 'free');
    assert.equal(busyMeena[0].instructorId, 'i2');
    assert.equal(busyMeena[0].vehicleId, 'v2');

    // Overlapping 06:30 slot must NOT double-show Ravi (either skipped or assigned to another free instructor).
    const at0630 = busyMeena.find((s) => s.start === '06:30');
    assert.ok(!at0630 || at0630.instructorId !== 'i2');

    // If both vehicles are busy at 06:00, slot is taken.
    const allVehiclesBusy = buildSlots({
      ...base,
      lessons: [
        { id: 'l1', date: '2026-12-22', start_time: '06:00', end_time: '06:45', instructor: 'i1', vehicle: 'v1', status: 'booked' },
        { id: 'l2', date: '2026-12-22', start_time: '06:00', end_time: '06:45', instructor: 'i3', vehicle: 'v2', status: 'completed' },
      ],
    });
    assert.equal(allVehiclesBusy[0].status, 'taken');
  });

  it('omits past slots on today (IST)', () => {
    const slots = buildSlots({ ...base, nowMinutesIfToday: 600 }); // 10:00
    assert.equal(slots[0].start, '10:30');
  });

  it('never displays overlapping free slots for the same instructor (Aadhya 11:30-12:30 & Diya scenario)', () => {
    const aadhya = { id: 'aadhya', name: 'Aadhya', gender: 'female', shift: 'both', vehicle_types: ['car'], active: true };
    const diya = { id: 'diya', name: 'Diya', gender: 'female', shift: 'both', vehicle_types: ['car'], active: true };
    const cars = [
      { id: 'c1', reg_no: 'MH12 AB 1111', type: 'car', dual_control: true, status: 'available' },
      { id: 'c2', reg_no: 'MH12 CD 2222', type: 'car', dual_control: true, status: 'available' },
    ];

    // 1. Even with NO bookings yet, no instructor is ever displayed on two overlapping free slots.
    const emptySlots = buildSlots({
      date: '2026-12-25',
      lessonMinutes: 60,
      vehicleType: 'car',
      instructors: [aadhya, diya],
      vehicles: cars,
      lessons: [],
      leaves: [],
    });
    const freeEmpty = emptySlots.filter((s) => s.status === 'free');
    for (let i = 0; i < freeEmpty.length; i++) {
      for (let j = i + 1; j < freeEmpty.length; j++) {
        if (freeEmpty[i].instructorId === freeEmpty[j].instructorId) {
          assert.equal(
            overlaps(
              toMinutes(freeEmpty[i].start),
              toMinutes(freeEmpty[i].end),
              toMinutes(freeEmpty[j].start),
              toMinutes(freeEmpty[j].end),
            ),
            false,
            `Instructor ${freeEmpty[i].instructorName} shown on overlapping slots ${freeEmpty[i].start}-${freeEmpty[i].end} and ${freeEmpty[j].start}-${freeEmpty[j].end}`,
          );
        }
      }
    }

    // 2. When Aadhya is booked 11:30-12:30 (single-instructor view matching exact user table):
    const aadhyaBooked = [{
      id: 'l1',
      date: '2026-12-25',
      start_time: '11:30',
      end_time: '12:30',
      instructor: 'aadhya',
      vehicle: 'c1',
      status: 'booked',
    }];
    const aadhyaOnly = buildSlots({
      date: '2026-12-25',
      lessonMinutes: 60,
      vehicleType: 'car',
      instructorId: 'aadhya',
      instructors: [aadhya, diya],
      vehicles: cars,
      lessons: aadhyaBooked,
      leaves: [],
    });
    assert.equal(aadhyaOnly.find((s) => s.start === '11:00').status, 'taken');
    assert.equal(aadhyaOnly.find((s) => s.start === '11:30').status, 'taken');
    assert.equal(aadhyaOnly.find((s) => s.start === '12:00').status, 'taken');
    assert.equal(aadhyaOnly.find((s) => s.start === '12:30').status, 'free');
    assert.equal(aadhyaOnly.find((s) => s.start === '12:30').instructorName, 'Aadhya');
    assert.equal(aadhyaOnly.find((s) => s.start === '13:00'), undefined, '13:00-14:00 overlaps 12:30-13:30 for Aadhya');
    assert.equal(aadhyaOnly.find((s) => s.start === '13:30').status, 'free');
    assert.equal(aadhyaOnly.find((s) => s.start === '13:30').instructorName, 'Aadhya');

    // 3. With Any Instructor view, Aadhya is NEVER shown at 11:00, 11:30, or 12:00, while Diya IS offered!
    const anyView = buildSlots({
      date: '2026-12-25',
      lessonMinutes: 60,
      vehicleType: 'car',
      instructors: [aadhya, diya],
      vehicles: cars,
      lessons: aadhyaBooked,
      leaves: [],
    });
    for (const s of anyView.filter((x) => x.status === 'free')) {
      if (s.instructorId === 'aadhya') {
        assert.equal(
          overlaps(toMinutes(s.start), toMinutes(s.end), toMinutes('11:30'), toMinutes('12:30')),
          false,
          `Aadhya must never be offered on overlapping slot ${s.start}-${s.end}`,
        );
      }
    }
    // No instructor may ever appear on two overlapping free slots across the entire day.
    const freeAny = anyView.filter((x) => x.status === 'free');
    for (let i = 0; i < freeAny.length; i++) {
      for (let j = i + 1; j < freeAny.length; j++) {
        if (freeAny[i].instructorId === freeAny[j].instructorId) {
          assert.equal(
            overlaps(
              toMinutes(freeAny[i].start),
              toMinutes(freeAny[i].end),
              toMinutes(freeAny[j].start),
              toMinutes(freeAny[j].end),
            ),
            false,
            `Instructor ${freeAny[i].instructorName} overlapped self: ${freeAny[i].start}-${freeAny[i].end} vs ${freeAny[j].start}-${freeAny[j].end}`,
          );
        }
      }
    }
    // Diya is genuinely free during Aadhya's 11:30-12:30 booking and is offered instead.
    assert.ok(
      freeAny.some((s) => s.instructorId === 'diya' && overlaps(toMinutes(s.start), toMinutes(s.end), toMinutes('11:30'), toMinutes('12:30'))),
      'Diya should be offered as an available alternative while Aadhya is booked 11:30-12:30',
    );
  });
});
