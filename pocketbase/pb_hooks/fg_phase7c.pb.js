/// <reference path="../pb_data/types.d.ts" />

// Phase 7C hooks:
// 1. POST /api/fg/reassign-lesson (admin-only transactional manual reassignment).
// 2. GET /api/fg/my-lessons (safe learner lesson list exposing instructor display name only).
// 3. GET /api/fg/parent/learners & GET /api/fg/parent/learner/{id} (read-only linked learner portal).

// ---------- 1. POST /api/fg/reassign-lesson (admin only) ----------
routerAdd('POST', '/api/fg/reassign-lesson', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { validateReassignRequest } = require(`${__hooks}/lib/phase7c.js`);
  const { acquireSlotLocks } = require(`${__hooks}/lib/slotLock.js`);
  const body = e.requestInfo().body || {};
  const lessonId = String(body.lesson || '').trim();
  if (!lessonId) throw new BadRequestError('Missing lesson id.');

  let lessonRec;
  let prevInstructor = '';
  let prevVehicle = '';
  let result;

  e.app.runInTransaction((txApp) => {
    try {
      lessonRec = txApp.findRecordById('lessons', lessonId);
    } catch {
      throw new NotFoundError('Lesson not found.');
    }

    const reqInstIdLock = String(body.instructor || '').trim();
    const lockDate = String(body.date || lessonRec.get('date') || '').trim();
    if (lockDate) {
      acquireSlotLocks(
        txApp,
        reqInstIdLock ? [`inst:${reqInstIdLock}:${lockDate}`, `day:${lockDate}`] : [`day:${lockDate}`],
      );
    }

    prevInstructor = lessonRec.get('instructor');
    prevVehicle = lessonRec.get('vehicle');

    // NEVER silently change the instructor of an already-booked lesson with a learner.
    const reqInstCheck = String(body.instructor || '').trim();
    if (
      lessonRec.get('status') === 'booked' &&
      lessonRec.get('learner') &&
      reqInstCheck &&
      reqInstCheck !== prevInstructor
    ) {
      throw new BadRequestError(
        'Booked lessons require learner consent before changing instructor. Please submit a reassignment request.',
      );
    }

    let requiredVehicleType = '';
    const enrollmentId = lessonRec.get('enrollment');
    if (enrollmentId) {
      try {
        const enr = txApp.findRecordById('enrollments', enrollmentId);
        const course = txApp.findRecordById('courses', enr.get('course'));
        requiredVehicleType = course.get('vehicle_type') || '';
      } catch {
        requiredVehicleType = '';
      }
    }

    let instRec = null;
    const reqInstId = String(body.instructor || '').trim();
    if (reqInstId) {
      try {
        instRec = txApp.findRecordById('instructors', reqInstId);
      } catch {
        instRec = null;
      }
    }

    let vehRec = null;
    const reqVehId = String(body.vehicle || '').trim();
    if (reqVehId) {
      try {
        vehRec = txApp.findRecordById('vehicles', reqVehId);
      } catch {
        vehRec = null;
      }
    }

    const targetDate = String(body.date || lessonRec.get('date') || '').trim();
    const rawDayLessons = txApp.findRecordsByFilter(
      'lessons',
      'date = {:date} && (status = "booked" || status = "completed")',
      '',
      1000,
      0,
      { date: targetDate },
    );
    const existingLessons = rawDayLessons.map((l) => ({
      id: l.id,
      date: l.get('date'),
      start_time: l.get('start_time'),
      end_time: l.get('end_time'),
      instructor: l.get('instructor'),
      vehicle: l.get('vehicle'),
      learner: l.get('learner'),
      status: l.get('status'),
    }));

    const rawLeaves = txApp.findRecordsByFilter('leave_requests', 'status = "approved"', '', 500, 0);
    const leaves = rawLeaves.map((lv) => ({
      id: lv.id,
      instructor: lv.get('instructor'),
      from_date: lv.get('from_date'),
      to_date: lv.get('to_date'),
      status: lv.get('status'),
    }));

    const check = validateReassignRequest({
      lesson: {
        id: lessonRec.id,
        date: lessonRec.get('date'),
        start_time: lessonRec.get('start_time'),
        end_time: lessonRec.get('end_time'),
        status: lessonRec.get('status'),
        instructor: prevInstructor,
        vehicle: prevVehicle,
        learner: lessonRec.get('learner'),
      },
      body,
      instructor: instRec
        ? {
            id: instRec.id,
            shift: instRec.get('shift'),
            vehicle_types: instRec.get('vehicle_types') || [],
            active: Boolean(instRec.get('active')),
          }
        : null,
      vehicle: vehRec
        ? {
            id: vehRec.id,
            type: vehRec.get('type'),
            dual_control: Boolean(vehRec.get('dual_control')),
            status: vehRec.get('status'),
          }
        : null,
      existingLessons,
      leaves,
      requiredVehicleType,
    });

    if (!check.ok) {
      if (check.status === 404) throw new NotFoundError(check.message);
      if (check.code === 'slot_taken') {
        throw new BadRequestError(check.message, { slot: new ValidationError('slot_taken', check.message) });
      }
      throw new BadRequestError(check.message);
    }

    lessonRec.set('instructor', check.instructorId);
    lessonRec.set('vehicle', check.vehicleId);
    lessonRec.set('date', check.date);
    lessonRec.set('start_time', check.start_time);
    lessonRec.set('end_time', check.end_time);
    lessonRec.set('status', check.nextStatus);
    txApp.save(lessonRec);

    // Notify learner using existing notifications collection (no separate audit collection needed).
    const learnerId = lessonRec.get('learner');
    if (learnerId) {
      const notifCol = txApp.findCollectionByNameOrId('notifications');
      const n = new Record(notifCol);
      n.set('user', learnerId);
      n.set('title', 'Lesson reassigned');
      n.set('body', `Your lesson on ${check.date} at ${check.start_time} has updated instructor/vehicle details.`);
      n.set('read', false);
      n.set('link', '/learner/my-lessons');
      txApp.save(n);
    }

    result = {
      id: lessonRec.id,
      date: check.date,
      start_time: check.start_time,
      end_time: check.end_time,
      status: check.nextStatus,
      previousInstructor: prevInstructor,
      previousVehicle: prevVehicle,
      instructor: check.instructorId,
      vehicle: check.vehicleId,
      reassignedBy: e.auth.id,
    };
  });

  console.log(
    `[AUDIT] reassign-lesson lesson=${result.id} by=${result.reassignedBy} inst=${result.previousInstructor}->${result.instructor} veh=${result.previousVehicle}->${result.vehicle} at=${result.date} ${result.start_time}`,
  );
  return e.json(200, result);
}, $apis.requireAuth());

