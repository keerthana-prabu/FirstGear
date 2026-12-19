// Fake data so you can build pages before PocketBase is connected (owner: Member B).
// Dates are worked out from today, so the demo always looks right.
// Shapes copy the PocketBase collections in the blueprint.
// When you connect the real backend, delete this file and fetch instead.

import { subDays, addDays } from 'date-fns';
import { splitGst } from './paymentHelpers';

const today = new Date();

export const mockLearner = {
  id: 'learner1',
  name: 'Aarav Nair',
  phone: '9876500000',
  verification_status: 'verified', // pending | verified | rejected
  stage: 'learning',
};

// Car + Licence, half paid (₹5,250 of ₹10,500), 12 of 20 lessons done
export const mockEnrollment = {
  id: 'enr1',
  course: { name: 'Car + Licence', price: 10500, lessons_count: 20, lesson_minutes: 45 },
  status: 'active',
  lessons_total: 20,
  lessons_used: 12,
  extra_lessons: 0,
  amount_total: 10500,
  amount_paid: 5250,
};

export const mockPayments = [
  {
    id: 'pay1',
    amount: 5250,
    method: 'upi', // upi | card | cash
    type: 'course',
    gst_amount: splitGst(5250).gst,
    govt_fee: 0,
    invoice_no: 'FG-2026-0001',
    paid_at: subDays(today, 40).toISOString(),
  },
];

export const mockNextLesson = {
  date: addDays(today, 1).toISOString(),
  start_time: '07:00',
  instructor: 'Ravi Menon',
  vehicle: 'Car 7 (Swift, dual control)',
  pickup_address: 'Near Kothrud bus stand',
};

// Instructor notes. `skills` is { skill name: rating 1 to 5 }
export const mockProgressNotes = [
  {
    id: 'n1',
    created: subDays(today, 30).toISOString(),
    instructor: 'Ravi Menon',
    skills: { 'Clutch control': 2, Steering: 3, Braking: 3, 'Hill start': 1 },
    remark: 'Stalls on hill starts. Practise clutch bite point.',
    ready_for_test: false,
  },
  {
    id: 'n2',
    created: subDays(today, 14).toISOString(),
    instructor: 'Sunita Rao',
    skills: { 'Clutch control': 3, Steering: 4, Braking: 4, 'Reverse parking': 2, 'Road signs': 5 },
    remark: 'Smooth steering. Reverse parking needs more practice.',
    ready_for_test: false,
  },
  {
    id: 'n3',
    created: subDays(today, 3).toISOString(),
    instructor: 'Ravi Menon',
    skills: { 'Clutch control': 4, Steering: 5, Braking: 4, 'Reverse parking': 3, 'Hill start': 3 },
    remark: 'Good progress. Hill start much better.',
    ready_for_test: false,
  },
];

// Learner's licence issued 10 days ago, so the test is eligible in 20 days (grey / waiting)
export const mockLicence = {
  ll_applied_date: subDays(today, 25).toISOString(),
  ll_issue_date: subDays(today, 10).toISOString(),
  test_date: null,
  test_result: 'pending', // pending | pass | fail
};

export const mockAttempts = [
  { id: 'a1', score: 5, total: 10, taken_at: subDays(today, 6).toISOString() },
  { id: 'a2', score: 7, total: 10, taken_at: subDays(today, 2).toISOString() },
];
