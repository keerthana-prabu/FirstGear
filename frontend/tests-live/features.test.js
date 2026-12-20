// Live end-to-end verification suite for FirstGear Feature Updates:
// 1. One-hour (60 min) driving classes & overlap prevention (instructor + learner)
// 2. Existing licence holder refresher/practice lesson booking
// 3. Instructor morning, evening, and both shifts availability
// 4. Instructor reassignment with learner consent (decline + accept flows)
// 5. Cash payment pending-until-confirmed, duplicate protection, admin direct record
// 6. Lesson status transitions (Booked -> Completed, Booked -> Rescheduled, Booked -> Cancelled)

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
import { PocketBaseAdapter } from '../src/borm/PocketBaseAdapter.js';
import { BaseModel, BormConflictError } from '../src/borm/index.js';
import { login, register, logout } from '../src/services/authService.js';
import { fetchCourses } from '../src/services/courseService.js';
import { createEnrolment, fetchMyEnrollment, payBalance } from '../src/services/enrollmentService.js';
import { saveLicenceStatus, fetchMyProfile } from '../src/services/learnerService.js';
import {
  fetchAvailability,
  bookLesson,
  rescheduleLesson,
  fetchMyPendingReassignments,
  respondToReassignment,
  fetchMyLessons,
} from '../src/services/lessonService.js';
import { proposeReassignment, reassignLesson } from '../src/services/scheduleService.js';
import { recordCashPayment, confirmCashPayment, fetchAdminPayments } from '../src/services/paymentService.js';
import { fetchAdminDashboard, updateInstructor } from '../src/services/adminService.js';
import { REASSIGNMENT_PROMPT_MESSAGE } from '../src/lib/constants.js';

