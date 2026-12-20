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
    instructor: lesson.instructorName || 'Your instructor',
    vehicle: lesson.vehicle || '',
    pickup: lesson.pickup ? lesson.pickup_address : '',
  };
}

export function fetchAvailability({ enrollmentId, date, gender = 'any', instructorId = '' }) {
  const query = {
    enrollment: enrollmentId,
    date,
    gender,
  };
  if (instructorId) query.instructor = instructorId;
  return bormApi.get('/api/fg/availability', query);
}

// Server validates ownership, active enrollment, remaining lessons, shift/leave/overlap, and pickup.
// Any BormConflictError (slot_taken) surfaces unchanged.
export function bookLesson({
  enrollmentId,
  date,
  startTime,
  instructorId,
  vehicleId,
  pickup = false,
  pickupAddress = '',
}) {
  return bormApi.post('/api/fg/book-lesson', {
    enrollment: enrollmentId,
    date,
    start_time: startTime,
    instructor: instructorId || '',
    vehicle: vehicleId || '',
    pickup: Boolean(pickup),
    pickup_address: String(pickupAddress || '').trim(),
  });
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

export async function fetchNeedsReschedule() {
  const items = await loadSafeMyLessons();
  const flagged = items
    .filter((l) => l.status === 'needs_reschedule')
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.start_time).localeCompare(String(b.start_time)));
  const lesson = flagged[0];
  if (!lesson) return null;

  return {
    id: lesson.id,
    enrollmentId: lesson.enrollment,
    courseName: lesson.courseName || 'Course',
    vehicleType: lesson.vehicleType || '',
    lessonMinutes: lesson.lessonMinutes || 0,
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
    instructorName: lesson.instructorName || 'Your instructor',
    vehicle: lesson.vehicle || '',
    pickup: lesson.pickup ? lesson.pickup_address : '',
  }));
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
