/// <reference path="../pb_data/types.d.ts" />

// Phase 7E hooks:
// 1. GET /api/fg/instructor/lessons (assigned lessons only, grouped on client, with progress notes).
// 2. POST /api/fg/instructor/progress-note (assigned instructor or admin adds/updates note for completed lesson).
// 3. GET /api/fg/admin/dashboard (admin-only real database summary stats).

// ---------- 1. GET /api/fg/instructor/lessons ----------
routerAdd('GET', '/api/fg/instructor/lessons', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'instructor') {
    throw new ForbiddenError('Instructor access required.');
  }

  const instRows = e.app.findRecordsByFilter(
    'instructors',
    'user = {:user}',
    '',
    1,
    0,
    { user: e.auth.id },
  );
  if (instRows.length === 0) {
    return e.json(200, { instructor: null, items: [] });
  }
  const inst = instRows[0];

  const { toSafeInstructorLesson } = require(`${__hooks}/lib/phase7e.js`);
  const lessons = e.app.findRecordsByFilter(
    'lessons',
    'instructor = {:inst}',
    '-date,-start_time',
    500,
    0,
    { inst: inst.id },
  );

  // Preload notes written for this instructor's lessons.
  const notes = e.app.findRecordsByFilter(
    'progress_notes',
    'instructor = {:inst}',
    '-updated,-created',
    500,
    0,
    { inst: inst.id },
  );
  const noteByLesson = {};
  for (const n of notes) {
    const lid = n.get('lesson');
    if (lid && !(lid in noteByLesson)) {
      noteByLesson[lid] = {
        id: n.id,
        skills: n.get('skills'),
        remark: n.get('remark'),
        ready_for_test: n.get('ready_for_test'),
        created: n.get('created'),
        updated: n.get('updated'),
      };
    }
  }

  const nameCache = {};
  const courseCache = {};
  const vehCache = {};
  const now = new Date();

  const items = lessons.map((l) => {
    let learnerName = '';
    const learnerId = l.get('learner');
    if (learnerId) {
      if (!(learnerId in nameCache)) {
        try {
          nameCache[learnerId] = e.app.findRecordById('users', learnerId).get('name') || 'Learner';
        } catch {
          nameCache[learnerId] = 'Learner';
        }
      }
      learnerName = nameCache[learnerId];
    } else if (l.get('is_trial') && l.get('enquiry')) {
      const enqId = l.get('enquiry');
      try {
        learnerName = `${e.app.findRecordById('enquiries', enqId).get('name') || 'Guest'} (trial)`;
      } catch {
        learnerName = 'Guest (trial)';
      }
    }

    let courseName = '';
    const enrId = l.get('enrollment');
    if (enrId) {
      if (!(enrId in courseCache)) {
        try {
          const enr = e.app.findRecordById('enrollments', enrId);
          courseCache[enrId] = enr.get('course') ? e.app.findRecordById('courses', enr.get('course')).get('name') || '' : '';
        } catch {
          courseCache[enrId] = '';
        }
      }
      courseName = courseCache[enrId];
    }

    let vehicleLabel = '';
    const vehId = l.get('vehicle');
    if (vehId) {
      if (!(vehId in vehCache)) {
        try {
          const v = e.app.findRecordById('vehicles', vehId);
          vehCache[vehId] = v.get('reg_no') ? `${v.get('model')} (${v.get('reg_no')})` : (v.get('model') || '');
        } catch {
          vehCache[vehId] = '';
        }
      }
      vehicleLabel = vehCache[vehId];
    }

    return toSafeInstructorLesson(
      {
        id: l.id,
        date: l.get('date'),
        start_time: l.get('start_time'),
        end_time: l.get('end_time'),
        status: l.get('status'),
        lesson_no: l.get('lesson_no'),
        lesson_type: l.get('lesson_type'),
        is_trial: l.get('is_trial'),
        pickup: l.get('pickup'),
        pickup_address: l.get('pickup_address'),
        completion_note: l.get('completion_note'),
        completed_at: l.get('completed_at'),
      },
      {
        learnerName,
        courseName,
        vehicleLabel,
        progressNote: noteByLesson[l.id] || null,
      },
      now,
    );
  });

  return e.json(200, {
    instructor: { id: inst.id, name: e.auth.get('name') || 'Instructor', shift: inst.get('shift') || 'morning' },
    items,
  });
}, $apis.requireAuth());

