// Lesson read, availability, booking, cancellation, rescheduling, and waitlist service.
// All state-changing lesson rules are enforced server-side via /api/fg/* routes.

import { format } from 'date-fns';
import { Lesson, Waitlist, bormApi } from '../borm/index.js';
import { showTime } from '../lib/timeFormat.js';
import { startsAtFromLesson, countUsedLessons, totalAllowedLessons } from '../lib/lessonHelpers.js';
import { requireUserId } from './authService.js';
import { fetchMyEnrollment } from './enrollmentService.js';

async function loadSafeMyLessons() {
  const res = await bormApi.get('/api/fg/my-lessons');
  return res?.items || [];
}

// The next booked lesson from today on, or null.
export async function fetchNextLesson() {
  const today = format(new Date(), 'yyyy-MM-dd');
  const items = await loadSafeMyLessons();
  const upcoming = items
    .filter((l) => l.status === 'booked' && String(l.date || '') >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.start_time).localeCompare(String(b.start_time)));
  const lesson = upcoming[0];
  if (!lesson) return null;

  return {
    date: lesson.date,
    startTime: showTime(lesson.start_time),
    endTime: showTime(lesson.end_time),
    lessonType: lesson.lesson_type || 'regular',
    instructor: lesson.instructorName || 'Your instructor',
    vehicle: lesson.vehicle || '',
    pickup: lesson.pickup ? lesson.pickup_address : '',
  };
}

export async function fetchBookingInstructors({ vehicleType = '', gender = 'any' } = {}) {
  const query = {};
  if (vehicleType) query.vehicle_type = vehicleType;
  if (gender && gender !== 'any') query.gender = gender;
  const res = await bormApi.get('/api/fg/instructors', query);
  return res?.items || [];
}

export function fetchAvailability({
  enrollmentId = '',
  lessonType = '',
  vehicleType = '',
  shift = 'all',
  excludeLessonId = '',
  date,
  gender = 'any',
  instructorId = '',
}) {
  const query = {
    date,
    gender,
  };
  if (enrollmentId) query.enrollment = enrollmentId;
  if (lessonType) query.lesson_type = lessonType;
  if (vehicleType) query.vehicle_type = vehicleType;
  if (shift && shift !== 'all') query.shift = shift;
  if (instructorId) query.instructor = instructorId;
  if (excludeLessonId) query.exclude_lesson = excludeLessonId;
  return bormApi.get('/api/fg/availability', query);
}

// Server validates ownership, active enrollment (or licence-holder refresher/practice),
// remaining lessons, 60-minute rule, shift/leave/overlap (instructor, vehicle, learner), and pickup.
// Any BormConflictError (slot_taken) surfaces unchanged.
export function bookLesson({
  enrollmentId = '',
  lessonType = 'regular',
  vehicleType = '',
  hasLicence = false,
  licenceNumber = '',
  licenceType = '',
  licenceExpiry = '',
  paymentMethod = '',
  date,
  startTime,
  instructorId,
  vehicleId,
  pickup = false,
  pickupAddress = '',
}) {
  const body = {
    date,
    start_time: startTime,
    lesson_type: lessonType,
    instructor: instructorId || '',
    vehicle: vehicleId || '',
    pickup: Boolean(pickup),
    pickup_address: String(pickupAddress || '').trim(),
  };
  if (enrollmentId) body.enrollment = enrollmentId;
  if (vehicleType) body.vehicle_type = vehicleType;
  if (hasLicence) body.has_licence = true;
  if (licenceNumber) body.licence_number = String(licenceNumber).trim();
  if (licenceType) body.licence_type = String(licenceType).trim();
  if (licenceExpiry) body.licence_expiry = licenceExpiry;
  if (paymentMethod) body.payment_method = paymentMethod;
  return bormApi.post('/api/fg/book-lesson', body);
}

export function cancelLesson(lessonId) {
  return bormApi.post('/api/fg/cancel-lesson', { lesson: lessonId });
}

export function rescheduleLesson({ lessonId, date, startTime, instructorId, vehicleId }) {
  return bormApi.post('/api/fg/reschedule-lesson', {
    lesson: lessonId,
    date,
    start_time: startTime,
    instructor: instructorId || '',
    vehicle: vehicleId || '',
  });
}

