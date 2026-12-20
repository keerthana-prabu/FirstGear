// Phase 7E live integration tests (E7A-E7D):
// - Instructor lesson listing isolation (own assigned lessons only, zero learner PII)
// - Instructor completing / adding progress notes with all 9 skills -> visible to learner
// - Other instructor / learner denied from modifying another instructor's lesson note
// - Admin dashboard summary endpoint returns real DB counts and blocks non-admins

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
import { BaseModel } from '../src/borm/index.js';
import { login, register, logout } from '../src/services/authService.js';
import { fetchCourses } from '../src/services/courseService.js';
import { createEnrolment } from '../src/services/enrollmentService.js';
import { fetchAllInstructorLessons, saveInstructorProgressNote, completeLesson } from '../src/services/instructorService.js';
import { fetchAdminDashboard } from '../src/services/adminService.js';
import { fetchNotes } from '../src/services/progressService.js';
import { SKILL_LIST } from '../src/lib/progressHelpers.js';

describe('Phase 7E live instructor lessons & admin dashboard suite', () => {
  let ctx;
  const learner = { email: randomEmail('p7eL'), password: randomPassword(), name: 'Neha L', phone: '9876547101' };

  let learnerId;
  let learnerTok;
  let meenaTok;
  let raviTok;
  let meena;
  let ravi;
  let swift;
  let enr;
  let pastLesson;
  let upcomingLesson;
  let cancelledLesson;

  async function authToken(identity, password) {
    const r = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity, password },
    });
    assert.equal(r.ok, true, `auth failed for ${identity}: ${r.status} ${r.text}`);
    return r.json.token;
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    const seedRes = await runSeedScript(ctx);
    assert.equal(seedRes.status, 0, `seed failed: ${seedRes.stderr}`);
    BaseModel.setAdapter(new PocketBaseAdapter({ url: ctx.url }));

    const courses = await fetchCourses();
    const car = courses.find((c) => c.name === 'Car Learner');
    assert.ok(car);

    const insts = (await apiFetch('/api/collections/instructors/records?expand=user', { token: ctx.superuserToken })).json.items;
    meena = insts.find((i) => i.expand?.user?.name === 'Meena');
    ravi = insts.find((i) => i.expand?.user?.name === 'Ravi');
    const vehs = (await apiFetch('/api/collections/vehicles/records', { token: ctx.superuserToken })).json.items;
    swift = vehs.find((v) => v.model === 'Swift');
    assert.ok(meena && ravi && swift);

    const u = await register({ ...learner, passwordConfirm: learner.password });
    learnerId = u.id;
    learnerTok = await authToken(learner.email, learner.password);
    enr = (await createEnrolment({ course: car, method: 'upi', now: Math.ceil(car.price / 2) })).enrollment;
    logout();

    meenaTok = await authToken('meena@firstgear.test', ctx.seedUserPassword);
    raviTok = await authToken('ravi@firstgear.test', ctx.seedUserPassword);

    // Craft 3 lessons for Meena: past booked, future booked, and cancelled_free.
    const mkLesson = async (payload) => {
      const r = await apiFetch('/api/collections/lessons/records', {
        method: 'POST',
        token: ctx.superuserToken,
        body: { learner: learnerId, enrollment: enr.id, instructor: meena.id, vehicle: swift.id, ...payload },
      });
      assert.equal(r.status, 200, r.text);
      return r.json;
    };
    pastLesson = await mkLesson({ date: offsetDateIST(-1), start_time: '09:00', end_time: '09:45', status: 'booked', lesson_no: 1 });
    upcomingLesson = await mkLesson({ date: offsetDateIST(2), start_time: '10:00', end_time: '10:45', status: 'booked', lesson_no: 2 });
    cancelledLesson = await mkLesson({ date: offsetDateIST(3), start_time: '11:00', end_time: '11:45', status: 'cancelled_free', lesson_no: 3 });
  });

  after(async () => {
    logout();
    if (ctx) await ctx.cleanup();
  });

  it('E7A instructor sees only their assigned lessons with zero learner PII', async () => {
    assert.equal((await apiFetch('/api/fg/instructor/lessons')).status, 401);
    assert.equal((await apiFetch('/api/fg/instructor/lessons', { token: learnerTok })).status, 403);

    await login('meena@firstgear.test', ctx.seedUserPassword);
    const meenaRes = await fetchAllInstructorLessons();
    assert.equal(meenaRes.items.length, 3);
    assert.ok(meenaRes.items.every((l) => !('email' in l) && !('phone' in l)));
    assert.equal(meenaRes.items.find((l) => l.id === pastLesson.id).hasStarted, true);
    assert.equal(meenaRes.items.find((l) => l.id === upcomingLesson.id).hasStarted, false);
    assert.equal(meenaRes.items.find((l) => l.id === cancelledLesson.id).status, 'cancelled_free');

    await login('ravi@firstgear.test', ctx.seedUserPassword);
    const raviRes = await fetchAllInstructorLessons();
    assert.equal(raviRes.items.length, 0);

    console.log('E7A EVIDENCE: meena=3 lessons (no PII), ravi=0 lessons, unauth=401, learner=403');
  });

  it('E7B assigned instructor completes lesson, updates 9-skill progress note, and learner sees it', async () => {
    const initialSkills = Object.fromEntries(SKILL_LIST.map((s) => [s, 3]));
    await login('meena@firstgear.test', ctx.seedUserPassword);
    await completeLesson({
      lessonId: pastLesson.id,
      outcome: 'completed',
      note: { skills: initialSkills, remark: 'First complete', ready_for_test: false },
    });

    // Other instructor (Ravi) and learner CANNOT modify Meena's progress note!
    assert.equal(
      (await apiFetch('/api/fg/instructor/progress-note', {
        method: 'POST',
        token: raviTok,
        body: { lesson: pastLesson.id, skills: initialSkills, remark: 'Hijack' },
      })).status,
      403,
    );
    assert.equal(
      (await apiFetch('/api/fg/instructor/progress-note', {
        method: 'POST',
        token: learnerTok,
        body: { lesson: pastLesson.id, skills: initialSkills, remark: 'Self-rate' },
      })).status,
      403,
    );

    // Invalid skill rating rejected.
    assert.equal(
      (await apiFetch('/api/fg/instructor/progress-note', {
        method: 'POST',
        token: meenaTok,
        body: { lesson: pastLesson.id, skills: { Braking: 9 }, remark: 'Invalid' },
      })).status,
      400,
    );

    // Meena updates all 9 skills and marks ready_for_test true.
    const updatedSkills = Object.fromEntries(SKILL_LIST.map((s) => [s, 5]));
    const saved = await saveInstructorProgressNote({
      lessonId: pastLesson.id,
      skills: updatedSkills,
      remark: 'Ready for test!',
      ready_for_test: true,
    });
    assert.equal(saved.ready_for_test, true);

    // Learner sees recorded progress in Progress page service (real instructorName "Meena").
    await login(learner.email, learner.password);
    const notes = await fetchNotes();
    assert.equal(notes.length, 1);
    assert.equal(notes[0].instructorName, 'Meena');
    assert.equal(notes[0].remark, 'Ready for test!');
    assert.equal(notes[0].skills['Clutch control'], 5);
    assert.equal(notes[0].skills['Road signs'], 5);

    console.log(`E7B EVIDENCE: 9 skills saved, ravi/learner=403, invalid=400, learner sees remark & "${notes[0].instructorName}"`);
  });

  it('E7C admin dashboard returns real DB stats and denies non-admins', async () => {
    assert.equal((await apiFetch('/api/fg/admin/dashboard')).status, 401);
    assert.equal((await apiFetch('/api/fg/admin/dashboard', { token: learnerTok })).status, 403);
    assert.equal((await apiFetch('/api/fg/admin/dashboard', { token: meenaTok })).status, 403);

    await login('admin@firstgear.test', ctx.seedUserPassword);
    const stats = await fetchAdminDashboard();
    assert.ok(stats.totalLearners >= 2);
    assert.equal(stats.totalInstructors, 4);
    assert.equal(stats.activeInstructors, 4);
    assert.equal(stats.upcomingLessons, 1);
    assert.equal(stats.completedLessons, 1);
    assert.equal(stats.totalPayments, 1);
    assert.ok(stats.totalRevenue > 0);
    assert.ok(stats.outstandingBalance > 0);

    console.log(`E7C EVIDENCE: learners=${stats.totalLearners} inst=${stats.activeInstructors}/${stats.totalInstructors} upcoming=${stats.upcomingLessons} completed=${stats.completedLessons} rev=${stats.totalRevenue} due=${stats.outstandingBalance}`);
  });
});
