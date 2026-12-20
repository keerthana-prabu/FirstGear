// Pure CommonJS scheduling logic shared by PocketBase hooks and Node tests.
// No PocketBase globals or imports so it runs directly under plain Node.

const DAY_START = 360; // 06:00
const DAY_END = 1200; // 20:00
const SLOT_STEP = 30;
const ONE_HOUR_MINUTES = 60;
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+5:30

const SHIFTS = {
  morning: { start: 360, end: 780 }, // 06:00 - 13:00
  evening: { start: 780, end: 1200 }, // 13:00 - 20:00
  both: { start: 360, end: 1200 }, // 06:00 - 20:00
};

function isWithinShift(shiftValue, start, end) {
  const shift = SHIFTS[shiftValue];
  if (!shift) return false;
  return start >= shift.start && end <= shift.end;
}

function matchesShiftFilter(start, end, shiftFilter = 'all') {
  if (!shiftFilter || shiftFilter === 'all') return true;
  const shift = SHIFTS[shiftFilter];
  if (!shift) return true;
  return start >= shift.start && end <= shift.end;
}

const ACTIVE_LESSON_STATUSES = new Set(['booked', 'completed']);

function pad2(n) {
  return String(n).padStart(2, '0');
}

// Compute current date/time in IST explicitly (independent of server timezone).
function nowInIST(referenceDate = new Date()) {
  const ist = new Date(referenceDate.getTime() + IST_OFFSET_MS);
  const date = `${ist.getUTCFullYear()}-${pad2(ist.getUTCMonth() + 1)}-${pad2(ist.getUTCDate())}`;
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return { date, minutes, hhmm: toHHMM(minutes) };
}

function todayIST(referenceDate = new Date()) {
  return nowInIST(referenceDate).date;
}

function toMinutes(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value || '').trim();
  const match = text.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return NaN;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return NaN;
  return hours * 60 + mins;
}

