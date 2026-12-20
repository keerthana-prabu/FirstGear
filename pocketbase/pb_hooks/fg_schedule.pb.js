/// <reference path="../pb_data/types.d.ts" />

// PocketBase v0.23+ JSVM hooks for lesson availability and overlap prevention.
// Each handler runs in an isolated scope, so require() is called inside each handler.

// Safe instructor directory for learner booking filters (zero email/phone/PII).
routerAdd('GET', '/api/fg/instructors', (e) => {
  const { firstName } = require(`${__hooks}/lib/schedule.js`);
  const vehicleType = String(e.request.url.query().get('vehicle_type') || '').trim();
  const gender = String(e.request.url.query().get('gender') || 'any').trim();

  const rawInstructors = e.app.findRecordsByFilter('instructors', 'active = true', '', 500, 0);
  const items = [];
  for (const inst of rawInstructors) {
    const types = inst.get('vehicle_types') || [];
    if (vehicleType && !types.includes(vehicleType)) continue;
    if (gender && gender !== 'any' && inst.get('gender') !== gender) continue;

    let name = 'Instructor';
    try {
      const userRec = e.app.findRecordById('users', inst.get('user'));
      name = userRec.get('name') || 'Instructor';
    } catch {
      name = 'Instructor';
    }
    items.push({
      id: inst.id,
      name: firstName(name),
      fullName: name,
      gender: inst.get('gender'),
      shift: inst.get('shift'),
      vehicle_types: types,
    });
  }

  items.sort((a, b) => a.fullName.localeCompare(b.fullName, 'en', { sensitivity: 'base' }));
  return e.json(200, { items });
}, $apis.requireAuth());

