// Admin daily schedule, absence, leave decision, and trial booking service.

import { Instructor, Lesson, LeaveRequest, bormApi } from '../borm/index.js';
import { toMinutes, vehicleLabel, isLeaveCoveringDate } from '../lib/lessonHelpers.js';

export async function fetchDaySchedule(date) {
  const [instructors, lessons, leaves, reassignRes] = await Promise.all([
    Instructor.findAll({
      where: { active: true },
      expand: ['user'],
    }),
    Lesson.findAll({
      where: { date },
      sort: ['start_time'],
      expand: ['learner', 'enquiry', 'vehicle'],
    }),
    LeaveRequest.findAll({
      where: { status: 'approved' },
    }),
    bormApi.get('/api/fg/reassignment/by-date', { date }).catch(() => ({ byLesson: {} })),
  ]);
  const reassignByLesson = reassignRes?.byLesson || {};

  return instructors
    .map((inst) => {
      const name = inst.getExpanded('user')?.name || 'Instructor';
      const absent = leaves.some((lv) => lv.instructor === inst.id && isLeaveCoveringDate(lv, date));
      const instLessons = lessons
        .filter((l) => l.instructor === inst.id)
        .map((l) => {
          const learnerName = l.getExpanded('learner')?.name;
          const trialName = l.getExpanded('enquiry')?.name;
          return {
            id: l.id,
            learnerId: l.learner || '',
            learner: learnerName || (l.is_trial ? `${trialName || 'Guest'} (trial)` : 'Learner'),
            isTrial: Boolean(l.is_trial),
            lessonType: l.lesson_type || (l.is_trial ? 'trial' : 'regular'),
            date: l.date,
            startTime: l.start_time,
            endTime: l.end_time,
            start: toMinutes(l.start_time),
            end: toMinutes(l.end_time),
            instructorId: l.instructor,
            vehicleId: l.vehicle,
            vehicle: vehicleLabel(l.getExpanded('vehicle')),
            status: l.status,
            completionNote: l.completion_note || '',
            reassignment: reassignByLesson[l.id] || null,
          };
        });
      return {
        id: inst.id,
        name,
        shift: inst.shift || 'morning',
        vehicleTypes: inst.vehicle_types || [],
        absent,
        lessons: instLessons,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export function markInstructorAbsent({ instructorId, fromDate, toDate, type, reason }) {
  return bormApi.post('/api/fg/mark-absent', {
    instructor: instructorId,
    from_date: fromDate,
    to_date: toDate || fromDate,
    type,
    reason: reason || '',
  });
}

export function decideLeave({ leaveId, decision }) {
  return bormApi.post('/api/fg/leave-decision', {
    leave: leaveId,
    decision,
  });
}

export function bookTrialLesson({ enquiryId, date, startTime, vehicleType, pickup = false, pickupAddress = '' }) {
  return bormApi.post('/api/fg/book-trial', {
    enquiry: enquiryId,
    date,
    start_time: startTime,
    vehicle_type: vehicleType,
    pickup: Boolean(pickup),
    pickup_address: String(pickupAddress || '').trim(),
  });
}

export function reassignLesson({ lessonId, instructorId, vehicleId, date = '', startTime = '' }) {
  const body = {
    lesson: lessonId,
    instructor: instructorId,
    vehicle: vehicleId,
  };
  if (date) body.date = date;
  if (startTime) body.start_time = startTime;
  return bormApi.post('/api/fg/reassign-lesson', body);
}

export function proposeReassignment({ lessonId, instructorId, vehicleId = '', date = '', startTime = '', reason = '' }) {
  const body = {
    lesson: lessonId,
    instructor: instructorId,
  };
  if (vehicleId) body.vehicle = vehicleId;
  if (date) body.date = date;
  if (startTime) body.start_time = startTime;
  if (reason) body.reason = String(reason).trim();
  return bormApi.post('/api/fg/reassignment/propose', body);
}
