// Live integration tests against a throwaway PocketBase instance.
// Must run sequentially (--test-concurrency=1). Never part of `npm test`.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './harness.js';

import {
  startThrowawayPocketBase,
  runSeedScript,
  fallbackSeed,
  apiFetch,
  randomEmail,
  randomPassword,
  tomorrowIST,
  offsetDateIST,
  tinyPngFile,
  tinyPdfFile,
  tinyPngDataUrl,
} from './harness.js';

import { PocketBaseAdapter } from '../src/borm/PocketBaseAdapter.js';
import { BaseModel, Lesson, BormConflictError, friendlyError } from '../src/borm/index.js';
import { login, register, logout, currentUser, refreshSession } from '../src/services/authService.js';
import { loginErrorMessage } from '../src/lib/authValidation.js';
import { fetchCourses, fetchCourse } from '../src/services/courseService.js';
import { createEnquiry } from '../src/services/enquiryService.js';
import { fetchMyProfile, saveProfile, saveConsent, fileUrl } from '../src/services/learnerService.js';
import { fetchMyEnrollment, createEnrolment, payBalance } from '../src/services/enrollmentService.js';
import { fetchPayments, fetchPayment } from '../src/services/paymentService.js';
import { fetchAttempts, saveAttempt, fetchNotes } from '../src/services/progressService.js';
import { fetchLicence, saveTestDate, saveReview } from '../src/services/licenceService.js';
import {
  fetchAvailability,
  bookLesson,
  fetchMyLessons,
  fetchNextLesson,
  fetchMyLessonSummary,
} from '../src/services/lessonService.js';
import { fetchDaySchedule } from '../src/services/scheduleService.js';
import { splitGst } from '../src/lib/paymentHelpers.js';
import { categoriseLesson } from '../src/lib/lessonHelpers.js';

const APP_COLLECTIONS = [
  'users',
  'courses',
  'instructors',
  'vehicles',
  'learner_profiles',
  'enrollments',
  'payments',
  'enquiries',
  'lessons',
  'waitlist',
  'progress_notes',
  'practice_attempts',
  'leave_requests',
  'licence_records',
  'vehicle_logs',
  'notifications',
];

const RULE_KEYS = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'];

const EXPECTED_RULE_CHANGES = {
  learner_profiles: {
    listRule: '@request.auth.id != "" && (user = @request.auth.id || parent = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
    viewRule: '@request.auth.id != "" && (user = @request.auth.id || parent = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
    createRule: '@request.auth.id != "" && (@request.body.user = @request.auth.id || @request.auth.role = "admin")',
    updateRule: '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")',
  },
  lessons: {
    listRule: '@request.auth.id != "" && (learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin")',
    viewRule: '@request.auth.id != "" && (learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin")',
    createRule: '@request.auth.role = "admin"',
    updateRule: '@request.auth.role = "admin"',
  },
  users: {
    createRule: '@request.body.role = "learner" || @request.auth.role = "admin"',
    updateRule: '@request.auth.id != "" && ((id = @request.auth.id && @request.body.role:isset = false) || @request.auth.role = "admin")',
  },
  progress_notes: {
    updateRule: '@request.auth.id != "" && (instructor.user = @request.auth.id || @request.auth.role = "admin")',
  },
  payments: {
    createRule: '@request.auth.role = "admin"',
  },
  enrollments: {
    listRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
    viewRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
    createRule: '@request.auth.role = "admin"',
    updateRule: '@request.auth.role = "admin"',
  },
  waitlist: {
    createRule: '@request.auth.id != "" && @request.body.learner = @request.auth.id',
  },
  practice_attempts: {
    createRule: '@request.auth.id != "" && @request.body.learner = @request.auth.id',
  },
  licence_records: {
    listRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
    viewRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
    createRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
    updateRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
  },
};

function loadSnapshotRules() {
  const file = path.join(REPO_ROOT, 'pocketbase', 'pb_migrations', '1797683397_collections_snapshot.js');
  const src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf('const snapshot = ');
  const end = src.indexOf('return app.importCollections');
  const cols = JSON.parse(src.slice(start + 'const snapshot = '.length, end).trim().replace(/;$/, ''));
  const map = {};
  for (const c of cols) {
    if (c.system && c.name !== 'users') continue;
    map[c.name] = Object.fromEntries(RULE_KEYS.map((k) => [k, c[k]]));
  }
  return map;
}

