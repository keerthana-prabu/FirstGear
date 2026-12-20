/// <reference path="../pb_data/types.d.ts" />

// FirstGear Feature Update hooks:
// 1. POST /api/fg/reassignment/propose (admin only) - create consent request & notify learner.
// 2. POST /api/fg/reassignment/respond (learner only) - accept or decline reassignment atomically.
// 3. GET  /api/fg/reassignment/my-pending (learner) - pending consent requests with safe names.
// 4. GET  /api/fg/reassignment/by-date?date=YYYY-MM-DD (admin) - latest reassignment status per lesson.
// 5. GET  /api/fg/admin/payments (admin) - full payment ledger with learner/admin names.
// 6. GET  /api/fg/admin/learners-options (admin) - learners & active enrollments for recording cash.
// 7. POST /api/fg/admin/record-cash-payment (admin) - record received cash payment atomically.
// 8. POST /api/fg/admin/confirm-cash-payment (admin) - confirm pending cash payment atomically.

// ---------- 1. POST /api/fg/reassignment/propose (admin only) ----------
routerAdd('POST', '/api/fg/reassignment/propose', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { validateReassignRequest } = require(`${__hooks}/lib/phase7c.js`);
  const { REASSIGNMENT_PROMPT_MESSAGE } = require(`${__hooks}/lib/features.js`);
  const { acquireSlotLocks } = require(`${__hooks}/lib/slotLock.js`);

  const body = e.requestInfo().body || {};
  const lessonId = String(body.lesson || '').trim();
  const proposedInstructorId = String(body.instructor || '').trim();
  const proposedVehicleId = String(body.vehicle || '').trim();
  const reason = String(body.reason || '').trim();

  if (!lessonId) throw new BadRequestError('Missing lesson id.');
  if (!proposedInstructorId) throw new BadRequestError('Please select a new instructor.');

  let result;
  e.app.runInTransaction((txApp) => {
    let lessonRec;
    try {
      lessonRec = txApp.findRecordById('lessons', lessonId);
    } catch {
      throw new NotFoundError('Lesson not found.');
    }

    if (lessonRec.get('status') !== 'booked') {
      throw new BadRequestError('Only booked lessons can be proposed for reassignment.');
    }

    const learnerId = lessonRec.get('learner');
    if (!learnerId) {
      throw new BadRequestError('Trial lessons without a learner account can be reassigned directly.');
    }

    const prevInstructorId = lessonRec.get('instructor');
    if (proposedInstructorId === prevInstructorId) {
      throw new BadRequestError('Please choose a different instructor to reassign this lesson.');
    }

    // Prevent duplicate pending requests on the same lesson.
    const existingPending = txApp.findRecordsByFilter(
      'reassignment_requests',
      'lesson = {:lesson} && status = "pending"',
      '',
      1,
      0,
      { lesson: lessonId },
    );
    if (existingPending.length > 0) {
      throw new BadRequestError(
        'A reassignment request is already pending learner approval for this lesson.',
      );
    }

    const vehicleIdToUse = proposedVehicleId || lessonRec.get('vehicle');
    let instRec = null;
    try {
      instRec = txApp.findRecordById('instructors', proposedInstructorId);
    } catch {
      instRec = null;
    }
    let vehRec = null;
    if (vehicleIdToUse) {
      try {
        vehRec = txApp.findRecordById('vehicles', vehicleIdToUse);
      } catch {
        vehRec = null;
      }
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

    // Preserve original lesson date and time unless explicitly changed.
    const targetDate = String(body.date || lessonRec.get('date') || '').trim();
    const targetStart = String(body.start_time || lessonRec.get('start_time') || '').trim();

    if (targetDate) {
      acquireSlotLocks(txApp, [`inst:${proposedInstructorId}:${targetDate}`, `day:${targetDate}`]);
    }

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
        instructor: prevInstructorId,
        vehicle: lessonRec.get('vehicle'),
        learner: learnerId,
      },
      body: {
        instructor: proposedInstructorId,
        vehicle: vehicleIdToUse,
        date: targetDate,
        start_time: targetStart,
      },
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

    let newInstName = 'the new instructor';
    try {
      const u = txApp.findRecordById('users', instRec.get('user'));
      newInstName = u.get('name') || newInstName;
    } catch {
      newInstName = 'the new instructor';
    }

    const reqCol = txApp.findCollectionByNameOrId('reassignment_requests');
    const reqRec = new Record(reqCol);
    reqRec.set('lesson', lessonRec.id);
    reqRec.set('learner', learnerId);
    reqRec.set('previous_instructor', prevInstructorId);
    reqRec.set('proposed_instructor', proposedInstructorId);
    reqRec.set('previous_vehicle', lessonRec.get('vehicle') || '');
    reqRec.set('proposed_vehicle', check.vehicleId);
    reqRec.set('proposed_date', check.date);
    reqRec.set('proposed_start_time', check.start_time);
    reqRec.set('proposed_end_time', check.end_time);
    reqRec.set('requested_by', e.auth.id);
    reqRec.set('status', 'pending');
    reqRec.set('reason', reason);
    txApp.save(reqRec);

    const notifCol = txApp.findCollectionByNameOrId('notifications');
    const n = new Record(notifCol);
    n.set('user', learnerId);
    n.set('title', 'Instructor reassignment request');
    n.set('body', `${REASSIGNMENT_PROMPT_MESSAGE} (Proposed instructor: ${newInstName} for ${check.date}, ${check.start_time} - ${check.end_time})`);
    n.set('read', false);
    n.set('link', '/learner/my-lessons');
    txApp.save(n);

    result = {
      id: reqRec.id,
      lesson: lessonRec.id,
      learner: learnerId,
      previous_instructor: prevInstructorId,
      proposed_instructor: proposedInstructorId,
      proposed_instructor_name: newInstName,
      proposed_vehicle: check.vehicleId,
      proposed_date: check.date,
      proposed_start_time: check.start_time,
      proposed_end_time: check.end_time,
      status: 'pending',
    };
  });

  return e.json(200, result);
}, $apis.requireAuth());

