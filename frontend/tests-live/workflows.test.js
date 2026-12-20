// Phase 6 live integration checks G1-G9 against a throwaway PocketBase instance.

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
import { BaseModel, bormApi, BormConflictError } from '../src/borm/index.js';
import { login, register, logout } from '../src/services/authService.js';
import { fetchCourses } from '../src/services/courseService.js';
import { createEnrolment } from '../src/services/enrollmentService.js';
import { fetchNotes } from '../src/services/progressService.js';

function istDateAndTimeFromOffsetHours(hoursOffset) {
  const IST_OFFSET_MS = 330 * 60 * 1000;
  const target = new Date(Date.now() + hoursOffset * 60 * 60 * 1000 + IST_OFFSET_MS);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  const hh = String(target.getUTCHours()).padStart(2, '0');
  const mm = String(target.getUTCMinutes()).padStart(2, '0');
  return { date: `${y}-${m}-${d}`, hhmm: `${hh}:${mm}` };
}

function addMinutesHHMM(hhmm, mins) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (h * 60 + m + mins) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

describe('Phase 6 live workflow checks (G1-G9)', () => {
  let ctx;
  const pwA = randomPassword();
  const pwB = randomPassword();
  const learnerA = { email: randomEmail('gA'), password: pwA, passwordConfirm: pwA, name: 'Gina A', phone: '9876543221' };
  const learnerB = { email: randomEmail('gB'), password: pwB, passwordConfirm: pwB, name: 'Gopi B', phone: '9876543222' };

  let carCourse;
  let scooterCourse;
  let learnerAId;
  let learnerBId;
  let enrA;
  let enrB;
  let tokA;
  let tokB;
  let tokAdmin;
  let tokMeena;
  let tokRavi;
  let instructors = [];
  let vehicles = [];
  let meena;
  let ravi;
  let suresh;
  let swift;
  let i10;
  let activa;

  async function listAll(col) {
    const r = await apiFetch(`/api/collections/${col}/records?perPage=500`, { token: ctx.superuserToken });
    assert.equal(r.ok, true, `list ${col} failed: ${r.text}`);
    return r.json.items;
  }

  async function tokenFor(email, password) {
    const r = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: email, password },
    });
    assert.equal(r.ok, true, `auth ${email} failed: ${r.text}`);
    return r.json.token;
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    const seed = runSeedScript(ctx);
    assert.equal(seed.status, 0, `seed failed: ${seed.stderr || seed.stdout}`);
    BaseModel.setAdapter(new PocketBaseAdapter({ url: ctx.url }));

    instructors = await listAll('instructors');
    vehicles = await listAll('vehicles');
    const users = await listAll('users');
    const userById = Object.fromEntries(users.map((u) => [u.id, u]));
    for (const i of instructors) i._name = userById[i.user]?.name;
    meena = instructors.find((i) => i._name === 'Meena');
    ravi = instructors.find((i) => i._name === 'Ravi');
    suresh = instructors.find((i) => i._name === 'Suresh');
    swift = vehicles.find((v) => v.model === 'Swift');
    i10 = vehicles.find((v) => v.model === 'i10');
    activa = vehicles.find((v) => v.model === 'Activa');

    const courses = await fetchCourses();
    carCourse = courses.find((c) => c.name === 'Car Learner');
    scooterCourse = courses.find((c) => c.name === 'Two-Wheeler');

    const uA = await register(learnerA);
    learnerAId = uA.id;
    enrA = (await createEnrolment({ course: carCourse, method: 'upi', now: carCourse.price })).enrollment;
    tokA = await tokenFor(learnerA.email, learnerA.password);

    logout();
    const uB = await register(learnerB);
    learnerBId = uB.id;
    enrB = (await createEnrolment({ course: scooterCourse, method: 'upi', now: scooterCourse.price })).enrollment;
    tokB = await tokenFor(learnerB.email, learnerB.password);

    tokAdmin = await tokenFor('admin@firstgear.test', ctx.seedUserPassword);
    tokMeena = await tokenFor('meena@firstgear.test', ctx.seedUserPassword);
    tokRavi = await tokenFor('ravi@firstgear.test', ctx.seedUserPassword);
  });

  after(async () => {
    const errors = ctx.logs.filter((l) => /hook.*(error|fail)|fg_workflows.*(error|fail)|syntaxerror|referenceerror/i.test(l));
    if (errors.length) {
      console.log('WORKFLOW HOOK ERRORS:\n' + errors.join('\n'));
    }
    await ctx.cleanup();
  });

  it('G1 book-lesson: happy path, rejections, conflict, and direct learner write denial', async () => {
    const day1 = offsetDateIST(1);
    await login(learnerA.email, learnerA.password);

    // Happy path
    const created = await bormApi.post('/api/fg/book-lesson', {
      enrollment: enrA.id,
      date: day1,
      start_time: '09:00',
      instructor: meena.id,
      vehicle: swift.id,
      pickup: true,
      pickup_address: 'FC Road',
    });
    assert.equal(created.status, 'booked');
    assert.equal(created.end_time, '09:45');
    assert.equal(created.lesson_no, 1);

    // Not owner -> 403
    const notOwner = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: tokB,
      body: { enrollment: enrA.id, date: day1, start_time: '10:00' },
    });
    assert.equal(notOwner.status, 403);

    // Overlapping time -> BormConflictError (slot_taken)
    let conflictErr = null;
    try {
      await bormApi.post('/api/fg/book-lesson', {
        enrollment: enrA.id,
        date: day1,
        start_time: '09:30',
        instructor: meena.id,
        vehicle: i10.id,
      });
    } catch (e) {
      conflictErr = e;
    }
    assert.ok(conflictErr instanceof BormConflictError, `expected BormConflictError, got ${conflictErr?.name}`);

    // Off-shift (morning instructor at 14:00) -> 400 slot_taken
    const offShift = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: tokA,
      body: { enrollment: enrA.id, date: day1, start_time: '14:00', instructor: meena.id, vehicle: swift.id },
    });
    assert.equal(offShift.status, 400);

    // Invalid date -> 400
    const badDate = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: tokA,
      body: { enrollment: enrA.id, date: offsetDateIST(-1), start_time: '09:00' },
    });
    assert.equal(badDate.status, 400);

    // Scooter + pickup -> 400
    const scooterPickup = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: tokB,
      body: { enrollment: enrB.id, date: day1, start_time: '10:00', pickup: true, pickup_address: 'Pune' },
    });
    assert.equal(scooterPickup.status, 400);

    // Car + pickup without address -> 400
    const carNoAddr = await apiFetch('/api/fg/book-lesson', {
      method: 'POST',
      token: tokA,
      body: { enrollment: enrA.id, date: day1, start_time: '10:00', pickup: true, pickup_address: '  ' },
    });
    assert.equal(carNoAddr.status, 400);

    // Direct learner create & update denied
    const directCreate = await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token: tokA,
      body: { learner: learnerAId, instructor: meena.id, vehicle: swift.id, date: offsetDateIST(3), start_time: '09:00', end_time: '09:45', status: 'booked' },
    });
    assert.equal(directCreate.ok, false);
    const directPatch = await apiFetch(`/api/collections/lessons/records/${created.id}`, {
      method: 'PATCH',
      token: tokA,
      body: { status: 'completed' },
    });
    assert.equal(directPatch.ok, false);

    // Admin direct create still works
    const adminCreate = await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token: tokAdmin,
      body: { learner: learnerAId, instructor: suresh.id, vehicle: i10.id, date: offsetDateIST(4), start_time: '15:00', end_time: '15:45', status: 'booked' },
    });
    assert.equal(adminCreate.ok, true);
    await apiFetch(`/api/collections/lessons/records/${adminCreate.json.id}`, { method: 'DELETE', token: ctx.superuserToken });
    console.log(`G1 EVIDENCE: booked=${created.id}, conflict=${conflictErr.code}, directCreate=${directCreate.status}, directPatch=${directPatch.status}, adminCreate=${adminCreate.status}`);
  });

  it('G2 cancel-lesson: free (>3h), late (<3h), started (400), not owner (403), waitlist promotion', async () => {
    // Craft +5h (free) and +1h (late) and -1h (past) lessons via superuser.
    const freeSlot = istDateAndTimeFromOffsetHours(5);
    const lateSlot = istDateAndTimeFromOffsetHours(1);
    const pastSlot = istDateAndTimeFromOffsetHours(-1);

    const mk = async (slot, instId, vehId) => {
      const r = await apiFetch('/api/collections/lessons/records', {
        method: 'POST',
        token: ctx.superuserToken,
        body: {
          enrollment: enrA.id,
          learner: learnerAId,
          instructor: instId,
          vehicle: vehId,
          date: slot.date,
          start_time: slot.hhmm,
          end_time: addMinutesHHMM(slot.hhmm, 45),
          status: 'booked',
        },
      });
      assert.equal(r.ok, true, r.text);
      return r.json;
    };

    const lFree = await mk(freeSlot, meena.id, swift.id);
    const lLate = await mk(lateSlot, ravi.id, i10.id);
    const lPast = await mk(pastSlot, suresh.id, swift.id);

    // Learner B puts a waiting waitlist entry for lFree's slot.
    const wRes = await apiFetch('/api/collections/waitlist/records', {
      method: 'POST',
      token: tokB,
      body: { learner: learnerBId, date: freeSlot.date, start_time: freeSlot.hhmm, vehicle_type: 'car', status: 'waiting' },
    });
    assert.equal(wRes.ok, true, wRes.text);

    // Not owner -> 403
    const badOwner = await apiFetch('/api/fg/cancel-lesson', { method: 'POST', token: tokB, body: { lesson: lFree.id } });
    assert.equal(badOwner.status, 403);

    // Free cancellation (+5h)
    const freeRes = await apiFetch('/api/fg/cancel-lesson', { method: 'POST', token: tokA, body: { lesson: lFree.id } });
    assert.equal(freeRes.status, 200);
    assert.equal(freeRes.json.status, 'cancelled_free');
    assert.equal(freeRes.json.notifiedWaitlist, 1);

    // Verify waitlist promoted + notification created for learner B
    const wAfter = await apiFetch(`/api/collections/waitlist/records/${wRes.json.id}`, { token: ctx.superuserToken });
    assert.equal(wAfter.json.status, 'promoted');
    const notifsB = await apiFetch('/api/collections/notifications/records', { token: tokB });
    assert.ok(notifsB.json.items.some((n) => n.link === '/learner/book'));

    // Cancelling already-cancelled -> 400
    const again = await apiFetch('/api/fg/cancel-lesson', { method: 'POST', token: tokA, body: { lesson: lFree.id } });
    assert.equal(again.status, 400);

    // Late cancellation (+1h) increments lessons_used by 1
    const enrBeforeLate = await apiFetch(`/api/collections/enrollments/records/${enrA.id}`, { token: ctx.superuserToken });
    const lateRes = await apiFetch('/api/fg/cancel-lesson', { method: 'POST', token: tokA, body: { lesson: lLate.id } });
    assert.equal(lateRes.status, 200);
    assert.equal(lateRes.json.status, 'cancelled_late');
    const enrAfterLate = await apiFetch(`/api/collections/enrollments/records/${enrA.id}`, { token: ctx.superuserToken });
    assert.equal(enrAfterLate.json.lessons_used, enrBeforeLate.json.lessons_used + 1);

    // Past lesson -> 400
    const pastRes = await apiFetch('/api/fg/cancel-lesson', { method: 'POST', token: tokA, body: { lesson: lPast.id } });
    assert.equal(pastRes.status, 400);

    // Clean up crafted past lesson
    await apiFetch(`/api/collections/lessons/records/${lPast.id}`, { method: 'DELETE', token: ctx.superuserToken });
    console.log(`G2 EVIDENCE: free=${freeRes.json.status} (waitlist promoted=1), late=${lateRes.json.status} (used ${enrBeforeLate.json.lessons_used}->${enrAfterLate.json.lessons_used}), past=${pastRes.status}, notOwner=${badOwner.status}`);
  });

  it('G3 mark-absent and leave-decision: admin only, notifications, no duplicates', async () => {
    const targetDay = offsetDateIST(5);
    const lTarget = (await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { enrollment: enrA.id, learner: learnerAId, instructor: meena.id, vehicle: swift.id, date: targetDay, start_time: '09:00', end_time: '09:45', status: 'booked' },
    })).json;

    // Learner and instructor rejected (403)
    assert.equal((await apiFetch('/api/fg/mark-absent', { method: 'POST', token: tokA, body: { instructor: meena.id, from_date: targetDay, type: 'sick' } })).status, 403);
    assert.equal((await apiFetch('/api/fg/mark-absent', { method: 'POST', token: tokMeena, body: { instructor: meena.id, from_date: targetDay, type: 'sick' } })).status, 403);

    // Admin mark-absent
    const absRes = await apiFetch('/api/fg/mark-absent', {
      method: 'POST',
      token: tokAdmin,
      body: { instructor: meena.id, from_date: targetDay, to_date: targetDay, type: 'sick', reason: 'Fever' },
    });
    assert.equal(absRes.status, 200);
    assert.equal(absRes.json.affectedLessons, 1);

    const updatedLesson = (await apiFetch(`/api/collections/lessons/records/${lTarget.id}`, { token: ctx.superuserToken })).json;
    assert.equal(updatedLesson.status, 'needs_reschedule');

    const notifsA = (await apiFetch('/api/collections/notifications/records', { token: tokA })).json.items;
    const reschedNotifs = notifsA.filter((n) => n.link === '/learner/reschedule');
    assert.equal(reschedNotifs.length, 1);

    // Pending leave -> reject does not apply; pending -> approve applies once
    const pendDay = offsetDateIST(6);
    const lPend = (await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { enrollment: enrA.id, learner: learnerAId, instructor: ravi.id, vehicle: i10.id, date: pendDay, start_time: '10:00', end_time: '10:45', status: 'booked' },
    })).json;
    const lvRej = (await apiFetch('/api/collections/leave_requests/records', {
      method: 'POST',
      token: tokRavi,
      body: { instructor: ravi.id, from_date: pendDay, to_date: pendDay, type: 'leave', reason: 'Trip', status: 'pending' },
    })).json;
    const rejDec = await apiFetch('/api/fg/leave-decision', { method: 'POST', token: tokAdmin, body: { leave: lvRej.id, decision: 'rejected' } });
    assert.equal(rejDec.status, 200);
    assert.equal((await apiFetch(`/api/collections/lessons/records/${lPend.id}`, { token: ctx.superuserToken })).json.status, 'booked');

    const lvApp = (await apiFetch('/api/collections/leave_requests/records', {
      method: 'POST',
      token: tokRavi,
      body: { instructor: ravi.id, from_date: pendDay, to_date: pendDay, type: 'leave', reason: 'Personal', status: 'pending' },
    })).json;
    const appDec = await apiFetch('/api/fg/leave-decision', { method: 'POST', token: tokAdmin, body: { leave: lvApp.id, decision: 'approved' } });
    assert.equal(appDec.status, 200);
    assert.equal(appDec.json.affectedLessons, 1);
    // Deciding again rejected
    assert.equal((await apiFetch('/api/fg/leave-decision', { method: 'POST', token: tokAdmin, body: { leave: lvApp.id, decision: 'approved' } })).status, 400);

    // Clean up leaves created for G3 so G4/G5 are unaffected
    await apiFetch(`/api/collections/leave_requests/records/${absRes.json.leaveId}`, { method: 'DELETE', token: ctx.superuserToken });
    await apiFetch(`/api/collections/leave_requests/records/${lvApp.id}`, { method: 'DELETE', token: ctx.superuserToken });
    console.log(`G3 EVIDENCE: mark-absent affected=1, reject left booked, approve affected=1, repeat decision=400`);
  });

  it('G4 reschedule-lesson and availability?instructor= filter', async () => {
    const newDay = offsetDateIST(7);
    const allResched = (await apiFetch('/api/collections/lessons/records?filter=' + encodeURIComponent('status="needs_reschedule"'), { token: ctx.superuserToken })).json.items;
    const lesson = allResched[0];
    assert.ok(lesson);

    // Availability restricted to ravi returns only ravi
    const availRavi = await apiFetch(`/api/fg/availability?enrollment=${enrA.id}&date=${newDay}&instructor=${ravi.id}`, { token: tokA });
    assert.equal(availRavi.status, 200);
    const freeRavi = availRavi.json.slots.filter((s) => s.status === 'free');
    assert.ok(freeRavi.length > 0 && freeRavi.every((s) => s.instructorId === ravi.id));

    // Not owner -> 403
    assert.equal((await apiFetch('/api/fg/reschedule-lesson', { method: 'POST', token: tokB, body: { lesson: lesson.id, date: newDay, start_time: freeRavi[0].start } })).status, 403);

    const usedBefore = (await apiFetch(`/api/collections/enrollments/records/${enrA.id}`, { token: ctx.superuserToken })).json.lessons_used;
    const resched = await apiFetch('/api/fg/reschedule-lesson', {
      method: 'POST',
      token: tokA,
      body: { lesson: lesson.id, date: newDay, start_time: freeRavi[0].start, instructor: freeRavi[0].instructorId, vehicle: freeRavi[0].vehicleId },
    });
    assert.equal(resched.status, 200);
    assert.equal(resched.json.status, 'booked');
    const usedAfter = (await apiFetch(`/api/collections/enrollments/records/${enrA.id}`, { token: ctx.superuserToken })).json.lessons_used;
    assert.equal(usedAfter, usedBefore);

    // Rescheduling a booked lesson -> 400
    assert.equal((await apiFetch('/api/fg/reschedule-lesson', { method: 'POST', token: tokA, body: { lesson: lesson.id, date: newDay, start_time: freeRavi[0].start } })).status, 400);
    console.log(`G4 EVIDENCE: instructor filter OK; rescheduled ${lesson.id} to ${newDay} ${freeRavi[0].start}; lessons_used unchanged (${usedBefore})`);
  });

  it('G5 complete-lesson: assigned instructor, no_show, validation, auth', async () => {
    const pastSlot = istDateAndTimeFromOffsetHours(-2);
    const futureSlot = istDateAndTimeFromOffsetHours(4);
    const mk = async (slot) => (await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { enrollment: enrA.id, learner: learnerAId, instructor: meena.id, vehicle: swift.id, date: slot.date, start_time: slot.hhmm, end_time: addMinutesHHMM(slot.hhmm, 45), status: 'booked' },
    })).json;

    const lPast1 = await mk(pastSlot);
    const lPast2 = await mk(istDateAndTimeFromOffsetHours(-3));
    const lFuture = await mk(futureSlot);

    // Learner & other instructor -> 403
    assert.equal((await apiFetch('/api/fg/complete-lesson', { method: 'POST', token: tokA, body: { lesson: lPast1.id, outcome: 'completed' } })).status, 403);
    assert.equal((await apiFetch('/api/fg/complete-lesson', { method: 'POST', token: tokRavi, body: { lesson: lPast1.id, outcome: 'completed' } })).status, 403);

    // Before start -> 400
    assert.equal((await apiFetch('/api/fg/complete-lesson', { method: 'POST', token: tokMeena, body: { lesson: lFuture.id, outcome: 'completed' } })).status, 400);

    // Invalid skills -> 400
    assert.equal((await apiFetch('/api/fg/complete-lesson', { method: 'POST', token: tokMeena, body: { lesson: lPast1.id, outcome: 'completed', note: { skills: { Braking: 9 }, remark: 'bad' } } })).status, 400);

    // Valid completion with note
    const comp = await apiFetch('/api/fg/complete-lesson', {
      method: 'POST',
      token: tokMeena,
      body: { lesson: lPast1.id, outcome: 'completed', note: { skills: { Braking: 4, Steering: 5 }, remark: 'Great!', ready_for_test: true } },
    });
    assert.equal(comp.status, 200);
    assert.ok(comp.json.noteId);

    // Learner reads note via fetchNotes
    await login(learnerA.email, learnerA.password);
    const notes = await fetchNotes();
    assert.ok(notes.some((n) => n.id === comp.json.noteId && n.remark === 'Great!'));

    // Admin marks no_show
    const noShow = await apiFetch('/api/fg/complete-lesson', { method: 'POST', token: tokAdmin, body: { lesson: lPast2.id, outcome: 'no_show' } });
    assert.equal(noShow.status, 200);
    assert.equal(noShow.json.status, 'no_show');
    await apiFetch(`/api/collections/lessons/records/${lFuture.id}`, { method: 'DELETE', token: ctx.superuserToken });
    console.log(`G5 EVIDENCE: completed+note=${comp.json.noteId}, no_show OK, beforeStart/invalidSkills=400, learner/otherInst=403`);
  });

  it('G6 book-trial: admin only, enquiry status updated, learner cannot read', async () => {
    const enq = (await apiFetch('/api/collections/enquiries/records', {
      method: 'POST',
      body: { name: 'Trial Guest', phone: '9876543299', vehicle_type: 'scooter', source: 'web', status: 'new' },
    })).json;

    const trialDay = offsetDateIST(8);
    assert.equal((await apiFetch('/api/fg/book-trial', { method: 'POST', token: tokA, body: { enquiry: enq.id, date: trialDay, start_time: '09:00', vehicle_type: 'scooter' } })).status, 403);

    const booked = await apiFetch('/api/fg/book-trial', {
      method: 'POST',
      token: tokAdmin,
      body: { enquiry: enq.id, date: trialDay, start_time: '09:00', vehicle_type: 'scooter', instructor: ravi.id, vehicle: activa.id },
    });
    assert.equal(booked.status, 200);
    assert.equal(booked.json.is_trial, true);
    assert.equal(booked.json.enquiry, enq.id);

    const enqAfter = (await apiFetch(`/api/collections/enquiries/records/${enq.id}`, { token: ctx.superuserToken })).json;
    assert.equal(enqAfter.status, 'trial_booked');

    const learnerView = await apiFetch(`/api/collections/lessons/records/${booked.json.id}`, { token: tokA });
    assert.equal(learnerView.ok, false);
    console.log(`G6 EVIDENCE: trial=${booked.json.id} enquiry=trial_booked learnerView=${learnerView.status}`);
  });

  it('G7 waitlist and notifications visibility and update isolation', async () => {
    const wA = (await apiFetch('/api/collections/waitlist/records', {
      method: 'POST',
      token: tokA,
      body: { learner: learnerAId, date: offsetDateIST(9), start_time: '10:00', vehicle_type: 'car', status: 'waiting' },
    })).json;
    const listB = (await apiFetch('/api/collections/waitlist/records', { token: tokB })).json.items;
    assert.equal(listB.some((w) => w.id === wA.id), false);

    const nA = (await apiFetch('/api/collections/notifications/records', { token: tokA })).json.items[0];
    assert.ok(nA);
    assert.equal((await apiFetch(`/api/collections/notifications/records/${nA.id}`, { method: 'PATCH', token: tokB, body: { read: true } })).ok, false);
    const markRead = await apiFetch(`/api/collections/notifications/records/${nA.id}`, { method: 'PATCH', token: tokA, body: { read: true } });
    assert.equal(markRead.status, 200);
    assert.equal(markRead.json.read, true);
    console.log(`G7 EVIDENCE: waitlist isolated, own notif marked read, cross-learner notif update denied`);
  });

  it('G8 users: admin can create instructor; unauth/learner cannot create instructor or admin', async () => {
    const pw = randomPassword();
    const unauthInst = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      body: { email: randomEmail('ui'), password: pw, passwordConfirm: pw, role: 'instructor', name: 'Nope' },
    });
    assert.equal(unauthInst.ok, false);
    const learnerAdmin = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token: tokA,
      body: { email: randomEmail('la'), password: pw, passwordConfirm: pw, role: 'admin', name: 'Nope' },
    });
    assert.equal(learnerAdmin.ok, false);

    const adminCreates = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token: tokAdmin,
      body: { email: randomEmail('newinst'), password: pw, passwordConfirm: pw, role: 'instructor', name: 'New Inst', phone: '9876543288' },
    });
    assert.equal(adminCreates.status, 200);
    const instRow = await apiFetch('/api/collections/instructors/records', {
      method: 'POST',
      token: tokAdmin,
      body: { user: adminCreates.json.id, gender: 'male', shift: 'morning', vehicle_types: ['car'], hourly_rate: 450, active: true },
    });
    assert.equal(instRow.status, 200);
    console.log(`G8 EVIDENCE: unauthInst=${unauthInst.status}, learnerAdmin=${learnerAdmin.status}, adminCreateInst=${adminCreates.status}/${instRow.status}`);
  });

  it('G9 consistency: enrollments.lessons_used equals derived used count', async () => {
    const enrNow = (await apiFetch(`/api/collections/enrollments/records/${enrA.id}`, { token: ctx.superuserToken })).json;
    const lessonsNow = (await apiFetch(`/api/collections/lessons/records?perPage=500&filter=${encodeURIComponent(`enrollment="${enrA.id}"`)}`, { token: ctx.superuserToken })).json.items;
    const usedSet = new Set(['completed', 'cancelled_late', 'no_show']);
    const derivedUsed = lessonsNow.filter((l) => usedSet.has(l.status)).length;
    assert.equal(enrNow.lessons_used, derivedUsed);
    console.log(`G9 EVIDENCE: lessons=${lessonsNow.length} stored_used=${enrNow.lessons_used} derived_used=${derivedUsed}`);
  });
});
