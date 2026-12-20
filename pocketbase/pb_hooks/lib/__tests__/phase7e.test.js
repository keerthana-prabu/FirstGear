const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { toSafeInstructorLesson, computeAdminDashboardStats } = require('../phase7e.js');

describe('phase7e toSafeInstructorLesson', () => {
  it('computes hasStarted in IST and excludes user PII', () => {
    // 2026-12-20 04:00 UTC == 2026-12-20 09:30 IST
    const ref = new Date('2026-12-20T04:00:00Z');
    const started = toSafeInstructorLesson(
      {
        id: 'l1',
        date: '2026-12-20',
        start_time: '09:00',
        end_time: '09:45',
        status: 'booked',
        lesson_no: 2,
        pickup: true,
        pickup_address: 'MG Road',
        email: 'secret@example.com',
      },
      {
        learnerName: 'Asha',
        courseName: 'Car Learner',
        vehicleLabel: 'Swift (MH12 AB 1234)',
        progressNote: { id: 'n1', skills: { Braking: 4 }, remark: 'Good', ready_for_test: false },
      },
      ref,
    );
    assert.equal(started.hasStarted, true);
    assert.equal(started.learnerName, 'Asha');
    assert.equal('email' in started, false);
    assert.equal(started.progressNote.id, 'n1');

    const future = toSafeInstructorLesson(
      { id: 'l2', date: '2026-12-20', start_time: '11:00', end_time: '11:45', status: 'booked' },
      { learnerName: 'Rohan' },
      ref,
    );
    assert.equal(future.hasStarted, false);
    assert.equal(future.progressNote, null);
  });
});

describe('phase7e computeAdminDashboardStats', () => {
  it('aggregates counts, revenue, and outstanding balance accurately', () => {
    const stats = computeAdminDashboardStats({
      learnersCount: 12,
      pendingKycCount: 3,
      instructors: [{ active: true }, { active: true }, { active: false }],
      lessons: [
        { status: 'booked', date: '2026-12-21' },
        { status: 'booked', date: '2026-12-18' }, // past date, not upcoming
        { status: 'completed', date: '2026-12-19' },
        { status: 'cancelled_free', date: '2026-12-22' },
      ],
      enquiries: [{ status: 'new' }, { status: 'contacted' }, { status: 'enrolled' }, { status: 'lost' }],
      pendingLeaveCount: 2,
      payments: [{ amount: 3750 }, { amount: 3750.5 }],
      enrollments: [
        { status: 'active', amount_total: 7500, amount_paid: 3750 },
        { status: 'cancelled', amount_total: 7500, amount_paid: 0 },
      ],
      todayDate: '2026-12-20',
    });

    assert.deepEqual(stats, {
      totalLearners: 12,
      pendingKyc: 3,
      totalInstructors: 3,
      activeInstructors: 2,
      upcomingLessons: 1,
      completedLessons: 1,
      pendingEnquiries: 2,
      pendingLeaveRequests: 2,
      totalRevenue: 7500.5,
      totalPayments: 2,
      pendingCashPayments: 0,
      outstandingBalance: 3750,
    });
  });
});