// ---------- 2. POST /api/fg/reassignment/respond (learner only) ----------
routerAdd('POST', '/api/fg/reassignment/respond', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { validateReassignRequest } = require(`${__hooks}/lib/phase7c.js`);
  const { validateReassignmentDecision } = require(`${__hooks}/lib/features.js`);
  const { acquireSlotLocks } = require(`${__hooks}/lib/slotLock.js`);

  const body = e.requestInfo().body || {};
  const requestId = String(body.request || '').trim();
  if (!requestId) throw new BadRequestError('Missing reassignment request id.');

  const decCheck = validateReassignmentDecision(body.decision);
  if (!decCheck.ok) throw new BadRequestError(decCheck.message);

  let result;
  e.app.runInTransaction((txApp) => {
    let reqRec;
    try {
      reqRec = txApp.findRecordById('reassignment_requests', requestId);
    } catch {
      throw new NotFoundError('Reassignment request not found.');
    }

    if (reqRec.get('learner') !== e.auth.id) {
      throw new ForbiddenError('You can only respond to your own reassignment requests.');
    }

    if (reqRec.get('status') !== 'pending') {
      throw new BadRequestError('This reassignment request has already been responded to.');
    }

    let lessonRec;
    try {
      lessonRec = txApp.findRecordById('lessons', reqRec.get('lesson'));
    } catch {
      throw new NotFoundError('Associated lesson not found.');
    }

    if (lessonRec.get('status') !== 'booked') {
      throw new BadRequestError('This lesson is no longer booked.');
    }

    const prevInstructorId = reqRec.get('previous_instructor');
    const proposedInstructorId = reqRec.get('proposed_instructor');
    const proposedVehicleId = reqRec.get('proposed_vehicle') || lessonRec.get('vehicle');
    const proposedDate = reqRec.get('proposed_date') || lessonRec.get('date');
    const proposedStart = reqRec.get('proposed_start_time') || lessonRec.get('start_time');
    const learnerName = e.auth.get('name') || 'Learner';
    const notifCol = txApp.findCollectionByNameOrId('notifications');
    const nowIso = new Date().toISOString();

    if (decCheck.decision === 'decline') {
      // Do NOT change the lesson; retain original instructor assignment.
      reqRec.set('status', 'declined');
      reqRec.set('responded_at', nowIso);
      txApp.save(reqRec);

      // Notify all admin users.
      const admins = txApp.findRecordsByFilter('users', 'role = "admin"', '', 50, 0);
      for (const admin of admins) {
        const n = new Record(notifCol);
        n.set('user', admin.id);
        n.set('title', 'Reassignment declined');
        n.set('body', `${learnerName} declined instructor reassignment for ${lessonRec.get('date')} at ${lessonRec.get('start_time')}. Original instructor retained.`);
        n.set('read', false);
        n.set('link', '/admin/schedule');
        txApp.save(n);
      }

      result = {
        id: reqRec.id,
        lesson: lessonRec.id,
        status: 'declined',
        instructor: lessonRec.get('instructor'),
        responded_at: nowIso,
      };
      return;
    }

    // ACCEPT path: acquire write lock and re-validate availability atomically inside the transaction.
    if (proposedDate) {
      acquireSlotLocks(txApp, [`inst:${proposedInstructorId}:${proposedDate}`, `day:${proposedDate}`]);
    }
    let instRec = null;
    try {
      instRec = txApp.findRecordById('instructors', proposedInstructorId);
    } catch {
      instRec = null;
    }
    let vehRec = null;
    if (proposedVehicleId) {
      try {
        vehRec = txApp.findRecordById('vehicles', proposedVehicleId);
      } catch {
        vehRec = null;
      }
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

    const rawDayLessons = txApp.findRecordsByFilter(
      'lessons',
      'date = {:date} && (status = "booked" || status = "completed")',
      '',
      1000,
      0,
      { date: proposedDate },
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
        instructor: prevInstructorId,
        vehicle: lessonRec.get('vehicle'),
        learner: lessonRec.get('learner'),
      },
      body: {
        instructor: proposedInstructorId,
        vehicle: proposedVehicleId,
        date: proposedDate,
        start_time: proposedStart,
      },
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
      throw new BadRequestError(`Unable to finalize reassignment: ${check.message}`);
    }

    // Apply reassignment.
    lessonRec.set('instructor', check.instructorId);
    lessonRec.set('vehicle', check.vehicleId);
    lessonRec.set('date', check.date);
    lessonRec.set('start_time', check.start_time);
    lessonRec.set('end_time', check.end_time);
    txApp.save(lessonRec);

    reqRec.set('status', 'accepted');
    reqRec.set('responded_at', nowIso);
    txApp.save(reqRec);

    let newInstName = 'your new instructor';
    let newInstUserId = '';
    try {
      newInstUserId = instRec.get('user');
      newInstName = txApp.findRecordById('users', newInstUserId).get('name') || newInstName;
    } catch {
      newInstName = 'your new instructor';
    }

    let prevInstUserId = '';
    try {
      const prevInst = txApp.findRecordById('instructors', prevInstructorId);
      prevInstUserId = prevInst.get('user');
    } catch {
      prevInstUserId = '';
    }

    // 1. Notify learner
    const learnerNotif = new Record(notifCol);
    learnerNotif.set('user', e.auth.id);
    learnerNotif.set('title', 'Reassignment confirmed');
    learnerNotif.set('body', `Your lesson on ${check.date} (${check.start_time} - ${check.end_time}) is now with ${newInstName}.`);
    learnerNotif.set('read', false);
    learnerNotif.set('link', '/learner/my-lessons');
    txApp.save(learnerNotif);

    // 2. Notify previous instructor
    if (prevInstUserId) {
      const prevNotif = new Record(notifCol);
      prevNotif.set('user', prevInstUserId);
      prevNotif.set('title', 'Lesson reassigned');
      prevNotif.set('body', `Your lesson with ${learnerName} on ${check.date} (${check.start_time} - ${check.end_time}) was reassigned to ${newInstName}.`);
      prevNotif.set('read', false);
      prevNotif.set('link', '/instructor/lessons');
      txApp.save(prevNotif);
    }

    // 3. Notify new instructor
    if (newInstUserId) {
      const newNotif = new Record(notifCol);
      newNotif.set('user', newInstUserId);
      newNotif.set('title', 'New lesson assigned');
      newNotif.set('body', `You have been assigned ${learnerName}'s lesson on ${check.date} (${check.start_time} - ${check.end_time}).`);
      newNotif.set('read', false);
      newNotif.set('link', '/instructor/lessons');
      txApp.save(newNotif);
    }

    result = {
      id: reqRec.id,
      lesson: lessonRec.id,
      status: 'accepted',
      instructor: check.instructorId,
      instructorName: newInstName,
      date: check.date,
      start_time: check.start_time,
      end_time: check.end_time,
      responded_at: nowIso,
    };
  });

  return e.json(200, result);
}, $apis.requireAuth());