// ---------- 2. GET /api/fg/my-lessons (safe instructor display name only) ----------
routerAdd('GET', '/api/fg/my-lessons', (e) => {
  const callerId = e.auth ? e.auth.id : '';
  if (!callerId) throw new UnauthorizedError('Please log in first.');

  const { toSafeLearnerLesson } = require(`${__hooks}/lib/phase7c.js`);
  const rows = e.app.findRecordsByFilter(
    'lessons',
    'learner = {:learner}',
    '-date,-start_time',
    500,
    0,
    { learner: callerId },
  );

  const instNameCache = {};
  const vehLabelCache = {};
  const courseCache = {};

  const items = rows.map((l) => {
    const instId = l.get('instructor');
    let instructorName = '';
    if (instId) {
      if (!(instId in instNameCache)) {
        try {
          const inst = e.app.findRecordById('instructors', instId);
          const u = inst.get('user') ? e.app.findRecordById('users', inst.get('user')) : null;
          instNameCache[instId] = u ? u.get('name') || '' : '';
        } catch {
          instNameCache[instId] = '';
        }
      }
      instructorName = instNameCache[instId];
    }

    const vehId = l.get('vehicle');
    let vehicleLabel = '';
    if (vehId) {
      if (!(vehId in vehLabelCache)) {
        try {
          const v = e.app.findRecordById('vehicles', vehId);
          const model = v.get('model') || '';
          const reg = v.get('reg_no') || '';
          vehLabelCache[vehId] = reg ? `${model} (${reg})` : model;
        } catch {
          vehLabelCache[vehId] = '';
        }
      }
      vehicleLabel = vehLabelCache[vehId];
    }

    const enrId = l.get('enrollment');
    let course = null;
    if (enrId) {
      if (!(enrId in courseCache)) {
        try {
          const enr = e.app.findRecordById('enrollments', enrId);
          const c = enr.get('course') ? e.app.findRecordById('courses', enr.get('course')) : null;
          courseCache[enrId] = c
            ? {
                name: c.get('name') || '',
                vehicle_type: c.get('vehicle_type') || '',
                lesson_minutes: Number(c.get('lesson_minutes')) || 0,
              }
            : null;
        } catch {
          courseCache[enrId] = null;
        }
      }
      course = courseCache[enrId];
    }

    return toSafeLearnerLesson(
      {
        id: l.id,
        enrollment: enrId,
        date: l.get('date'),
        start_time: l.get('start_time'),
        end_time: l.get('end_time'),
        status: l.get('status'),
        lesson_no: l.get('lesson_no'),
        lesson_type: l.get('lesson_type'),
        instructor: instId,
        pickup: l.get('pickup'),
        pickup_address: l.get('pickup_address'),
        completion_note: l.get('completion_note'),
        completed_at: l.get('completed_at'),
        rescheduled_from: l.get('rescheduled_from'),
      },
      { instructorName, vehicleLabel, course },
    );
  });

  return e.json(200, { items });
}, $apis.requireAuth());

