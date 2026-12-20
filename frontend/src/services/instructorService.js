// Instructor portal services built strictly on BORM models and bormApi.

import { Instructor, Lesson, LeaveRequest, bormApi } from '../borm/index.js';
import { getNextDays, startsAtFromLesson, vehicleLabel } from '../lib/lessonHelpers.js';
import { requireUserId } from './authService.js';

export async function fetchMyInstructor() {
  const userId = requireUserId();
  const inst = await Instructor.findFirst({
    where: { user: userId },
    expand: ['user'],
  });
  if (!inst) return null;
  return {
    ...inst.toJSON(),
    name: inst.getExpanded('user')?.name || 'Instructor',
  };
}

export async function fetchUpcomingInstructorLessons(days = 7, fromDate = new Date()) {
  const instructor = await fetchMyInstructor();
  if (!instructor) {
    return { instructor: null, days: [] };
  }

  const dayList = getNextDays(days, fromDate);
  const startDate = dayList[0].value;
  const endDate = dayList[dayList.length - 1].value;
  const nowMs = fromDate.getTime();

  const rows = await Lesson.findAll({
    where: [
      { field: 'instructor', op: '=', value: instructor.id },
      { field: 'date', op: '>=', value: startDate },
      { field: 'date', op: '<=', value: endDate },
      { field: 'status', op: 'in', value: ['booked', 'completed', 'no_show'] },
    ],
    sort: ['date', 'start_time'],
    expand: ['learner', 'enquiry', 'vehicle', 'enrollment.course'],
  });

  const byDate = new Map(dayList.map((d) => [d.value, []]));
  for (const l of rows) {
    const bucket = byDate.get(String(l.date || '').slice(0, 10));
    if (!bucket) continue;
    const learnerName = l.getExpanded('learner')?.name;
    const enquiryName = l.getExpanded('enquiry')?.name;
    const courseName = l.getExpanded('enrollment.course')?.name || '';
    const startsAt = startsAtFromLesson(l.date, l.start_time);

    bucket.push({
      id: l.id,
      date: l.date,
      startTime: l.start_time,
      endTime: l.end_time,
      status: l.status,
      isTrial: Boolean(l.is_trial),
      learnerName: learnerName || (l.is_trial ? `${enquiryName || 'Guest'} (trial)` : 'Learner'),
      courseName: l.is_trial
        ? 'Trial lesson'
        : courseName || (l.lesson_type === 'refresher' ? 'Refresher lesson' : l.lesson_type === 'practice' ? 'Practice lesson' : ''),
      lessonType: l.lesson_type || (l.is_trial ? 'trial' : 'regular'),
      vehicle: vehicleLabel(l.getExpanded('vehicle')),
      pickup: Boolean(l.pickup),
      pickupAddress: l.pickup_address || '',
      completionNote: l.completion_note || '',
      hasStarted: Number.isFinite(startsAt.getTime()) && startsAt.getTime() <= nowMs,
    });
  }

  return {
    instructor,
    days: dayList.map((d) => ({
      ...d,
      lessons: byDate.get(d.value) || [],
    })),
  };
}

export function completeLesson({ lessonId, outcome, note = null, completionNote = '' }) {
  const body = { lesson: lessonId, outcome };
  if (completionNote) {
    body.completion_note = String(completionNote).trim();
  }
  if (note) {
    body.note = {
      skills: note.skills,
      remark: String(note.remark || completionNote || '').trim(),
      ready_for_test: Boolean(note.ready_for_test),
    };
  }
  return bormApi.post('/api/fg/complete-lesson', body);
}

export function fetchAllInstructorLessons() {
  return bormApi.get('/api/fg/instructor/lessons');
}

export function saveInstructorProgressNote({ lessonId, skills, remark = '', ready_for_test = false }) {
  return bormApi.post('/api/fg/instructor/progress-note', {
    lesson: lessonId,
    skills,
    remark: String(remark || '').trim(),
    ready_for_test: Boolean(ready_for_test),
  });
}

export async function fetchMyLeaveRequests() {
  const instructor = await fetchMyInstructor();
  if (!instructor) return [];
  const rows = await LeaveRequest.findAll({
    where: { instructor: instructor.id },
    sort: '-created',
  });
  return rows.map((r) => r.toJSON());
}

export async function submitLeaveRequest({ fromDate, toDate, type, reason }) {
  const instructor = await fetchMyInstructor();
  if (!instructor) {
    throw new Error('Instructor profile not found for your account.');
  }
  const from = String(fromDate || '').trim();
  const to = String(toDate || from).trim();
  if (!from) throw new Error('Please choose a start date.');
  if (to < from) throw new Error('End date cannot be before start date.');

  const created = await LeaveRequest.create({
    instructor: instructor.id,
    from_date: from,
    to_date: to,
    type: type === 'sick' ? 'sick' : 'leave',
    reason: String(reason || '').trim(),
    status: 'pending',
  });
  return created.toJSON();
}
