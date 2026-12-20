// Pure CommonJS workflow rules shared by PocketBase hooks and Node tests.
// No PocketBase globals or imports so everything runs directly under plain Node.

const { toMinutes, toHHMM } = require('./schedule.js');

const LATE_CANCEL_HOURS = 3;
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+5:30

// Statuses that count against an enrollment's remaining booking allowance.
const COMMITTED_STATUSES = new Set(['booked', 'completed', 'cancelled_late', 'no_show']);
// Statuses that count as consumed on enrollments.lessons_used.
const USED_STATUSES = new Set(['completed', 'cancelled_late', 'no_show']);

// Convert a school-local IST date ("YYYY-MM-DD") and time ("HH:MM") to UTC epoch ms.
function lessonStartIST(date, startTime) {
  const match = String(date || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const mins = toMinutes(startTime);
  if (!match || !Number.isFinite(mins)) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hours = Math.floor(mins / 60);
  const minutes = mins % 60;
  // Build UTC time for the IST wall-clock components, then subtract IST offset.
  const epochMs = Date.UTC(year, month - 1, day, hours, minutes, 0, 0) - IST_OFFSET_MS;
  return { date: match[0], minutes: mins, hhmm: toHHMM(mins), epochMs };
}

function hoursUntil(lesson, referenceDate = new Date()) {
  const start = lessonStartIST(lesson?.date, lesson?.start_time);
  if (!start) return NaN;
  const refMs = referenceDate instanceof Date ? referenceDate.getTime() : Number(referenceDate);
  return (start.epochMs - refMs) / (60 * 60 * 1000);
}

// < 3h -> cancelled_late, >= 3h -> cancelled_free (exactly 3h is free), <= 0 -> not cancellable.
function classifyCancellation(lesson, referenceDate = new Date()) {
  const hrs = hoursUntil(lesson, referenceDate);
  if (!Number.isFinite(hrs)) {
    return { allowed: false, status: null, isLate: false, hours: NaN, reason: 'Invalid lesson date or time.' };
  }
  if (hrs <= 0) {
    return {
      allowed: false,
      status: null,
      isLate: false,
      hours: hrs,
      reason: 'This lesson has already started and cannot be cancelled.',
    };
  }
  if (hrs < LATE_CANCEL_HOURS) {
    return { allowed: true, status: 'cancelled_late', isLate: true, hours: hrs, reason: '' };
  }
  return { allowed: true, status: 'cancelled_free', isLate: false, hours: hrs, reason: '' };
}

function validateSkills(skills) {
  if (!skills || typeof skills !== 'object' || Array.isArray(skills)) {
    return { ok: false, message: 'Skills must be a non-empty object.' };
  }
  const entries = Object.entries(skills);
  if (entries.length === 0) {
    return { ok: false, message: 'Please rate at least one skill.' };
  }
  for (const [key, value] of entries) {
    if (!String(key).trim()) {
      return { ok: false, message: 'Skill names cannot be empty.' };
    }
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
      return { ok: false, message: `Rating for "${key}" must be an integer from 1 to 5.` };
    }
  }
  return { ok: true, message: '' };
}

function countCommittedLessons(lessons = []) {
  return lessons.filter((l) => l && COMMITTED_STATUSES.has(l.status)).length;
}

function countUsedLessons(lessons = []) {
  return lessons.filter((l) => l && USED_STATUSES.has(l.status)).length;
}

function totalAllowedLessons(enrollment) {
  return (Number(enrollment?.lessons_total) || 0) + (Number(enrollment?.extra_lessons) || 0);
}

// How many more lessons the learner is allowed to book right now (excludes cancelled_free,
// cancelled_by_school, and needs_reschedule; includes currently booked lessons).
function remainingLessons(enrollment, lessons = []) {
  if (!enrollment) return 0;
  return Math.max(0, totalAllowedLessons(enrollment) - countCommittedLessons(lessons));
}

function nextLessonNo(lessons = []) {
  return countCommittedLessons(lessons) + 1;
}

// New enrollments.lessons_used count after applying a terminal/cancellation outcome.
function lessonsUsedAfterOutcome(currentUsed, outcome) {
  const base = Number(currentUsed) || 0;
  if (USED_STATUSES.has(outcome)) {
    return base + 1;
  }
  return base;
}

function hasLessonStarted(lesson, referenceDate = new Date()) {
  const hrs = hoursUntil(lesson, referenceDate);
  return Number.isFinite(hrs) && hrs <= 0;
}

module.exports = {
  LATE_CANCEL_HOURS,
  COMMITTED_STATUSES,
  USED_STATUSES,
  lessonStartIST,
  hoursUntil,
  classifyCancellation,
  validateSkills,
  countCommittedLessons,
  countUsedLessons,
  totalAllowedLessons,
  remainingLessons,
  nextLessonNo,
  lessonsUsedAfterOutcome,
  hasLessonStarted,
};
