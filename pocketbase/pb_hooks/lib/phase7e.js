// Pure Phase 7E helpers (CommonJS, no PocketBase globals).
// Tested directly in Node via `npm run test:hooks`.

const { hasLessonStarted } = require('./workflows.js');

function normStr(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

function toSafeInstructorLesson(lessonObj, { learnerName, courseName, vehicleLabel, progressNote }, referenceDate = new Date()) {
  const isTrial = Boolean(lessonObj.is_trial);
  return {
    id: lessonObj.id,
    date: lessonObj.date,
    startTime: lessonObj.start_time,
    endTime: lessonObj.end_time,
    status: lessonObj.status,
    lessonNo: Number(lessonObj.lesson_no) || 0,
    lessonType: lessonObj.lesson_type || (isTrial ? 'trial' : 'regular'),
    isTrial,
    learnerName: normStr(learnerName) || (isTrial ? 'Guest (trial)' : 'Learner'),
    courseName: isTrial ? 'Trial lesson' : (normStr(courseName) || (lessonObj.lesson_type === 'refresher' ? 'Refresher lesson' : lessonObj.lesson_type === 'practice' ? 'Practice lesson' : 'Course')),
    vehicle: normStr(vehicleLabel),
    pickup: Boolean(lessonObj.pickup),
    pickupAddress: lessonObj.pickup ? normStr(lessonObj.pickup_address) : '',
    completionNote: normStr(lessonObj.completion_note),
    completedAt: lessonObj.completed_at || '',
    hasStarted: hasLessonStarted({ date: lessonObj.date, start_time: lessonObj.start_time }, referenceDate),
    progressNote: progressNote
      ? {
          id: progressNote.id,
          skills: progressNote.skills || {},
          remark: normStr(progressNote.remark),
          ready_for_test: Boolean(progressNote.ready_for_test),
          updated: progressNote.updated || progressNote.created || '',
        }
      : null,
  };
}

function computeAdminDashboardStats({
  learnersCount = 0,
  pendingKycCount = 0,
  instructors = [],
  lessons = [],
  enquiries = [],
  pendingLeaveCount = 0,
  payments = [],
  enrollments = [],
  todayDate = '',
}) {
  const totalInstructors = instructors.length;
  const activeInstructors = instructors.filter((i) => Boolean(i.active)).length;

  let upcomingLessons = 0;
  let completedLessons = 0;
  for (const l of lessons) {
    if (l.status === 'booked' && (!todayDate || String(l.date || '') >= todayDate)) {
      upcomingLessons += 1;
    } else if (l.status === 'completed') {
      completedLessons += 1;
    }
  }

  let pendingEnquiries = 0;
  for (const enq of enquiries) {
    if (enq.status === 'new' || enq.status === 'contacted') {
      pendingEnquiries += 1;
    }
  }

  let totalRevenue = 0;
  let pendingCashPayments = 0;
  let paidPayments = 0;
  for (const p of payments) {
    const status = p.status || 'paid';
    if (status === 'paid') {
      totalRevenue += Number(p.amount) || 0;
      paidPayments += 1;
    } else if (status === 'pending' && p.method === 'cash') {
      pendingCashPayments += 1;
    }
  }

  let outstandingBalance = 0;
  for (const e of enrollments) {
    if (e.status === 'active' || e.status === 'pending_payment') {
      outstandingBalance += Math.max(0, (Number(e.amount_total) || 0) - (Number(e.amount_paid) || 0));
    }
  }

  return {
    totalLearners: Number(learnersCount) || 0,
    pendingKyc: Number(pendingKycCount) || 0,
    totalInstructors,
    activeInstructors,
    upcomingLessons,
    completedLessons,
    pendingEnquiries,
    pendingLeaveRequests: Number(pendingLeaveCount) || 0,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalPayments: paidPayments,
    pendingCashPayments,
    outstandingBalance: Math.round(outstandingBalance * 100) / 100,
  };
}

module.exports = {
  toSafeInstructorLesson,
  computeAdminDashboardStats,
};