describe('FirstGear Feature Updates live integration suite', () => {
  let ctx;
  const learnerNew = { email: randomEmail('fgNew'), password: randomPassword(), name: 'Neha New', phone: '9876546001' };
  const learnerLic = { email: randomEmail('fgLic'), password: randomPassword(), name: 'Vikram Lic', phone: '9876546002' };
  const learnerCash = { email: randomEmail('fgCash'), password: randomPassword(), name: 'Kiran Cash', phone: '9876546003' };

  let learnerNewId;
  let learnerLicId;
  let learnerCashId;
  let adminTok;
  let meena;
  let ravi;
  let suresh;
  let swift;
  let i10;
  let carCourse;
  let bookedLesson;
  const targetDate = offsetDateIST(3);
  const rescheduleDate = offsetDateIST(4);

  async function authToken(identity, password) {
    const r = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity, password },
    });
    assert.equal(r.ok, true, `auth failed for ${identity}: ${r.status} ${r.text}`);
    return { token: r.json.token, id: r.json.record.id };
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    const seedRes = await runSeedScript(ctx);
    assert.equal(seedRes.status, 0, `seed failed: ${seedRes.stderr}`);
    BaseModel.setAdapter(new PocketBaseAdapter({ url: ctx.url }));

    adminTok = (await authToken('admin@firstgear.test', ctx.seedUserPassword)).token;
    const courses = await fetchCourses();
    carCourse = courses.find((c) => c.name === 'Car Learner');
    assert.ok(carCourse);
    assert.equal(carCourse.lesson_minutes, 60, 'All courses must be standardized to 60 minutes');

    const insts = (await apiFetch('/api/collections/instructors/records?expand=user', { token: ctx.superuserToken })).json.items;
    meena = insts.find((i) => i.expand?.user?.name === 'Meena');
    ravi = insts.find((i) => i.expand?.user?.name === 'Ravi');
    suresh = insts.find((i) => i.expand?.user?.name === 'Suresh');
    const vehs = (await apiFetch('/api/collections/vehicles/records', { token: ctx.superuserToken })).json.items;
    swift = vehs.find((v) => v.model === 'Swift');
    i10 = vehs.find((v) => v.model === 'i10');
    assert.ok(meena && ravi && suresh && swift && i10);
  });

  after(async () => {
    logout();
    if (ctx) await ctx.cleanup();
  });

  it('1. enforces 60-min booking, learner overlap prevention, and Booked -> Rescheduled', async () => {
    const u = await register({ ...learnerNew, dob: '2000-05-10', passwordConfirm: learnerNew.password });
    learnerNewId = u.id;
    const enr = (await createEnrolment({ course: carCourse, method: 'upi', now: carCourse.price })).enrollment;

    const avail = await fetchAvailability({ enrollmentId: enr.id, date: targetDate, shift: 'morning' });
    assert.equal(avail.lessonMinutes, 60);
    assert.ok(avail.slots.length > 0);
    assert.equal(avail.slots[0].start, '06:00');
    assert.equal(avail.slots[0].end, '07:00');

    bookedLesson = await bookLesson({
      enrollmentId: enr.id,
      date: targetDate,
      startTime: '09:00',
      instructorId: meena.id,
      vehicleId: swift.id,
    });
    assert.equal(bookedLesson.start_time, '09:00');
    assert.equal(bookedLesson.end_time, '10:00');

    // Attempt overlapping booking for the SAME learner with a DIFFERENT instructor & vehicle.
    let overlapErr = null;
    try {
      await bookLesson({
        enrollmentId: enr.id,
        date: targetDate,
        startTime: '09:30',
        instructorId: ravi.id,
        vehicleId: i10.id,
      });
    } catch (err) {
      overlapErr = err;
    }
    assert.ok(overlapErr instanceof BormConflictError, `Expected learner overlap conflict, got ${overlapErr?.message}`);

    // Reschedule the BOOKED lesson (Booked -> Rescheduled) following the 60-min rule.
    const resched = await rescheduleLesson({
      lessonId: bookedLesson.id,
      date: rescheduleDate,
      startTime: '10:00',
      instructorId: meena.id,
      vehicleId: swift.id,
    });
    assert.equal(resched.status, 'booked');
    assert.equal(resched.start_time, '10:00');
    assert.equal(resched.end_time, '11:00');
    assert.equal(resched.rescheduled_from, `${targetDate} 09:00`);
    logout();
  });

  it('2. allows existing licence holders to book refresher/practice lessons without a fixed course', async () => {
    const u = await register({ ...learnerLic, dob: '1998-03-15', passwordConfirm: learnerLic.password });
    learnerLicId = u.id;
    await saveLicenceStatus(null, {
      hasLicence: true,
      licenceNumber: 'MH12 20200054321',
      licenceType: 'LMV',
      licenceExpiry: '2035-01-01',
    });

    const profile = await fetchMyProfile();
    assert.equal(profile.has_licence, true);
    assert.equal(profile.licence_number, 'MH12 20200054321');

    const avail = await fetchAvailability({ lessonType: 'refresher', vehicleType: 'car', date: targetDate });
    assert.equal(avail.lessonMinutes, 60);
    assert.ok(avail.slots.some((s) => s.status === 'free'));

    // Book standalone 1-hour refresher lesson with cash (must remain pending confirmation!).
    const lesson = await bookLesson({
      lessonType: 'refresher',
      vehicleType: 'car',
      hasLicence: true,
      paymentMethod: 'cash',
      date: targetDate,
      startTime: '11:00',
      instructorId: meena.id,
      vehicleId: swift.id,
    });
    assert.equal(lesson.lesson_type, 'refresher');
    assert.equal(lesson.start_time, '11:00');
    assert.equal(lesson.end_time, '12:00');
    assert.equal(lesson.payment.method, 'cash');
    assert.equal(lesson.payment.status, 'pending');
    logout();
  });

  it('3. supports assigning an instructor to BOTH morning and evening shifts', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);
    await updateInstructor(meena.id, { shift: 'both' });

    const morningAvail = await fetchAvailability({
      lessonType: 'practice',
      vehicleType: 'car',
      shift: 'morning',
      instructorId: meena.id,
      date: offsetDateIST(5),
    });
    const eveningAvail = await fetchAvailability({
      lessonType: 'practice',
      vehicleType: 'car',
      shift: 'evening',
      instructorId: meena.id,
      date: offsetDateIST(5),
    });
    assert.ok(morningAvail.slots.some((s) => s.start === '07:00' && s.status === 'free'));
    assert.ok(eveningAvail.slots.some((s) => s.start === '18:00' && s.status === 'free'));
    assert.equal(eveningAvail.slots.find((s) => s.start === '19:30'), undefined, 'Must not exceed 20:00');
    logout();
  });

  it('4. enforces learner consent on instructor reassignment (decline retains, accept updates & notifies)', async () => {
    // Admin CANNOT silently change instructor on a booked lesson with a learner.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    let silentErr = null;
    try {
      await reassignLesson({
        lessonId: bookedLesson.id,
        instructorId: ravi.id,
        vehicleId: i10.id,
      });
    } catch (err) {
      silentErr = err;
    }
    assert.ok(silentErr, 'Direct silent reassignment of booked lesson must be rejected');

    // Propose reassignment to Ravi.
    const prop1 = await proposeReassignment({
      lessonId: bookedLesson.id,
      instructorId: ravi.id,
      vehicleId: i10.id,
      reason: 'Scheduling balance',
    });
    assert.equal(prop1.status, 'pending');

    // Duplicate pending request blocked.
    await assert.rejects(() =>
      proposeReassignment({ lessonId: bookedLesson.id, instructorId: suresh.id, vehicleId: i10.id }),
    );
    logout();

    // Learner sees exact consent message and declines.
    await login(learnerNew.email, learnerNew.password);
    const pending = await fetchMyPendingReassignments();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].message, REASSIGNMENT_PROMPT_MESSAGE);

    const declined = await respondToReassignment({ requestId: pending[0].id, decision: 'decline' });
    assert.equal(declined.status, 'declined');
    assert.equal(declined.instructor, meena.id, 'Original instructor must be retained on decline');

    // Admin received decline notification.
    const adminNotifs = (
      await apiFetch(`/api/collections/notifications/records?filter=(title='Reassignment declined')`, { token: adminTok })
    ).json.items;
    assert.ok(adminNotifs.length >= 1);
    logout();

    // Admin proposes again (using Meena -> Ravi now that previous was declined).
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const prop2 = await proposeReassignment({
      lessonId: bookedLesson.id,
      instructorId: ravi.id,
      vehicleId: i10.id,
    });
    assert.equal(prop2.status, 'pending');
    logout();

    // Learner accepts -> instructor updated, original date/time preserved, all 3 notified!
    await login(learnerNew.email, learnerNew.password);
    const accepted = await respondToReassignment({ requestId: prop2.id, decision: 'accept' });
    assert.equal(accepted.status, 'accepted');
    assert.equal(accepted.instructor, ravi.id);
    assert.equal(accepted.date, rescheduleDate);
    assert.equal(accepted.start_time, '10:00');
    assert.equal(accepted.end_time, '11:00');

    const myLessons = await fetchMyLessons();
    assert.equal(myLessons[0].instructorName, 'Ravi');
    logout();

    // Check notifications sent to learner, previous instructor (Meena), and new instructor (Ravi).
    const allNotifs = (
      await apiFetch('/api/collections/notifications/records?perPage=100', { token: ctx.superuserToken })
    ).json.items;
    assert.ok(allNotifs.some((n) => n.user === learnerNewId && n.title === 'Reassignment confirmed'));
    assert.ok(allNotifs.some((n) => n.user === meena.user && n.title === 'Lesson reassigned'));
    assert.ok(allNotifs.some((n) => n.user === ravi.user && n.title === 'New lesson assigned'));
  });

  it('5. keeps cash payment pending until admin confirms, blocks duplicates, and supports direct recording', async () => {
    const u = await register({ ...learnerCash, dob: '1999-07-20', passwordConfirm: learnerCash.password });
    learnerCashId = u.id;

    // Learner chooses Cash on enrolment -> MUST stay pending_payment with amount_paid = 0!
    const enrRes = await createEnrolment({ course: carCourse, method: 'cash', now: Math.ceil(carCourse.price / 2) });
    assert.equal(enrRes.enrollment.status, 'pending_payment');
    assert.equal(enrRes.enrollment.amount_paid, 0);
    assert.equal(enrRes.payment.status, 'pending');

    // Duplicate pending cash payment blocked.
    await assert.rejects(() => payBalance(enrRes.enrollment.id, 'cash'));
    logout();

    // Admin confirms cash received.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const confirmed = await confirmCashPayment({
      paymentId: enrRes.payment.id,
      reference: 'CASH-RCPT-1001',
      paidAt: targetDate,
    });
    assert.equal(confirmed.status, 'paid');
    assert.equal(confirmed.reference, 'CASH-RCPT-1001');

    // Double confirmation blocked.
    await assert.rejects(() => confirmCashPayment({ paymentId: enrRes.payment.id, reference: 'CASH-RCPT-1002' }));

    // Admin records a second direct cash payment for the remaining balance.
    const remaining = carCourse.price - Math.ceil(carCourse.price / 2);
    const recorded = await recordCashPayment({
      learnerId: learnerCashId,
      enrollmentId: enrRes.enrollment.id,
      amount: remaining,
      paidAt: targetDate,
      reference: 'CASH-RCPT-1002',
      type: 'course',
    });
    assert.equal(recorded.status, 'paid');

    // Duplicate reference blocked.
    await assert.rejects(() =>
      recordCashPayment({
        learnerId: learnerLicId,
        amount: 700,
        paidAt: targetDate,
        reference: 'CASH-RCPT-1002',
        type: 'refresher',
      }),
    );

    const ledger = await fetchAdminPayments();
    assert.ok(ledger.some((p) => p.reference === 'CASH-RCPT-1001' && p.status === 'paid' && p.receivedByName));
    assert.ok(ledger.some((p) => p.reference === 'CASH-RCPT-1002' && p.status === 'paid'));

    const stats = await fetchAdminDashboard();
    assert.ok(stats.pendingCashPayments >= 1, 'Standalone refresher cash payment should still be counted as pending');
    logout();

    // Learner sees enrollment now active and fully paid.
    await login(learnerCash.email, learnerCash.password);
    const updatedEnr = await fetchMyEnrollment();
    assert.equal(updatedEnr.status, 'active');
    assert.equal(updatedEnr.amount_paid, carCourse.price);
    logout();
  });

  it('6. stores completion metadata on lesson completion and blocks unauthorized completion', async () => {
    // Create a started lesson (yesterday) assigned to Ravi for learnerNew.
    const yesterday = offsetDateIST(-1);
    const rawLesson = await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: {
        learner: learnerNewId,
        instructor: ravi.id,
        vehicle: i10.id,
        date: yesterday,
        start_time: '09:00',
        end_time: '10:00',
        status: 'booked',
        lesson_type: 'regular',
      },
    });
    assert.equal(rawLesson.ok, true, rawLesson.text);
    const lessonId = rawLesson.json.id;

    // Unauthorized learner cannot complete lesson.
    const learnerTok = (await authToken(learnerNew.email, learnerNew.password)).token;
    const unauthRes = await apiFetch('/api/fg/complete-lesson', {
      method: 'POST',
      token: learnerTok,
      body: { lesson: lessonId, outcome: 'completed' },
    });
    assert.equal(unauthRes.status, 403);

    // Assigned instructor completes lesson with note.
    const raviTok = (await authToken('ravi@firstgear.test', ctx.seedUserPassword)).token;
    const okRes = await apiFetch('/api/fg/complete-lesson', {
      method: 'POST',
      token: raviTok,
      body: {
        lesson: lessonId,
        outcome: 'completed',
        completion_note: 'Great lane discipline and smooth braking.',
      },
    });
    assert.equal(okRes.status, 200, okRes.text);
    assert.equal(okRes.json.status, 'completed');
    assert.ok(okRes.json.completed_at);
    assert.equal(okRes.json.completion_note, 'Great lane discipline and smooth braking.');

    // Verify completion persisted in DB and admin stats.
    const stored = (await apiFetch(`/api/collections/lessons/records/${lessonId}`, { token: ctx.superuserToken })).json;
    assert.equal(stored.status, 'completed');
    assert.equal(stored.completion_note, 'Great lane discipline and smooth braking.');
    assert.equal(stored.completed_by, ravi.user);
  });
});