// ---------- 3. GET /api/fg/reassignment/my-pending (learner) ----------
routerAdd('GET', '/api/fg/reassignment/my-pending', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');

  const { REASSIGNMENT_PROMPT_MESSAGE } = require(`${__hooks}/lib/features.js`);
  const rows = e.app.findRecordsByFilter(
    'reassignment_requests',
    'learner = {:learner} && status = "pending"',
    '-created',
    50,
    0,
    { learner: e.auth.id },
  );

  const instName = (instId) => {
    if (!instId) return 'Instructor';
    try {
      const inst = e.app.findRecordById('instructors', instId);
      const u = inst.get('user') ? e.app.findRecordById('users', inst.get('user')) : null;
      return u ? u.get('name') || 'Instructor' : 'Instructor';
    } catch {
      return 'Instructor';
    }
  };

  const vehLabel = (vehId) => {
    if (!vehId) return '';
    try {
      const v = e.app.findRecordById('vehicles', vehId);
      return v.get('reg_no') ? `${v.get('model')} (${v.get('reg_no')})` : (v.get('model') || '');
    } catch {
      return '';
    }
  };

  const items = rows.map((r) => ({
    id: r.id,
    lesson: r.get('lesson'),
    status: r.get('status'),
    message: REASSIGNMENT_PROMPT_MESSAGE,
    previousInstructorName: instName(r.get('previous_instructor')),
    proposedInstructorName: instName(r.get('proposed_instructor')),
    vehicle: vehLabel(r.get('proposed_vehicle')),
    date: r.get('proposed_date') || '',
    startTime: r.get('proposed_start_time') || '',
    endTime: r.get('proposed_end_time') || '',
    reason: r.get('reason') || '',
    created: r.get('created'),
  }));

  return e.json(200, { items });
}, $apis.requireAuth());