// ---------- 2. POST /api/fg/instructor/progress-note ----------
routerAdd('POST', '/api/fg/instructor/progress-note', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { validateSkills } = require(`${__hooks}/lib/workflows.js`);
  const body = e.requestInfo().body || {};
  const lessonId = String(body.lesson || '').trim();
  const remark = String(body.remark || '').trim();
  const readyForTest = Boolean(body.ready_for_test);

  if (!lessonId) throw new BadRequestError('Missing lesson id.');
  const skillCheck = validateSkills(body.skills);
  if (!skillCheck.ok) throw new BadRequestError(skillCheck.message);

  let savedNote;
  e.app.runInTransaction((txApp) => {
    let lesson;
    try {
      lesson = txApp.findRecordById('lessons', lessonId);
    } catch {
      throw new NotFoundError('Lesson not found.');
    }

    const callerRole = e.auth.get('role');
    let isAssigned = false;
    if (callerRole === 'instructor' && lesson.get('instructor')) {
      try {
        const inst = txApp.findRecordById('instructors', lesson.get('instructor'));
        isAssigned = inst.get('user') === e.auth.id;
      } catch {
        isAssigned = false;
      }
    }
    if (callerRole !== 'admin' && !isAssigned) {
      throw new ForbiddenError('Only the assigned instructor or admin can record progress notes for this lesson.');
    }

    if (lesson.get('status') !== 'completed') {
      throw new BadRequestError('Progress notes can only be added or updated for completed lessons.');
    }
    if (lesson.get('is_trial') || !lesson.get('learner')) {
      throw new BadRequestError('Trial lessons do not support learner progress notes.');
    }

    const existing = txApp.findRecordsByFilter(
      'progress_notes',
      'lesson = {:lesson}',
      '-created',
      1,
      0,
      { lesson: lesson.id },
    );

    if (existing.length > 0) {
      savedNote = existing[0];
    } else {
      const col = txApp.findCollectionByNameOrId('progress_notes');
      savedNote = new Record(col);
      savedNote.set('lesson', lesson.id);
      savedNote.set('learner', lesson.get('learner'));
      savedNote.set('instructor', lesson.get('instructor'));
    }

    savedNote.set('skills', body.skills);
    savedNote.set('remark', remark);
    savedNote.set('ready_for_test', readyForTest);
    txApp.save(savedNote);
  });

  return e.json(200, {
    id: savedNote.id,
    lesson: savedNote.get('lesson'),
    skills: savedNote.get('skills'),
    remark: savedNote.get('remark'),
    ready_for_test: Boolean(savedNote.get('ready_for_test')),
    updated: savedNote.get('updated'),
  });
}, $apis.requireAuth());

// ---------- 3. GET /api/fg/admin/dashboard ----------
routerAdd('GET', '/api/fg/admin/dashboard', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { todayIST } = require(`${__hooks}/lib/schedule.js`);
  const { computeAdminDashboardStats } = require(`${__hooks}/lib/phase7e.js`);

  const learners = e.app.findRecordsByFilter('users', 'role = "learner"', '', 5000, 0);
  const pendingKyc = e.app.findRecordsByFilter('learner_profiles', 'verification_status = "pending"', '', 5000, 0);
  const instructors = e.app.findRecordsByFilter('instructors', '', '', 500, 0);
  const lessons = e.app.findRecordsByFilter('lessons', '', '', 5000, 0);
  const enquiries = e.app.findRecordsByFilter('enquiries', '', '', 5000, 0);
  const pendingLeaves = e.app.findRecordsByFilter('leave_requests', 'status = "pending"', '', 1000, 0);
  const payments = e.app.findRecordsByFilter('payments', '', '', 5000, 0);
  const enrollments = e.app.findRecordsByFilter('enrollments', 'status = "active" || status = "pending_payment"', '', 5000, 0);

  const stats = computeAdminDashboardStats({
    learnersCount: learners.length,
    pendingKycCount: pendingKyc.length,
    instructors: instructors.map((i) => ({ active: Boolean(i.get('active')) })),
    lessons: lessons.map((l) => ({ status: l.get('status'), date: l.get('date') })),
    enquiries: enquiries.map((enq) => ({ status: enq.get('status') })),
    pendingLeaveCount: pendingLeaves.length,
    payments: payments.map((p) => ({
      amount: Number(p.get('amount')) || 0,
      status: p.get('status') || 'paid',
      method: p.get('method') || '',
    })),
    enrollments: enrollments.map((enr) => ({
      status: enr.get('status'),
      amount_total: Number(enr.get('amount_total')) || 0,
      amount_paid: Number(enr.get('amount_paid')) || 0,
    })),
    todayDate: todayIST(),
  });

  return e.json(200, stats);
}, $apis.requireAuth());