// ---------- 3. Parent Portal (read-only linked learners only) ----------
routerAdd('GET', '/api/fg/parent/learners', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'parent') {
    throw new ForbiddenError('Parent access required.');
  }

  const { toSafeParentLearnerSummary } = require(`${__hooks}/lib/phase7c.js`);
  const profiles = e.app.findRecordsByFilter(
    'learner_profiles',
    'parent = {:parent}',
    '-created',
    100,
    0,
    { parent: e.auth.id },
  );

  const items = profiles.map((p) => {
    const userId = p.get('user');
    let name = 'Learner';
    try {
      name = e.app.findRecordById('users', userId).get('name') || 'Learner';
    } catch {
      name = 'Learner';
    }

    const enrollments = e.app.findRecordsByFilter(
      'enrollments',
      'learner = {:learner} && status != "cancelled"',
      '-created',
      1,
      0,
      { learner: userId },
    );
    const enr = enrollments[0] || null;
    let courseName = '';
    if (enr && enr.get('course')) {
      try {
        courseName = e.app.findRecordById('courses', enr.get('course')).get('name') || '';
      } catch {
        courseName = '';
      }
    }

    return toSafeParentLearnerSummary({
      userId,
      name,
      profile: { stage: p.get('stage'), verification_status: p.get('verification_status') },
      enrollment: enr
        ? {
            id: enr.id,
            status: enr.get('status'),
            lessons_total: enr.get('lessons_total'),
            lessons_used: enr.get('lessons_used'),
            extra_lessons: enr.get('extra_lessons'),
            amount_total: enr.get('amount_total'),
            amount_paid: enr.get('amount_paid'),
          }
        : null,
      courseName,
    });
  });

  return e.json(200, { items });
}, $apis.requireAuth());