// ---------- 4. GET /api/fg/reassignment/by-date (admin only) ----------
routerAdd('GET', '/api/fg/reassignment/by-date', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const date = String(e.request.url.query().get('date') || '').trim();
  const filter = date ? 'proposed_date = {:date}' : '';
  const params = date ? { date } : {};
  const rows = e.app.findRecordsByFilter('reassignment_requests', filter, '-created', 500, 0, params);

  const nameCache = {};
  const resolveInstName = (instId) => {
    if (!instId) return '';
    if (!(instId in nameCache)) {
      try {
        const inst = e.app.findRecordById('instructors', instId);
        const u = inst.get('user') ? e.app.findRecordById('users', inst.get('user')) : null;
        nameCache[instId] = u ? u.get('name') || 'Instructor' : 'Instructor';
      } catch {
        nameCache[instId] = 'Instructor';
      }
    }
    return nameCache[instId];
  };

  // Return latest request per lesson (rows sorted newest first).
  const byLesson = {};
  for (const r of rows) {
    const lid = r.get('lesson');
    if (!lid || lid in byLesson) continue;
    byLesson[lid] = {
      id: r.id,
      lesson: lid,
      status: r.get('status'),
      previousInstructorId: r.get('previous_instructor'),
      previousInstructorName: resolveInstName(r.get('previous_instructor')),
      proposedInstructorId: r.get('proposed_instructor'),
      proposedInstructorName: resolveInstName(r.get('proposed_instructor')),
      proposedDate: r.get('proposed_date') || '',
      proposedStartTime: r.get('proposed_start_time') || '',
      proposedEndTime: r.get('proposed_end_time') || '',
      reason: r.get('reason') || '',
      respondedAt: r.get('responded_at') || '',
      created: r.get('created'),
    };
  }

  return e.json(200, { byLesson });
}, $apis.requireAuth());

