// Pure lesson scheduling and counting helpers shared by services and pages.

const COUNTED_STATUSES = new Set(['booked', 'completed', 'cancelled_late', 'no_show']);

export function toMinutes(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value || '').trim();
  if (/^\d{1,4}$/.test(text)) return Number(text);
  const match = text.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function toHHMM(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function startsAtFromLesson(date, startTime) {
  const [year, month, day] = String(date || '').slice(0, 10).split('-').map(Number);
  const mins = toMinutes(startTime);
  if (!year || !month || !day || !Number.isFinite(mins)) return new Date(NaN);
  return new Date(year, month - 1, day, Math.floor(mins / 60), mins % 60, 0, 0);
}

export function getNextDays(count = 7, fromDate = new Date()) {
  const days = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() + i);
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    days.push({
      value: `${d.getFullYear()}-${month}-${day}`,
      weekday: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dayNumber: d.getDate(),
      monthName: d.toLocaleDateString('en-IN', { month: 'short' }),
    });
  }
  return days;
}

export function isCountedLesson(lesson) {
  return Boolean(lesson && COUNTED_STATUSES.has(lesson.status));
}

export function countUsedLessons(lessons = []) {
  return lessons.filter(isCountedLesson).length;
}

export function totalAllowedLessons(enrollment) {
  return (Number(enrollment?.lessons_total) || 0) + (Number(enrollment?.extra_lessons) || 0);
}

// Counts booked, completed, cancelled_late, and no_show against the enrollment balance.
// Never counts cancelled_free, cancelled_by_school, or needs_reschedule.
export function remainingLessons(enrollment, lessons = []) {
  if (!enrollment) return 0;
  return Math.max(0, totalAllowedLessons(enrollment) - countUsedLessons(lessons));
}

export function nextLessonNo(lessons = []) {
  return countUsedLessons(lessons) + 1;
}

export function categoriseLesson(lesson) {
  if (!lesson) return 'cancelled';
  if (lesson.status === 'booked') return 'upcoming';
  if (lesson.status === 'completed' || lesson.status === 'no_show') return 'completed';
  return 'cancelled';
}

export function vehicleLabel(vehicle) {
  if (!vehicle) return '';
  return vehicle.reg_no ? `${vehicle.model} (${vehicle.reg_no})` : vehicle.model || '';
}

export function isLeaveCoveringDate(leave, date) {
  if (!leave || leave.status !== 'approved') return false;
  const from = String(leave.from_date || '').slice(0, 10);
  const to = String(leave.to_date || from).slice(0, 10);
  if (!from) return false;
  return date >= from && date <= to;
}
