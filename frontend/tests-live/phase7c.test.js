// Phase 7C live integration suite (R1-R5):
// - Admin manual lesson reassignment (auth, instructor conflict, vehicle conflict, success + notification)
// - Safe instructor display name in learner lessons (/api/fg/my-lessons)
// - Parent portal read-only access (linked allowed, unrelated denied, writes denied, no KYC/PII)

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startThrowawayPocketBase,
  runSeedScript,
  apiFetch,
  randomEmail,
  randomPassword,
  tinyPdfFile,
  tinyPngFile,
  offsetDateIST,
} from './harness.js';
import { PocketBaseAdapter } from '../src/borm/PocketBaseAdapter.js';
import { BaseModel, BormConflictError } from '../src/borm/index.js';
import { login, register, logout } from '../src/services/authService.js';
import { fetchCourses } from '../src/services/courseService.js';
import { createEnrolment } from '../src/services/enrollmentService.js';
import { saveProfile } from '../src/services/learnerService.js';
import { bookLesson, fetchMyLessons, fetchNextLesson } from '../src/services/lessonService.js';
import { reassignLesson } from '../src/services/scheduleService.js';
import { fetchLinkedLearners, fetchParentLearnerDetail } from '../src/services/parentService.js';

describe('Phase 7C live business features suite (R1-R5)', () => {
  let ctx;
  const learnerA = { email: randomEmail('p7cA'), password: randomPassword(), name: 'Aarav A', phone: '9876545101' };
  const learnerB = { email: randomEmail('p7cB'), password: randomPassword(), name: 'Bina B', phone: '9876545102' };
  const parentUser = { email: randomEmail('p7cP'), password: randomPassword(), name: 'Parent P', phone: '9876545103' };

  let learnerAId;
  let learnerBId;
  let parentId;
  let learnerATok;
  let instTok;
  let parentTok;
  let adminTok;
  let enrA;
  let enrB;
  let profileA;
  let meena;
  let ravi;
  let swift;
  let i10;
  let lessonA;
  let lessonB;
  const targetDate = offsetDateIST(3);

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

    const courses = await fetchCourses();
    const carCourse = courses.find((c) => c.name === 'Car Learner');
    assert.ok(carCourse);

    const insts = (await apiFetch('/api/collections/instructors/records?expand=user', { token: ctx.superuserToken })).json.items;
    meena = insts.find((i) => i.expand?.user?.name === 'Meena');
    ravi = insts.find((i) => i.expand?.user?.name === 'Ravi');
    const vehs = (await apiFetch('/api/collections/vehicles/records', { token: ctx.superuserToken })).json.items;
    swift = vehs.find((v) => v.model === 'Swift');
    i10 = vehs.find((v) => v.model === 'i10');
    assert.ok(meena && ravi && swift && i10);

    // Create learner A with profile, enrolment, and lesson (Meena + Swift at 09:00).
    const uA = await register({ ...learnerA, passwordConfirm: learnerA.password });
    learnerAId = uA.id;
    learnerATok = (await authToken(learnerA.email, learnerA.password)).token;
    profileA = await saveProfile(null, {
      dob: '2005-04-10',
      address: 'Baner, Pune',
      files: { id_proof: tinyPdfFile('idA.pdf'), photo: tinyPngFile('photoA.png') },
    });
    enrA = (await createEnrolment({ course: carCourse, method: 'upi', now: Math.ceil(carCourse.price / 2) })).enrollment;
    lessonA = await bookLesson({
      enrollmentId: enrA.id,
      date: targetDate,
      startTime: '09:00',
      instructorId: meena.id,
      vehicleId: swift.id,
    });
    logout();

    // Create learner B with overlapping lesson (Ravi + i10 at 09:30) to test conflicts!
    const uB = await register({ ...learnerB, passwordConfirm: learnerB.password });
    learnerBId = uB.id;
    enrB = (await createEnrolment({ course: carCourse, method: 'card', now: carCourse.price })).enrollment;
    lessonB = await bookLesson({
      enrollmentId: enrB.id,
      date: targetDate,
      startTime: '09:30',
      instructorId: ravi.id,
      vehicleId: i10.id,
    });
    logout();

    // Create a progress note for learner A (by Meena) and a licence record for parent portal testing.
    await apiFetch('/api/collections/progress_notes/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { learner: learnerAId, instructor: meena.id, skills: { Braking: 4 }, remark: 'Good control', ready_for_test: false },
    });
    await apiFetch('/api/collections/licence_records/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { learner: learnerAId, test_date: offsetDateIST(20), test_result: 'pending' },
    });

    // Create parent user via admin and link ONLY learner A via learner_profiles.parent.
    adminTok = (await authToken('admin@firstgear.test', ctx.seedUserPassword)).token;
    instTok = (await authToken('meena@firstgear.test', ctx.seedUserPassword)).token;

    const pRes = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token: adminTok,
      body: { ...parentUser, passwordConfirm: parentUser.password, role: 'parent' },
    });
    assert.equal(pRes.status, 200, pRes.text);
    parentId = pRes.json.id;
    parentTok = (await authToken(parentUser.email, parentUser.password)).token;

    const linkRes = await apiFetch(`/api/collections/learner_profiles/records/${profileA.id}`, {
      method: 'PATCH',
      token: adminTok,
      body: { parent: parentId },
    });
    assert.equal(linkRes.status, 200, linkRes.text);
  });

  after(async () => {
    logout();
    if (ctx) await ctx.cleanup();
  });

  it('R1 blocks unauthorized lesson reassignment (unauth, learner, instructor)', async () => {
    const body = { lesson: lessonA.id, instructor: ravi.id, vehicle: i10.id };
    assert.equal((await apiFetch('/api/fg/reassign-lesson', { method: 'POST', body })).status, 401);
    assert.equal((await apiFetch('/api/fg/reassign-lesson', { method: 'POST', token: learnerATok, body })).status, 403);
    assert.equal((await apiFetch('/api/fg/reassign-lesson', { method: 'POST', token: instTok, body })).status, 403);
    console.log('R1 EVIDENCE: unauth=401 learner=403 instructor=403');
  });

  it('R2 rejects instructor and vehicle booking conflicts with slot_taken', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);

    // Instructor conflict: lessonB holds Ravi from 09:30-10:15, lessonA is 09:00-09:45.
    let instErr = null;
    try {
      await reassignLesson({ lessonId: lessonA.id, instructorId: ravi.id, vehicleId: swift.id });
    } catch (err) {
      instErr = err;
    }
    assert.ok(instErr instanceof BormConflictError, `Expected BormConflictError, got ${instErr?.name}: ${instErr?.message}`);
    assert.match(instErr.message, /instructor/i);

    // Vehicle conflict: lessonB holds i10 from 09:30-10:15.
    let vehErr = null;
    try {
      await reassignLesson({ lessonId: lessonA.id, instructorId: meena.id, vehicleId: i10.id });
    } catch (err) {
      vehErr = err;
    }
    assert.ok(vehErr instanceof BormConflictError, `Expected BormConflictError, got ${vehErr?.name}: ${vehErr?.message}`);
    assert.match(vehErr.message, /vehicle/i);

    console.log(`R2 EVIDENCE: instConflict="${instErr.message}" vehConflict="${vehErr.message}"`);
  });

  it('R3 succeeds on valid admin reassignment, preserves relationships, and notifies learner', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);
    // Reassign lessonA to 10:30 (after lessonB ends at 10:15) with Ravi + i10.
    const res = await reassignLesson({
      lessonId: lessonA.id,
      instructorId: ravi.id,
      vehicleId: i10.id,
      date: targetDate,
      startTime: '10:30',
    });
    assert.equal(res.instructor, ravi.id);
    assert.equal(res.vehicle, i10.id);
    assert.equal(res.previousInstructor, meena.id);
    assert.equal(res.previousVehicle, swift.id);
    assert.equal(res.start_time, '10:30');
    assert.equal(res.end_time, '11:15');

    // Verify learner & enrollment preserved.
    const raw = (await apiFetch(`/api/collections/lessons/records/${lessonA.id}`, { token: ctx.superuserToken })).json;
    assert.equal(raw.learner, learnerAId);
    assert.equal(raw.enrollment, enrA.id);
    assert.equal(raw.lesson_no, 1);

    // Verify learner notification created.
    const notifs = (await apiFetch(`/api/collections/notifications/records?filter=(user='${learnerAId}')`, { token: ctx.superuserToken })).json.items;
    assert.ok(notifs.some((n) => n.title === 'Lesson reassigned'));
    console.log(`R3 EVIDENCE: reassigned ${lessonA.id} inst=${meena.id}->${ravi.id} at=10:30-11:15 notifCount=${notifs.length}`);
  });

  it('R4 safe /api/fg/my-lessons exposes instructor display name only with zero PII', async () => {
    assert.equal((await apiFetch('/api/fg/my-lessons')).status, 401);

    await login(learnerA.email, learnerA.password);
    const list = await fetchMyLessons();
    assert.equal(list.length, 1);
    assert.equal(list[0].instructorName, 'Ravi');
    assert.ok(list[0].vehicle.includes('i10'));

    const rawRes = await apiFetch('/api/fg/my-lessons', { token: learnerATok });
    const rawItem = rawRes.json.items[0];
    assert.equal('email' in rawItem, false);
    assert.equal('phone' in rawItem, false);
    assert.equal('role' in rawItem, false);

    // Learner still sees only self via /api/collections/users/records.
    const usersList = await apiFetch('/api/collections/users/records?perPage=50', { token: learnerATok });
    assert.equal(usersList.json.items.length, 1);

    const next = await fetchNextLesson();
    assert.equal(next?.instructor, 'Ravi');
    console.log(`R4 EVIDENCE: instructorName="${list[0].instructorName}" next="${next?.instructor}" usersVisible=${usersList.json.items.length}`);
  });

  it('R5 parent portal grants read-only access to linked learner only and denies unrelated/writes', async () => {
    // Non-parent denied.
    assert.equal((await apiFetch('/api/fg/parent/learners', { token: learnerATok })).status, 403);
    assert.equal((await apiFetch('/api/fg/parent/learners', { token: instTok })).status, 403);

    await login(parentUser.email, parentUser.password);
    const linked = await fetchLinkedLearners();
    assert.equal(linked.length, 1);
    assert.equal(linked[0].id, learnerAId);
    assert.ok(linked[0].enrollment.balanceDue > 0);
    assert.equal('id_proof' in linked[0], false);
    assert.equal('dob' in linked[0], false);

    // Linked learner detail succeeds with safe data only.
    const detail = await fetchParentLearnerDetail(learnerAId);
    assert.equal(detail.learner.id, learnerAId);
    assert.equal(detail.lessons.length, 1);
    assert.equal(detail.lessons[0].instructorName, 'Ravi');
    assert.equal(detail.notes.length, 1);
    assert.equal(detail.notes[0].instructorName, 'Meena');
    assert.equal(detail.payments.length, 1);
    assert.ok(detail.licence);
    assert.equal('id_proof' in detail.learner, false);
    assert.equal('address' in detail.learner, false);

    // Unrelated learner B denied!
    const deniedB = await apiFetch(`/api/fg/parent/learner/${learnerBId}`, { token: parentTok });
    assert.equal(deniedB.status, 403);

    // Parent CANNOT modify learner A's financial or verification data!
    const patchEnr = await apiFetch(`/api/collections/enrollments/records/${enrA.id}`, {
      method: 'PATCH',
      token: parentTok,
      body: { amount_paid: 99999 },
    });
    const patchProf = await apiFetch(`/api/collections/learner_profiles/records/${profileA.id}`, {
      method: 'PATCH',
      token: parentTok,
      body: { verification_status: 'verified' },
    });
    const patchLic = await apiFetch(`/api/collections/licence_records/records/${detail.licence?.id || 'nonexistent'}`, {
      method: 'PATCH',
      token: parentTok,
      body: { test_result: 'pass' },
    });
    assert.equal(patchEnr.ok, false);
    assert.equal(patchProf.ok, false);
    assert.equal(patchLic.ok, false);

    // Keep unused warning quiet for lessonB/enrB sanity check.
    assert.ok(lessonB.id && enrB.id);
    console.log(`R5 EVIDENCE: linked=${linked.length}, unlinkedB=${deniedB.status}, writes=(${patchEnr.status},${patchProf.status},${patchLic.status})`);
  });
});