// ---------- 5. GET /api/fg/admin/payments (admin only) ----------
routerAdd('GET', '/api/fg/admin/payments', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const rows = e.app.findRecordsByFilter('payments', '', '-created', 500, 0);
  const userCache = {};
  const resolveUser = (id) => {
    if (!id) return null;
    if (!(id in userCache)) {
      try {
        const u = e.app.findRecordById('users', id);
        userCache[id] = { name: u.get('name') || 'User', email: u.get('email') || '' };
      } catch {
        userCache[id] = null;
      }
    }
    return userCache[id];
  };

  const courseCache = {};
  const resolveCourse = (enrId) => {
    if (!enrId) return '';
    if (!(enrId in courseCache)) {
      try {
        const enr = e.app.findRecordById('enrollments', enrId);
        courseCache[enrId] = enr.get('course') ? e.app.findRecordById('courses', enr.get('course')).get('name') || '' : '';
      } catch {
        courseCache[enrId] = '';
      }
    }
    return courseCache[enrId];
  };

  const items = rows.map((p) => {
    const learner = resolveUser(p.get('learner'));
    const receiver = resolveUser(p.get('received_by'));
    return {
      id: p.id,
      enrollment: p.get('enrollment') || '',
      courseName: resolveCourse(p.get('enrollment')),
      learner: p.get('learner'),
      learnerName: learner ? learner.name : 'Learner',
      learnerEmail: learner ? learner.email : '',
      amount: Number(p.get('amount')) || 0,
      method: p.get('method') || '',
      type: p.get('type') || 'course',
      status: p.get('status') || 'paid',
      reference: p.get('reference') || '',
      gst_amount: Number(p.get('gst_amount')) || 0,
      govt_fee: Number(p.get('govt_fee')) || 0,
      invoice_no: p.get('invoice_no') || '',
      paid_at: p.get('paid_at') || '',
      confirmed_at: p.get('confirmed_at') || '',
      received_by: p.get('received_by') || '',
      receivedByName: receiver ? receiver.name : '',
      created: p.get('created'),
    };
  });

  return e.json(200, { items });
}, $apis.requireAuth());

// ---------- 6. GET /api/fg/admin/learners-options (admin only) ----------
routerAdd('GET', '/api/fg/admin/learners-options', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const users = e.app.findRecordsByFilter('users', 'role = "learner"', 'name', 500, 0);
  const items = users.map((u) => {
    const enrs = e.app.findRecordsByFilter(
      'enrollments',
      'learner = {:learner} && (status = "active" || status = "pending_payment")',
      '-created',
      1,
      0,
      { learner: u.id },
    );
    const enr = enrs[0] || null;
    let courseName = '';
    if (enr && enr.get('course')) {
      try {
        courseName = e.app.findRecordById('courses', enr.get('course')).get('name') || '';
      } catch {
        courseName = '';
      }
    }
    return {
      id: u.id,
      name: u.get('name') || 'Learner',
      email: u.get('email') || '',
      phone: u.get('phone') || '',
      enrollment: enr
        ? {
            id: enr.id,
            courseName,
            status: enr.get('status'),
            amount_total: Number(enr.get('amount_total')) || 0,
            amount_paid: Number(enr.get('amount_paid')) || 0,
            balance_due: Math.max(0, (Number(enr.get('amount_total')) || 0) - (Number(enr.get('amount_paid')) || 0)),
          }
        : null,
    };
  });

  return e.json(200, { items });
}, $apis.requireAuth());

