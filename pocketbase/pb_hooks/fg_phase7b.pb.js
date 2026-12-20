/// <reference path="../pb_data/types.d.ts" />

// Phase 7B hooks:
// 1. Defense-in-depth user role escalation guards on `users`.
// 2. Sequential concurrency-safe invoice numbering on direct `payments` creates.
// 3. Atomic admin licence + learner_profiles.stage update route (/api/fg/update-licence).
// 4. Safe learner progress-note endpoint (/api/fg/my-progress-notes) exposing only instructorName.

// ---------- 1. users role escalation & 18+ minimum age guards ----------
onRecordCreateRequest((e) => {
  const isAdminOrSuperuser = Boolean(e.hasSuperuserAuth() || (e.auth && e.auth.get('role') === 'admin'));
  const { validateUserRoleCreate } = require(`${__hooks}/lib/phase7b.js`);
  const { validateLearnerDob } = require(`${__hooks}/lib/validation.js`);
  const body = e.requestInfo().body || {};
  const check = validateUserRoleCreate({ body, isAdminOrSuperuser });
  if (!check.ok) {
    throw new ForbiddenError(check.message);
  }
  if (!isAdminOrSuperuser) {
    e.record.set('role', 'learner');
    const dobInput = body.dob || e.record.get('dob') || '';
    const dobCheck = validateLearnerDob(dobInput, new Date(), { required: true });
    if (!dobCheck.ok) {
      throw new BadRequestError(dobCheck.message, {
        dob: new ValidationError('invalid_dob', dobCheck.message),
      });
    }
    e.record.set('dob', dobCheck.dob);
  }
  return e.next();
}, 'users');

onRecordUpdateRequest((e) => {
  const isAdminOrSuperuser = Boolean(e.hasSuperuserAuth() || (e.auth && e.auth.get('role') === 'admin'));
  if (isAdminOrSuperuser) {
    return e.next();
  }
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { validateUserRoleUpdate } = require(`${__hooks}/lib/phase7b.js`);
  const origRec = e.record.original();
  const body = e.requestInfo().body || {};
  const check = validateUserRoleUpdate({
    originalRole: origRec.get('role'),
    nextRole: e.record.get('role'),
    body,
    isAdminOrSuperuser: false,
  });
  if (!check.ok) {
    throw new ForbiddenError(check.message);
  }
  return e.next();
}, 'users');

// ---------- 2. Always assign server-side sequential invoice_no on direct payment creates ----------
onRecordCreateRequest((e) => {
  // Always override any client-supplied invoice_no (even for admin callers).
  const { allocateInvoiceNo } = require(`${__hooks}/lib/invoice.js`);
  let invoiceNo = '';
  e.app.runInTransaction((txApp) => {
    invoiceNo = allocateInvoiceNo(txApp, Record, new Date(), __hooks);
  });
  e.record.set('invoice_no', invoiceNo);
  return e.next();
}, 'payments');

// ---------- 3. POST /api/fg/update-licence (atomic admin update) ----------
routerAdd('POST', '/api/fg/update-licence', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { validateAdminLicencePayload } = require(`${__hooks}/lib/phase7b.js`);
  const parsed = validateAdminLicencePayload(e.requestInfo().body || {});
  if (!parsed.ok) {
    throw new BadRequestError(parsed.message);
  }

  let licenceRec;
  let profileStage = null;

  e.app.runInTransaction((txApp) => {
    try {
      licenceRec = txApp.findRecordById('licence_records', parsed.licenceId);
    } catch {
      throw new NotFoundError('Licence record not found.');
    }

    licenceRec.set('ll_applied_date', parsed.ll_applied_date);
    licenceRec.set('ll_issue_date', parsed.ll_issue_date);
    licenceRec.set('test_date', parsed.test_date);
    licenceRec.set('test_result', parsed.test_result);
    licenceRec.set('marked_by', e.auth.id);
    txApp.save(licenceRec);

    const learnerId = licenceRec.get('learner');
    if ((parsed.test_result === 'pass' || parsed.test_result === 'fail') && learnerId) {
      const profiles = txApp.findRecordsByFilter(
        'learner_profiles',
        'user = {:user}',
        '',
        1,
        0,
        { user: learnerId },
      );
      if (profiles.length > 0) {
        const nextStage = parsed.test_result === 'pass' ? 'passed' : 'failed';
        profiles[0].set('stage', nextStage);
        txApp.save(profiles[0]);
        profileStage = nextStage;
      }
    }
  });

  return e.json(200, {
    licence: {
      id: licenceRec.id,
      learner: licenceRec.get('learner'),
      ll_applied_date: licenceRec.get('ll_applied_date'),
      ll_issue_date: licenceRec.get('ll_issue_date'),
      test_date: licenceRec.get('test_date'),
      test_result: licenceRec.get('test_result'),
      review_rating: Number(licenceRec.get('review_rating')) || 0,
      review_text: licenceRec.get('review_text') || '',
      marked_by: licenceRec.get('marked_by') || '',
      created: licenceRec.get('created'),
      updated: licenceRec.get('updated'),
    },
    profileStage,
  });
}, $apis.requireAuth());

// ---------- 4. GET /api/fg/my-progress-notes (safe instructorName only) ----------
routerAdd('GET', '/api/fg/my-progress-notes', (e) => {
  const callerId = e.auth ? e.auth.id : '';
  if (!callerId) throw new UnauthorizedError('Please log in first.');

  const { toSafeProgressNote } = require(`${__hooks}/lib/phase7b.js`);
  const rows = e.app.findRecordsByFilter(
    'progress_notes',
    'learner = {:learner}',
    '-created',
    500,
    0,
    { learner: callerId },
  );

  // Cache instructor display names to avoid repeated lookups.
  const nameCache = {};
  const items = rows.map((row) => {
    const instId = row.get('instructor');
    let instructorName = '';
    if (instId) {
      if (!(instId in nameCache)) {
        try {
          const inst = e.app.findRecordById('instructors', instId);
          const userId = inst.get('user');
          const user = userId ? e.app.findRecordById('users', userId) : null;
          nameCache[instId] = user ? user.get('name') || '' : '';
        } catch {
          nameCache[instId] = '';
        }
      }
      instructorName = nameCache[instId];
    }

    return toSafeProgressNote(
      {
        id: row.id,
        lesson: row.get('lesson'),
        learner: row.get('learner'),
        instructor: instId,
        skills: row.get('skills'),
        remark: row.get('remark'),
        ready_for_test: row.get('ready_for_test'),
        created: row.get('created'),
        updated: row.get('updated'),
      },
      instructorName,
    );
  });

  return e.json(200, { items });
}, $apis.requireAuth());