routerAdd('GET', '/api/fg/availability', (e) => {
  const { ONE_HOUR_MINUTES, todayIST, nowInIST, buildSlots } = require(`${__hooks}/lib/schedule.js`);
  const { isRefresherCourse, checkRefresherEligibility } = require(`${__hooks}/lib/validation.js`);

  const enrollmentId = String(e.request.url.query().get('enrollment') || '').trim();
  const lessonType = String(e.request.url.query().get('lesson_type') || '').trim();
  const requestedVehicleType = String(e.request.url.query().get('vehicle_type') || '').trim();
  const shiftFilter = String(e.request.url.query().get('shift') || 'all').trim();
  const date = String(e.request.url.query().get('date') || '').trim();
  const gender = String(e.request.url.query().get('gender') || 'any').trim();
  const instructorFilter = String(e.request.url.query().get('instructor') || '').trim();
  const excludeLessonId = String(e.request.url.query().get('exclude_lesson') || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new BadRequestError('Date must be in YYYY-MM-DD format.');
  }
  if (gender !== 'any' && gender !== 'male' && gender !== 'female') {
    throw new BadRequestError('Gender must be any, male, or female.');
  }
  if (shiftFilter !== 'all' && shiftFilter !== 'morning' && shiftFilter !== 'evening') {
    throw new BadRequestError('Shift must be all, morning, or evening.');
  }

  const now = nowInIST();
  const today = todayIST();
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const targetMs = Date.parse(`${date}T00:00:00Z`);
  if (isNaN(targetMs)) {
    throw new BadRequestError('Invalid date.');
  }
  const diffDays = Math.floor((targetMs - todayMs) / (24 * 60 * 60 * 1000));
  if (diffDays < 0 || diffDays > 30) {
    throw new BadRequestError('Date must be between today and 30 days ahead.');
  }

  const callerId = e.auth ? e.auth.id : '';
  const callerRole = e.auth ? e.auth.get('role') : '';

  let vehicleType = requestedVehicleType;
  let learnerId = callerRole === 'learner' ? callerId : '';
  const isStandaloneRefresher = !enrollmentId && (lessonType === 'refresher' || lessonType === 'practice');

  if (enrollmentId) {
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

    learnerId = enrollment.get('learner');
    const course = e.app.findRecordById('courses', enrollment.get('course'));
    vehicleType = course.get('vehicle_type');
    if (
      callerRole !== 'admin' &&
      isRefresherCourse({ name: course.get('name'), price_type: course.get('price_type') })
    ) {
      const profiles = e.app.findRecordsByFilter('learner_profiles', 'user = {:u}', '', 1, 0, { u: learnerId });
      const licences = e.app.findRecordsByFilter('licence_records', 'learner = {:u}', '-created', 1, 0, { u: learnerId });
      const profileRec = profiles[0] || null;
      const licenceRec = licences[0] || null;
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
  } else if (isStandaloneRefresher) {
    if (vehicleType !== 'car' && vehicleType !== 'scooter') {
      vehicleType = 'car';
    }
  } else {
    throw new BadRequestError('Missing enrollment parameter.');
  }

  // Every driving class is strictly 1 hour (60 minutes).
  const lessonMinutes = ONE_HOUR_MINUTES;

  // Server-side reads bypass collection rules so we can inspect other learners' bookings safely.
  const rawInstructors = e.app.findRecordsByFilter('instructors', 'active = true', '', 500, 0);
  const instructors = rawInstructors.map((inst) => {
    let userName = 'Instructor';
    try {
      const userRec = e.app.findRecordById('users', inst.get('user'));
      userName = userRec.get('name') || 'Instructor';
    } catch {
      userName = 'Instructor';
    }
    return {
      id: inst.id,
      name: userName,
      gender: inst.get('gender'),
      shift: inst.get('shift'),
      vehicle_types: inst.get('vehicle_types') || [],
      active: Boolean(inst.get('active')),
    };
  });

  const rawVehicles = e.app.findRecordsByFilter('vehicles', 'status = "available"', '', 500, 0);
  const vehicles = rawVehicles.map((v) => ({
    id: v.id,
    reg_no: v.get('reg_no'),
    type: v.get('type'),
    dual_control: Boolean(v.get('dual_control')),
    status: v.get('status'),
  }));

  const rawLessons = e.app.findRecordsByFilter(
    'lessons',
    'date = {:date} && (status = "booked" || status = "completed")',
    '',
    1000,
    0,
    { date },
  );
  const lessons = rawLessons.map((l) => ({
    id: l.id,
    date: l.get('date'),
    start_time: l.get('start_time'),
    end_time: l.get('end_time'),
    instructor: l.get('instructor'),
    vehicle: l.get('vehicle'),
    learner: l.get('learner'),
    status: l.get('status'),
  }));

  const rawLeaves = e.app.findRecordsByFilter(
    'leave_requests',
    'status = "approved"',
    '',
    500,
    0,
  );
  const leaves = rawLeaves.map((lv) => ({
    id: lv.id,
    instructor: lv.get('instructor'),
    from_date: lv.get('from_date'),
    to_date: lv.get('to_date'),
    status: lv.get('status'),
  }));

  const slots = buildSlots({
    date,
    lessonMinutes,
    vehicleType,
    genderPreference: gender,
    instructorId: instructorFilter,
    learnerId,
    shiftFilter,
    excludeLessonId,
    instructors,
    vehicles,
    lessons,
    leaves,
    nowMinutesIfToday: date === today ? now.minutes : null,
  });

  return e.json(200, {
    date,
    lessonMinutes,
    vehicleType,
    shift: shiftFilter,
    slots,
  });
}, $apis.requireAuth());

// Guard against overlapping lesson times atomically (instructor, vehicle, and learner),
// enforce the 60-minute duration rule, and enforce refresher eligibility on direct creates/updates.
onRecordCreateRequest((e) => {
  const { ONE_HOUR_MINUTES, toMinutes, toHHMM, classifyOverlap } = require(`${__hooks}/lib/schedule.js`);
  const { INSTRUCTOR_OVERLAP_MESSAGE, checkRefresherEligibility } = require(`${__hooks}/lib/validation.js`);
  const { acquireSlotLocks } = require(`${__hooks}/lib/slotLock.js`);

  const isAdminOrSuper = Boolean(e.hasSuperuserAuth() || (e.auth && e.auth.get('role') === 'admin'));
  if (!isAdminOrSuper && e.record.get('lesson_type') === 'refresher') {
    const uid = e.record.get('learner') || (e.auth ? e.auth.id : '');
    const profiles = uid ? e.app.findRecordsByFilter('learner_profiles', 'user = {:u}', '', 1, 0, { u: uid }) : [];
    const licences = uid ? e.app.findRecordsByFilter('licence_records', 'learner = {:u}', '-created', 1, 0, { u: uid }) : [];
    const profileRec = profiles[0] || null;
    const licenceRec = licences[0] || null;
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

  const status = e.record.get('status') || 'booked';
  if (status === 'booked') {
    const startMins = toMinutes(e.record.get('start_time'));
    const endMins = toMinutes(e.record.get('end_time'));
    if (!Number.isNaN(startMins)) {
      if (Number.isNaN(endMins) || endMins - startMins !== ONE_HOUR_MINUTES) {
        e.record.set('end_time', toHHMM(startMins + ONE_HOUR_MINUTES));
      }
    }

    const date = e.record.get('date');
    const instructorId = e.record.get('instructor');
    const newLesson = {
      date,
      start_time: e.record.get('start_time'),
      end_time: e.record.get('end_time'),
      instructor: instructorId,
      vehicle: e.record.get('vehicle'),
      learner: e.record.get('learner'),
      status,
    };

    const rawExisting = e.app.findRecordsByFilter(
      'lessons',
      'date = {:date} && (status = "booked" || status = "completed")',
      '',
      1000,
      0,
      { date },
    );
    const existing = rawExisting.map((l) => ({
      id: l.id,
      date: l.get('date'),
      start_time: l.get('start_time'),
      end_time: l.get('end_time'),
      instructor: l.get('instructor'),
      vehicle: l.get('vehicle'),
      learner: l.get('learner'),
      status: l.get('status'),
    }));

    // Acquire write lock right before checking overlap so concurrent direct API calls serialize.
    if (instructorId && date) {
      e.app.runInTransaction((txApp) => {
        acquireSlotLocks(txApp, [`inst:${instructorId}:${date}`]);
        const txRaw = txApp.findRecordsByFilter(
          'lessons',
          'date = {:date} && (status = "booked" || status = "completed")',
          '',
          1000,
          0,
          { date },
        );
        const txExisting = txRaw.map((l) => ({
          id: l.id,
          date: l.get('date'),
          start_time: l.get('start_time'),
          end_time: l.get('end_time'),
          instructor: l.get('instructor'),
          vehicle: l.get('vehicle'),
          learner: l.get('learner'),
          status: l.get('status'),
        }));
        const hit = classifyOverlap(newLesson, txExisting);
        if (hit) {
          const msg =
            hit.type === 'instructor'
              ? INSTRUCTOR_OVERLAP_MESSAGE
              : hit.type === 'learner'
                ? 'You already have a lesson overlapping this time.'
                : 'This vehicle is already booked during the selected time. Please choose another time.';
          throw new BadRequestError(msg, { slot: new ValidationError('slot_taken', msg) });
        }
      });
    } else {
      const hit = classifyOverlap(newLesson, existing);
      if (hit) {
        const msg =
          hit.type === 'instructor'
            ? INSTRUCTOR_OVERLAP_MESSAGE
            : hit.type === 'learner'
              ? 'You already have a lesson overlapping this time.'
              : 'This vehicle is already booked during the selected time. Please choose another time.';
        throw new BadRequestError(msg, { slot: new ValidationError('slot_taken', msg) });
      }
    }
  }

  e.next();
}, 'lessons');

onRecordUpdateRequest((e) => {
  const { ONE_HOUR_MINUTES, toMinutes, toHHMM, classifyOverlap } = require(`${__hooks}/lib/schedule.js`);
  const { INSTRUCTOR_OVERLAP_MESSAGE } = require(`${__hooks}/lib/validation.js`);
  const { acquireSlotLocks } = require(`${__hooks}/lib/slotLock.js`);

  const status = e.record.get('status') || '';
  if (status === 'booked' || status === 'completed') {
    const startMins = toMinutes(e.record.get('start_time'));
    const endMins = toMinutes(e.record.get('end_time'));
    const orig = e.record.original();
    const timingChanged =
      e.record.get('date') !== orig.get('date') ||
      e.record.get('start_time') !== orig.get('start_time') ||
      e.record.get('instructor') !== orig.get('instructor') ||
      e.record.get('vehicle') !== orig.get('vehicle') ||
      e.record.get('status') !== orig.get('status');

    if (timingChanged) {
      if (!Number.isNaN(startMins) && (Number.isNaN(endMins) || endMins - startMins !== ONE_HOUR_MINUTES)) {
        e.record.set('end_time', toHHMM(startMins + ONE_HOUR_MINUTES));
      }
      const date = e.record.get('date');
      const instructorId = e.record.get('instructor');
      const updatedLesson = {
        id: e.record.id,
        date,
        start_time: e.record.get('start_time'),
        end_time: e.record.get('end_time'),
        instructor: instructorId,
        vehicle: e.record.get('vehicle'),
        learner: e.record.get('learner'),
        status,
      };
      e.app.runInTransaction((txApp) => {
        if (instructorId && date) {
          acquireSlotLocks(txApp, [`inst:${instructorId}:${date}`]);
        }
        const rawExisting = txApp.findRecordsByFilter(
          'lessons',
          'date = {:date} && (status = "booked" || status = "completed")',
          '',
          1000,
          0,
          { date },
        );
        const existing = rawExisting.map((l) => ({
          id: l.id,
          date: l.get('date'),
          start_time: l.get('start_time'),
          end_time: l.get('end_time'),
          instructor: l.get('instructor'),
          vehicle: l.get('vehicle'),
          learner: l.get('learner'),
          status: l.get('status'),
        }));
        const hit = classifyOverlap(updatedLesson, existing);
        if (hit) {
          const msg =
            hit.type === 'instructor'
              ? INSTRUCTOR_OVERLAP_MESSAGE
              : hit.type === 'learner'
                ? 'You already have a lesson overlapping this time.'
                : 'This vehicle is already booked during the selected time. Please choose another time.';
          throw new BadRequestError(msg, { slot: new ValidationError('slot_taken', msg) });
        }
      });
    }
  }

  e.next();
}, 'lessons');
