export const LESSON_TYPES = {
  car: { label: 'Car', minutes: 45 },
  scooter: { label: 'Scooter', minutes: 30 },
  refresher: { label: 'Refresher', minutes: 60 },
}

// Times are stored as "minutes since midnight". 6:00 AM = 360, 8:00 PM = 1200.
const DAY_START = 360
const DAY_END = 1200

// Instructors work either the morning shift or the evening shift.
const SHIFTS = {
  morning: { start: 360, end: 780 }, // 6:00 AM to 1:00 PM
  evening: { start: 780, end: 1200 }, // 1:00 PM to 8:00 PM
}

const INSTRUCTORS = [
  { id: 'i1', name: 'Meena', gender: 'woman', shift: 'morning' },
  { id: 'i2', name: 'Ravi', gender: 'man', shift: 'morning' },
  { id: 'i3', name: 'Suresh', gender: 'man', shift: 'evening' },
  { id: 'i4', name: 'Divya', gender: 'woman', shift: 'evening' },
]

// Turns 435 into "7:15 AM".
export function formatTime(minutes) {
  const hours24 = Math.floor(minutes / 60)
  const mins = minutes % 60
  const suffix = hours24 >= 12 ? 'PM' : 'AM'
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`
}

// Gives the next few days as a list for the date strip.
export function getNextDays(count = 7) {
  const days = []
  for (let i = 0; i < count; i++) {
    const d = new Date()
    d.setDate(d.getDate() + i)
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    days.push({
      value: `${d.getFullYear()}-${month}-${day}`, // like 2026-12-21
      weekday: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dayNumber: d.getDate(),
      monthName: d.toLocaleDateString('en-IN', { month: 'short' }),
    })
  }
  return days
}

// Pretends some instructors are already booked.
// It uses the text of the date and time, so the same slot is always busy or free
// (it does not change every time the page redraws).
function isBusy(instructorId, date, start) {
  const text = `${instructorId}${date}${start}`
  let total = 0
  for (const character of text) {
    total += character.charCodeAt(0)
  }
  return total % 5 < 2 // about 2 out of 5 slots are busy
}

// Returns every possible slot for a day, each marked "free" or "taken".
// A slot is free if at least one matching instructor is free and on shift.
export function getSlots(date, lessonType, genderPreference) {
  const lessonMinutes = LESSON_TYPES[lessonType].minutes
  const slots = []

  for (let start = DAY_START; start + lessonMinutes <= DAY_END; start += 30) {
    const end = start + lessonMinutes

    const freeInstructors = INSTRUCTORS.filter((instructor) => {
      const shift = SHIFTS[instructor.shift]
      const genderOk = genderPreference === 'any' || instructor.gender === genderPreference
      const onShift = start >= shift.start && end <= shift.end
      return genderOk && onShift && !isBusy(instructor.id, date, start)
    })

    slots.push({
      start,
      end,
      label: `${formatTime(start)} - ${formatTime(end)}`,
      status: freeInstructors.length > 0 ? 'free' : 'taken',
      instructorName: freeInstructors.length > 0 ? freeInstructors[0].name : null,
    })
  }

  return slots
}

// ---- Added for the My Lessons page ----

// A lesson cancelled less than this many hours before it starts still counts as used.
// Later this moves into lib/constants.js.
export const LATE_CANCEL_HOURS = 3

const HOUR = 60 * 60 * 1000

// Makes a date that many hours from now (negative numbers = in the past).
function hoursFromNow(hours) {
  return new Date(Date.now() + hours * HOUR)
}

// The learner's course: 11 of 20 lessons already used.
export const COURSE = { name: 'Car Learner', total: 20, used: 11 }

// A few fake lessons. The first one starts in 2 hours, so cancelling it is "late".
export function getMyLessons() {
  return [
    { id: 'l1', startsAt: hoursFromNow(2), minutes: 45, type: 'Car', instructorName: 'Meena', status: 'booked' },
    { id: 'l2', startsAt: hoursFromNow(30), minutes: 45, type: 'Car', instructorName: 'Ravi', status: 'booked' },
    { id: 'l3', startsAt: hoursFromNow(55), minutes: 45, type: 'Car', instructorName: 'Meena', status: 'booked' },
    { id: 'l4', startsAt: hoursFromNow(-26), minutes: 45, type: 'Car', instructorName: 'Meena', status: 'completed' },
    { id: 'l5', startsAt: hoursFromNow(-50), minutes: 45, type: 'Car', instructorName: 'Ravi', status: 'completed' },
    { id: 'l6', startsAt: hoursFromNow(-100), minutes: 45, type: 'Car', instructorName: 'Suresh', status: 'cancelled_free' },
  ]
}

// ---------- Reschedule mock data ----------
export function getNeedsRescheduleLesson() {
  return {
    id: 'l99',
    lessonNo: 6,
    dateLabel: 'Mon, 22 Dec',
    timeLabel: '10:00 AM - 10:45 AM',
    instructor: 'Ramesh Patil',
    reason: 'Your instructor is on sick leave',
    sameInstructorOptions: [
      { id: 's1', dateLabel: 'Tue, 23 Dec', timeLabel: '10:00 AM - 10:45 AM' },
      { id: 's2', dateLabel: 'Wed, 24 Dec', timeLabel: '11:15 AM - 12:00 PM' },
      { id: 's3', dateLabel: 'Fri, 26 Dec', timeLabel: '9:00 AM - 9:45 AM' },
    ],
    otherInstructorOptions: [
      { id: 'o1', instructor: 'Sunita Kulkarni', vehicle: 'Swift (MH12 AB 1234)' },
      { id: 'o2', instructor: 'Anil Deshmukh', vehicle: 'i10 (MH12 CD 5678)' },
    ],
  }
}

// ---------- Admin schedule mock data ----------
// Times are in minutes from midnight: 540 = 9:00 AM, 600 = 10:00 AM
export function getAdminSchedule() {
  return [
    {
      id: 'i1',
      name: 'Ramesh Patil',
      absent: false,
      lessons: [
        { id: 'a1', learner: 'Aditi Joshi', start: 540, end: 585, vehicle: 'Swift (MH12 AB 1234)', status: 'booked' },
        { id: 'a2', learner: 'Rohan Shah', start: 600, end: 645, vehicle: 'Swift (MH12 AB 1234)', status: 'booked' },
        { id: 'a3', learner: 'Neha Kulkarni', start: 660, end: 705, vehicle: 'Swift (MH12 AB 1234)', status: 'completed' },
      ],
    },
    {
      id: 'i2',
      name: 'Sunita Kulkarni',
      absent: false,
      lessons: [
        { id: 'b1', learner: 'Vikram More', start: 540, end: 570, vehicle: 'Activa (MH12 XY 4321)', status: 'booked' },
        { id: 'b2', learner: 'Pooja Deshpande', start: 780, end: 825, vehicle: 'i10 (MH12 CD 5678)', status: 'booked' },
      ],
    },
    {
      id: 'i3',
      name: 'Anil Deshmukh',
      absent: false,
      lessons: [
        { id: 'c1', learner: 'Sneha Pawar', start: 840, end: 885, vehicle: 'i10 (MH12 CD 5678)', status: 'booked' },
      ],
    },
  ]
}

// ---------- Trial lesson mock data ----------
export function getEnquiryForTrial() {
  return {
    id: 'e1',
    name: 'Meera Iyer',
    phone: '98765 43210',
    interest: 'Car Learner',
  }
}