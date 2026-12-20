/// <reference path="../pb_data/types.d.ts" />

// Phase 7A security hooks:
// 1. Atomic server-side enrolment and balance-payment routes (/api/fg/enrol, /api/fg/pay-balance).
// 2. Field-level write protection on learner_profiles (KYC verification/stage/parent/user).
// 3. Field-level write protection on licence_records (test_result/marked_by/LL dates/learner).
//
// Each handler runs in an isolated scope in PocketBase JSVM, so helpers are required inside.

// ---------- 1. POST /api/fg/enrol ----------
routerAdd('POST', '/api/fg/enrol', (e) => {
  const { computeGst, isValidPaymentMethod, resolveEnrolAmount } = require(`${__hooks}/lib/security.js`);
  const { validateLearnerDob, isRefresherCourse, checkRefresherEligibility } = require(`${__hooks}/lib/validation.js`);

  const callerId = e.auth ? e.auth.id : '';
  if (!callerId) throw new UnauthorizedError('Please log in first.');

  const body = e.requestInfo().body || {};
  const courseId = String(body.course || '').trim();
  const method = String(body.method || '').trim();
  if (!courseId) throw new BadRequestError('Missing course id.');
  if (!isValidPaymentMethod(method)) {
    throw new BadRequestError('Payment method must be upi, card, or cash.');
  }

  // Load caller profile & licence record for age and refresher eligibility checks.
  const profiles = e.app.findRecordsByFilter('learner_profiles', 'user = {:u}', '', 1, 0, { u: callerId });
  const profileRec = profiles[0] || null;
  const licences = e.app.findRecordsByFilter('licence_records', 'learner = {:u}', '-created', 1, 0, { u: callerId });
  const licenceRec = licences[0] || null;

  // Enforce 18+ minimum age rule on course enrolment.
  const dobToCheck = (profileRec && profileRec.get('dob')) || e.auth.get('dob') || body.dob || '';
  const ageCheck = validateLearnerDob(dobToCheck, new Date(), { required: true });
  if (!ageCheck.ok) {
    throw new BadRequestError(ageCheck.message, {
      dob: new ValidationError('invalid_dob', ageCheck.message),
    });
  }

  let courseRec;
  try {
    courseRec = e.app.findRecordById('courses', courseId);
  } catch {
    throw new NotFoundError('Course not found.');
  }

  const courseObj = {
    id: courseRec.id,
    name: courseRec.get('name'),
    price: Number(courseRec.get('price')),
    price_type: courseRec.get('price_type'),
    lessons_count: Number(courseRec.get('lessons_count')) || 0,
  };

  // Enforce Refresher valid licence requirement BEFORE amount/package error so ineligible users see the exact message.
  if (isRefresherCourse(courseObj)) {
    const refCheck = checkRefresherEligibility({
      profile: profileRec
        ? {
            has_licence: Boolean(profileRec.get('has_licence')),
            licence_number: profileRec.get('licence_number'),
            licence_expiry: profileRec.get('licence_expiry'),
          }
        : null,
      licenceRecord: licenceRec ? { test_result: licenceRec.get('test_result') } : null,
      referenceDate: new Date(),
    });
    if (!refCheck.ok) {
      throw new ForbiddenError(refCheck.message);
    }
  }

  const resolved = resolveEnrolAmount(courseObj, { plan: body.plan, amount: body.amount });
  if (!resolved.ok) {
    throw new BadRequestError(resolved.message);
  }

  const gstAmount = computeGst(resolved.amount);
  const nowIso = new Date().toISOString();
  const isCash = method === 'cash';
  const { allocateInvoiceNo } = require(`${__hooks}/lib/invoice.js`);

  let enrollmentRec;
  let paymentRec;

  e.app.runInTransaction((txApp) => {
    const existing = txApp.findRecordsByFilter(
      'enrollments',
      'learner = {:learner} && (status = "active" || status = "pending_payment")',
      '',
      1,
      0,
      { learner: callerId },
    );
    if (existing.length > 0) {
      throw new BadRequestError('You are already enrolled in an active course.');
    }

    const invoiceNo = allocateInvoiceNo(txApp, Record, new Date(), __hooks);

    const enrollCol = txApp.findCollectionByNameOrId('enrollments');
    enrollmentRec = new Record(enrollCol);
    enrollmentRec.set('learner', callerId);
    enrollmentRec.set('course', courseRec.id);
    // Cash payments are NOT marked paid/active until an admin confirms receipt.
    enrollmentRec.set('status', isCash ? 'pending_payment' : 'active');
    enrollmentRec.set('lessons_total', courseObj.lessons_count);
    enrollmentRec.set('lessons_used', 0);
    enrollmentRec.set('extra_lessons', 0);
    enrollmentRec.set('amount_total', resolved.total);
    enrollmentRec.set('amount_paid', isCash ? 0 : resolved.amount);
    txApp.save(enrollmentRec);

    const paymentCol = txApp.findCollectionByNameOrId('payments');
    paymentRec = new Record(paymentCol);
    paymentRec.set('enrollment', enrollmentRec.id);
    paymentRec.set('learner', callerId);
    paymentRec.set('amount', resolved.amount);
    paymentRec.set('method', method);
    paymentRec.set('type', 'course');
    paymentRec.set('status', isCash ? 'pending' : 'paid');
    paymentRec.set('gst_amount', gstAmount);
    paymentRec.set('govt_fee', 0);
    paymentRec.set('invoice_no', invoiceNo);
    paymentRec.set('paid_at', isCash ? '' : nowIso);
    paymentRec.set('confirmed_at', isCash ? '' : nowIso);
    txApp.save(paymentRec);

    if (isCash) {
      const admins = txApp.findRecordsByFilter('users', 'role = "admin"', '', 50, 0);
      const notifCol = txApp.findCollectionByNameOrId('notifications');
      for (const admin of admins) {
        const n = new Record(notifCol);
        n.set('user', admin.id);
        n.set('title', 'Pending cash payment');
        n.set('body', `${e.auth.get('name') || 'A learner'} submitted a cash payment of ₹${resolved.amount} (${invoiceNo}) awaiting confirmation.`);
        n.set('read', false);
        n.set('link', '/admin/payments');
        txApp.save(n);
      }
    }
  });

  return e.json(200, {
    enrollment: {
      id: enrollmentRec.id,
      learner: enrollmentRec.get('learner'),
      course: enrollmentRec.get('course'),
      status: enrollmentRec.get('status'),
      lessons_total: Number(enrollmentRec.get('lessons_total')) || 0,
      lessons_used: Number(enrollmentRec.get('lessons_used')) || 0,
      extra_lessons: Number(enrollmentRec.get('extra_lessons')) || 0,
      amount_total: Number(enrollmentRec.get('amount_total')) || 0,
      amount_paid: Number(enrollmentRec.get('amount_paid')) || 0,
      created: enrollmentRec.get('created'),
      updated: enrollmentRec.get('updated'),
    },
    payment: {
      id: paymentRec.id,
      enrollment: paymentRec.get('enrollment'),
      learner: paymentRec.get('learner'),
      amount: Number(paymentRec.get('amount')) || 0,
      method: paymentRec.get('method'),
      type: paymentRec.get('type'),
      status: paymentRec.get('status'),
      reference: paymentRec.get('reference') || '',
      gst_amount: Number(paymentRec.get('gst_amount')) || 0,
      govt_fee: Number(paymentRec.get('govt_fee')) || 0,
      invoice_no: paymentRec.get('invoice_no'),
      paid_at: paymentRec.get('paid_at'),
      confirmed_at: paymentRec.get('confirmed_at') || '',
      created: paymentRec.get('created'),
      updated: paymentRec.get('updated'),
    },
  });
}, $apis.requireAuth());