routerAdd('GET', '/api/fg/parent/learner/{id}', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'parent') {
    throw new ForbiddenError('Parent access required.');
  }

  const learnerId = String(e.request.pathValue('id') || '').trim();
  if (!learnerId) throw new BadRequestError('Missing learner id.');

  const profiles = e.app.findRecordsByFilter(
    'learner_profiles',
    'user = {:user} && parent = {:parent}',
    '',
    1,
    0,
    { user: learnerId, parent: e.auth.id },
  );
  if (profiles.length === 0) {
    throw new ForbiddenError('You do not have access to this learner.');
  }

  const { toSafeParentLearnerSummary, toSafeLearnerLesson } = require(`${__hooks}/lib/phase7c.js`);
  const { toSafeProgressNote } = require(`${__hooks}/lib/phase7b.js`);
  const profile = profiles[0];

  let name = 'Learner';
  try {
    name = e.app.findRecordById('users', learnerId).get('name') || 'Learner';
  } catch {
    name = 'Learner';
  }

  const enrRows = e.app.findRecordsByFilter(
    'enrollments',
    'learner = {:learner} && status != "cancelled"',
    '-created',
    1,
    0,
    { learner: learnerId },
  );
  const enr = enrRows[0] || null;
  let courseName = '';
  if (enr && enr.get('course')) {
    try {
      courseName = e.app.findRecordById('courses', enr.get('course')).get('name') || '';
    } catch {
      courseName = '';
    }
  }

  const instNameCache = {};
  const resolveInstName = (instId) => {
    if (!instId) return '';
    if (!(instId in instNameCache)) {
      try {
        const inst = e.app.findRecordById('instructors', instId);
        const u = inst.get('user') ? e.app.findRecordById('users', inst.get('user')) : null;
        instNameCache[instId] = u ? u.get('name') || '' : '';
      } catch {
        instNameCache[instId] = '';
      }
    }
    return instNameCache[instId];
  };

  const rawLessons = e.app.findRecordsByFilter(
    'lessons',
    'learner = {:learner}',
    '-date,-start_time',
    200,
    0,
    { learner: learnerId },
  );
  const lessons = rawLessons.map((l) => {
    let vehicleLabel = '';
    if (l.get('vehicle')) {
      try {
        const v = e.app.findRecordById('vehicles', l.get('vehicle'));
        vehicleLabel = v.get('reg_no') ? `${v.get('model')} (${v.get('reg_no')})` : (v.get('model') || '');
      } catch {
        vehicleLabel = '';
      }
    }
    return toSafeLearnerLesson(
      {
        id: l.id,
        enrollment: l.get('enrollment'),
        date: l.get('date'),
        start_time: l.get('start_time'),
        end_time: l.get('end_time'),
        status: l.get('status'),
        lesson_no: l.get('lesson_no'),
        instructor: l.get('instructor'),
        pickup: false,
        pickup_address: '',
      },
      { instructorName: resolveInstName(l.get('instructor')), vehicleLabel },
    );
  });

  const rawNotes = e.app.findRecordsByFilter(
    'progress_notes',
    'learner = {:learner}',
    '-created',
    100,
    0,
    { learner: learnerId },
  );
  const notes = rawNotes.map((n) =>
    toSafeProgressNote(
      {
        id: n.id,
        lesson: n.get('lesson'),
        learner: n.get('learner'),
        instructor: n.get('instructor'),
        skills: n.get('skills'),
        remark: n.get('remark'),
        ready_for_test: n.get('ready_for_test'),
        created: n.get('created'),
        updated: n.get('updated'),
      },
      resolveInstName(n.get('instructor')),
    ),
  );

  const rawAttempts = e.app.findRecordsByFilter(
    'practice_attempts',
    'learner = {:learner}',
    '-taken_at',
    50,
    0,
    { learner: learnerId },
  );
  const attempts = rawAttempts.map((a) => ({
    id: a.id,
    score: Number(a.get('score')) || 0,
    total: Number(a.get('total')) || 0,
    taken_at: a.get('taken_at'),
  }));

  const rawLicences = e.app.findRecordsByFilter(
    'licence_records',
    'learner = {:learner}',
    '-created',
    1,
    0,
    { learner: learnerId },
  );
  const lic = rawLicences[0] || null;
  const licence = lic
    ? {
        ll_applied_date: lic.get('ll_applied_date') || '',
        ll_issue_date: lic.get('ll_issue_date') || '',
        test_date: lic.get('test_date') || '',
        test_result: lic.get('test_result') || 'pending',
      }
    : null;

  const rawPayments = e.app.findRecordsByFilter(
    'payments',
    'learner = {:learner}',
    '-created',
    100,
    0,
    { learner: learnerId },
  );
  const payments = rawPayments.map((pay) => ({
    id: pay.id,
    amount: Number(pay.get('amount')) || 0,
    method: pay.get('method'),
    type: pay.get('type'),
    gst_amount: Number(pay.get('gst_amount')) || 0,
    govt_fee: Number(pay.get('govt_fee')) || 0,
    invoice_no: pay.get('invoice_no') || '',
    paid_at: pay.get('paid_at') || '',
  }));

  const learner = toSafeParentLearnerSummary({
    userId: learnerId,
    name,
    profile: { stage: profile.get('stage'), verification_status: profile.get('verification_status') },
    enrollment: enr
      ? {
          id: enr.id,
          status: enr.get('status'),
          lessons_total: enr.get('lessons_total'),
          lessons_used: enr.get('lessons_used'),
          extra_lessons: enr.get('extra_lessons'),
          amount_total: enr.get('amount_total'),
          amount_paid: enr.get('amount_paid'),
        }
      : null,
    courseName,
  });

  return e.json(200, {
    learner,
    lessons,
    notes,
    attempts,
    licence,
    payments,
  });
}, $apis.requireAuth());
