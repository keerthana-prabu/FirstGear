// Phase 7B live integration tests (P1-P6):
// 1. User role escalation prevention + authorized admin role management.
// 2. Sequential concurrency-safe invoice numbering (FG-YYYY-NNNN) + year transition + client override.
// 3. Atomic admin licence + learner_profiles.stage updates.
// 4. Safe instructorName visibility on learner progress notes with zero user PII leaks.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startThrowawayPocketBase,
  runSeedScript,
  apiFetch,
  randomEmail,
  randomPassword,
  tinyPngFile,
  tinyPdfFile,
  tomorrowIST,
} from './harness.js';
import { PocketBaseAdapter } from '../src/borm/PocketBaseAdapter.js';
import { BaseModel } from '../src/borm/index.js';
import { login, register, logout } from '../src/services/authService.js';
import { fetchCourses } from '../src/services/courseService.js';
import { saveProfile } from '../src/services/learnerService.js';
import { saveTestDate } from '../src/services/licenceService.js';
import { updateLicenceRecord } from '../src/services/adminService.js';
import { fetchNotes } from '../src/services/progressService.js';

describe('Phase 7B live integrity & security suite (P1-P6)', () => {
  let ctx;
  const learner1 = { email: randomEmail('p7b1'), password: randomPassword(), name: 'Priya One', phone: '9876544101' };
  const learner2 = { email: randomEmail('p7b2'), password: randomPassword(), name: 'Rahul Two', phone: '9876544102' };

  let learner1Id;
  let learner2Id;
  let learner1Tok;
  let instTok;
  let adminTok;
  let adminId;
  let meenaInstId;
  let profile1;
  let licence1;
  let currentYearIST;

  async function authToken(identity, password) {
    const r = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity, password },
    });
    assert.equal(r.ok, true, `auth failed for ${identity}: ${r.status} ${r.text}`);
    return { token: r.json.token, id: r.json.record.id, role: r.json.record.role };
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    const seedRes = await runSeedScript(ctx);
    assert.equal(seedRes.status, 0, `seed failed: ${seedRes.stderr}`);
    BaseModel.setAdapter(new PocketBaseAdapter({ url: ctx.url }));

    currentYearIST = new Date(Date.now() + 330 * 60 * 1000).getUTCFullYear();

    const u1 = await register({ ...learner1, passwordConfirm: learner1.password });
    learner1Id = u1.id;
    learner1Tok = (await authToken(learner1.email, learner1.password)).token;
    logout();

    const u2 = await register({ ...learner2, passwordConfirm: learner2.password });
    learner2Id = u2.id;
    logout();

    instTok = (await authToken('meena@firstgear.test', ctx.seedUserPassword)).token;
    const adm = await authToken('admin@firstgear.test', ctx.seedUserPassword);
    adminTok = adm.token;
    adminId = adm.id;

    const instList = await apiFetch('/api/collections/instructors/records?expand=user', { token: ctx.superuserToken });
    const meena = instList.json.items.find((i) => i.expand?.user?.name === 'Meena');
    assert.ok(meena, 'Seeded Meena instructor not found');
    meenaInstId = meena.id;
  });

  after(async () => {
    logout();
    if (ctx) await ctx.cleanup();
  });

  it('P1 blocks learner/instructor role escalation, allows self profile edits and admin role management', async () => {
    // Learner cannot promote self to admin or instructor.
    const lToAdmin = await apiFetch(`/api/collections/users/records/${learner1Id}`, {
      method: 'PATCH',
      token: learner1Tok,
      body: { role: 'admin' },
    });
    const lToInst = await apiFetch(`/api/collections/users/records/${learner1Id}`, {
      method: 'PATCH',
      token: learner1Tok,
      body: { role: 'instructor' },
    });
    assert.equal(lToAdmin.ok, false);
    assert.equal(lToInst.ok, false);

    // Instructor cannot promote self to admin.
    const instAuth = await authToken('meena@firstgear.test', ctx.seedUserPassword);
    const iToAdmin = await apiFetch(`/api/collections/users/records/${instAuth.id}`, {
      method: 'PATCH',
      token: instTok,
      body: { role: 'admin' },
    });
    assert.equal(iToAdmin.ok, false);

    // Unauthenticated and learner cannot create admin users.
    const pw = randomPassword();
    const unauthAdmin = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      body: { email: randomEmail('badadm1'), password: pw, passwordConfirm: pw, role: 'admin', name: 'Bad' },
    });
    const lCreateAdmin = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token: learner1Tok,
      body: { email: randomEmail('badadm2'), password: pw, passwordConfirm: pw, role: 'admin', name: 'Bad' },
    });
    assert.equal(unauthAdmin.ok, false);
    assert.equal(lCreateAdmin.ok, false);

    // Legitimate self profile edit (name/phone without role) still works!
    const selfEdit = await apiFetch(`/api/collections/users/records/${learner1Id}`, {
      method: 'PATCH',
      token: learner1Tok,
      body: { name: 'Priya Updated', phone: '9876544199' },
    });
    assert.equal(selfEdit.status, 200);
    assert.equal(selfEdit.json.name, 'Priya Updated');
    assert.equal(selfEdit.json.role, 'learner');

    // Authorized admin CAN change user roles (and restore back).
    const promote = await apiFetch(`/api/collections/users/records/${learner2Id}`, {
      method: 'PATCH',
      token: adminTok,
      body: { role: 'parent' },
    });
    assert.equal(promote.status, 200);
    assert.equal(promote.json.role, 'parent');
    const restore = await apiFetch(`/api/collections/users/records/${learner2Id}`, {
      method: 'PATCH',
      token: adminTok,
      body: { role: 'learner' },
    });
    assert.equal(restore.status, 200);
    assert.equal(restore.json.role, 'learner');

    console.log(`P1 EVIDENCE: lToAdmin=${lToAdmin.status} lToInst=${lToInst.status} iToAdmin=${iToAdmin.status} unauthCreate=${unauthAdmin.status} selfEdit=${selfEdit.status} adminRoleMgmt=${promote.status}/${restore.status}`);
  });

  it('P2 generates sequential FG-YYYY-NNNN invoice numbers, overrides client values, and handles year rollover', async () => {
    // Seed a previous-year counter (e.g. 2025 last_seq=9) to prove current year starts at 0001.
    const prevYear = currentYearIST - 1;
    const prevCtr = await apiFetch('/api/collections/invoice_counters/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { year: prevYear, last_seq: 9 },
    });
    assert.equal(prevCtr.status, 200);

    // Confirm invoice_counters is NOT accessible to learners or admins via REST.
    assert.equal((await apiFetch('/api/collections/invoice_counters/records', { token: learner1Tok })).status, 403);
    assert.equal((await apiFetch('/api/collections/invoice_counters/records', { token: adminTok })).status, 403);

    // Admin tries to supply a custom invoice_no -> server MUST override with FG-YYYY-0001.
    const p1 = await apiFetch('/api/collections/payments/records', {
      method: 'POST',
      token: adminTok,
      body: {
        learner: learner1Id,
        amount: 1000,
        method: 'upi',
        type: 'course',
        gst_amount: 152.54,
        invoice_no: 'CLIENT-CUSTOM-999',
        paid_at: new Date().toISOString(),
      },
    });
    assert.equal(p1.status, 200, p1.text);
    assert.equal(p1.json.invoice_no, `FG-${currentYearIST}-0001`);

    // Second sequential payment -> FG-YYYY-0002.
    const p2 = await apiFetch('/api/collections/payments/records', {
      method: 'POST',
      token: adminTok,
      body: {
        learner: learner1Id,
        amount: 500,
        method: 'cash',
        type: 'extra',
        gst_amount: 76.27,
        invoice_no: 'FAKE-2',
        paid_at: new Date().toISOString(),
      },
    });
    assert.equal(p2.status, 200, p2.text);
    assert.equal(p2.json.invoice_no, `FG-${currentYearIST}-0002`);

    // Enrolment route also uses the SAME counter -> FG-YYYY-0003!
    await login(learner1.email, learner1.password);
    const courses = await fetchCourses();
    const car = courses.find((c) => c.name === 'Car Learner');
    const enrol = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token: learner1Tok,
      body: { course: car.id, method: 'upi', plan: 'half' },
    });
    assert.equal(enrol.status, 200, enrol.text);
    assert.equal(enrol.json.payment.invoice_no, `FG-${currentYearIST}-0003`);

    console.log(`P2 EVIDENCE: prevYear=${prevYear}(seq=9), invoices=[${p1.json.invoice_no}, ${p2.json.invoice_no}, ${enrol.json.payment.invoice_no}]`);
  });

  it('P3 handles 8 concurrent invoice creations with zero duplicates or failures', async () => {
    const reqs = Array.from({ length: 8 }, (_, idx) =>
      apiFetch('/api/collections/payments/records', {
        method: 'POST',
        token: adminTok,
        body: {
          learner: learner2Id,
          amount: 100 + idx,
          method: 'upi',
          type: 'extra',
          gst_amount: 15,
          invoice_no: `RACE-${idx}`,
          paid_at: new Date().toISOString(),
        },
      }),
    );
    const results = await Promise.all(reqs);
    for (const r of results) {
      assert.equal(r.status, 200, `concurrent payment failed: ${r.status} ${r.text}`);
    }
    const numbers = results.map((r) => r.json.invoice_no).sort();
    const unique = new Set(numbers);
    assert.equal(unique.size, 8, `Expected 8 unique invoice numbers, got ${numbers.join(', ')}`);
    const expected = Array.from({ length: 8 }, (_, i) => `FG-${currentYearIST}-${String(i + 4).padStart(4, '0')}`);
    assert.deepEqual(numbers, expected);
    console.log(`P3 EVIDENCE: 8/8 concurrent OK, unique=[${numbers[0]}..${numbers[7]}]`);
  });

  it('P4 /api/fg/update-licence atomically updates licence record and learner_profiles.stage', async () => {
    await login(learner1.email, learner1.password);
    profile1 = await saveProfile(null, {
      dob: '2000-05-15',
      address: 'Pune',
      files: { id_proof: tinyPdfFile('id.pdf'), photo: tinyPngFile('p.png') },
    });
    licence1 = await saveTestDate(null, tomorrowIST());

    // Unauth / learner / instructor rejected.
    assert.equal((await apiFetch('/api/fg/update-licence', { method: 'POST', body: { licence: licence1.id, test_result: 'pass' } })).status, 401);
    assert.equal((await apiFetch('/api/fg/update-licence', { method: 'POST', token: learner1Tok, body: { licence: licence1.id, test_result: 'pass' } })).status, 403);
    assert.equal((await apiFetch('/api/fg/update-licence', { method: 'POST', token: instTok, body: { licence: licence1.id, test_result: 'pass' } })).status, 403);

    // Invalid result / missing licence rejected.
    assert.equal((await apiFetch('/api/fg/update-licence', { method: 'POST', token: adminTok, body: { licence: licence1.id, test_result: 'cheated' } })).status, 400);
    assert.equal((await apiFetch('/api/fg/update-licence', { method: 'POST', token: adminTok, body: { licence: 'nonexistentid123', test_result: 'pass' } })).status, 404);

    // Admin updates to pass -> both licence and profile stage update.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const updatedPass = await updateLicenceRecord(licence1, {
      llAppliedDate: '2026-11-01',
      llIssueDate: '2026-11-05',
      testDate: tomorrowIST(),
      testResult: 'pass',
    });
    assert.equal(updatedPass.test_result, 'pass');
    assert.equal(updatedPass.marked_by, adminId);

    const pAfterPass = await apiFetch(`/api/collections/learner_profiles/records/${profile1.id}`, { token: adminTok });
    assert.equal(pAfterPass.json.stage, 'passed');

    // Admin updates to fail -> stage updates to failed.
    const updatedFail = await updateLicenceRecord(licence1, {
      llAppliedDate: '2026-11-01',
      llIssueDate: '2026-11-05',
      testDate: tomorrowIST(),
      testResult: 'fail',
    });
    assert.equal(updatedFail.test_result, 'fail');
    const pAfterFail = await apiFetch(`/api/collections/learner_profiles/records/${profile1.id}`, { token: adminTok });
    assert.equal(pAfterFail.json.stage, 'failed');

    console.log(`P4 EVIDENCE: pass->stage=passed, fail->stage=failed, marked_by=${updatedFail.marked_by}`);
  });

  it('P5 & P6 learner sees instructor name on progress notes without exposing unrelated user records', async () => {
    // Create note for learner1 (by Meena) and note for learner2 (unrelated).
    const n1 = await apiFetch('/api/collections/progress_notes/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { learner: learner1Id, instructor: meenaInstId, skills: { Braking: 5 }, remark: 'Great', ready_for_test: true },
    });
    const n2 = await apiFetch('/api/collections/progress_notes/records', {
      method: 'POST',
      token: ctx.superuserToken,
      body: { learner: learner2Id, instructor: meenaInstId, skills: { Steering: 2 }, remark: 'Private', ready_for_test: false },
    });
    assert.equal(n1.status, 200);
    assert.equal(n2.status, 200);

    // Unauthenticated call to /api/fg/my-progress-notes rejected.
    assert.equal((await apiFetch('/api/fg/my-progress-notes')).status, 401);

    // Learner1 sees ONLY their own note, with real instructor name "Meena" and NO PII fields.
    await login(learner1.email, learner1.password);
    const notes = await fetchNotes();
    assert.equal(notes.length, 1);
    assert.equal(notes[0].id, n1.json.id);
    assert.equal(notes[0].instructorName, 'Meena');
    assert.equal('email' in notes[0], false);
    assert.equal('phone' in notes[0], false);
    assert.equal('role' in notes[0], false);
    assert.equal('expanded' in notes[0], false);

    // Learner1 still CANNOT read instructor or other users via /api/collections/users/records!
    const usersList = await apiFetch('/api/collections/users/records?perPage=50', { token: learner1Tok });
    assert.equal(usersList.json.items.length, 1);
    assert.equal(usersList.json.items[0].id, learner1Id);

    console.log(`P5/P6 EVIDENCE: instructorName="${notes[0].instructorName}", notesVisible=${notes.length}, usersVisible=${usersList.json.items.length}`);
  });
});
