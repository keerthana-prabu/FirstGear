/// <reference path="../pb_data/types.d.ts" />

// PocketBase v0.40/v0.23+ JSVM workflow routes.
// Every business rule (cancellation fees, slot checks, leave application, lesson completion)
// runs on the server inside transactions. Each handler runs in an isolated scope so require()
// is called inside every handler.

// ---------- 1. POST /api/fg/book-lesson ----------
routerAdd('POST', '/api/fg/book-lesson', (e) => {
  const { todayIST, nowInIST, toMinutes, toHHMM, findFreeCombos } = require(`${__hooks}/lib/schedule.js`);
  const { remainingLessons, nextLessonNo } = require(`${__hooks}/lib/workflows.js`);

  const info = e.requestInfo();
  const body = info.body || {};
  const enrollmentId = String(body.enrollment || '').trim();
  const date = String(body.date || '').trim();
  const startTime = String(body.start_time || '').trim();
  const gender = String(body.gender || 'any').trim();
  const requestedInstructor = String(body.instructor || '').trim();
  const requestedVehicle = String(body.vehicle || '').trim();
  const pickup = Boolean(body.pickup);
  const pickupAddress = String(body.pickup_address || '').trim();

  if (!enrollmentId) throw new BadRequestError('Missing enrollment.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestError('Date must be in YYYY-MM-DD format.');
  if (!/^\d{2}:\d{2}$/.test(startTime)) throw new BadRequestError('start_time must be in HH:MM format.');
  if (gender !== 'any' && gender !== 'male' && gender !== 'female') {
    throw new BadRequestError('Gender must be any, male, or female.');
  }

  const now = nowInIST();
  const today = todayIST();
  const diffDays = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (isNaN(diffDays) || diffDays < 0 || diffDays > 30) {
    throw new BadRequestError('Date must be between today and 30 days ahead.');
  }

  const callerId = e.auth ? e.auth.id : '';
  const callerRole = e.auth ? e.auth.get('role') : '';

  let enrollment;
  try {
    enrollment = e.app.findRecordById('enrollments', enrollmentId);
  } catch {
    throw new NotFoundError('Enrollment not found.');
  }
  if (callerRole !== 'admin' && enrollment.get('learner') !== callerId) {
    throw new ForbiddenError('You do not have access to this enrollment.');
  }
  if (enrollment.get('status') !== 'active') {
    throw new BadRequestError('Your enrolment is not active yet.');
  }

  const course = e.app.findRecordById('courses', enrollment.get('course'));
  const vehicleType = course.get('vehicle_type');
  const lessonMinutes = Number(course.get('lesson_minutes'));
  const isCar = vehicleType === 'car';

  if (pickup && !isCar) {
    throw new BadRequestError('Home pick-up is only available for car courses.');
  }
  if (pickup && !pickupAddress) {
    throw new BadRequestError('Please enter a pick-up address.');
  }

  const startMins = toMinutes(startTime);
  if (isNaN(startMins)) throw new BadRequestError('Invalid start_time.');
  const endTime = toHHMM(startMins + lessonMinutes);

  let created;
  e.app.runInTransaction((txApp) => {
    const enrLessonsRaw = txApp.findRecordsByFilter('lessons', 'enrollment = {:enr}', '', 1000, 0, { enr: enrollment.id });
    const enrLessons = enrLessonsRaw.map((l) => ({ id: l.id, status: l.get('status') }));
    const enrObj = {
      lessons_total: Number(enrollment.get('lessons_total')),
      extra_lessons: Number(enrollment.get('extra_lessons')),
    };
    if (remainingLessons(enrObj, enrLessons) <= 0) {
      throw new BadRequestError('You have no lessons left. Please buy extra lessons.');
    }

    const rawInstructors = txApp.findRecordsByFilter('instructors', 'active = true', '', 500, 0);
    const instructors = rawInstructors.map((inst) => {
      let name = 'Instructor';
      try {
        name = txApp.findRecordById('users', inst.get('user')).get('name') || 'Instructor';
      } catch {
        name = 'Instructor';
      }
      return {
        id: inst.id,
        name,
        gender: inst.get('gender'),
        shift: inst.get('shift'),
        vehicle_types: inst.get('vehicle_types') || [],
        active: Boolean(inst.get('active')),
      };
    });

    const rawVehicles = txApp.findRecordsByFilter('vehicles', 'status = "available"', '', 500, 0);
    const vehicles = rawVehicles.map((v) => ({
      id: v.id,
      reg_no: v.get('reg_no'),
      type: v.get('type'),
      dual_control: Boolean(v.get('dual_control')),
      status: v.get('status'),
    }));

    const rawDayLessons = txApp.findRecordsByFilter(
      'lessons',
      'date = {:date} && (status = "booked" || status = "completed")',
      '',
      1000,
      0,
      { date },
    );
    const dayLessons = rawDayLessons.map((l) => ({
      id: l.id,
      date: l.get('date'),
      start_time: l.get('start_time'),
      end_time: l.get('end_time'),
      instructor: l.get('instructor'),
      vehicle: l.get('vehicle'),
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

    const combos = findFreeCombos({
      date,
      startTime,
      lessonMinutes,
      vehicleType,
      genderPreference: gender,
      instructors,
      vehicles,
      lessons: dayLessons,
      leaves,
      nowMinutesIfToday: date === today ? now.minutes : null,
    });

    let chosen = null;
    if (requestedInstructor && requestedVehicle) {
      chosen = combos.find((c) => c.instructorId === requestedInstructor && c.vehicleId === requestedVehicle) || null;
      if (!chosen) {
        const msg = 'This slot was just taken. Please choose another.';
        throw new BadRequestError(msg, { slot: new ValidationError('slot_taken', msg) });
      }
    } else if (combos.length > 0) {
      chosen = combos[0];
    } else {
      const msg = 'This slot was just taken. Please choose another.';
      throw new BadRequestError(msg, { slot: new ValidationError('slot_taken', msg) });
    }

    const col = txApp.findCollectionByNameOrId('lessons');
    const rec = new Record(col);
    rec.set('enrollment', enrollment.id);
    rec.set('learner', enrollment.get('learner'));
    rec.set('is_trial', false);
    rec.set('instructor', chosen.instructorId);
    rec.set('vehicle', chosen.vehicleId);
    rec.set('date', date);
    rec.set('start_time', startTime);
    rec.set('end_time', endTime);
    rec.set('lesson_no', nextLessonNo(enrLessons));
    rec.set('status', 'booked');
    rec.set('pickup', pickup);
    rec.set('pickup_address', pickup ? pickupAddress : '');
    txApp.save(rec);
    created = rec;
  });

  return e.json(200, {
    id: created.id,
    enrollment: created.get('enrollment'),
    learner: created.get('learner'),
    instructor: created.get('instructor'),
    vehicle: created.get('vehicle'),
    date: created.get('date'),
    start_time: created.get('start_time'),
    end_time: created.get('end_time'),
    lesson_no: created.get('lesson_no'),
    status: created.get('status'),
    is_trial: created.get('is_trial'),
    pickup: created.get('pickup'),
    pickup_address: created.get('pickup_address'),
  });
}, $apis.requireAuth());

// ---------- 2. POST /api/fg/cancel-lesson ----------
routerAdd('POST', '/api/fg/cancel-lesson', (e) => {
  const { classifyCancellation, lessonsUsedAfterOutcome } = require(`${__hooks}/lib/workflows.js`);

  const body = e.requestInfo().body || {};
  const lessonId = String(body.lesson || '').trim();
  if (!lessonId) throw new BadRequestError('Missing lesson id.');

  let lesson;
  try {
    lesson = e.app.findRecordById('lessons', lessonId);
  } catch {
    throw new NotFoundError('Lesson not found.');
  }

  const callerId = e.auth ? e.auth.id : '';
  const callerRole = e.auth ? e.auth.get('role') : '';
  if (callerRole !== 'admin' && lesson.get('learner') !== callerId) {
    throw new ForbiddenError('You cannot cancel this lesson.');
  }
  if (lesson.get('status') !== 'booked') {
    throw new BadRequestError('Only booked lessons can be cancelled.');
  }

  const classification = classifyCancellation({
    date: lesson.get('date'),
    start_time: lesson.get('start_time'),
  });
  if (!classification.allowed) {
    throw new BadRequestError(classification.reason);
  }

  let notifiedWaitlist = 0;
  e.app.runInTransaction((txApp) => {
    lesson.set('status', classification.status);
    txApp.save(lesson);

    const enrollmentId = lesson.get('enrollment');
    if (classification.status === 'cancelled_late' && enrollmentId) {
      const enr = txApp.findRecordById('enrollments', enrollmentId);
      const nextUsed = lessonsUsedAfterOutcome(enr.get('lessons_used'), 'cancelled_late');
      enr.set('lessons_used', nextUsed);
      txApp.save(enr);
    }

    // Notify waiting waitlist learners for the freed slot's date, start_time, and vehicle type.
    const vehicleId = lesson.get('vehicle');
    if (vehicleId) {
      let vehicleType = '';
      try {
        vehicleType = txApp.findRecordById('vehicles', vehicleId).get('type');
      } catch {
        vehicleType = '';
      }
      if (vehicleType) {
        const waiting = txApp.findRecordsByFilter(
          'waitlist',
          'date = {:date} && start_time = {:start} && vehicle_type = {:vtype} && status = "waiting"',
          '',
          100,
          0,
          { date: lesson.get('date'), start: lesson.get('start_time'), vtype: vehicleType },
        );
        const notifCol = txApp.findCollectionByNameOrId('notifications');
        for (const w of waiting) {
          w.set('status', 'promoted');
          txApp.save(w);
          const n = new Record(notifCol);
          n.set('user', w.get('learner'));
          n.set('title', 'A slot opened up');
          n.set('body', `A ${vehicleType} slot on ${lesson.get('date')} at ${lesson.get('start_time')} is now free.`);
          n.set('read', false);
          n.set('link', '/learner/book');
          txApp.save(n);
          notifiedWaitlist += 1;
        }
      }
    }
  });

  return e.json(200, {
    id: lesson.id,
    status: lesson.get('status'),
    isLate: classification.isLate,
    notifiedWaitlist,
  });
}, $apis.requireAuth());

// ---------- 3. POST /api/fg/reschedule-lesson ----------
routerAdd('POST', '/api/fg/reschedule-lesson', (e) => {
  const { todayIST, nowInIST, toMinutes, toHHMM, findFreeCombos } = require(`${__hooks}/lib/schedule.js`);

  const body = e.requestInfo().body || {};
  const lessonId = String(body.lesson || '').trim();
  const date = String(body.date || '').trim();
  const startTime = String(body.start_time || '').trim();
  const requestedInstructor = String(body.instructor || '').trim();
  const requestedVehicle = String(body.vehicle || '').trim();

  if (!lessonId) throw new BadRequestError('Missing lesson id.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestError('Date must be in YYYY-MM-DD format.');
  if (!/^\d{2}:\d{2}$/.test(startTime)) throw new BadRequestError('start_time must be in HH:MM format.');

  const now = nowInIST();
  const today = todayIST();
  const diffDays = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (isNaN(diffDays) || diffDays < 0 || diffDays > 30) {
    throw new BadRequestError('Date must be between today and 30 days ahead.');
  }

  let lesson;
  try {
    lesson = e.app.findRecordById('lessons', lessonId);
  } catch {
    throw new NotFoundError('Lesson not found.');
  }

  const callerId = e.auth ? e.auth.id : '';
  const callerRole = e.auth ? e.auth.get('role') : '';
  if (callerRole !== 'admin' && lesson.get('learner') !== callerId) {
    throw new ForbiddenError('You cannot reschedule this lesson.');
  }
  if (lesson.get('status') !== 'needs_reschedule') {
    throw new BadRequestError('Only lessons marked needs reschedule can be rescheduled.');
  }

  const enrollment = e.app.findRecordById('enrollments', lesson.get('enrollment'));
  const course = e.app.findRecordById('courses', enrollment.get('course'));
  const vehicleType = course.get('vehicle_type');
  const lessonMinutes = Number(course.get('lesson_minutes'));
  const endTime = toHHMM(toMinutes(startTime) + lessonMinutes);

  e.app.runInTransaction((txApp) => {
    const rawInstructors = txApp.findRecordsByFilter('instructors', 'active = true', '', 500, 0);
    const instructors = rawInstructors.map((inst) => {
      let name = 'Instructor';
      try {
        name = txApp.findRecordById('users', inst.get('user')).get('name') || 'Instructor';
      } catch {
        name = 'Instructor';
      }
      return {
        id: inst.id,
        name,
        gender: inst.get('gender'),
        shift: inst.get('shift'),
        vehicle_types: inst.get('vehicle_types') || [],
        active: Boolean(inst.get('active')),
      };
    });

    const rawVehicles = txApp.findRecordsByFilter('vehicles', 'status = "available"', '', 500, 0);
    const vehicles = rawVehicles.map((v) => ({
      id: v.id,
      reg_no: v.get('reg_no'),
      type: v.get('type'),
      dual_control: Boolean(v.get('dual_control')),
      status: v.get('status'),
    }));

    const rawDayLessons = txApp.findRecordsByFilter(
      'lessons',
      'date = {:date} && (status = "booked" || status = "completed")',
      '',
      1000,
      0,
      { date },
    );
    const dayLessons = rawDayLessons.map((l) => ({
      id: l.id,
      date: l.get('date'),
      start_time: l.get('start_time'),
      end_time: l.get('end_time'),
      instructor: l.get('instructor'),
      vehicle: l.get('vehicle'),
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

    const combos = findFreeCombos({
      date,
      startTime,
      lessonMinutes,
      vehicleType,
      instructorId: requestedInstructor || '',
      instructors,
      vehicles,
      lessons: dayLessons,
      leaves,
      nowMinutesIfToday: date === today ? now.minutes : null,
    });

    let chosen = null;
    if (requestedInstructor && requestedVehicle) {
      chosen = combos.find((c) => c.instructorId === requestedInstructor && c.vehicleId === requestedVehicle) || null;
    } else if (combos.length > 0) {
      chosen = combos[0];
    }
    if (!chosen) {
      const msg = 'This slot was just taken. Please choose another.';
      throw new BadRequestError(msg, { slot: new ValidationError('slot_taken', msg) });
    }

    lesson.set('date', date);
    lesson.set('start_time', startTime);
    lesson.set('end_time', endTime);
    lesson.set('instructor', chosen.instructorId);
    lesson.set('vehicle', chosen.vehicleId);
    lesson.set('status', 'booked');
    txApp.save(lesson);
  });

  return e.json(200, {
    id: lesson.id,
    date: lesson.get('date'),
    start_time: lesson.get('start_time'),
    end_time: lesson.get('end_time'),
    instructor: lesson.get('instructor'),
    vehicle: lesson.get('vehicle'),
    status: lesson.get('status'),
  });
}, $apis.requireAuth());

// ---------- 4. POST /api/fg/mark-absent (admin only) ----------
routerAdd('POST', '/api/fg/mark-absent', (e) => {
  const { isLeaveCoveringDate } = require(`${__hooks}/lib/schedule.js`);
  const { hasLessonStarted } = require(`${__hooks}/lib/workflows.js`);

  if (!e.auth || e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const body = e.requestInfo().body || {};
  const instructorId = String(body.instructor || '').trim();
  const fromDate = String(body.from_date || '').trim();
  const toDate = String(body.to_date || fromDate).trim();
  const type = String(body.type || 'leave').trim();
  const reason = String(body.reason || '').trim();

  if (!instructorId) throw new BadRequestError('Missing instructor.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    throw new BadRequestError('Dates must be in YYYY-MM-DD format.');
  }
  if (toDate < fromDate) throw new BadRequestError('to_date cannot be before from_date.');
  if (type !== 'leave' && type !== 'sick') throw new BadRequestError('type must be leave or sick.');

  try {
    e.app.findRecordById('instructors', instructorId);
  } catch {
    throw new NotFoundError('Instructor not found.');
  }

  let leaveRec;
  let affected = 0;
  e.app.runInTransaction((txApp) => {
    const leaveCol = txApp.findCollectionByNameOrId('leave_requests');
    leaveRec = new Record(leaveCol);
    leaveRec.set('instructor', instructorId);
    leaveRec.set('from_date', fromDate);
    leaveRec.set('to_date', toDate);
    leaveRec.set('type', type);
    leaveRec.set('reason', reason);
    leaveRec.set('status', 'approved');
    txApp.save(leaveRec);

    const leaveObj = { status: 'approved', from_date: fromDate, to_date: toDate };
    const booked = txApp.findRecordsByFilter(
      'lessons',
      'instructor = {:inst} && status = "booked"',
      '',
      1000,
      0,
      { inst: instructorId },
    );
    const notifCol = txApp.findCollectionByNameOrId('notifications');

    for (const l of booked) {
      const lDate = l.get('date');
      if (!isLeaveCoveringDate(leaveObj, lDate)) continue;
      if (hasLessonStarted({ date: lDate, start_time: l.get('start_time') })) continue;

      l.set('status', 'needs_reschedule');
      txApp.save(l);
      affected += 1;

      const learnerId = l.get('learner');
      if (learnerId) {
        const n = new Record(notifCol);
        n.set('user', learnerId);
        n.set('title', 'Lesson needs rescheduling');
        n.set('body', `Your lesson on ${lDate} at ${l.get('start_time')} needs to be rescheduled.`);
        n.set('read', false);
        n.set('link', '/learner/reschedule');
        txApp.save(n);
      }

      // Notify waiting waitlist learners for the freed slot.
      const vehicleId = l.get('vehicle');
      if (vehicleId) {
        let vehicleType = '';
        try {
          vehicleType = txApp.findRecordById('vehicles', vehicleId).get('type');
        } catch {
          vehicleType = '';
        }
        if (vehicleType) {
          const waiting = txApp.findRecordsByFilter(
            'waitlist',
            'date = {:date} && start_time = {:start} && vehicle_type = {:vtype} && status = "waiting"',
            '',
            100,
            0,
            { date: lDate, start: l.get('start_time'), vtype: vehicleType },
          );
          for (const w of waiting) {
            w.set('status', 'promoted');
            txApp.save(w);
            const wn = new Record(notifCol);
            wn.set('user', w.get('learner'));
            wn.set('title', 'A slot opened up');
            wn.set('body', `A ${vehicleType} slot on ${lDate} at ${l.get('start_time')} is now free.`);
            wn.set('read', false);
            wn.set('link', '/learner/book');
            txApp.save(wn);
          }
        }
      }
    }
  });

  return e.json(200, {
    leaveId: leaveRec.id,
    status: 'approved',
    affectedLessons: affected,
  });
}, $apis.requireAuth());

// ---------- 5. POST /api/fg/leave-decision (admin only) ----------
routerAdd('POST', '/api/fg/leave-decision', (e) => {
  const { isLeaveCoveringDate } = require(`${__hooks}/lib/schedule.js`);
  const { hasLessonStarted } = require(`${__hooks}/lib/workflows.js`);

  if (!e.auth || e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const body = e.requestInfo().body || {};
  const leaveId = String(body.leave || '').trim();
  const decision = String(body.decision || '').trim();
  if (!leaveId) throw new BadRequestError('Missing leave id.');
  if (decision !== 'approved' && decision !== 'rejected') {
    throw new BadRequestError('decision must be approved or rejected.');
  }

  let leaveRec;
  try {
    leaveRec = e.app.findRecordById('leave_requests', leaveId);
  } catch {
    throw new NotFoundError('Leave request not found.');
  }
  if (leaveRec.get('status') !== 'pending') {
    throw new BadRequestError('Only pending leave requests can be decided.');
  }

  let affected = 0;
  e.app.runInTransaction((txApp) => {
    leaveRec.set('status', decision);
    txApp.save(leaveRec);

    if (decision === 'approved') {
      const instructorId = leaveRec.get('instructor');
      const leaveObj = {
        status: 'approved',
        from_date: leaveRec.get('from_date'),
        to_date: leaveRec.get('to_date'),
      };
      const booked = txApp.findRecordsByFilter(
        'lessons',
        'instructor = {:inst} && status = "booked"',
        '',
        1000,
        0,
        { inst: instructorId },
      );
      const notifCol = txApp.findCollectionByNameOrId('notifications');

      for (const l of booked) {
        const lDate = l.get('date');
        if (!isLeaveCoveringDate(leaveObj, lDate)) continue;
        if (hasLessonStarted({ date: lDate, start_time: l.get('start_time') })) continue;

        l.set('status', 'needs_reschedule');
        txApp.save(l);
        affected += 1;

        const learnerId = l.get('learner');
        if (learnerId) {
          const n = new Record(notifCol);
          n.set('user', learnerId);
          n.set('title', 'Lesson needs rescheduling');
          n.set('body', `Your lesson on ${lDate} at ${l.get('start_time')} needs to be rescheduled.`);
          n.set('read', false);
          n.set('link', '/learner/reschedule');
          txApp.save(n);
        }

        const vehicleId = l.get('vehicle');
        if (vehicleId) {
          let vehicleType = '';
          try {
            vehicleType = txApp.findRecordById('vehicles', vehicleId).get('type');
          } catch {
            vehicleType = '';
          }
          if (vehicleType) {
            const waiting = txApp.findRecordsByFilter(
              'waitlist',
              'date = {:date} && start_time = {:start} && vehicle_type = {:vtype} && status = "waiting"',
              '',
              100,
              0,
              { date: lDate, start: l.get('start_time'), vtype: vehicleType },
            );
            for (const w of waiting) {
              w.set('status', 'promoted');
              txApp.save(w);
              const wn = new Record(notifCol);
              wn.set('user', w.get('learner'));
              wn.set('title', 'A slot opened up');
              wn.set('body', `A ${vehicleType} slot on ${lDate} at ${l.get('start_time')} is now free.`);
              wn.set('read', false);
              wn.set('link', '/learner/book');
              txApp.save(wn);
            }
          }
        }
      }
    }
  });

  return e.json(200, {
    leaveId: leaveRec.id,
    status: decision,
    affectedLessons: affected,
  });
}, $apis.requireAuth());

// ---------- 6. POST /api/fg/book-trial (admin only) ----------
routerAdd('POST', '/api/fg/book-trial', (e) => {
  const { todayIST, nowInIST, toMinutes, toHHMM, findFreeCombos } = require(`${__hooks}/lib/schedule.js`);

  if (!e.auth || e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const body = e.requestInfo().body || {};
  const enquiryId = String(body.enquiry || '').trim();
  const date = String(body.date || '').trim();
  const startTime = String(body.start_time || '').trim();
  const vehicleType = String(body.vehicle_type || '').trim();
  const requestedInstructor = String(body.instructor || '').trim();
  const requestedVehicle = String(body.vehicle || '').trim();
  const pickup = Boolean(body.pickup);
  const pickupAddress = String(body.pickup_address || '').trim();

  if (!enquiryId) throw new BadRequestError('Missing enquiry.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestError('Date must be in YYYY-MM-DD format.');
  if (!/^\d{2}:\d{2}$/.test(startTime)) throw new BadRequestError('start_time must be in HH:MM format.');
  if (vehicleType !== 'car' && vehicleType !== 'scooter') {
    throw new BadRequestError('vehicle_type must be car or scooter.');
  }
  if (pickup && vehicleType !== 'car') {
    throw new BadRequestError('Home pick-up is only available for car lessons.');
  }
  if (pickup && !pickupAddress) {
    throw new BadRequestError('Please enter a pick-up address.');
  }

  const now = nowInIST();
  const today = todayIST();
  const diffDays = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (isNaN(diffDays) || diffDays < 0 || diffDays > 30) {
    throw new BadRequestError('Date must be between today and 30 days ahead.');
  }

  let enquiry;
  try {
    enquiry = e.app.findRecordById('enquiries', enquiryId);
  } catch {
    throw new NotFoundError('Enquiry not found.');
  }

  const lessonMinutes = vehicleType === 'car' ? 45 : 30;
  const endTime = toHHMM(toMinutes(startTime) + lessonMinutes);

  let created;
  e.app.runInTransaction((txApp) => {
    const rawInstructors = txApp.findRecordsByFilter('instructors', 'active = true', '', 500, 0);
    const instructors = rawInstructors.map((inst) => {
      let name = 'Instructor';
      try {
        name = txApp.findRecordById('users', inst.get('user')).get('name') || 'Instructor';
      } catch {
        name = 'Instructor';
      }
      return {
        id: inst.id,
        name,
        gender: inst.get('gender'),
        shift: inst.get('shift'),
        vehicle_types: inst.get('vehicle_types') || [],
        active: Boolean(inst.get('active')),
      };
    });

    const rawVehicles = txApp.findRecordsByFilter('vehicles', 'status = "available"', '', 500, 0);
    const vehicles = rawVehicles.map((v) => ({
      id: v.id,
      reg_no: v.get('reg_no'),
      type: v.get('type'),
      dual_control: Boolean(v.get('dual_control')),
      status: v.get('status'),
    }));

    const rawDayLessons = txApp.findRecordsByFilter(
      'lessons',
      'date = {:date} && (status = "booked" || status = "completed")',
      '',
      1000,
      0,
      { date },
    );
    const dayLessons = rawDayLessons.map((l) => ({
      id: l.id,
      date: l.get('date'),
      start_time: l.get('start_time'),
      end_time: l.get('end_time'),
      instructor: l.get('instructor'),
      vehicle: l.get('vehicle'),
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

    const combos = findFreeCombos({
      date,
      startTime,
      lessonMinutes,
      vehicleType,
      instructors,
      vehicles,
      lessons: dayLessons,
      leaves,
      nowMinutesIfToday: date === today ? now.minutes : null,
    });

    let chosen = null;
    if (requestedInstructor && requestedVehicle) {
      chosen = combos.find((c) => c.instructorId === requestedInstructor && c.vehicleId === requestedVehicle) || null;
    } else if (combos.length > 0) {
      chosen = combos[0];
    }
    if (!chosen) {
      const msg = 'This slot was just taken. Please choose another.';
      throw new BadRequestError(msg, { slot: new ValidationError('slot_taken', msg) });
    }

    const col = txApp.findCollectionByNameOrId('lessons');
    created = new Record(col);
    created.set('enquiry', enquiry.id);
    created.set('is_trial', true);
    created.set('instructor', chosen.instructorId);
    created.set('vehicle', chosen.vehicleId);
    created.set('date', date);
    created.set('start_time', startTime);
    created.set('end_time', endTime);
    created.set('status', 'booked');
    created.set('pickup', pickup);
    created.set('pickup_address', pickup ? pickupAddress : '');
    txApp.save(created);

    enquiry.set('status', 'trial_booked');
    txApp.save(enquiry);
  });

  return e.json(200, {
    id: created.id,
    enquiry: created.get('enquiry'),
    is_trial: true,
    instructor: created.get('instructor'),
    vehicle: created.get('vehicle'),
    date: created.get('date'),
    start_time: created.get('start_time'),
    end_time: created.get('end_time'),
    status: created.get('status'),
  });
}, $apis.requireAuth());

// ---------- 7. POST /api/fg/complete-lesson ----------
routerAdd('POST', '/api/fg/complete-lesson', (e) => {
  const { hasLessonStarted, validateSkills, lessonsUsedAfterOutcome } = require(`${__hooks}/lib/workflows.js`);

  const body = e.requestInfo().body || {};
  const lessonId = String(body.lesson || '').trim();
  const outcome = String(body.outcome || '').trim();
  const note = body.note || null;

  if (!lessonId) throw new BadRequestError('Missing lesson id.');
  if (outcome !== 'completed' && outcome !== 'no_show') {
    throw new BadRequestError('outcome must be completed or no_show.');
  }

  let lesson;
  try {
    lesson = e.app.findRecordById('lessons', lessonId);
  } catch {
    throw new NotFoundError('Lesson not found.');
  }

  const callerId = e.auth ? e.auth.id : '';
  const callerRole = e.auth ? e.auth.get('role') : '';
  let isAssignedInstructor = false;
  if (callerRole === 'instructor' && lesson.get('instructor')) {
    try {
      const inst = e.app.findRecordById('instructors', lesson.get('instructor'));
      isAssignedInstructor = inst.get('user') === callerId;
    } catch {
      isAssignedInstructor = false;
    }
  }
  if (callerRole !== 'admin' && !isAssignedInstructor) {
    throw new ForbiddenError('Only the assigned instructor or admin can complete this lesson.');
  }
  if (lesson.get('status') !== 'booked') {
    throw new BadRequestError('Only booked lessons can be completed.');
  }
  if (!hasLessonStarted({ date: lesson.get('date'), start_time: lesson.get('start_time') })) {
    throw new BadRequestError('Cannot complete a lesson before its start time.');
  }

  if (note) {
    const check = validateSkills(note.skills);
    if (!check.ok) throw new BadRequestError(check.message);
  }

  let noteId = null;
  e.app.runInTransaction((txApp) => {
    lesson.set('status', outcome);
    txApp.save(lesson);

    const enrollmentId = lesson.get('enrollment');
    if (enrollmentId) {
      const enr = txApp.findRecordById('enrollments', enrollmentId);
      enr.set('lessons_used', lessonsUsedAfterOutcome(enr.get('lessons_used'), outcome));
      txApp.save(enr);
    }

    if (note && lesson.get('learner')) {
      const noteCol = txApp.findCollectionByNameOrId('progress_notes');
      const noteRec = new Record(noteCol);
      noteRec.set('lesson', lesson.id);
      noteRec.set('learner', lesson.get('learner'));
      noteRec.set('instructor', lesson.get('instructor'));
      noteRec.set('skills', note.skills);
      noteRec.set('remark', String(note.remark || '').trim());
      noteRec.set('ready_for_test', Boolean(note.ready_for_test));
      txApp.save(noteRec);
      noteId = noteRec.id;
    }
  });

  return e.json(200, {
    id: lesson.id,
    status: outcome,
    noteId,
  });
}, $apis.requireAuth());
