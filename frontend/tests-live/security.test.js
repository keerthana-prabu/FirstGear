// Phase 7A live security integration tests (S1-S8).
// Tests field-level protection on enrollments, payments, learner_profiles, and licence_records.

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
  tinyPngDataUrl,
  tomorrowIST,
  offsetDateIST,
} from './harness.js';
import { PocketBaseAdapter } from '../src/borm/PocketBaseAdapter.js';
import { BaseModel } from '../src/borm/index.js';
import { login, register, logout } from '../src/services/authService.js';
import { fetchCourses } from '../src/services/courseService.js';
import { saveProfile, saveConsent } from '../src/services/learnerService.js';
import { createEnrolment, payBalance, fetchMyEnrollment } from '../src/services/enrollmentService.js';
import { saveTestDate, saveReview } from '../src/services/licenceService.js';
import { approveLearnerProfile, rejectLearnerProfile, updateLicenceRecord } from '../src/services/adminService.js';

describe('Phase 7A live security suite (S1-S8)', () => {
  let ctx;
  const learner1 = { email: randomEmail('sec1'), password: randomPassword(), name: 'Sec One', phone: '9876543301' };
  const learner2 = { email: randomEmail('sec2'), password: randomPassword(), name: 'Sec Two', phone: '9876543302' };

  let carCourse;
  let refresherCourse;
  let learner1Id;
  let learner2Id;
  let learner1Tok;
  let learner2Tok;
  let instTok;
  let adminTok;
  let adminId;
  let enrollment1;
  let profile1;
  let licence1;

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
    carCourse = courses.find((c) => c.name === 'Car Learner');
    refresherCourse = courses.find((c) => c.price_type === 'per_lesson');
    assert.ok(carCourse && refresherCourse);

    const u1 = await register({ ...learner1, passwordConfirm: learner1.password });
    learner1Id = u1.id;
    learner1Tok = (await authToken(learner1.email, learner1.password)).token;
    logout();

    const u2 = await register({ ...learner2, passwordConfirm: learner2.password });
    learner2Id = u2.id;
    learner2Tok = (await authToken(learner2.email, learner2.password)).token;
    logout();

    instTok = (await authToken('meena@firstgear.test', ctx.seedUserPassword)).token;
    const adm = await authToken('admin@firstgear.test', ctx.seedUserPassword);
    adminTok = adm.token;
    adminId = adm.id;
  });

  after(async () => {
    logout();
    if (ctx) await ctx.cleanup();
  });

  it('S1 rejects direct learner/other/instructor/unauth writes to enrollments and payments', async () => {
    // Valid enrolment via trusted route.
    await login(learner1.email, learner1.password);
    const half = Math.ceil(carCourse.price / 2);
    const res = await createEnrolment({ course: carCourse, method: 'upi', now: half });
    enrollment1 = res.enrollment;
    assert.equal(enrollment1.status, 'active');
    assert.equal(enrollment1.amount_paid, half);

    // Direct PATCH by owner on financial/admin fields MUST fail.
    const patchPaid = await apiFetch(`/api/collections/enrollments/records/${enrollment1.id}`, {
      method: 'PATCH',
      token: learner1Tok,
      body: { amount_paid: 99999 },
    });
    const patchStatus = await apiFetch(`/api/collections/enrollments/records/${enrollment1.id}`, {
      method: 'PATCH',
      token: learner1Tok,
      body: { status: 'completed' },
    });
    const patchTotal = await apiFetch(`/api/collections/enrollments/records/${enrollment1.id}`, {
      method: 'PATCH',
      token: learner1Tok,
      body: { amount_total: 1, lessons_total: 999, extra_lessons: 50 },
    });
    assert.equal(patchPaid.ok, false);
    assert.equal(patchStatus.ok, false);
    assert.equal(patchTotal.ok, false);

    // Direct POST to enrollments or payments by learner MUST fail.
    const directEnr = await apiFetch('/api/collections/enrollments/records', {
      method: 'POST',
      token: learner1Tok,
      body: { learner: learner1Id, course: carCourse.id, status: 'active', amount_total: 1, amount_paid: 1 },
    });
    const directPay = await apiFetch('/api/collections/payments/records', {
      method: 'POST',
      token: learner1Tok,
      body: { enrollment: enrollment1.id, learner: learner1Id, amount: 5000, method: 'upi', type: 'course' },
    });
    assert.equal(directEnr.ok, false);
    assert.equal(directPay.ok, false);

    // Other learner cannot view or patch enrollment1.
    const otherView = await apiFetch(`/api/collections/enrollments/records/${enrollment1.id}`, { token: learner2Tok });
    const otherPatch = await apiFetch(`/api/collections/enrollments/records/${enrollment1.id}`, {
      method: 'PATCH',
      token: learner2Tok,
      body: { status: 'cancelled' },
    });
    assert.equal(otherView.ok, false);
    assert.equal(otherPatch.ok, false);

    // Instructor cannot patch enrollment1 or post payment.
    const instPatch = await apiFetch(`/api/collections/enrollments/records/${enrollment1.id}`, {
      method: 'PATCH',
      token: instTok,
      body: { amount_paid: 0 },
    });
    const instPay = await apiFetch('/api/collections/payments/records', {
      method: 'POST',
      token: instTok,
      body: { enrollment: enrollment1.id, learner: learner1Id, amount: 100, method: 'cash', type: 'course' },
    });
    assert.equal(instPatch.ok, false);
    assert.equal(instPay.ok, false);

    // Unauthenticated denied.
    const unauthView = await apiFetch(`/api/collections/enrollments/records/${enrollment1.id}`);
    assert.equal(unauthView.ok, false);

    // Verify DB record untouched.
    const fresh = await fetchMyEnrollment();
    assert.equal(fresh.amount_paid, half);
    assert.equal(fresh.status, 'active');
    console.log(`S1 EVIDENCE: ownerPATCH=(${patchPaid.status},${patchStatus.status},${patchTotal.status}) directPOST=(${directEnr.status},${directPay.status}) other=(${otherView.status},${otherPatch.status}) inst=(${instPatch.status},${instPay.status})`);
  });

  it('S2 /api/fg/enrol rejects tampered amounts, per_lesson, bad method, and double enrolment', async () => {
    // Learner1 already has active enrollment -> rejected.
    const dbl = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token: learner1Tok,
      body: { course: carCourse.id, method: 'upi', plan: 'full' },
    });
    assert.equal(dbl.status, 400);

    // Tampered amount on learner2.
    const tampered = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token: learner2Tok,
      body: { course: carCourse.id, method: 'upi', plan: 'half', amount: 1 },
    });
    assert.equal(tampered.status, 400);

    // Per-lesson course rejected.
    const perLesson = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token: learner2Tok,
      body: { course: refresherCourse.id, method: 'upi', plan: 'full' },
    });
    assert.equal(perLesson.status, 400);

    // Invalid method rejected.
    const badMethod = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token: learner2Tok,
      body: { course: carCourse.id, method: 'crypto', plan: 'full' },
    });
    assert.equal(badMethod.status, 400);

    // Unauthenticated rejected.
    const unauth = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      body: { course: carCourse.id, method: 'upi', plan: 'full' },
    });
    assert.equal(unauth.status, 401);

    console.log(`S2 EVIDENCE: double=${dbl.status} tampered=${tampered.status} perLesson=${perLesson.status} badMethod=${badMethod.status} unauth=${unauth.status}`);
  });

  it('S3 /api/fg/pay-balance enforces auth/ownership/status and computes due server-side', async () => {
    const unauth = await apiFetch('/api/fg/pay-balance', {
      method: 'POST',
      body: { enrollment: enrollment1.id, method: 'card' },
    });
    const other = await apiFetch('/api/fg/pay-balance', {
      method: 'POST',
      token: learner2Tok,
      body: { enrollment: enrollment1.id, method: 'card' },
    });
    const inst = await apiFetch('/api/fg/pay-balance', {
      method: 'POST',
      token: instTok,
      body: { enrollment: enrollment1.id, method: 'card' },
    });
    const badMethod = await apiFetch('/api/fg/pay-balance', {
      method: 'POST',
      token: learner1Tok,
      body: { enrollment: enrollment1.id, method: 'bitcoin' },
    });
    assert.equal(unauth.status, 401);
    assert.equal(other.status, 403);
    assert.equal(inst.status, 403);
    assert.equal(badMethod.status, 400);

    // Legitimate owner payment clears remaining balance.
    await login(learner1.email, learner1.password);
    const p2 = await payBalance(enrollment1.id, 'card');
    assert.equal(p2.amount, carCourse.price - Math.ceil(carCourse.price / 2));

    // Second attempt must fail.
    await assert.rejects(() => payBalance(enrollment1.id, 'upi'), /Nothing left to pay\./);
    console.log(`S3 EVIDENCE: unauth=${unauth.status} other=${other.status} inst=${inst.status} badMethod=${badMethod.status} paid=${p2.amount}`);
  });

  it('S4 blocks learner manipulation of learner_profiles verification/stage/parent/user fields', async () => {
    // Creating with verification_status='verified' MUST fail.
    const badCreate = await apiFetch('/api/collections/learner_profiles/records', {
      method: 'POST',
      token: learner1Tok,
      body: { user: learner1Id, dob: '2000-01-01', address: 'X', verification_status: 'verified' },
    });
    const badStageCreate = await apiFetch('/api/collections/learner_profiles/records', {
      method: 'POST',
      token: learner1Tok,
      body: { user: learner1Id, dob: '2000-01-01', address: 'X', stage: 'passed' },
    });
    const badOwnerCreate = await apiFetch('/api/collections/learner_profiles/records', {
      method: 'POST',
      token: learner1Tok,
      body: { user: learner2Id, dob: '2000-01-01', address: 'X' },
    });
    assert.equal(badCreate.ok, false);
    assert.equal(badStageCreate.ok, false);
    assert.equal(badOwnerCreate.ok, false);

    // Legitimate profile creation with real files.
    await login(learner1.email, learner1.password);
    profile1 = await saveProfile(null, {
      dob: '2000-05-15',
      address: 'FC Road',
      files: {
        id_proof: tinyPdfFile('id.pdf'),
        address_proof: tinyPdfFile('addr.pdf'),
        photo: tinyPngFile('photo.png'),
      },
    });
    assert.equal(profile1.verification_status, 'pending');
    assert.equal(profile1.stage, 'documents_pending');

    // Learner cannot self-approve, self-reject, alter reject_reason, stage, parent, or user.
    for (const payload of [
      { verification_status: 'verified' },
      { verification_status: 'rejected' },
      { reject_reason: 'Cleared myself' },
      { stage: 'documents_verified' },
      { parent: learner2Id },
      { user: learner2Id },
    ]) {
      const r = await apiFetch(`/api/collections/learner_profiles/records/${profile1.id}`, {
        method: 'PATCH',
        token: learner1Tok,
        body: payload,
      });
      assert.equal(r.status, 403, `Expected 403 for ${JSON.stringify(payload)}, got ${r.status}`);
    }

    // Other learner cannot update profile1.
    const otherPatch = await apiFetch(`/api/collections/learner_profiles/records/${profile1.id}`, {
      method: 'PATCH',
      token: learner2Tok,
      body: { address: 'Hacked' },
    });
    assert.equal(otherPatch.ok, false);
    // Instructor cannot update profile1.
    const instPatch = await apiFetch(`/api/collections/learner_profiles/records/${profile1.id}`, {
      method: 'PATCH',
      token: instTok,
      body: { verification_status: 'verified' },
    });
    assert.equal(instPatch.ok, false);

    console.log(`S4 EVIDENCE: badCreates=(${badCreate.status},${badStageCreate.status},${badOwnerCreate.status}) 6/6 learner PATCH=403 other=${otherPatch.status} inst=${instPatch.status}`);
  });

  it('S5 & S6 admin KYC approve/reject works; address/consent keep verified; new KYC file resets to pending', async () => {
    // Admin approves profile1.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const approved = await approveLearnerProfile(profile1);
    assert.equal(approved.verification_status, 'verified');
    assert.equal(approved.stage, 'documents_verified');

    // Learner updates address only -> stays verified.
    await login(learner1.email, learner1.password);
    const addrOnly = await saveProfile(approved, { dob: '2000-05-15', address: 'JM Road', files: {} });
    assert.equal(addrOnly.verification_status, 'verified');
    assert.equal(addrOnly.address, 'JM Road');

    // Learner signs consent -> stays verified.
    const signed = await saveConsent(addrOnly, { name: 'Sec One', signatureDataUrl: tinyPngDataUrl() });
    assert.equal(signed.verification_status, 'verified');
    assert.ok(signed.signature);

    // Learner uploads new KYC file (id_proof) -> server resets to pending!
    const reuploaded = await saveProfile(signed, {
      dob: '2000-05-15',
      address: 'JM Road',
      files: { id_proof: tinyPdfFile('id-v2.pdf') },
    });
    assert.equal(reuploaded.verification_status, 'pending');

    // Admin rejects with reason.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const rejected = await rejectLearnerProfile(reuploaded.id, 'Blurry scan');
    assert.equal(rejected.verification_status, 'rejected');
    assert.equal(rejected.reject_reason, 'Blurry scan');

    // Learner fixes profile after rejection -> server resets to pending.
    await login(learner1.email, learner1.password);
    const resubmitted = await saveProfile(rejected, { dob: '2000-05-15', address: 'JM Road 2', files: {} });
    assert.equal(resubmitted.verification_status, 'pending');

    // Admin re-approves cleanly.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const reapproved = await approveLearnerProfile(resubmitted);
    assert.equal(reapproved.verification_status, 'verified');
    assert.equal(reapproved.reject_reason, '');
    profile1 = reapproved;

    console.log('S5/S6 EVIDENCE: admin approve->address(verified)->consent(verified)->newFile(pending)->reject->resubmit(pending)->approve OK');
  });

  it('S7 blocks learner manipulation of protected licence_records fields', async () => {
    // Creating with pass/marked_by/LL dates MUST fail.
    for (const bad of [
      { learner: learner1Id, test_result: 'pass' },
      { learner: learner1Id, marked_by: adminId },
      { learner: learner1Id, ll_applied_date: '2026-12-01' },
      { learner: learner1Id, ll_issue_date: '2026-12-05' },
      { learner: learner2Id, test_date: tomorrowIST() },
    ]) {
      const r = await apiFetch('/api/collections/licence_records/records', {
        method: 'POST',
        token: learner1Tok,
        body: bad,
      });
      assert.equal(r.ok, false, `Expected denial on licence create ${JSON.stringify(bad)}, got ${r.status}`);
    }

    // Legitimate learner create with test_date.
    await login(learner1.email, learner1.password);
    licence1 = await saveTestDate(null, tomorrowIST());
    assert.equal(licence1.test_result, 'pending');

    // Learner cannot PATCH protected fields.
    for (const bad of [
      { test_result: 'pass' },
      { marked_by: adminId },
      { ll_applied_date: '2026-11-01' },
      { ll_issue_date: '2026-11-05' },
      { learner: learner2Id },
    ]) {
      const r = await apiFetch(`/api/collections/licence_records/records/${licence1.id}`, {
        method: 'PATCH',
        token: learner1Tok,
        body: bad,
      });
      assert.equal(r.status, 403, `Expected 403 on licence PATCH ${JSON.stringify(bad)}, got ${r.status}`);
    }

    // Other learner and instructor cannot view or update licence1.
    assert.equal((await apiFetch(`/api/collections/licence_records/records/${licence1.id}`, { token: learner2Tok })).ok, false);
    assert.equal((await apiFetch(`/api/collections/licence_records/records/${licence1.id}`, { method: 'PATCH', token: learner2Tok, body: { review_rating: 1 } })).ok, false);
    assert.equal((await apiFetch(`/api/collections/licence_records/records/${licence1.id}`, { method: 'PATCH', token: instTok, body: { test_result: 'pass' } })).ok, false);

    console.log('S7 EVIDENCE: 5/5 bad creates denied, 5/5 learner protected PATCH=403, other/instructor denied');
  });

  it('S8 allows legitimate learner test_date/review writes and admin licence updates', async () => {
    await login(learner1.email, learner1.password);
    const updatedDate = await saveTestDate(licence1, offsetDateIST(7));
    assert.equal(updatedDate.id, licence1.id);
    const reviewed = await saveReview(updatedDate, 5, 'Very helpful instructors');
    assert.equal(reviewed.review_rating, 5);
    assert.equal(reviewed.review_text, 'Very helpful instructors');

    // Admin updates LL dates and marks test passed (sets marked_by and updates learner profile stage).
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const adminUpdated = await updateLicenceRecord(reviewed, {
      llAppliedDate: '2026-11-01',
      llIssueDate: '2026-11-05',
      testDate: offsetDateIST(7),
      testResult: 'pass',
    });
    assert.equal(adminUpdated.test_result, 'pass');
    assert.equal(adminUpdated.marked_by, adminId);

    const checkProfile = await apiFetch(`/api/collections/learner_profiles/records/${profile1.id}`, {
      token: adminTok,
    });
    assert.equal(checkProfile.json.stage, 'passed');

    console.log(`S8 EVIDENCE: learner updated date+review; admin set pass marked_by=${adminUpdated.marked_by} profile.stage=${checkProfile.json.stage}`);
  });
});