describe('FirstGear live PocketBase suite', () => {
  let ctx;
  let usedFallbackSeed = false;
  let seedCountsAfterFirst = null;

  const tomorrow = tomorrowIST();
  const pwA = randomPassword();
  const pwB = randomPassword();
  const pwC = randomPassword();
  const learnerA = { email: randomEmail('learnerA'), password: pwA, passwordConfirm: pwA, name: 'Asha A', phone: '9876543210' };
  const learnerB = { email: randomEmail('learnerB'), password: pwB, passwordConfirm: pwB, name: 'Bala B', phone: '9876543211' };
  const learnerC = { email: randomEmail('learnerC'), password: pwC, passwordConfirm: pwC, name: 'Charu C', phone: '9876543212' };

  const state = {
    courses: [],
    carCourse: null,
    scooterCourse: null,
    learnerAId: null,
    learnerBId: null,
    learnerCId: null,
    profileA: null,
    enrollmentA: null,
    enrollmentB: null,
    payment1: null,
    payment2: null,
    licenceA: null,
    bookedLesson1: null,
    chosenSlot: null,
    instructorsMap: {},
    vehiclesMap: {},
  };

  async function listAll(collection) {
    const res = await apiFetch(`/api/collections/${collection}/records?perPage=500`, {
      token: ctx.superuserToken,
    });
    assert.equal(res.ok, true, `superuser list ${collection} failed: HTTP ${res.status} ${res.text}`);
    return res.json.items;
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    // Point BORM at the throwaway PocketBase instance (no app code touched).
    BaseModel.setAdapter(new PocketBaseAdapter({ url: ctx.url }));
  });

  after(async () => {
    console.log('\n--- SERVER LOGS (hook/error summary) ---');
    const interesting = ctx.logs.filter((l) => /hook|fg_schedule|error|warn|fail|listen|started|migrate/i.test(l));
    for (const line of interesting.slice(0, 80)) {
      console.log(line);
    }
    if (interesting.length === 0) {
      for (const line of ctx.logs.slice(0, 40)) console.log(line);
    }
    console.log(`--- END SERVER LOGS (${ctx.logs.length} total lines; fallbackSeed=${usedFallbackSeed}) ---`);
    await ctx.cleanup();
  });

  // ---------------- A. Server and data ----------------

  it('A1 migrations applied: all 16 app collections exist', async () => {
    const res = await apiFetch('/api/collections?perPage=200', { token: ctx.superuserToken });
    assert.equal(res.ok, true, `GET /api/collections failed: ${res.status}`);
    const names = new Set(res.json.items.map((c) => c.name));
    const missing = APP_COLLECTIONS.filter((c) => !names.has(c));
    assert.deepEqual(missing, [], `Missing collections: ${missing.join(', ')}`);
    console.log(`A1 EVIDENCE: found all ${APP_COLLECTIONS.length} app collections`);
  });

  it('A2 hooks loaded without errors', () => {
    const bad = ctx.logs.filter((l) => /hook.*(error|fail)|fg_schedule.*(error|fail)|syntaxerror|referenceerror/i.test(l));
    assert.deepEqual(bad, [], `Hook load errors: ${bad.join(' | ')}`);
    console.log(`A2 EVIDENCE: 0 hook error lines in ${ctx.logs.length} startup log lines`);
  });

  it('A3 seed.mjs runs cleanly and creates expected records', async () => {
    const run = runSeedScript(ctx);
    if (run.status !== 0) {
      console.log(`A3 RAW FAILURE: exit=${run.status} stdout=${run.stdout} stderr=${run.stderr}`);
      usedFallbackSeed = true;
      await fallbackSeed(ctx);
      assert.fail(`seed.mjs exited ${run.status}: ${run.stderr || run.stdout}`);
    }

    const courses = await listAll('courses');
    const instructors = await listAll('instructors');
    const vehicles = await listAll('vehicles');
    const users = await listAll('users');
    seedCountsAfterFirst = {
      courses: courses.length,
      instructors: instructors.length,
      vehicles: vehicles.length,
      users: users.length,
    };
    assert.equal(courses.length, 4);
    assert.equal(instructors.length, 4);
    assert.equal(vehicles.length, 4);
    assert.equal(users.filter((u) => u.role === 'instructor').length, 4);
    assert.equal(users.filter((u) => u.role === 'admin').length, 1);
    assert.equal(users.filter((u) => u.role === 'learner').length, 1);
    console.log(`A3 EVIDENCE: counts=${JSON.stringify(seedCountsAfterFirst)}`);
  });

  it('A4 seed.mjs is idempotent on second run', async () => {
    if (usedFallbackSeed) {
      assert.fail('Skipped because A3 required fallbackSeed.');
    }
    const run = runSeedScript(ctx);
    assert.equal(run.status, 0, `second seed run failed: ${run.stderr || run.stdout}`);
    const after = {
      courses: (await listAll('courses')).length,
      instructors: (await listAll('instructors')).length,
      vehicles: (await listAll('vehicles')).length,
      users: (await listAll('users')).length,
    };
    assert.deepEqual(after, seedCountsAfterFirst);
    console.log(`A4 EVIDENCE: counts unchanged=${JSON.stringify(after)}`);
  });

  it('A5 rules fidelity: live rules match snapshot (plus EXPECTED_RULE_CHANGES)', async () => {
    const expected = loadSnapshotRules();
    const res = await apiFetch('/api/collections?perPage=200', { token: ctx.superuserToken });
    assert.equal(res.ok, true);

    const liveByName = Object.fromEntries(res.json.items.map((c) => [c.name, c]));
    const diffs = [];
    for (const colName of APP_COLLECTIONS) {
      const liveCol = liveByName[colName];
      assert.ok(liveCol, `Missing live collection ${colName}`);
      for (const rk of RULE_KEYS) {
        const snapVal = expected[colName][rk];
        const liveVal = liveCol[rk];
        const intended = EXPECTED_RULE_CHANGES[colName]?.[rk];
        if (intended !== undefined) {
          if (liveVal !== intended) {
            diffs.push({ colName, rk, snapVal, liveVal, intended });
          }
        } else if (liveVal !== snapVal) {
          diffs.push({ colName, rk, snapVal, liveVal, intended: snapVal });
        }
      }
    }

    if (diffs.length > 0) {
      console.log('A5 DIFF TABLE:');
      for (const d of diffs) {
        console.log(`  ${d.colName}.${d.rk} | expected=${JSON.stringify(d.intended)} | live=${JSON.stringify(d.liveVal)}`);
      }
    } else {
      console.log(`A5 EVIDENCE: 0 unexpected differences across ${APP_COLLECTIONS.length * RULE_KEYS.length} rules (expectedChanges=${Object.values(EXPECTED_RULE_CHANGES).reduce((n, o) => n + Object.keys(o).length, 0)})`);
    }
    assert.equal(diffs.length, 0, `Unexpected rule differences: ${diffs.length}`);
  });

  // Cache instructor/vehicle metadata for later assertions.
  it('setup cache of seeded instructors and vehicles', async () => {
    for (const i of await listAll('instructors')) state.instructorsMap[i.id] = i;
    for (const v of await listAll('vehicles')) state.vehiclesMap[v.id] = v;
    assert.equal(Object.keys(state.instructorsMap).length, 4);
    assert.equal(Object.keys(state.vehiclesMap).length, 4);
  });

  // ---------------- B. Authentication ----------------

  it('B1 register a new learner via authService.register', async () => {
    const user = await register(learnerA);
    assert.equal(user.email, learnerA.email);
    assert.equal(user.role, 'learner');
    assert.equal(currentUser()?.id, user.id);
    state.learnerAId = user.id;
    console.log(`B1 EVIDENCE: registered id=${user.id} role=${user.role}`);
  });

  it('B2 unauthenticated raw POST creating admin user is rejected', async () => {
    const pw = randomPassword();
    const res = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      body: { email: randomEmail('eviladmin'), password: pw, passwordConfirm: pw, role: 'admin', name: 'Evil' },
    });
    assert.equal(res.ok, false, `expected rejection, got HTTP ${res.status}`);
    console.log(`B2 EVIDENCE: HTTP ${res.status} msg=${res.json?.message}`);
  });

  it('B3 wrong password maps via loginErrorMessage', async () => {
    logout();
    let caught = null;
    try {
      await login(learnerA.email, 'WrongPassword!123');
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'Expected login to throw');
    const mapped = loginErrorMessage(caught);
    console.log(`B3 EVIDENCE: rawStatus=${caught.status} rawMsg="${caught.message}" mapped="${mapped}"`);
    assert.equal(mapped, 'Incorrect email or password.');
  });

  it('B4 login with correct credentials, currentUser, and refreshSession', async () => {
    const u = await login(learnerA.email, learnerA.password);
    assert.equal(u.id, state.learnerAId);
    assert.equal(currentUser()?.id, state.learnerAId);
    const refreshed = await refreshSession();
    assert.equal(refreshed?.id, state.learnerAId);
    console.log(`B4 EVIDENCE: logged in and refreshed id=${refreshed.id}`);
  });

  it('B5 logout clears session', () => {
    logout();
    assert.equal(currentUser(), null);
    console.log('B5 EVIDENCE: currentUser() === null after logout');
  });

  // ---------------- C. Learner workflows ----------------

  it('C1 fetchCourses returns 4 courses with array includes; bad id returns null', async () => {
    await login(learnerA.email, learnerA.password);
    const courses = await fetchCourses();
    assert.equal(courses.length, 4);
    for (const c of courses) {
      assert.ok(Array.isArray(c.includes), `${c.name}.includes must be array`);
      assert.ok(c.includes.length > 0);
    }
    const missing = await fetchCourse('nonexistentid123');
    assert.equal(missing, null);
    state.courses = courses;
    state.carCourse = courses.find((c) => c.name === 'Car Learner');
    state.scooterCourse = courses.find((c) => c.name === 'Two-Wheeler');
    assert.ok(state.carCourse && state.scooterCourse);
    console.log(`C1 EVIDENCE: 4 courses loaded, bad id -> null`);
  });

  it('C2 createEnquiry works unauthenticated; unauthenticated list denied', async () => {
    logout();
    const created = await createEnquiry({
      name: 'Prospect',
      phone: '9876500000',
      email: 'prospect@example.com',
      vehicle_type: 'car',
      has_learner_licence: false,
      preferred_time: 'morning',
      source: 'web',
      status: 'new',
    });
    assert.ok(created.id);
    const listRes = await apiFetch('/api/collections/enquiries/records');
    const deniedOrEmpty = !listRes.ok || (Array.isArray(listRes.json?.items) && listRes.json.items.length === 0);
    assert.equal(deniedOrEmpty, true, `expected denied or empty, got HTTP ${listRes.status} ${listRes.text}`);
    console.log(`C2 EVIDENCE: created id=${created.id}, unauth list HTTP ${listRes.status} items=${listRes.json?.items?.length ?? 'n/a'}`);
  });

  it('C3 saveProfile with real PNG & PDF uploads, download URL works, re-save preserves files', async () => {
    await login(learnerA.email, learnerA.password);
    const created = await saveProfile(null, {
      dob: '2000-05-15',
      address: 'FC Road, Pune',
      files: {
        id_proof: tinyPdfFile('id.pdf'),
        address_proof: tinyPdfFile('addr.pdf'),
        photo: tinyPngFile('me.png'),
      },
    });
    assert.equal(created.verification_status, 'pending');
    assert.equal(created.stage, 'documents_pending');
    assert.ok(created.id_proof && created.address_proof && created.photo);

    for (const key of ['id_proof', 'address_proof', 'photo']) {
      const url = fileUrl(created, created[key]);
      assert.ok(url.startsWith('http'), `bad url for ${key}: ${url}`);
      const dl = await fetch(url);
      const buf = await dl.arrayBuffer();
      assert.equal(dl.status, 200, `download ${key} failed: ${dl.status}`);
      assert.ok(buf.byteLength > 0, `empty file for ${key}`);
    }

    const updated = await saveProfile(created, {
      dob: '2000-05-15',
      address: 'JM Road, Pune',
      files: {},
    });
    assert.equal(updated.id_proof, created.id_proof);
    assert.equal(updated.photo, created.photo);
    assert.equal(updated.verification_status, 'pending');
    state.profileA = updated;
    console.log(`C3 EVIDENCE: profile id=${updated.id} status=${updated.verification_status} 3/3 downloads HTTP 200`);
  });

  it('C4 saveConsent stores signature & throws with no profile', async () => {
    await assert.rejects(
      () => saveConsent(null, { name: 'Asha A', signatureDataUrl: tinyPngDataUrl() }),
      /Please complete your profile first, then sign the form\./,
    );
    const signed = await saveConsent(state.profileA, {
      name: 'Asha A',
      signatureDataUrl: tinyPngDataUrl(),
    });
    assert.equal(signed.consent_name, 'Asha A');
    assert.ok(signed.consent_signed_at);
    assert.ok(signed.signature);
    state.profileA = signed;
    console.log(`C4 EVIDENCE: consent saved, signature=${signed.signature}`);
  });

  it('C5 createEnrolment (Car Learner, half payment)', async () => {
    const half = Math.ceil(state.carCourse.price / 2);
    const res = await createEnrolment({ course: state.carCourse, method: 'upi', now: half });
    assert.equal(res.enrollment.status, 'active');
    assert.equal(res.enrollment.amount_paid, half);
    assert.equal(res.enrollment.amount_total, state.carCourse.price);
    assert.equal(res.payment.amount, half);
    assert.equal(res.payment.gst_amount, splitGst(half).gst);
    assert.match(res.payment.invoice_no, /^FG-\d{4}-\d{4}$/);
    // After C5, also fetch expanded enrollment (like Book.jsx does) so D-series checks reflect real Book.jsx flow.
    // Keep checking raw C5 return value explicitly for bug reporting.
    const c5HasCourseObj = typeof res.enrollment.course === 'object' && res.enrollment.course !== null;
    console.log(`C5 EVIDENCE: enrollment=${res.enrollment.id} status=active paid=${half} invoice=${res.payment.invoice_no} returnedCourseType=${typeof res.enrollment.course} expandedObj=${c5HasCourseObj}`);
    state.enrollmentA = res.enrollment;
    state.payment1 = res.payment;
  });

  it('C6 fetchMyEnrollment, payBalance twice, fetchPayments, fetchPayment', async () => {
    const enr = await fetchMyEnrollment();
    assert.equal(enr.id, state.enrollmentA.id);
    assert.ok(Array.isArray(enr.course.includes));
    // Refresh cached enrollment with expanded course (matching Book.jsx's real load flow).
    state.enrollmentA = enr;

    const pay2 = await payBalance(enr.id, 'card');
    state.payment2 = pay2;
    const afterEnr = await fetchMyEnrollment();
    assert.equal(afterEnr.amount_paid, afterEnr.amount_total);

    await assert.rejects(() => payBalance(enr.id, 'upi'), /Nothing left to pay\./);

    const payments = await fetchPayments();
    assert.equal(payments.length, 2);
    assert.equal(payments[0].id, pay2.id);

    const detail = await fetchPayment(pay2.id);
    assert.equal(detail.courseName, state.carCourse.name);
    console.log(`C6 EVIDENCE: paid balance=${pay2.amount}, 2nd pay rejected, courseName="${detail.courseName}"`);
  });

  it('C7 practice attempts: saveAttempt and fetchAttempts', async () => {
    const saved = await saveAttempt(8, 10);
    const all = await fetchAttempts();
    assert.equal(all.length, 1);
    assert.equal(all[0].id, saved.id);
    assert.equal(all[0].score, 8);
    assert.equal(all[0].total, 10);
    console.log(`C7 EVIDENCE: attempt id=${saved.id} score=8/10`);
  });

  it('C8 licence: fetchLicence null -> create -> update -> saveReview', async () => {
    assert.equal(await fetchLicence(), null);
    const created = await saveTestDate(null, tomorrow);
    assert.equal(created.test_result, 'pending');
    const updated = await saveTestDate(created, offsetDateIST(5));
    assert.equal(updated.id, created.id);
    const reviewed = await saveReview(updated, 5, 'Great school!');
    assert.equal(reviewed.review_rating, 5);
    assert.equal(reviewed.review_text, 'Great school!');
    state.licenceA = reviewed;
    console.log(`C8 EVIDENCE: licence id=${reviewed.id} test_result=${reviewed.test_result} rating=5`);
  });

  it('C9 progress_notes returns real instructorName without exposing user PII (Phase 7B)', async () => {
    const firstInstId = Object.keys(state.instructorsMap)[0];
    const createRes = await apiFetch('/api/collections/progress_notes/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: {
        learner: state.learnerAId,
        instructor: firstInstId,
        skills: { Braking: 4, Steering: 3 },
        remark: 'Steady progress',
        ready_for_test: false,
      },
    });
    assert.equal(createRes.ok, true, `create progress_note failed: ${createRes.text}`);

    const notes = await fetchNotes();
    assert.equal(notes.length, 1);
    assert.ok(notes[0].instructorName && notes[0].instructorName !== 'Your instructor', `Expected real name, got "${notes[0].instructorName}"`);
    assert.equal('email' in notes[0], false);
    assert.equal('phone' in notes[0], false);
    assert.equal('role' in notes[0], false);
    console.log(`C9 EVIDENCE: instructorName="${notes[0].instructorName}" (no PII exposed)`);
  });

  it('C10 learner B cannot read learner A records', async () => {
    logout();
    const userB = await register(learnerB);
    state.learnerBId = userB.id;

    assert.equal(await fetchMyProfile(), null);
    assert.equal(await fetchMyEnrollment(), null);
    assert.deepEqual(await fetchPayments(), []);
    assert.deepEqual(await fetchMyLessons(), []);
    assert.equal(await fetchLicence(), null);

    // Direct GET by learner A's ID must fail (404/403).
    const profileProbe = await apiFetch(`/api/collections/learner_profiles/records/${state.profileA.id}`, {
      token: (await apiFetch('/api/collections/users/auth-with-password', {
        method: 'POST',
        body: { identity: learnerB.email, password: learnerB.password },
      })).json.token,
    });
    assert.equal(profileProbe.ok, false);
    console.log(`C10 EVIDENCE: learner B saw empty own lists; direct profileA GET HTTP ${profileProbe.status}`);
  });

  // ---------------- D. Scheduling and booking ----------------

  it('D1 availability without login returns 401', async () => {
    const res = await apiFetch(`/api/fg/availability?enrollment=${state.enrollmentA.id}&date=${tomorrow}&gender=any`);
    assert.equal(res.status, 401, `expected 401, got ${res.status} ${res.text}`);
    console.log(`D1 EVIDENCE: HTTP ${res.status} ${res.json?.message}`);
  });

  it('D2 availability for learner A car enrollment returns valid, private slots', async () => {
    await login(learnerA.email, learnerA.password);
    const data = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow, gender: 'any' });
    assert.equal(data.vehicleType, 'car');
    assert.equal(data.lessonMinutes, 45);
    assert.ok(Array.isArray(data.slots) && data.slots.length > 0);
    const rawStr = JSON.stringify(data);
    assert.equal(rawStr.includes('@'), false, 'Response leaked an email!');
    assert.equal(rawStr.includes('980000'), false, 'Response leaked a phone number!');

    const freeSlots = data.slots.filter((s) => s.status === 'free');
    assert.ok(freeSlots.length > 0, 'Expected at least 1 free slot tomorrow');
    for (const s of freeSlots) {
      assert.ok(s.instructorId && s.vehicleId && s.instructorName);
      assert.ok(s.start >= '06:00' && s.end <= '20:00');
      const inst = state.instructorsMap[s.instructorId];
      if (inst.shift === 'morning') assert.ok(s.start >= '06:00' && s.end <= '13:00');
      if (inst.shift === 'evening') assert.ok(s.start >= '13:00' && s.end <= '20:00');
    }
    state.chosenSlot = freeSlots.find((s) => s.start === '09:00') || freeSlots[0];
    console.log(`D2 EVIDENCE: ${data.slots.length} slots, ${freeSlots.length} free, picked ${state.chosenSlot.start}-${state.chosenSlot.end} inst=${state.chosenSlot.instructorName}`);
  });

  it('D3 availability rejects past, >30d, malformed, and missing enrollment with 400', async () => {
    for (const [label, q] of [
      ['past', `enrollment=${state.enrollmentA.id}&date=${offsetDateIST(-1)}`],
      ['>30d', `enrollment=${state.enrollmentA.id}&date=${offsetDateIST(35)}`],
      ['malformed', `enrollment=${state.enrollmentA.id}&date=20-12-2026`],
      ['missing-enr', `date=${tomorrow}`],
    ]) {
      let caught = null;
      try {
        const [path, qs] = [`/api/fg/availability`, Object.fromEntries(new URLSearchParams(q))];
        const { bormApi } = await import('../src/borm/index.js');
        await bormApi.get(path, qs);
      } catch (err) {
        caught = err;
      }
      assert.ok(caught, `${label} should fail`);
      assert.equal(caught.status, 400, `${label}: expected 400 got ${caught.status} ${caught.message}`);
    }
    console.log('D3 EVIDENCE: past, >30d, malformed, missing enrollment all returned 400');
  });

  it('D4 learner B using learner A enrollment -> 403; inactive enrollment -> error', async () => {
    await login(learnerB.email, learnerB.password);
    let caught403 = null;
    try {
      await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow });
    } catch (err) {
      caught403 = err;
    }
    assert.ok(caught403 && caught403.status === 403, `expected 403, got ${caught403?.status} ${caught403?.message}`);

    // Create inactive (pending_payment) enrollment for learner B via superuser.
    const inactiveRes = await apiFetch('/api/collections/enrollments/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: {
        learner: state.learnerBId,
        course: state.scooterCourse.id,
        status: 'pending_payment',
        lessons_total: 10,
        lessons_used: 0,
        extra_lessons: 0,
        amount_total: 3500,
        amount_paid: 0,
      },
    });
    assert.equal(inactiveRes.ok, true);
    let caughtInactive = null;
    try {
      await fetchAvailability({ enrollmentId: inactiveRes.json.id, date: tomorrow });
    } catch (err) {
      caughtInactive = err;
    }
    assert.ok(caughtInactive, 'expected error for inactive enrollment');
    // Activate it later for scooter checks.
    await apiFetch(`/api/collections/enrollments/records/${inactiveRes.json.id}`, {
      method: 'DELETE',
      token: ctx.superuserToken,
    });
    console.log(`D4 EVIDENCE: other-learner HTTP ${caught403.status}, inactive HTTP ${caughtInactive.status} "${caughtInactive.message}"`);
  });

  it('D5 gender filter returns only matching gender instructors', async () => {
    await login(learnerA.email, learnerA.password);
    const fem = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow, gender: 'female' });
    const male = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow, gender: 'male' });
    assert.ok(fem.slots.some((s) => s.status === 'free'));
    assert.ok(male.slots.some((s) => s.status === 'free'));
    for (const s of fem.slots.filter((x) => x.status === 'free')) {
      assert.equal(state.instructorsMap[s.instructorId].gender, 'female');
    }
    for (const s of male.slots.filter((x) => x.status === 'free')) {
      assert.equal(state.instructorsMap[s.instructorId].gender, 'male');
    }
    console.log(`D5 EVIDENCE: female free=${fem.slots.filter((x) => x.status === 'free').length}, male free=${male.slots.filter((x) => x.status === 'free').length}`);
  });

  it('D6 vehicle rules: car requires dual_control; scooter returns scooter only', async () => {
    const carData = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow });
    for (const s of carData.slots.filter((x) => x.status === 'free')) {
      const v = state.vehiclesMap[s.vehicleId];
      assert.equal(v.type, 'car');
      assert.equal(v.dual_control, true);
    }

    await login(learnerB.email, learnerB.password);
    const resB = await createEnrolment({ course: state.scooterCourse, method: 'upi', now: state.scooterCourse.price });
    state.enrollmentB = await fetchMyEnrollment();
    assert.equal(state.enrollmentB.id, resB.enrollment.id);
    const scooterData = await fetchAvailability({ enrollmentId: state.enrollmentB.id, date: tomorrow });
    assert.equal(scooterData.vehicleType, 'scooter');
    assert.ok(scooterData.slots.some((s) => s.status === 'free'));
    for (const s of scooterData.slots.filter((x) => x.status === 'free')) {
      assert.equal(state.vehiclesMap[s.vehicleId].type, 'scooter');
    }
    console.log(`D6 EVIDENCE: car dual_control verified; scooter free=${scooterData.slots.filter((x) => x.status === 'free').length}`);
  });

  it('D7 bookLesson succeeds and shows in fetchMyLessons, fetchNextLesson, summary', async () => {
    await login(learnerA.email, learnerA.password);
    const booked = await bookLesson({
      enrollmentId: state.enrollmentA.id,
      date: tomorrow,
      startTime: state.chosenSlot.start,
      instructorId: state.chosenSlot.instructorId,
      vehicleId: state.chosenSlot.vehicleId,
      pickup: true,
      pickupAddress: 'FC Road, Pune',
    });
    assert.equal(booked.status, 'booked');
    assert.equal(booked.lesson_no, 1);
    assert.equal(booked.date, tomorrow);
    assert.equal(booked.start_time, state.chosenSlot.start);
    assert.equal(booked.end_time, state.chosenSlot.end);
    state.bookedLesson1 = booked;

    const myLessons = await fetchMyLessons();
    assert.equal(myLessons.length, 1);
    assert.equal(categoriseLesson(myLessons[0]), 'upcoming');

    const next = await fetchNextLesson();
    assert.equal(next.date, tomorrow);

    const summary = await fetchMyLessonSummary();
    assert.equal(summary.used, 1);
    assert.equal(summary.remaining, summary.total - 1);
    console.log(`D7 EVIDENCE: lesson=${booked.id} ${booked.start_time}-${booked.end_time} no=${booked.lesson_no} used=${summary.used}/${summary.total}`);
  });

  it('D8 booked instructor+vehicle no longer offered for overlapping slot', async () => {
    const data = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow });
    const sameStart = data.slots.find((s) => s.start === state.chosenSlot.start);
    if (sameStart.status === 'free') {
      assert.notEqual(sameStart.instructorId, state.chosenSlot.instructorId);
      assert.notEqual(sameStart.vehicleId, state.chosenSlot.vehicleId);
    }
    console.log(`D8 EVIDENCE: slot ${state.chosenSlot.start} now status=${sameStart.status} inst=${sameStart.instructorId} veh=${sameStart.vehicleId}`);
  });

  it('D9 duplicate slot rejected with BormConflictError (slot_taken)', async () => {
    // Direct learner writes are now blocked (Phase 6); test duplicate slot via admin direct create (overlap hook).
    await login('admin@firstgear.test', ctx.seedUserPassword);
    let caught = null;
    try {
      await Lesson.create({
        learner: state.learnerBId,
        enrollment: state.enrollmentB.id,
        instructor: state.chosenSlot.instructorId,
        vehicle: state.chosenSlot.vehicleId,
        date: tomorrow,
        start_time: state.chosenSlot.start,
        end_time: state.chosenSlot.end,
        status: 'booked',
        is_trial: false,
      });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'Expected duplicate slot to throw');
    const detail = caught.cause?.response;
    console.log(`D9 EVIDENCE: class=${caught.name} status=${caught.status} code=${caught.code} msg="${caught.message}" fieldErrors=${JSON.stringify(caught.fieldErrors)} raw=${JSON.stringify(detail)}`);
    assert.ok(caught instanceof BormConflictError, `Expected BormConflictError, got ${caught.name}`);
  });

  it('D10 overlap guard rejects partial instructor overlap and vehicle overlap', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const otherInst = Object.values(state.instructorsMap).find((i) => i.id !== state.chosenSlot.instructorId);
    const otherVeh = Object.values(state.vehiclesMap).find((v) => v.id !== state.chosenSlot.vehicleId && v.type === 'car');
    const startPlus30 = (() => {
      const [h, m] = state.chosenSlot.start.split(':').map(Number);
      const t = h * 60 + m + 30;
      return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    })();
    const endPlus75 = (() => {
      const [h, m] = state.chosenSlot.start.split(':').map(Number);
      const t = h * 60 + m + 75;
      return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    })();

    let errInst = null;
    try {
      await Lesson.create({
        learner: state.learnerBId,
        instructor: state.chosenSlot.instructorId,
        vehicle: otherVeh.id,
        date: tomorrow,
        start_time: startPlus30,
        end_time: endPlus75,
        status: 'booked',
      });
    } catch (e) {
      errInst = e;
    }
    console.log(`D10 RAW INST: class=${errInst?.name} status=${errInst?.status} code=${errInst?.code} raw=${JSON.stringify(errInst?.cause?.response)}`);
    assert.ok(errInst instanceof BormConflictError, `instructor overlap got ${errInst?.name} ${errInst?.message}`);

    let errVeh = null;
    let caughtHook = null;
    try {
      await Lesson.create({
        learner: state.learnerBId,
        instructor: otherInst.id,
        vehicle: state.chosenSlot.vehicleId,
        date: tomorrow,
        start_time: startPlus30,
        end_time: endPlus75,
        status: 'booked',
      });
    } catch (e) {
      errVeh = e;
      caughtHook = e;
    }
    console.log(`D10 RAW VEH: class=${caughtHook?.name} status=${caughtHook?.status} raw=${JSON.stringify(caughtHook?.cause?.response)}`);
    assert.ok(errVeh instanceof BormConflictError, `vehicle overlap got ${errVeh?.name} ${errVeh?.message}`);
    console.log(`D10 EVIDENCE: instructor overlap -> ${errInst.code} (${errInst.status}); vehicle overlap -> ${errVeh.code} (${errVeh.status})`);
  });

  it('D11 touching boundary lesson is allowed', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const startTouching = state.chosenSlot.end;
    const [h, m] = startTouching.split(':').map(Number);
    const endTouching = `${String(Math.floor((h * 60 + m + 30) / 60)).padStart(2, '0')}:${String((h * 60 + m + 30) % 60).padStart(2, '0')}`;
    const otherVeh = Object.values(state.vehiclesMap).find((v) => v.type === 'scooter');
    console.log(`D11 RAW START: chosenSlot=${JSON.stringify(state.chosenSlot)} booked1=${JSON.stringify(state.bookedLesson1 ? { start: state.bookedLesson1.start_time, end: state.bookedLesson1.end_time } : null)}`);
    try {
      const created = await Lesson.create({
        learner: state.learnerBId,
        instructor: state.chosenSlot.instructorId,
        vehicle: otherVeh.id,
        date: tomorrow,
        start_time: startTouching,
        end_time: endTouching,
        status: 'booked',
      });
      assert.ok(created.id);
      await apiFetch(`/api/collections/lessons/records/${created.id}`, {
        method: 'DELETE',
        token: ctx.superuserToken,
      });
      console.log(`D11 EVIDENCE: touching slot ${startTouching}-${endTouching} allowed id=${created.id}`);
    } catch (e) {
      console.log(`D11 RAW ERROR: class=${e.name} status=${e.status} code=${e.code} fieldErrors=${JSON.stringify(e.fieldErrors)} raw=${JSON.stringify(e.cause?.response)}`);
      throw e;
    }
  });

  it('D12 cancelled_free lesson frees the slot for rebooking', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const patch = await apiFetch(`/api/collections/lessons/records/${state.bookedLesson1.id}`, {
      method: 'PATCH',
      token: ctx.superuserToken,
      body: { status: 'cancelled_free' },
    });
    assert.equal(patch.ok, true);

    const rebooked = await Lesson.create({
      learner: state.learnerBId,
      instructor: state.chosenSlot.instructorId,
      vehicle: state.chosenSlot.vehicleId,
      date: tomorrow,
      start_time: state.chosenSlot.start,
      end_time: state.chosenSlot.end,
      status: 'booked',
    });
    assert.ok(rebooked.id);
    // Clean up rebooked and restore bookedLesson1 so D17 sees learner A's lesson.
    await apiFetch(`/api/collections/lessons/records/${rebooked.id}`, { method: 'DELETE', token: ctx.superuserToken });
    await apiFetch(`/api/collections/lessons/records/${state.bookedLesson1.id}`, {
      method: 'PATCH',
      token: ctx.superuserToken,
      body: { status: 'booked' },
    });
    console.log(`D12 EVIDENCE: cancelled_free freed slot, rebook succeeded id=${rebooked.id}`);
  });

  it('D13 approved leave blocks instructor; pending/rejected leave do not', async () => {
    await login(learnerA.email, learnerA.password);
    const targetInstId = state.chosenSlot.instructorId;

    const mkLeave = async (status) => {
      const r = await apiFetch('/api/collections/leave_requests/records', {
        method: 'POST',
        token: ctx.superuserToken,
        body: { instructor: targetInstId, from_date: tomorrow, to_date: tomorrow, type: 'leave', reason: 'test', status },
      });
      assert.equal(r.ok, true);
      return r.json.id;
    };
    const delLeave = async (id) => {
      await apiFetch(`/api/collections/leave_requests/records/${id}`, { method: 'DELETE', token: ctx.superuserToken });
    };

    const approvedId = await mkLeave('approved');
    const whileApproved = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow });
    assert.equal(whileApproved.slots.some((s) => s.instructorId === targetInstId), false);
    await delLeave(approvedId);

    const pendingId = await mkLeave('pending');
    const whilePending = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow });
    const hasWhenPending = whilePending.slots.some((s) => s.instructorId === targetInstId);
    await delLeave(pendingId);

    const rejectedId = await mkLeave('rejected');
    const whileRejected = await fetchAvailability({ enrollmentId: state.enrollmentA.id, date: tomorrow });
    const hasWhenRejected = whileRejected.slots.some((s) => s.instructorId === targetInstId);
    await delLeave(rejectedId);

    console.log(`D13 EVIDENCE: approved blocked inst=${targetInstId}; pending offered=${hasWhenPending}; rejected offered=${hasWhenRejected}`);
    // Note: chosenSlot itself is booked by learner A, so other free slots for that instructor should exist.
    assert.ok(hasWhenPending, 'Pending leave should not block instructor');
    assert.ok(hasWhenRejected, 'Rejected leave should not block instructor');
  });

  it('D14 lessons-left limit enforced by bookLesson', async () => {
    logout();
    const userC = await register(learnerC);
    state.learnerCId = userC.id;
    const { enrollment } = await createEnrolment({ course: state.carCourse, method: 'upi', now: state.carCourse.price });
    await apiFetch(`/api/collections/enrollments/records/${enrollment.id}`, {
      method: 'PATCH',
      token: ctx.superuserToken,
      body: { lessons_total: 1 },
    });
    const freshEnr = await fetchMyEnrollment();
    const avail = await fetchAvailability({ enrollmentId: freshEnr.id, date: offsetDateIST(2) });
    const slot1 = avail.slots.find((s) => s.status === 'free');
    assert.ok(slot1);
    const l1 = await bookLesson({
      enrollmentId: freshEnr.id,
      date: offsetDateIST(2),
      startTime: slot1.start,
      instructorId: slot1.instructorId,
      vehicleId: slot1.vehicleId,
    });
    assert.ok(l1.id);
    await assert.rejects(
      () =>
        bookLesson({
          enrollmentId: freshEnr.id,
          date: offsetDateIST(3),
          startTime: slot1.start,
          instructorId: slot1.instructorId,
          vehicleId: slot1.vehicleId,
        }),
      /You have no lessons left\. Please buy extra lessons\./,
    );
    console.log(`D14 EVIDENCE: 1st lesson booked id=${l1.id}; 2nd blocked with "no lessons left"`);
  });

  it('D15 pickup rules for car (empty address) and scooter', async () => {
    await login(learnerA.email, learnerA.password);
    await assert.rejects(
      () =>
        bookLesson({
          enrollmentId: state.enrollmentA.id,
          date: offsetDateIST(4),
          startTime: '09:00',
          instructorId: state.chosenSlot.instructorId,
          vehicleId: state.chosenSlot.vehicleId,
          pickup: true,
          pickupAddress: '   ',
        }),
      /Please enter a pick-up address\./,
    );

    await login(learnerB.email, learnerB.password);
    const scooterVeh = Object.values(state.vehiclesMap).find((v) => v.type === 'scooter');
    const scooterInst = Object.values(state.instructorsMap).find((i) => i.vehicle_types?.includes('scooter'));
    let scooterErr = null;
    try {
      const res = await bookLesson({
        enrollmentId: state.enrollmentB.id,
        date: offsetDateIST(4),
        startTime: '09:00',
        instructorId: scooterInst.id,
        vehicleId: scooterVeh.id,
        pickup: true,
        pickupAddress: 'Should fail',
      });
      await apiFetch(`/api/collections/lessons/records/${res.id}`, { method: 'DELETE', token: ctx.superuserToken });
    } catch (e) {
      scooterErr = e;
    }
    console.log(`D15 EVIDENCE: car empty address threw; scooter pickup=true threw=${Boolean(scooterErr)} msg="${scooterErr?.message || 'NONE (silently ignored!)'}"`);
    assert.ok(scooterErr, 'Expected scooter pickup=true to throw');
    assert.match(scooterErr.message, /Home pick-up is only available for car courses\./);
  });

  it('D16 learner cannot create a lesson for another learner', async () => {
    await login(learnerB.email, learnerB.password);
    let caught = null;
    try {
      await Lesson.create({
        learner: state.learnerAId,
        instructor: state.chosenSlot.instructorId,
        vehicle: state.chosenSlot.vehicleId,
        date: offsetDateIST(5),
        start_time: '09:00',
        end_time: '09:45',
        status: 'booked',
      });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'Expected create for another learner to be denied');
    console.log(`D16 EVIDENCE: denied status=${caught.status} code=${caught.code} msg="${caught.message}"`);
  });

  it('D17 admin fetchDaySchedule shows booked lesson and approved leave absent flag', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const schedule = await fetchDaySchedule(tomorrow);
    assert.equal(schedule.length, 4);
    const instRow = schedule.find((r) => r.id === state.chosenSlot.instructorId);
    assert.ok(instRow, 'instructor row missing');
    const foundLesson = instRow.lessons.find((l) => l.id === state.bookedLesson1.id);
    assert.ok(foundLesson, 'bookedLesson1 not found in admin schedule');
    assert.equal(foundLesson.learner, learnerA.name);
    assert.ok(foundLesson.vehicle.includes('('));

    const leaveRes = await apiFetch('/api/collections/leave_requests/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { instructor: state.chosenSlot.instructorId, from_date: tomorrow, to_date: tomorrow, type: 'sick', reason: 'test', status: 'approved' },
    });
    assert.equal(leaveRes.ok, true);
    const scheduleAbsent = await fetchDaySchedule(tomorrow);
    assert.equal(scheduleAbsent.find((r) => r.id === state.chosenSlot.instructorId).absent, true);
    await apiFetch(`/api/collections/leave_requests/records/${leaveRes.json.id}`, { method: 'DELETE', token: ctx.superuserToken });
    console.log(`D17 EVIDENCE: found lesson learner="${foundLesson.learner}" veh="${foundLesson.vehicle}" absentFlag=true`);
  });

  // ---------------- E. Rules sanity probes ----------------

  it('E1 learner updating own enrollment amount_paid/status is denied (Phase 7A)', async () => {
    await login(learnerA.email, learnerA.password);
    const tok = (await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: learnerA.email, password: learnerA.password },
    })).json.token;
    const res = await apiFetch(`/api/collections/enrollments/records/${state.enrollmentA.id}`, {
      method: 'PATCH',
      token: tok,
      body: { amount_paid: 99999, status: 'completed' },
    });
    console.log(`E1 EVIDENCE: learner PATCH enrollment -> HTTP ${res.status} ok=${res.ok}`);
    assert.equal(res.ok, false, `Expected learner enrollment PATCH denied, got HTTP ${res.status}`);
  });

  it('E2 learner updating own verification_status to verified is denied (Phase 7A)', async () => {
    const tok = (await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: learnerA.email, password: learnerA.password },
    })).json.token;
    const res = await apiFetch(`/api/collections/learner_profiles/records/${state.profileA.id}`, {
      method: 'PATCH',
      token: tok,
      body: { verification_status: 'verified' },
    });
    console.log(`E2 EVIDENCE: learner PATCH profile verification_status -> HTTP ${res.status} ok=${res.ok}`);
    assert.equal(res.ok, false, `Expected learner verification_status PATCH denied, got HTTP ${res.status}`);
  });

  it('E3 learner direct lesson create & update are now denied (Phase 6)', async () => {
    const tok = (await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: learnerA.email, password: learnerA.password },
    })).json.token;
    const eveInst = Object.values(state.instructorsMap).find((i) => i.shift === 'evening');
    const carVeh = Object.values(state.vehiclesMap).find((v) => v.type === 'car');
    const resCreate = await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token: tok,
      body: {
        learner: state.learnerAId,
        instructor: eveInst.id,
        vehicle: carVeh.id,
        date: offsetDateIST(6),
        start_time: '06:00',
        end_time: '06:45',
        status: 'completed',
      },
    });
    const resUpdate = await apiFetch(`/api/collections/lessons/records/${state.bookedLesson1.id}`, {
      method: 'PATCH',
      token: tok,
      body: { status: 'completed' },
    });
    console.log(`E3 EVIDENCE: learner direct POST=${resCreate.status} (ok=${resCreate.ok}); learner direct PATCH=${resUpdate.status} (ok=${resUpdate.ok})`);
    assert.equal(resCreate.ok, false);
    assert.equal(resUpdate.ok, false);
  });

  it('E4 learner lists only self in users; admin lists all', async () => {
    const learnerTok = (await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: learnerA.email, password: learnerA.password },
    })).json.token;
    const adminTok = (await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: 'admin@firstgear.test', password: ctx.seedUserPassword },
    })).json.token;

    const lRes = await apiFetch('/api/collections/users/records?perPage=50', { token: learnerTok });
    const aRes = await apiFetch('/api/collections/users/records?perPage=50', { token: adminTok });
    assert.equal(lRes.ok, true);
    assert.equal(aRes.ok, true);
    assert.equal(lRes.json.items.length, 1);
    assert.equal(lRes.json.items[0].id, state.learnerAId);
    assert.ok(aRes.json.items.length >= 8);
    console.log(`E4 EVIDENCE: learner saw ${lRes.json.items.length} user; admin saw ${aRes.json.items.length} users`);
  });

  it('E5 unauthenticated courses list/view works; payments/lessons/profiles denied or empty', async () => {
    const courses = await apiFetch('/api/collections/courses/records');
    const payments = await apiFetch('/api/collections/payments/records');
    const lessons = await apiFetch('/api/collections/lessons/records');
    const profiles = await apiFetch('/api/collections/learner_profiles/records');
    const profileView = await apiFetch(`/api/collections/learner_profiles/records/${state.profileA.id}`);
    console.log(`E5 EVIDENCE: courses=${courses.status}(${courses.json.items.length}); payments=${payments.status}(${payments.json?.items?.length || 0}); lessons=${lessons.status}(${lessons.json?.items?.length || 0}); profiles=${profiles.status}(${profiles.json?.items?.length || 0}); profileView=${profileView.status}(ok=${profileView.ok})`);
    assert.equal(courses.status, 200);
    assert.equal(courses.json.items.length, 4);
    assert.equal(payments.json?.items?.length || 0, 0);
    assert.equal(lessons.json?.items?.length || 0, 0);
    assert.equal(profiles.json?.items?.length || 0, 0);
    assert.equal(profileView.ok, false, `Expected unauth view of profileA denied, got HTTP ${profileView.status}`);
  });

  it('E6 empty-relation probes (unauth and unrelated learner B)', async () => {
    const token = ctx.superuserToken;
    const learnerBTok = (await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: learnerB.email, password: learnerB.password },
    })).json.token;

    // Create records with empty optional relations.
    const emptyLesson = (await apiFetch('/api/collections/lessons/records', {
      method: 'POST',
      token,
      body: { date: offsetDateIST(10), start_time: '08:00', end_time: '08:30', status: 'booked', is_trial: true },
    })).json;
    assert.ok(emptyLesson?.id, 'failed to create emptyLesson');

    const emptyNote = (await apiFetch('/api/collections/progress_notes/records', {
      method: 'POST',
      token,
      body: { learner: state.learnerAId, remark: 'empty instructor test', skills: {}, ready_for_test: false },
    })).json;
    assert.ok(emptyNote?.id, 'failed to create emptyNote');

    const emptyProfile = state.profileA; // parent is empty
    const leaks = [];

    const checkAccess = async (label, col, id, who, authTok) => {
      const listRes = await apiFetch(`/api/collections/${col}/records?perPage=50`, { token: authTok });
      if ((listRes.json?.items || []).some((r) => r.id === id)) leaks.push(`${label}:${who}:LIST`);
      const viewRes = await apiFetch(`/api/collections/${col}/records/${id}`, { token: authTok });
      if (viewRes.ok) leaks.push(`${label}:${who}:VIEW(${viewRes.status})`);
      const patchRes = await apiFetch(`/api/collections/${col}/records/${id}`, {
        method: 'PATCH',
        token: authTok,
        body: col === 'progress_notes' ? { remark: 'hacked' } : { status: 'no_show' },
      });
      if (patchRes.ok) leaks.push(`${label}:${who}:UPDATE(${patchRes.status})`);
      const delRes = await apiFetch(`/api/collections/${col}/records/${id}`, { method: 'DELETE', token: authTok });
      if (delRes.ok) leaks.push(`${label}:${who}:DELETE(${delRes.status})`);
    };

    try {
      for (const [who, tok] of [['unauth', undefined], ['learnerB', learnerBTok]]) {
        await checkAccess('emptyLesson', 'lessons', emptyLesson.id, who, tok);
        await checkAccess('emptyProfile', 'learner_profiles', emptyProfile.id, who, tok);
        // progress_notes list/view rule is intentionally learner|admin|instructor; check update/delete specifically
        const notePatch = await apiFetch(`/api/collections/progress_notes/records/${emptyNote.id}`, {
          method: 'PATCH',
          token: tok,
          body: { remark: 'hacked' },
        });
        if (notePatch.ok) leaks.push(`emptyNote:${who}:UPDATE(${notePatch.status})`);
        const noteDel = await apiFetch(`/api/collections/progress_notes/records/${emptyNote.id}`, {
          method: 'DELETE',
          token: tok,
        });
        if (noteDel.ok) leaks.push(`emptyNote:${who}:DELETE(${noteDel.status})`);
        if (who === 'unauth') {
          const noteView = await apiFetch(`/api/collections/progress_notes/records/${emptyNote.id}`);
          if (noteView.ok) leaks.push(`emptyNote:unauth:VIEW(${noteView.status})`);
          const noteList = await apiFetch('/api/collections/progress_notes/records?perPage=50');
          if ((noteList.json?.items || []).some((r) => r.id === emptyNote.id)) leaks.push('emptyNote:unauth:LIST');
        }
      }

      // Unauthenticated POST creating a lesson with no learner
      const unauthLessonCreate = await apiFetch('/api/collections/lessons/records', {
        method: 'POST',
        body: { date: offsetDateIST(11), start_time: '08:00', end_time: '08:30', status: 'booked' },
      });
      if (unauthLessonCreate.ok) {
        leaks.push(`lessons:unauth:CREATE(${unauthLessonCreate.status})`);
        await apiFetch(`/api/collections/lessons/records/${unauthLessonCreate.json.id}`, { method: 'DELETE', token });
      }
    } finally {
      await apiFetch(`/api/collections/lessons/records/${emptyLesson.id}`, { method: 'DELETE', token });
      await apiFetch(`/api/collections/progress_notes/records/${emptyNote.id}`, { method: 'DELETE', token });
    }

    console.log(`E6 EVIDENCE: leaks=${leaks.length ? leaks.join(', ') : 'NONE'}`);
    assert.deepEqual(leaks, [], `Empty-relation leaks found: ${leaks.join(', ')}`);
  });

  it('E7 unauthenticated sweep across all 16 collections', async () => {
    const token = ctx.superuserToken;
    const unexpected = [];
    const matrix = [];

    for (const col of APP_COLLECTIONS) {
      const existingList = await apiFetch(`/api/collections/${col}/records?perPage=1`, { token });
      const sampleId = existingList.json?.items?.[0]?.id || 'nonexistentid1';

      const listRes = await apiFetch(`/api/collections/${col}/records?perPage=5`);
      const viewRes = await apiFetch(`/api/collections/${col}/records/${sampleId}`);
      const createRes = await apiFetch(`/api/collections/${col}/records`, { method: 'POST', body: {} });
      const updateRes = await apiFetch(`/api/collections/${col}/records/${sampleId}`, { method: 'PATCH', body: {} });
      const deleteRes = await apiFetch(`/api/collections/${col}/records/${sampleId}`, { method: 'DELETE' });

      const listCount = listRes.json?.items?.length || 0;
      const listOk = col === 'courses' ? listRes.status === 200 && listCount > 0 : listCount === 0;
      const viewOk = col === 'courses' ? viewRes.status === 200 : !viewRes.ok;
      // Enquiries create is public (empty body fails field validation, NOT rule).
      const createAllowed = col === 'enquiries' || col === 'users';
      const createOk = createAllowed ? true : !createRes.ok;
      const updateOk = !updateRes.ok;
      const deleteOk = !deleteRes.ok;

      matrix.push(
        `  ${col.padEnd(18)} L:${listRes.status}(${listCount}) V:${viewRes.status} C:${createRes.status} U:${updateRes.status} D:${deleteRes.status}`,
      );
      if (!listOk) unexpected.push(`${col}:LIST(${listRes.status},count=${listCount})`);
      if (!viewOk) unexpected.push(`${col}:VIEW(${viewRes.status})`);
      if (!createOk) unexpected.push(`${col}:CREATE(${createRes.status})`);
      if (!updateOk) unexpected.push(`${col}:UPDATE(${updateRes.status})`);
      if (!deleteOk) unexpected.push(`${col}:DELETE(${deleteRes.status})`);
    }

    console.log('E7 MATRIX (unauthenticated):\n' + matrix.join('\n'));
    console.log(`E7 UNEXPECTED: ${unexpected.length ? unexpected.join(', ') : 'NONE'}`);
    assert.deepEqual(unexpected, [], `Unexpected unauthenticated access: ${unexpected.join(', ')}`);
  });

  // ---------------- B6 (MUST RUN LAST: stops server) ----------------

  it('B6 offline refreshSession keeps session; friendlyError reports server unreachable', async () => {
    await login(learnerA.email, learnerA.password);
    assert.equal(currentUser()?.id, state.learnerAId);

    await ctx.stop();

    const refreshed = await refreshSession();
    assert.equal(refreshed?.id, state.learnerAId, 'Network failure must NOT log user out');
    assert.equal(currentUser()?.id, state.learnerAId);

    let netErr = null;
    try {
      await fetchCourses();
    } catch (err) {
      netErr = err;
    }
    assert.ok(netErr);
    const msg = friendlyError(netErr);
    assert.equal(msg, 'Cannot reach the server. Is PocketBase running?');
    console.log(`B6 EVIDENCE: user kept=${refreshed.id}, network status=${netErr.status}, friendlyError="${msg}"`);
  });
});
