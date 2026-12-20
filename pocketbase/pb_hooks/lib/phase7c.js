// Pure Phase 7C helpers (CommonJS, no PocketBase globals).
// Tested directly in Node via `npm run test:hooks`.

const {
  DAY_START,
  DAY_END,
  ONE_HOUR_MINUTES,
  datePart,
  isWithinShift,
  isInstructorSlotAvailable,
  toMinutes,
  toHHMM,
  overlaps,
  isLeaveCoveringDate,
} = require('./schedule.js');
const { INSTRUCTOR_OVERLAP_MESSAGE } = require('./validation.js');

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

  // Every driving lesson must be exactly 1 hour (60 minutes).
  const duration = ONE_HOUR_MINUTES;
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

  if (!isInstructorSlotAvailable({
    instructor,
    date: targetDate,
    start: startMins,
    end: endMins,
    vehicleType: vehicle.type,
    lessons: existingLessons,
    leaves,
    excludeLessonId: lesson.id,
  })) {
    // Emit the specific reason for better UX while using the unified availability check.
    const instTypes = Array.isArray(instructor.vehicle_types) ? instructor.vehicle_types : [];
    if (vehicle.type && !instTypes.includes(vehicle.type)) {
      return { ok: false, status: 400, message: `Selected instructor does not teach ${vehicle.type} lessons.` };
    }
    if (!isWithinShift(instructor.shift, startMins, endMins)) {
      return { ok: false, status: 400, message: 'Selected time is outside the instructor\'s shift.' };
    }
    if (leaves.some((lv) => lv.instructor === instructor.id && isLeaveCoveringDate(lv, targetDate))) {
      return { ok: false, status: 400, message: 'Selected instructor is on approved leave for that date.' };
    }
    return { ok: false, status: 409, code: 'slot_taken', message: INSTRUCTOR_OVERLAP_MESSAGE };
  }

  for (const existing of existingLessons) {
    if (existing.id === lesson.id) continue;
    if (datePart(existing.date) !== targetDate) continue;
    if (!ACTIVE_STATUSES.has(existing.status || 'booked')) continue;

    const exStart = toMinutes(existing.start_time);
    const exEnd = toMinutes(existing.end_time);
    if (!overlaps(startMins, endMins, exStart, exEnd)) continue;

    if (existing.vehicle === vehicle.id) {
      return { ok: false, status: 409, code: 'slot_taken', message: 'Selected vehicle already has an overlapping lesson.' };
    }
    if (lesson.learner && existing.learner === lesson.learner) {
      return { ok: false, status: 409, code: 'slot_taken', message: 'The learner already has an overlapping lesson at this time.' };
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
    lesson_type: lessonObj.lesson_type || 'regular',
    instructor: lessonObj.instructor || '',
    instructorName: normStr(instructorName) || 'Your instructor',
    vehicle: vehicleLabel || '',
    pickup: Boolean(lessonObj.pickup),
    pickup_address: lessonObj.pickup ? (lessonObj.pickup_address || '') : '',
    completion_note: lessonObj.completion_note || '',
    completed_at: lessonObj.completed_at || '',
    rescheduled_from: lessonObj.rescheduled_from || '',
    courseName: course ? course.name || '' : '',
    vehicleType: course ? course.vehicle_type || '' : '',
    lessonMinutes: ONE_HOUR_MINUTES,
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
