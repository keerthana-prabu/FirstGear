// Live PocketBase test suite for Scenarios A–F:
// A: Same instructor overlapping booking (11:30-12:30 vs 12:00-13:00) -> BLOCK
// B: Back-to-back booking (11:30-12:30 vs 12:30-13:30) -> ALLOW
// C: Different instructors (Aadhya 11:30-12:30, Diya 12:00-13:00) -> ALLOW both
// D: Instructor availability UI API never offers Aadhya on overlapping slots
// E: Cancelled booking frees the slot again
// F: Concurrent overlapping requests for same instructor -> only 1 succeeds

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startThrowawayPocketBase,
  apiFetch,
  randomEmail,
  randomPassword,
  offsetDateIST,
} from './harness.js';
import { INSTRUCTOR_OVERLAP_MESSAGE } from '../src/lib/constants.js';

function overlaps(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}
function toMins(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

describe('Instructor-specific slot availability (Scenarios A–F)', () => {
  let ctx;
  let carCourse;
  let aadhya;
  let diya;
  let car1;
  let car2;
  let learner1;
  let learner2;
  let enr1;
  let enr2;
  const targetDate = offsetDateIST(3);
  const concDate = offsetDateIST(4);

  async function createLearnerWithEnrollment(prefix) {
    const email = randomEmail(prefix);
    const password = randomPassword();
    const u = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      body: { name: prefix, email, phone: '9876540001', role: 'learner', dob: '1999-05-10', password, passwordConfirm: password },
    });
    assert.equal(u.ok, true, u.text);
    const auth = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: email, password },
    });
    const token = auth.json.token;
    const enr = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token,
      body: { course: carCourse.id, method: 'upi' },
    });
    assert.equal(enr.ok, true, enr.text);
    return { id: u.json.id, token, enrollment: enr.json.enrollment };
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    carCourse = (await apiFetch('/api/collections/courses/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { name: 'Car Learner', vehicle_type: 'car', price: 7500, price_type: 'fixed', lessons_count: 20, lesson_minutes: 60 },
    })).json;

    car1 = (await apiFetch('/api/collections/vehicles/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { reg_no: 'MH12 AA 1111', model: 'Swift', type: 'car', dual_control: true, status: 'available' },
    })).json;
    car2 = (await apiFetch('/api/collections/vehicles/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { reg_no: 'MH12 BB 2222', model: 'i10', type: 'car', dual_control: true, status: 'available' },
    })).json;

    const uA = (await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { name: 'Aadhya Rao', email: 'aadhya@firstgear.test', phone: '9800001001', role: 'instructor', dob: '1990-01-01', password: ctx.seedUserPassword, passwordConfirm: ctx.seedUserPassword },
    })).json;
    aadhya = (await apiFetch('/api/collections/instructors/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { user: uA.id, gender: 'female', shift: 'both', vehicle_types: ['car'], hourly_rate: 500, active: true },
    })).json;

    const uD = (await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { name: 'Diya Nair', email: 'diya@firstgear.test', phone: '9800001002', role: 'instructor', dob: '1992-01-01', password: ctx.seedUserPassword, passwordConfirm: ctx.seedUserPassword },
    })).json;
    diya = (await apiFetch('/api/collections/instructors/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { user: uD.id, gender: 'female', shift: 'both', vehicle_types: ['car'], hourly_rate: 500, active: true },
    })).json;

    learner1 = await createLearnerWithEnrollment('slotL1');
    learner2 = await createLearnerWithEnrollment('slotL2');
    enr1 = learner1.enrollment;
    enr2 = learner2.enrollment;
  });

  after(async () => {
    if (ctx) await ctx.cleanup();
  });

  it('D (before booking): never displays overlapping free slots for the same instructor', async () => {
    const instDir = await apiFetch('/api/fg/instructors?vehicle_type=car', { token: learner1.token });
    assert.equal(instDir.status, 200);
    assert.equal(instDir.json.items.length, 2);
    assert.equal('email' in instDir.json.items[0], false);

    const avail = await apiFetch(`/api/fg/availability?enrollment=${enr1.id}&date=${targetDate}`, { token: learner1.token });
    assert.equal(avail.status, 200);
    const free = avail.json.slots.filter((s) => s.status === 'free');
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        if (free[i].instructorId === free[j].instructorId) {
          assert.equal(
            overlaps(toMins(free[i].start), toMins(free[i].end), toMins(free[j].start), toMins(free[j].end)),
            false,
            `Duplicate overlapping display for ${free[i].instructorName}: ${free[i].start}-${free[i].end} vs ${free[j].start}-${free[j].end}`,
          );
        }
      }
    }
  });

  it('A, B, C, D, E: Aadhya 11:30-12:30 blocks overlaps, allows back-to-back, allows Diya at 12:00, and frees on cancel', async () => {
    // Book Aadhya 11:30-12:30 for learner1
    const bookedA = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: learner1.token,
      body: { enrollment: enr1.id, date: targetDate, start_time: '11:30', instructor: aadhya.id, vehicle: car1.id },
    });
    assert.equal(bookedA.status, 200, bookedA.text);

    // Scenario D: Open availability filtered to Aadhya
    const aadhyaAvail = await apiFetch(
      `/api/fg/availability?enrollment=${enr2.id}&date=${targetDate}&instructor=${aadhya.id}`,
      { token: learner2.token },
    );
    const byStart = new Map(aadhyaAvail.json.slots.map((s) => [s.start, s]));
    assert.equal(byStart.get('11:00').status, 'taken');
    assert.equal(byStart.get('11:30').status, 'taken');
    assert.equal(byStart.get('12:00').status, 'taken');
    assert.equal(byStart.get('12:30').status, 'free');
    assert.equal(byStart.get('12:30').instructorName, 'Aadhya');
    assert.equal(byStart.get('13:30').status, 'free');

    // Scenario A: Same instructor overlapping 12:00-13:00 -> BLOCK
    const overlapA = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: learner2.token,
      body: { enrollment: enr2.id, date: targetDate, start_time: '12:00', instructor: aadhya.id, vehicle: car2.id },
    });
    assert.equal(overlapA.status, 400);
    assert.equal(overlapA.json.message, INSTRUCTOR_OVERLAP_MESSAGE);

    // Scenario C: Different instructor (Diya) at 12:00-13:00 -> ALLOW
    const bookedDiya = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: learner2.token,
      body: { enrollment: enr2.id, date: targetDate, start_time: '12:00', instructor: diya.id, vehicle: car2.id },
    });
    assert.equal(bookedDiya.status, 200, bookedDiya.text);

    // Scenario B: Back-to-back with Aadhya 12:30-13:30 -> ALLOW
    const b2b = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: learner1.token,
      body: { enrollment: enr1.id, date: targetDate, start_time: '12:30', instructor: aadhya.id, vehicle: car1.id },
    });
    assert.equal(b2b.status, 200, b2b.text);

    // Scenario E: Cancel Aadhya's 11:30-12:30 -> 11:30 becomes available again for Aadhya
    const cancelRes = await apiFetch('/api/fg/cancel-lesson', {
      method: 'POST',
      token: learner1.token,
      body: { lesson: bookedA.json.id },
    });
    assert.equal(cancelRes.status, 200, cancelRes.text);

    const afterCancel = await apiFetch(
      `/api/fg/availability?enrollment=${enr1.id}&date=${targetDate}&instructor=${aadhya.id}`,
      { token: learner1.token },
    );
    const acMap = new Map(afterCancel.json.slots.map((s) => [s.start, s]));
    // 11:00-12:00 (previously blocked by 11:30-12:30) is free again for Aadhya.
    assert.equal(acMap.get('11:00').status, 'free');
    assert.equal(acMap.get('11:00').instructorName, 'Aadhya');
    // 11:30-12:30 is omitted from duplicate overlapping UI display while 11:00-12:00 shows Aadhya,
    // AND can actually be re-booked on the backend because the cancelled lesson no longer blocks it!
    const rebook = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: learner1.token,
      body: { enrollment: enr1.id, date: targetDate, start_time: '11:30', instructor: aadhya.id, vehicle: car1.id },
    });
    assert.equal(rebook.status, 200, rebook.text);
  });

  it('F: concurrent overlapping requests for same instructor allow only 1 booking', async () => {
    const [r1, r2] = await Promise.all([
      apiFetch('/api/fg/book-lesson', {
        method: 'POST',
        token: learner1.token,
        body: { enrollment: enr1.id, date: concDate, start_time: '11:30', instructor: aadhya.id, vehicle: car1.id },
      }),
      apiFetch('/api/fg/book-lesson', {
        method: 'POST',
        token: learner2.token,
        body: { enrollment: enr2.id, date: concDate, start_time: '12:00', instructor: aadhya.id, vehicle: car2.id },
      }),
    ]);
    const okCount = [r1, r2].filter((r) => r.status === 200).length;
    const failed = [r1, r2].filter((r) => r.status !== 200);
    assert.equal(okCount, 1, `Expected 1 success, got r1=${r1.status}, r2=${r2.status}`);
    assert.equal(failed[0].json.message, INSTRUCTOR_OVERLAP_MESSAGE);
  });
});