function toHHMM(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${pad2(hours)}:${pad2(mins)}`;
}

// Touching end-to-start (e.g. 09:00-09:45 and 09:45-10:30) is NOT an overlap.
function overlaps(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

function datePart(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function isLeaveCoveringDate(leave, date) {
  if (!leave || leave.status !== 'approved') return false;
  const from = datePart(leave.from_date);
  const to = datePart(leave.to_date) || from;
  if (!from) return false;
  return date >= from && date <= to;
}

function firstName(fullName) {
  const trimmed = String(fullName || '').trim();
  return trimmed ? trimmed.split(/\s+/)[0] : 'Instructor';
}

function compareText(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'en', { sensitivity: 'base' });
}

function sortInstructors(instructors) {
  return [...instructors].sort((a, b) => compareText(a.name, b.name) || compareText(a.id, b.id));
}

function sortVehicles(vehicles) {
  return [...vehicles].sort((a, b) => compareText(a.reg_no, b.reg_no) || compareText(a.id, b.id));
}

function isActiveLesson(lesson) {
  if (!lesson) return false;
  const status = lesson.status || 'booked';
  return ACTIVE_LESSON_STATUSES.has(status);
}

function findFreeCombos({
  date,
  startTime,
  lessonMinutes = ONE_HOUR_MINUTES,
  vehicleType,
  genderPreference = 'any',
  instructorId = '',
  learnerId = '',
  shiftFilter = 'all',
  excludeLessonId = '',
  instructors = [],
  vehicles = [],
  lessons = [],
  leaves = [],
  nowMinutesIfToday = null,
}) {
  const duration = Number(lessonMinutes);
  const start = toMinutes(startTime);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(start)) return [];
  const end = start + duration;
  if (start < DAY_START || end > DAY_END) return [];
  if (!matchesShiftFilter(start, end, shiftFilter)) return [];
  if (nowMinutesIfToday !== null && start <= nowMinutesIfToday) return [];

  const activeLessons = lessons.filter(
    (l) => l.date === date && isActiveLesson(l) && (!excludeLessonId || l.id !== excludeLessonId),
  );

  // Prevent overlapping bookings for the same learner.
  if (learnerId && activeLessons.some((l) => l.learner === learnerId && overlaps(start, end, toMinutes(l.start_time), toMinutes(l.end_time)))) {
    return [];
  }

  const freeInstructors = sortInstructors(instructors).filter((inst) => {
    if (!inst.active) return false;
    if (instructorId && inst.id !== instructorId) return false;
    const types = Array.isArray(inst.vehicle_types) ? inst.vehicle_types : [];
    if (!types.includes(vehicleType)) return false;
    if (genderPreference !== 'any' && inst.gender !== genderPreference) return false;
    if (leaves.some((lv) => lv.instructor === inst.id && isLeaveCoveringDate(lv, date))) return false;

    if (!isWithinShift(inst.shift, start, end)) return false;
    return !activeLessons.some((l) => l.instructor === inst.id && overlaps(start, end, toMinutes(l.start_time), toMinutes(l.end_time)));
  });

  const freeVehicles = sortVehicles(vehicles).filter((v) => {
    if (v.status !== 'available') return false;
    if (v.type !== vehicleType) return false;
    if (vehicleType === 'car' && !v.dual_control) return false;
    return !activeLessons.some((l) => l.vehicle === v.id && overlaps(start, end, toMinutes(l.start_time), toMinutes(l.end_time)));
  });

  const combos = [];
  for (const inst of freeInstructors) {
    for (const v of freeVehicles) {
      combos.push({
        instructorId: inst.id,
        instructorName: firstName(inst.name),
        instructorShift: inst.shift,
        vehicleId: v.id,
      });
    }
  }
  return combos;
}

function buildSlots({
  date,
  lessonMinutes = ONE_HOUR_MINUTES,
  vehicleType,
  genderPreference = 'any',
  instructorId = '',
  learnerId = '',
  shiftFilter = 'all',
  excludeLessonId = '',
  instructors = [],
  vehicles = [],
  lessons = [],
  leaves = [],
  nowMinutesIfToday = null,
}) {
  const duration = Number(lessonMinutes);
  if (!Number.isFinite(duration) || duration <= 0) return [];

  const slots = [];
  for (let start = DAY_START; start + duration <= DAY_END; start += SLOT_STEP) {
    const end = start + duration;

    if (!matchesShiftFilter(start, end, shiftFilter)) {
      continue;
    }

    // Past slots for today (IST) are omitted so learners cannot attempt to book them.
    if (nowMinutesIfToday !== null && start <= nowMinutesIfToday) {
      continue;
    }

    const combos = findFreeCombos({
      date,
      startTime: start,
      lessonMinutes: duration,
      vehicleType,
      genderPreference,
      instructorId,
      learnerId,
      shiftFilter,
      excludeLessonId,
      instructors,
      vehicles,
      lessons,
      leaves,
      nowMinutesIfToday,
    });

    if (combos.length > 0) {
      slots.push({
        start: toHHMM(start),
        end: toHHMM(end),
        shift: start < SHIFTS.morning.end ? 'morning' : 'evening',
        status: 'free',
        instructorId: combos[0].instructorId,
        instructorName: combos[0].instructorName,
        instructorShift: combos[0].instructorShift,
        vehicleId: combos[0].vehicleId,
      });
    } else {
      slots.push({
        start: toHHMM(start),
        end: toHHMM(end),
        shift: start < SHIFTS.morning.end ? 'morning' : 'evening',
        status: 'taken',
        instructorId: null,
        instructorName: null,
        instructorShift: null,
        vehicleId: null,
      });
    }
  }

  return slots;
}

// Returns { type: 'instructor' | 'vehicle' | 'learner', lesson } for the first conflict, else null.
function classifyOverlap(newLesson, existingLessons = []) {
  const newStart = toMinutes(newLesson.start_time);
  const newEnd = toMinutes(newLesson.end_time);
  if (!Number.isFinite(newStart) || !Number.isFinite(newEnd)) return null;

  for (const existing of existingLessons) {
    if (!isActiveLesson(existing)) continue;
    if (existing.date !== newLesson.date) continue;
    if (newLesson.id && existing.id === newLesson.id) continue;

    const exStart = toMinutes(existing.start_time);
    const exEnd = toMinutes(existing.end_time);
    if (!overlaps(newStart, newEnd, exStart, exEnd)) continue;

    if (Boolean(newLesson.instructor) && existing.instructor === newLesson.instructor) {
      return { type: 'instructor', lesson: existing };
    }
    if (Boolean(newLesson.vehicle) && existing.vehicle === newLesson.vehicle) {
      return { type: 'vehicle', lesson: existing };
    }
    if (Boolean(newLesson.learner) && existing.learner === newLesson.learner) {
      return { type: 'learner', lesson: existing };
    }
  }

  return null;
}

// Returns the first conflicting booked/completed lesson for the same instructor, vehicle, or learner, else null.
function findOverlap(newLesson, existingLessons = []) {
  const hit = classifyOverlap(newLesson, existingLessons);
  return hit ? hit.lesson : null;
}

module.exports = {
  DAY_START,
  DAY_END,
  SLOT_STEP,
  ONE_HOUR_MINUTES,
  SHIFTS,
  isWithinShift,
  matchesShiftFilter,
  nowInIST,
  todayIST,
  toMinutes,
  toHHMM,
  overlaps,
  isLeaveCoveringDate,
  firstName,
  findFreeCombos,
  buildSlots,
  classifyOverlap,
  findOverlap,
};
