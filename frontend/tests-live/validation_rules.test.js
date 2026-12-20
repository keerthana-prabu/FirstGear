// Live integration tests for FirstGear validation corrections:
// 1. Strict 18+ minimum age restriction on registration and enrolment
// 2. Refresher course restricted strictly to valid unexpired licence holders
// 3. Instructor overlap prevention including back-to-back, reschedule, cancelled,
//    direct PATCH updates, AND real simultaneous concurrent booking requests!

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startThrowawayPocketBase,
  runSeedScript,
  apiFetch,
  randomEmail,
  randomPassword,
  offsetDateIST,
} from './harness.js';
import {
  AGE_RESTRICTION_MESSAGE,
  REFRESHER_ELIGIBILITY_MESSAGE,
  INSTRUCTOR_OVERLAP_MESSAGE,
} from '../src/lib/constants.js';
import { todayIST } from '../src/lib/authValidation.js';

function shiftYears(isoDate, deltaYears) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${y + deltaYears}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addDaysISO(isoDate, days) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

describe('FirstGear validation rules live suite', () => {
  let ctx;
  let adminTok;
  let meena;
  let ravi;
  let swift;
  let i10;
  let carCourse;
  let refresherCourse;
  const dateA = offsetDateIST(3);
  const dateB = offsetDateIST(4);
  const dateConc = offsetDateIST(5);
  const today = todayIST();

  async function createAuthLearner({ dob, prefix = 'val', hasLicence = false, licenceNumber = '', licenceExpiry = '' }) {
    const email = randomEmail(prefix);
    const password = randomPassword();
    const res = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      body: {
        name: `Test ${prefix}`,
        email,
        phone: '9876500123',
        role: 'learner',
        dob,
        password,
        passwordConfirm: password,
      },
    });
    if (!res.ok) return { ok: false, res };

    const auth = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: email, password },
    });
    assert.equal(auth.ok, true, auth.text);
    const token = auth.json.token;
    const id = auth.json.record.id;

    if (hasLicence) {
      const p = await apiFetch('/api/collections/learner_profiles/records', {
        method: 'POST',
        token,
        body: {
          user: id,
          dob,
          has_licence: true,
          licence_number: licenceNumber,
          licence_type: 'LMV',
          licence_expiry: licenceExpiry,
        },
      });
      assert.equal(p.ok, true, p.text);
    }

    return { ok: true, id, email, password, token };
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    const seedRes = await runSeedScript(ctx);
    assert.equal(seedRes.status, 0, `seed failed: ${seedRes.stderr}`);

    const adminAuth = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: 'admin@firstgear.test', password: ctx.seedUserPassword },
    });
    adminTok = adminAuth.json.token;

    const courses = (await apiFetch('/api/collections/courses/records', { token: ctx.superuserToken })).json.items;
    carCourse = courses.find((c) => c.name === 'Car Learner');
    refresherCourse = courses.find((c) => c.name === 'Refresher');
    const insts = (await apiFetch('/api/collections/instructors/records?expand=user', { token: ctx.superuserToken })).json.items;
    meena = insts.find((i) => i.expand?.user?.name === 'Meena');
    ravi = insts.find((i) => i.expand?.user?.name === 'Ravi');
    const vehs = (await apiFetch('/api/collections/vehicles/records', { token: ctx.superuserToken })).json.items;
    swift = vehs.find((v) => v.model === 'Swift');
    i10 = vehs.find((v) => v.model === 'i10');
    assert.ok(carCourse && refresherCourse && meena && ravi && swift && i10);
  });

  after(async () => {
    if (ctx) await ctx.cleanup();
  });

  it('1. enforces 18+ minimum age restriction on registration and enrolment', async () => {
    // 17 years old -> BLOCK
    const r17 = await createAuthLearner({ dob: shiftYears(today, -17), prefix: 'age17' });
    assert.equal(r17.ok, false);
    assert.equal(r17.res.status, 400);
    assert.equal(r17.res.json.message, AGE_RESTRICTION_MESSAGE);

    // 17 years and 364 days -> BLOCK
    const dob17y364d = addDaysISO(shiftYears(today, -18), 1);
    const rAlmost = await createAuthLearner({ dob: dob17y364d, prefix: 'age17_364' });
    assert.equal(rAlmost.ok, false);
    assert.equal(rAlmost.res.json.message, AGE_RESTRICTION_MESSAGE);

    // Future DOB -> BLOCK
    const rFuture = await createAuthLearner({ dob: addDaysISO(today, 30), prefix: 'ageFuture' });
    assert.equal(rFuture.ok, false);
    assert.equal(rFuture.res.status, 400);

    // Missing DOB -> BLOCK
    const rMissing = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      body: {
        name: 'No Dob',
        email: randomEmail('nodob'),
        phone: '9876500199',
        role: 'learner',
        password: randomPassword(),
        passwordConfirm: randomPassword(),
      },
    });
    assert.equal(rMissing.ok, false);
    assert.equal(rMissing.status, 400);

    // Exactly 18 years old -> ALLOW
    const exact18 = await createAuthLearner({ dob: shiftYears(today, -18), prefix: 'age18exact' });
    assert.equal(exact18.ok, true);

    // Above 18 years -> ALLOW
    const older = await createAuthLearner({ dob: shiftYears(today, -25), prefix: 'age25' });
    assert.equal(older.ok, true);
  });

  it('2. restricts Refresher course & standalone booking to valid unexpired licence holders', async () => {
    const adultDob = shiftYears(today, -25);

    // No licence -> BLOCK on enrol & availability & booking
    const noLic = await createAuthLearner({ dob: adultDob, prefix: 'refNoLic' });
    const enrolNoLic = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token: noLic.token,
      body: { course: refresherCourse.id, method: 'upi' },
    });
    assert.equal(enrolNoLic.status, 403);
    assert.equal(enrolNoLic.json.message, REFRESHER_ELIGIBILITY_MESSAGE);

    // Checkbox-only bypass attempt (has_licence: true with no number/expiry) -> BLOCK
    const checkboxBypass = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: noLic.token,
      body: {
        lesson_type: 'refresher',
        vehicle_type: 'car',
        has_licence: true,
        date: dateA,
        start_time: '08:00',
        instructor: meena.id,
        vehicle: swift.id,
      },
    });
    assert.equal(checkboxBypass.status, 403);
    assert.equal(checkboxBypass.json.message, REFRESHER_ELIGIBILITY_MESSAGE);

    // Expired licence -> BLOCK
    const expLic = await createAuthLearner({
      dob: adultDob,
      prefix: 'refExpired',
      hasLicence: true,
      licenceNumber: 'MH12 20190011111',
      licenceExpiry: addDaysISO(today, -1),
    });
    const bookExp = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: expLic.token,
      body: {
        lesson_type: 'refresher',
        vehicle_type: 'car',
        date: dateA,
        start_time: '08:00',
        instructor: meena.id,
        vehicle: swift.id,
      },
    });
    assert.equal(bookExp.status, 403);
    assert.equal(bookExp.json.message, REFRESHER_ELIGIBILITY_MESSAGE);

    // Valid unexpired licence -> ALLOW standalone refresher booking
    const validLic = await createAuthLearner({
      dob: adultDob,
      prefix: 'refValid',
      hasLicence: true,
      licenceNumber: 'MH12 20220099999',
      licenceExpiry: addDaysISO(today, 365),
    });
    const bookValid = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: validLic.token,
      body: {
        lesson_type: 'refresher',
        vehicle_type: 'car',
        date: dateA,
        start_time: '08:00',
        instructor: meena.id,
        vehicle: swift.id,
        payment_method: 'upi',
      },
    });
    assert.equal(bookValid.status, 200, bookValid.text);
    assert.equal(bookValid.json.lesson_type, 'refresher');
    assert.equal(bookValid.json.start_time, '08:00');
    assert.equal(bookValid.json.end_time, '09:00');
  });

  it('3. strictly prevents instructor overlapping bookings across create, reschedule, cancel, and concurrent requests', async () => {
    const adultDob = shiftYears(today, -24);
    const l1User = await createAuthLearner({ dob: adultDob, prefix: 'ov1' });
    const l2User = await createAuthLearner({ dob: adultDob, prefix: 'ov2' });
    const l3User = await createAuthLearner({ dob: adultDob, prefix: 'ov3' });

    const enr1 = (await apiFetch('/api/fg/enrol', { method: 'POST', token: l1User.token, body: { course: carCourse.id, method: 'upi' } })).json.enrollment;
    const enr2 = (await apiFetch('/api/fg/enrol', { method: 'POST', token: l2User.token, body: { course: carCourse.id, method: 'upi' } })).json.enrollment;
    const enr3 = (await apiFetch('/api/fg/enrol', { method: 'POST', token: l3User.token, body: { course: carCourse.id, method: 'upi' } })).json.enrollment;

    // Lesson 1: Meena 11:00 - 12:00 on dateA
    const book1 = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l1User.token,
      body: { enrollment: enr1.id, date: dateA, start_time: '11:00', instructor: meena.id, vehicle: swift.id },
    });
    assert.equal(book1.status, 200, book1.text);

    // 11:30 - 12:30 same instructor -> BLOCK with exact message
    const ovAfter = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l2User.token,
      body: { enrollment: enr2.id, date: dateA, start_time: '11:30', instructor: meena.id, vehicle: i10.id },
    });
    assert.equal(ovAfter.status, 400);
    assert.equal(ovAfter.json.message, INSTRUCTOR_OVERLAP_MESSAGE);

    // 10:30 - 11:30 same instructor -> BLOCK
    const ovBefore = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l2User.token,
      body: { enrollment: enr2.id, date: dateA, start_time: '10:30', instructor: meena.id, vehicle: i10.id },
    });
    assert.equal(ovBefore.status, 400);
    assert.equal(ovBefore.json.message, INSTRUCTOR_OVERLAP_MESSAGE);

    // 11:00 - 12:00 exact duplicate same instructor -> BLOCK
    const ovExact = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l2User.token,
      body: { enrollment: enr2.id, date: dateA, start_time: '11:00', instructor: meena.id, vehicle: i10.id },
    });
    assert.equal(ovExact.status, 400);
    assert.equal(ovExact.json.message, INSTRUCTOR_OVERLAP_MESSAGE);

    // Back-to-back 12:00 - 13:00 same instructor -> ALLOW
    const b2b = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l2User.token,
      body: { enrollment: enr2.id, date: dateA, start_time: '12:00', instructor: meena.id, vehicle: i10.id },
    });
    assert.equal(b2b.status, 200, b2b.text);

    // Different instructor (Ravi) at 11:00 - 12:00 same date -> ALLOW
    const diffInst = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l3User.token,
      body: { enrollment: enr3.id, date: dateA, start_time: '11:00', instructor: ravi.id, vehicle: i10.id },
    });
    assert.equal(diffInst.status, 200, diffInst.text);

    // Same instructor on different date (dateB) at 11:00 - 12:00 -> ALLOW
    const diffDate = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l1User.token,
      body: { enrollment: enr1.id, date: dateB, start_time: '11:00', instructor: meena.id, vehicle: swift.id },
    });
    assert.equal(diffDate.status, 200, diffDate.text);

    // Rescheduling diffDate into occupied 11:30 slot for Meena on dateA -> BLOCK
    const reschedConflict = await apiFetch('/api/fg/reschedule-lesson', {
      method: 'POST',
      token: l1User.token,
      body: { lesson: diffDate.json.id, date: dateA, start_time: '11:30', instructor: meena.id, vehicle: swift.id },
    });
    assert.equal(reschedConflict.status, 400);
    assert.equal(reschedConflict.json.message, INSTRUCTOR_OVERLAP_MESSAGE);

    // Direct admin PATCH into overlapping slot -> BLOCK
    const patchConflict = await apiFetch(`/api/collections/lessons/records/${diffDate.json.id}`, {
      method: 'PATCH',
      token: adminTok,
      body: { date: dateA, start_time: '11:30', end_time: '12:30', instructor: meena.id },
    });
    assert.equal(patchConflict.status, 400);
    assert.equal(patchConflict.json.message, INSTRUCTOR_OVERLAP_MESSAGE);

    // Cancel Lesson 1 -> 11:00-12:00 becomes free again
    const cancelRes = await apiFetch('/api/fg/cancel-lesson', {
      method: 'POST',
      token: l1User.token,
      body: { lesson: book1.json.id },
    });
    assert.equal(cancelRes.status, 200, cancelRes.text);

    const rebookAfterCancel = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: l1User.token,
      body: { enrollment: enr1.id, date: dateA, start_time: '11:00', instructor: meena.id, vehicle: swift.id },
    });
    assert.equal(rebookAfterCancel.status, 200, rebookAfterCancel.text);

    // CONCURRENT race test: simultaneous 11:00-12:00 AND 11:30-12:30 for Meena on dateConc!
    const [raceA, raceB] = await Promise.all([
      apiFetch('/api/fg/book-lesson', {
        method: 'POST',
        token: l1User.token,
        body: { enrollment: enr1.id, date: dateConc, start_time: '11:00', instructor: meena.id, vehicle: swift.id },
      }),
      apiFetch('/api/fg/book-lesson', {
        method: 'POST',
        token: l2User.token,
        body: { enrollment: enr2.id, date: dateConc, start_time: '11:30', instructor: meena.id, vehicle: i10.id },
      }),
    ]);

    const okCount = [raceA, raceB].filter((r) => r.status === 200).length;
    const failRes = [raceA, raceB].filter((r) => r.status !== 200);
    assert.equal(okCount, 1, `Expected exactly 1 concurrent booking to succeed, got A=${raceA.status} B=${raceB.status}`);
    assert.equal(failRes.length, 1);
    assert.equal(failRes[0].json?.message, INSTRUCTOR_OVERLAP_MESSAGE);
  });
});