// ---------- 7. POST /api/fg/admin/record-cash-payment (admin only) ----------
routerAdd('POST', '/api/fg/admin/record-cash-payment', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { validateCashPaymentRecord } = require(`${__hooks}/lib/features.js`);
  const { computeGst } = require(`${__hooks}/lib/security.js`);
  const { allocateInvoiceNo } = require(`${__hooks}/lib/invoice.js`);

  const body = e.requestInfo().body || {};
  const learnerId = String(body.learner || '').trim();
  const enrollmentId = String(body.enrollment || '').trim();
  const reference = String(body.reference || '').trim();
  const paidDate = String(body.paid_at || '').trim();
  const type = String(body.type || 'course').trim();
  const amount = body.amount;

  let result;
  e.app.runInTransaction((txApp) => {
    let learnerRec;
    try {
      learnerRec = txApp.findRecordById('users', learnerId);
    } catch {
      throw new NotFoundError('Learner not found.');
    }

    let enrollmentRec = null;
    if (enrollmentId) {
      try {
        enrollmentRec = txApp.findRecordById('enrollments', enrollmentId);
      } catch {
        throw new NotFoundError('Enrollment not found.');
      }
    }

    let existingRef = false;
    if (reference) {
      const dups = txApp.findRecordsByFilter('payments', 'reference = {:ref}', '', 1, 0, { ref: reference });
      existingRef = dups.length > 0;
    }

    const check = validateCashPaymentRecord({
      learnerId,
      amount,
      paidDate,
      reference,
      type,
      enrollment: enrollmentRec
        ? {
            learner: enrollmentRec.get('learner'),
            amount_total: Number(enrollmentRec.get('amount_total')) || 0,
            amount_paid: Number(enrollmentRec.get('amount_paid')) || 0,
          }
        : null,
      existingRef,
    });
    if (!check.ok) {
      throw new BadRequestError(check.message);
    }

    const invoiceNo = allocateInvoiceNo(txApp, Record, new Date(), __hooks);
    const nowIso = new Date().toISOString();
    const paidAtValue = check.paidDate.includes('T') ? check.paidDate : `${check.paidDate}T12:00:00.000Z`;

    const payCol = txApp.findCollectionByNameOrId('payments');
    const payRec = new Record(payCol);
    if (enrollmentRec) payRec.set('enrollment', enrollmentRec.id);
    payRec.set('learner', learnerRec.id);
    payRec.set('amount', check.amount);
    payRec.set('method', 'cash');
    payRec.set('type', check.type);
    payRec.set('status', 'paid');
    payRec.set('reference', check.reference);
    payRec.set('received_by', e.auth.id);
    payRec.set('gst_amount', computeGst(check.amount));
    payRec.set('govt_fee', 0);
    payRec.set('invoice_no', invoiceNo);
    payRec.set('paid_at', paidAtValue);
    payRec.set('confirmed_at', nowIso);
    txApp.save(payRec);

    if (enrollmentRec) {
      const newPaid = Math.min(
        Number(enrollmentRec.get('amount_total')) || 0,
        (Number(enrollmentRec.get('amount_paid')) || 0) + check.amount,
      );
      enrollmentRec.set('amount_paid', newPaid);
      if (enrollmentRec.get('status') === 'pending_payment' && newPaid > 0) {
        enrollmentRec.set('status', 'active');
      }
      txApp.save(enrollmentRec);
    }

    const notifCol = txApp.findCollectionByNameOrId('notifications');
    const n = new Record(notifCol);
    n.set('user', learnerRec.id);
    n.set('title', 'Cash payment received');
    n.set('body', `Your cash payment of ₹${check.amount} (Ref: ${check.reference}, Invoice: ${invoiceNo}) has been confirmed.`);
    n.set('read', false);
    n.set('link', '/learner/payments');
    txApp.save(n);

    result = {
      id: payRec.id,
      learner: learnerRec.id,
      enrollment: enrollmentRec ? enrollmentRec.id : '',
      amount: check.amount,
      method: 'cash',
      type: check.type,
      status: 'paid',
      reference: check.reference,
      invoice_no: invoiceNo,
      received_by: e.auth.id,
      receivedByName: e.auth.get('name') || 'Admin',
      paid_at: paidAtValue,
      confirmed_at: nowIso,
    };
  });

  return e.json(200, result);
}, $apis.requireAuth());