// ---------- 2. POST /api/fg/pay-balance ----------
routerAdd('POST', '/api/fg/pay-balance', (e) => {
  const { computeGst, isValidPaymentMethod } = require(`${__hooks}/lib/security.js`);

  const callerId = e.auth ? e.auth.id : '';
  const callerRole = e.auth ? e.auth.get('role') : '';
  if (!callerId) throw new UnauthorizedError('Please log in first.');

  const body = e.requestInfo().body || {};
  const enrollmentId = String(body.enrollment || '').trim();
  const method = String(body.method || '').trim();
  if (!enrollmentId) throw new BadRequestError('Missing enrollment id.');
  if (!isValidPaymentMethod(method)) {
    throw new BadRequestError('Payment method must be upi, card, or cash.');
  }

  let enrollmentRec;
  let paymentRec;

  e.app.runInTransaction((txApp) => {
    try {
      enrollmentRec = txApp.findRecordById('enrollments', enrollmentId);
    } catch {
      throw new NotFoundError('Enrollment not found.');
    }

    if (callerRole !== 'admin' && enrollmentRec.get('learner') !== callerId) {
      throw new ForbiddenError('You cannot pay for another learner\'s enrollment.');
    }

    const status = enrollmentRec.get('status');
    if (status !== 'active' && status !== 'pending_payment') {
      throw new BadRequestError('Balance payments are only allowed on active enrollments.');
    }

    const total = Number(enrollmentRec.get('amount_total')) || 0;
    const paid = Number(enrollmentRec.get('amount_paid')) || 0;
    const due = Math.max(0, total - paid);
    if (due === 0) {
      throw new BadRequestError('Nothing left to pay.');
    }

    const isCash = method === 'cash';
    if (isCash) {
      const pendingExisting = txApp.findRecordsByFilter(
        'payments',
        'enrollment = {:enr} && method = "cash" && status = "pending"',
        '',
        1,
        0,
        { enr: enrollmentRec.id },
      );
      if (pendingExisting.length > 0) {
        throw new BadRequestError('A cash payment is already pending confirmation for this enrolment.');
      }
    }

    const { allocateInvoiceNo } = require(`${__hooks}/lib/invoice.js`);
    const invoiceNo = allocateInvoiceNo(txApp, Record, new Date(), __hooks);
    const nowIso = new Date().toISOString();

    const paymentCol = txApp.findCollectionByNameOrId('payments');
    paymentRec = new Record(paymentCol);
    paymentRec.set('enrollment', enrollmentRec.id);
    paymentRec.set('learner', enrollmentRec.get('learner'));
    paymentRec.set('amount', due);
    paymentRec.set('method', method);
    paymentRec.set('type', 'course');
    paymentRec.set('status', isCash ? 'pending' : 'paid');
    paymentRec.set('gst_amount', computeGst(due));
    paymentRec.set('govt_fee', 0);
    paymentRec.set('invoice_no', invoiceNo);
    paymentRec.set('paid_at', isCash ? '' : nowIso);
    paymentRec.set('confirmed_at', isCash ? '' : nowIso);
    txApp.save(paymentRec);

    if (isCash) {
      const admins = txApp.findRecordsByFilter('users', 'role = "admin"', '', 50, 0);
      const notifCol = txApp.findCollectionByNameOrId('notifications');
      for (const admin of admins) {
        const n = new Record(notifCol);
        n.set('user', admin.id);
        n.set('title', 'Pending cash payment');
        n.set('body', `${e.auth.get('name') || 'A learner'} submitted a cash balance payment of ₹${due} (${invoiceNo}) awaiting confirmation.`);
        n.set('read', false);
        n.set('link', '/admin/payments');
        txApp.save(n);
      }
    } else {
      enrollmentRec.set('amount_paid', total);
      enrollmentRec.set('status', 'active');
      txApp.save(enrollmentRec);
    }
  });

  return e.json(200, {
    enrollment: {
      id: enrollmentRec.id,
      learner: enrollmentRec.get('learner'),
      course: enrollmentRec.get('course'),
      status: enrollmentRec.get('status'),
      amount_total: Number(enrollmentRec.get('amount_total')) || 0,
      amount_paid: Number(enrollmentRec.get('amount_paid')) || 0,
      updated: enrollmentRec.get('updated'),
    },
    payment: {
      id: paymentRec.id,
      enrollment: paymentRec.get('enrollment'),
      learner: paymentRec.get('learner'),
      amount: Number(paymentRec.get('amount')) || 0,
      method: paymentRec.get('method'),
      type: paymentRec.get('type'),
      status: paymentRec.get('status'),
      reference: paymentRec.get('reference') || '',
      gst_amount: Number(paymentRec.get('gst_amount')) || 0,
      govt_fee: Number(paymentRec.get('govt_fee')) || 0,
      invoice_no: paymentRec.get('invoice_no'),
      paid_at: paymentRec.get('paid_at'),
      confirmed_at: paymentRec.get('confirmed_at') || '',
      created: paymentRec.get('created'),
      updated: paymentRec.get('updated'),
    },
  });
}, $apis.requireAuth());