export async function fetchNeedsReschedule(lessonId = '') {
  const items = await loadSafeMyLessons();
  let lesson = null;
  if (lessonId) {
    lesson = items.find((l) => l.id === lessonId && (l.status === 'booked' || l.status === 'needs_reschedule')) || null;
  } else {
    const flagged = items
      .filter((l) => l.status === 'needs_reschedule')
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.start_time).localeCompare(String(b.start_time)));
    lesson = flagged[0] || null;
  }
  if (!lesson) return null;

  return {
    id: lesson.id,
    enrollmentId: lesson.enrollment || '',
    lessonType: lesson.lesson_type || 'regular',
    status: lesson.status,
    courseName: lesson.courseName || (lesson.lesson_type === 'refresher' ? 'Refresher lesson' : lesson.lesson_type === 'practice' ? 'Practice lesson' : 'Course'),
    vehicleType: lesson.vehicleType || (lesson.vehicle?.toLowerCase().includes('activa') || lesson.vehicle?.toLowerCase().includes('jupiter') ? 'scooter' : 'car'),
    lessonMinutes: 60,
    date: lesson.date,
    startTime: showTime(lesson.start_time),
    endTime: showTime(lesson.end_time),
    lessonNo: lesson.lesson_no,
    instructorId: lesson.instructor,
    instructorName: lesson.instructorName || 'Your instructor',
    vehicle: lesson.vehicle || '',
  };
}

export async function fetchMyLessons() {
  const rows = await loadSafeMyLessons();
  return rows.map((lesson) => ({
    id: lesson.id,
    date: lesson.date,
    startTime: showTime(lesson.start_time),
    endTime: showTime(lesson.end_time),
    startsAt: startsAtFromLesson(lesson.date, lesson.start_time),
    status: lesson.status,
    lessonNo: lesson.lesson_no,
    lessonType: lesson.lesson_type || 'regular',
    instructorName: lesson.instructorName || 'Your instructor',
    vehicle: lesson.vehicle || '',
    pickup: lesson.pickup ? lesson.pickup_address : '',
    completionNote: lesson.completion_note || '',
    completedAt: lesson.completed_at || '',
    rescheduledFrom: lesson.rescheduled_from || '',
  }));
}

export async function fetchMyPendingReassignments() {
  const res = await bormApi.get('/api/fg/reassignment/my-pending');
  return res?.items || [];
}

export function respondToReassignment({ requestId, decision }) {
  return bormApi.post('/api/fg/reassignment/respond', {
    request: requestId,
    decision,
  });
}

export async function fetchMyLessonSummary() {
  const enrollment = await fetchMyEnrollment();
  if (!enrollment) return null;

  const lessons = await Lesson.findAll({
    where: { enrollment: enrollment.id },
  });
  const total = totalAllowedLessons(enrollment);
  const used = countUsedLessons(lessons);
  return {
    courseName: enrollment.course?.name || 'Course',
    total,
    used,
    remaining: Math.max(0, total - used),
  };
}

export async function fetchMyWaitlist() {
  const rows = await Waitlist.findAll({
    where: [
      { field: 'learner', op: '=', value: requireUserId() },
      { field: 'status', op: '=', value: 'waiting' },
    ],
    sort: ['date', 'start_time'],
  });
  return rows.map((w) => w.toJSON());
}

export async function joinWaitlist({ date, startTime, vehicleType }) {
  const userId = requireUserId();
  const existing = await Waitlist.findFirst({
    where: [
      { field: 'learner', op: '=', value: userId },
      { field: 'date', op: '=', value: date },
      { field: 'start_time', op: '=', value: startTime },
      { field: 'vehicle_type', op: '=', value: vehicleType },
      { field: 'status', op: '=', value: 'waiting' },
    ],
  });
  if (existing) {
    throw new Error('You are already on the waitlist for this slot.');
  }
  const created = await Waitlist.create({
    learner: userId,
    date,
    start_time: startTime,
    vehicle_type: vehicleType,
    status: 'waiting',
  });
  return created.toJSON();
}