// ---------- 8. POST /api/fg/admin/confirm-cash-payment (admin only) ----------
routerAdd('POST', '/api/fg/admin/confirm-cash-payment', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { validateCashConfirmation } = require(`${__hooks}/lib/features.js`);

  const body = e.requestInfo().body || {};
  const paymentId = String(body.payment || '').trim();
  const reference = String(body.reference || '').trim();
  const receivedDate = String(body.paid_at || '').trim();
  if (!paymentId) throw new BadRequestError('Missing payment id.');

  let result;
  e.app.runInTransaction((txApp) => {
    let payRec = null;
    try {
      payRec = txApp.findRecordById('payments', paymentId);
    } catch {
      payRec = null;
    }

    let existingRef = false;
    if (reference) {
      const dups = txApp.findRecordsByFilter(
        'payments',
        'reference = {:ref} && id != {:id}',
        '',
        1,
        0,
        { ref: reference, id: paymentId },
      );
      existingRef = dups.length > 0;
    }

    const check = validateCashConfirmation({
      payment: payRec
        ? {
            id: payRec.id,
            method: payRec.get('method'),
            status: payRec.get('status') || 'paid',
            reference: payRec.get('reference') || '',
          }
        : null,
      reference,
      existingRef,
    });
    if (!check.ok) {
      if (check.status === 404) throw new NotFoundError(check.message);
      throw new BadRequestError(check.message);
    }

    const nowIso = new Date().toISOString();
    const paidAtValue = receivedDate
      ? (receivedDate.includes('T') ? receivedDate : `${receivedDate}T12:00:00.000Z`)
      : nowIso;

    payRec.set('status', 'paid');
    if (check.reference) payRec.set('reference', check.reference);
    payRec.set('received_by', e.auth.id);
    payRec.set('paid_at', paidAtValue);
    payRec.set('confirmed_at', nowIso);
    txApp.save(payRec);

    const enrollmentId = payRec.get('enrollment');
    if (enrollmentId) {
      try {
        const enr = txApp.findRecordById('enrollments', enrollmentId);
        const total = Number(enr.get('amount_total')) || 0;
        const nextPaid = Math.min(total || Infinity, (Number(enr.get('amount_paid')) || 0) + (Number(payRec.get('amount')) || 0));
        enr.set('amount_paid', nextPaid);
        if (enr.get('status') === 'pending_payment') {
          enr.set('status', 'active');
        }
        txApp.save(enr);
      } catch {
        // Leave payment confirmed even if enrollment record was deleted externally.
      }
    }

    const learnerId = payRec.get('learner');
    if (learnerId) {
      const notifCol = txApp.findCollectionByNameOrId('notifications');
      const n = new Record(notifCol);
      n.set('user', learnerId);
      n.set('title', 'Cash payment confirmed');
      n.set('body', `Your cash payment of ₹${payRec.get('amount')} (${payRec.get('invoice_no')}) has been confirmed as received.`);
      n.set('read', false);
      n.set('link', '/learner/payments');
      txApp.save(n);
    }

    result = {
      id: payRec.id,
      status: 'paid',
      reference: payRec.get('reference') || '',
      received_by: e.auth.id,
      receivedByName: e.auth.get('name') || 'Admin',
      paid_at: paidAtValue,
      confirmed_at: nowIso,
      invoice_no: payRec.get('invoice_no') || '',
    };
  });

  return e.json(200, result);
}, $apis.requireAuth());