// ---------- 3. learner_profiles field-level write protection ----------
onRecordCreateRequest((e) => {
  if (e.hasSuperuserAuth() || (e.auth && e.auth.get('role') === 'admin')) {
    return e.next();
  }
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { validateProfileCreate } = require(`${__hooks}/lib/security.js`);
  const { validateLearnerDob } = require(`${__hooks}/lib/validation.js`);
  const body = e.requestInfo().body || {};
  const check = validateProfileCreate({ body, authId: e.auth.id });
  if (!check.ok) {
    throw new ForbiddenError(check.message);
  }

  // Validate DOB if provided on profile create (cannot be future, invalid, or under 18).
  const dobVal = e.record.get('dob') || body.dob || '';
  if (String(dobVal).trim() !== '') {
    const dobCheck = validateLearnerDob(dobVal, new Date(), { required: true });
    if (!dobCheck.ok) {
      throw new BadRequestError(dobCheck.message, {
        dob: new ValidationError('invalid_dob', dobCheck.message),
      });
    }
  }

  // Always enforce safe server-side initial state.
  e.record.set('user', e.auth.id);
  e.record.set('parent', '');
  e.record.set('verification_status', 'pending');
  e.record.set('reject_reason', '');
  e.record.set('stage', 'documents_pending');
  return e.next();
}, 'learner_profiles');

