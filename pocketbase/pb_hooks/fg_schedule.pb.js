/// <reference path="../pb_data/types.d.ts" />

// PocketBase v0.23+ JSVM hooks for lesson availability and overlap prevention.
// Each handler runs in an isolated scope, so require() is called inside each handler.

routerAdd('GET', '/api/fg/availability', (e) => {
  const { todayIST, nowInIST, buildSlots } = require(`${__hooks}/lib/schedule.js`);

  const enrollmentId = String(e.request.url.query().get('enrollment') || '').trim();
  const date = String(e.request.url.query().get('date') || '').trim();
  const gender = String(e.request.url.query().get('gender') || 'any').trim();
  const instructorFilter = String(e.request.url.query().get('instructor') || '').trim();

  if (!enrollmentId) {
    throw new BadRequestError('Missing enrollment parameter.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new BadRequestError('Date must be in YYYY-MM-DD format.');
  }
  if (gender !== 'any' && gender !== 'male' && gender !== 'female') {
    throw new BadRequestError('Gender must be any, male, or female.');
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

  let enrollment;
  try {
    enrollment = e.app.findRecordById('enrollments', enrollmentId);
  } catch {
    throw new NotFoundError('Enrollment not found.');
  }

  const callerId = e.auth ? e.auth.id : '';
  const callerRole = e.auth ? e.auth.get('role') : '';
  if (callerRole !== 'admin' && enrollment.get('learner') !== callerId) {
    throw new ForbiddenError('You do not have access to this enrollment.');
  }
  if (enrollment.get('status') !== 'active') {
    throw new BadRequestError('Your enrolment is not active yet.');
  }

  const course = e.app.findRecordById('courses', enrollment.get('course'));
  const vehicleType = course.get('vehicle_type');
  const lessonMinutes = Number(course.get('lesson_minutes'));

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
    slots,
  });
}, $apis.requireAuth());

// Guard against overlapping lesson times (the unique DB index only blocks identical start_time).
onRecordCreateRequest((e) => {
  const { findOverlap } = require(`${__hooks}/lib/schedule.js`);

  const status = e.record.get('status') || 'booked';
  if (status === 'booked') {
    const date = e.record.get('date');
    const newLesson = {
      date,
      start_time: e.record.get('start_time'),
      end_time: e.record.get('end_time'),
      instructor: e.record.get('instructor'),
      vehicle: e.record.get('vehicle'),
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
      status: l.get('status'),
    }));

    if (findOverlap(newLesson, existing)) {
      const msg = 'This slot was just taken. Please choose another.';
      throw new BadRequestError(msg, {
        // Use PocketBase's ValidationError so data.slot.code serializes as "slot_taken"
        // (plain JS objects get double-wrapped as validation_invalid_value).
        slot: new ValidationError('slot_taken', msg),
      });
    }
  }

  e.next();
}, 'lessons');
