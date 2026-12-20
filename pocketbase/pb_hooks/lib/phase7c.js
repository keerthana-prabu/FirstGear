// Pure Phase 7C helpers (CommonJS, no PocketBase globals).
// Tested directly in Node via `npm run test:hooks`.

const { DAY_START, DAY_END, SHIFTS, toMinutes, toHHMM, overlaps, isLeaveCoveringDate } = require('./schedule.js');

const REASSIGNABLE_STATUSES = new Set(['booked', 'needs_reschedule']);
const ACTIVE_STATUSES = new Set(['booked', 'completed']);

function normStr(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

function validateReassignRequest({ lesson, body, instructor, vehicle, existingLessons = [], leaves = [], requiredVehicleType = '' }) {
  if (!lesson) return { ok: false, status: 404, message: 'Lesson not found.' };
  if (!REASSIGNABLE_STATUSES.has(lesson.status)) {
    return { ok: false, status: 400, message: 'Only booked or needs-reschedule lessons can be reassigned.' };
  }

  const instructorId = normStr(body && body.instructor);
  const vehicleId = normStr(body && body.vehicle);
  if (!instructorId) return { ok: false, status: 400, message: 'Please select an instructor.' };
  if (!vehicleId) return { ok: false, status: 400, message: 'Please select a vehicle.' };

  const targetDate = normStr(body && body.date) || normStr(lesson.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return { ok: false, status: 400, message: 'Date must be in YYYY-MM-DD format.' };
  }

  const startStr = normStr(body && body.start_time) || normStr(lesson.start_time);
  const startMins = toMinutes(startStr);
  if (!Number.isFinite(startMins)) {
    return { ok: false, status: 400, message: 'start_time must be in HH:MM format.' };
  }

  const origStart = toMinutes(lesson.start_time);
  const origEnd = toMinutes(lesson.end_time);
  const duration = Number.isFinite(origStart) && Number.isFinite(origEnd) && origEnd > origStart
    ? origEnd - origStart
    : (requiredVehicleType === 'scooter' ? 30 : 45);
  const endMins = startMins + duration;

  if (startMins < DAY_START || endMins > DAY_END) {
    return { ok: false, status: 400, message: 'Lesson time must stay within 06:00 to 20:00.' };
  }

  if (!instructor) return { ok: false, status: 404, message: 'Instructor not found.' };
  if (!instructor.active) return { ok: false, status: 400, message: 'Selected instructor is inactive.' };

  if (!vehicle) return { ok: false, status: 404, message: 'Vehicle not found.' };
  if (vehicle.status !== 'available') {
    return { ok: false, status: 400, message: 'Selected vehicle is not available.' };
  }

  const expectedType = requiredVehicleType || vehicle.type;
  if (expectedType && vehicle.type !== expectedType) {
    return { ok: false, status: 400, message: `This lesson requires a ${expectedType} vehicle.` };
  }
  if (vehicle.type === 'car' && !vehicle.dual_control) {
    return { ok: false, status: 400, message: 'Car lessons require a dual-control vehicle.' };
  }

  const instTypes = Array.isArray(instructor.vehicle_types) ? instructor.vehicle_types : [];
  if (vehicle.type && !instTypes.includes(vehicle.type)) {
    return { ok: false, status: 400, message: `Selected instructor does not teach ${vehicle.type} lessons.` };
  }

  const shift = SHIFTS[instructor.shift];
  if (!shift || startMins < shift.start || endMins > shift.end) {
    return { ok: false, status: 400, message: 'Selected time is outside the instructor\'s shift.' };
  }

  if (leaves.some((lv) => lv.instructor === instructor.id && isLeaveCoveringDate(lv, targetDate))) {
    return { ok: false, status: 400, message: 'Selected instructor is on approved leave for that date.' };
  }

  for (const existing of existingLessons) {
    if (existing.id === lesson.id) continue;
    if (existing.date !== targetDate) continue;
    if (!ACTIVE_STATUSES.has(existing.status || 'booked')) continue;

    const exStart = toMinutes(existing.start_time);
    const exEnd = toMinutes(existing.end_time);
    if (!overlaps(startMins, endMins, exStart, exEnd)) continue;

    if (existing.instructor === instructor.id) {
      return { ok: false, status: 409, code: 'slot_taken', message: 'Selected instructor already has an overlapping lesson.' };
    }
    if (existing.vehicle === vehicle.id) {
      return { ok: false, status: 409, code: 'slot_taken', message: 'Selected vehicle already has an overlapping lesson.' };
    }
  }

  return {
    ok: true,
    date: targetDate,
    start_time: toHHMM(startMins),
    end_time: toHHMM(endMins),
    instructorId: instructor.id,
    vehicleId: vehicle.id,
    nextStatus: lesson.status === 'needs_reschedule' ? 'booked' : lesson.status,
  };
}

// Safe plain lesson object for learners (never exposes instructor email/phone/role).
function toSafeLearnerLesson(lessonObj, { instructorName, vehicleLabel, course }) {
  return {
    id: lessonObj.id,
    enrollment: lessonObj.enrollment || '',
    date: lessonObj.date,
    start_time: lessonObj.start_time,
    end_time: lessonObj.end_time,
    status: lessonObj.status,
    lesson_no: Number(lessonObj.lesson_no) || 0,
    instructor: lessonObj.instructor || '',
    instructorName: normStr(instructorName) || 'Your instructor',
    vehicle: vehicleLabel || '',
    pickup: Boolean(lessonObj.pickup),
    pickup_address: lessonObj.pickup ? (lessonObj.pickup_address || '') : '',
    courseName: course ? course.name || '' : '',
    vehicleType: course ? course.vehicle_type || '' : '',
    lessonMinutes: course ? Number(course.lesson_minutes) || 0 : 0,
  };
}

// Safe plain summary for linked parent accounts (no KYC files, DOB, address, or user PII).
function toSafeParentLearnerSummary({ userId, name, profile, enrollment, courseName }) {
  const total = enrollment ? Number(enrollment.amount_total) || 0 : 0;
  const paid = enrollment ? Number(enrollment.amount_paid) || 0 : 0;
  return {
    id: userId,
    name: normStr(name) || 'Learner',
    stage: profile ? profile.stage || '' : '',
    verificationStatus: profile ? profile.verification_status || 'pending' : 'pending',
    enrollment: enrollment
      ? {
          id: enrollment.id,
          courseName: courseName || 'Course',
          status: enrollment.status,
          lessonsTotal: Number(enrollment.lessons_total) || 0,
          lessonsUsed: Number(enrollment.lessons_used) || 0,
          extraLessons: Number(enrollment.extra_lessons) || 0,
          amountTotal: total,
          amountPaid: paid,
          balanceDue: Math.max(0, total - paid),
        }
      : null,
  };
}

module.exports = {
  REASSIGNABLE_STATUSES,
  validateReassignRequest,
  toSafeLearnerLesson,
  toSafeParentLearnerSummary,
};