onRecordUpdateRequest((e) => {
  if (e.hasSuperuserAuth() || (e.auth && e.auth.get('role') === 'admin')) {
    return e.next();
  }
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { LEARNER_PROFILE_KYC_FILES, validateProfileUpdate } = require(`${__hooks}/lib/security.js`);
  const { validateLearnerDob } = require(`${__hooks}/lib/validation.js`);
  const origRec = e.record.original();
  const body = e.requestInfo().body || {};

  // Validate DOB if learner updates/sets it.
  const nextDob = e.record.get('dob') || '';
  const origDob = origRec.get('dob') || '';
  if (String(nextDob).trim() !== '' && String(nextDob) !== String(origDob)) {
    const dobCheck = validateLearnerDob(nextDob, new Date(), { required: true });
    if (!dobCheck.ok) {
      throw new BadRequestError(dobCheck.message, {
        dob: new ValidationError('invalid_dob', dobCheck.message),
      });
    }
  }

  const original = {
    user: origRec.get('user'),
    parent: origRec.get('parent'),
    verification_status: origRec.get('verification_status'),
    reject_reason: origRec.get('reject_reason'),
    stage: origRec.get('stage'),
  };
  const next = {
    user: e.record.get('user'),
    parent: e.record.get('parent'),
    verification_status: e.record.get('verification_status'),
    reject_reason: e.record.get('reject_reason'),
    stage: e.record.get('stage'),
  };

  let hasNewKycFile = false;
  for (const field of LEARNER_PROFILE_KYC_FILES) {
    const unsaved = typeof e.record.getUnsavedFiles === 'function' ? e.record.getUnsavedFiles(field) : [];
    if ((unsaved && unsaved.length > 0) || e.record.get(field) !== origRec.get(field)) {
      hasNewKycFile = true;
      break;
    }
  }

  const check = validateProfileUpdate({ original, next, body, hasNewKycFile });
  if (!check.ok) {
    throw new ForbiddenError(check.message);
  }

  if (check.resetToPending) {
    e.record.set('verification_status', 'pending');
  }
  return e.next();
}, 'learner_profiles');

// ---------- 4. licence_records field-level write protection ----------
onRecordCreateRequest((e) => {
  if (e.hasSuperuserAuth() || (e.auth && e.auth.get('role') === 'admin')) {
    return e.next();
  }
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { validateLicenceCreate } = require(`${__hooks}/lib/security.js`);
  const body = e.requestInfo().body || {};
  const check = validateLicenceCreate({ body, authId: e.auth.id });
  if (!check.ok) {
    throw new ForbiddenError(check.message);
  }

  e.record.set('learner', e.auth.id);
  e.record.set('ll_applied_date', '');
  e.record.set('ll_issue_date', '');
  e.record.set('test_result', 'pending');
  e.record.set('marked_by', '');
  return e.next();
}, 'licence_records');

onRecordUpdateRequest((e) => {
  if (e.hasSuperuserAuth()) {
    return e.next();
  }
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { LICENCE_RESULTS, validateLicenceUpdate } = require(`${__hooks}/lib/security.js`);
  const origRec = e.record.original();

  if (e.auth.get('role') === 'admin') {
    const result = String(e.record.get('test_result') || '').trim();
    if (result && !LICENCE_RESULTS.includes(result)) {
      throw new BadRequestError('Invalid test_result value.');
    }
    if (result !== String(origRec.get('test_result') || '').trim() && !e.record.get('marked_by')) {
      e.record.set('marked_by', e.auth.id);
    }
    return e.next();
  }

  const body = e.requestInfo().body || {};
  const original = {
    learner: origRec.get('learner'),
    ll_applied_date: origRec.get('ll_applied_date'),
    ll_issue_date: origRec.get('ll_issue_date'),
    test_result: origRec.get('test_result'),
    marked_by: origRec.get('marked_by'),
  };
  const next = {
    learner: e.record.get('learner'),
    ll_applied_date: e.record.get('ll_applied_date'),
    ll_issue_date: e.record.get('ll_issue_date'),
    test_result: e.record.get('test_result'),
    marked_by: e.record.get('marked_by'),
  };

  const check = validateLicenceUpdate({ original, next, body });
  if (!check.ok) {
    throw new ForbiddenError(check.message);
  }
  return e.next();
}, 'licence_records');
