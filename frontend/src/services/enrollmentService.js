// Enrolment and balance-payment service backed by atomic server-side workflows.

import { Enrollment, bormApi } from '../borm/index.js';
import { requireUserId } from './authService.js';
import { normaliseCourse } from './courseService.js';

function normaliseEnrollment(record) {
  if (!record) return null;
  const course = record.getExpanded('course');
  return {
    ...record.toJSON(),
    course: course ? normaliseCourse(course) : null,
  };
}

// The learner's current enrolment (newest one that is not cancelled), or null.
export async function fetchMyEnrollment() {
  const enrollment = await Enrollment.findFirst({
    where: [
      { field: 'learner', op: '=', value: requireUserId() },
      { field: 'status', op: '!=', value: 'cancelled' },
    ],
    sort: '-created',
    expand: ['course'],
  });
  return normaliseEnrollment(enrollment);
}

// Atomic server-side enrolment + first payment via POST /api/fg/enrol.
// Server validates course price, plan, method, and computes GST/status inside a transaction.
export async function createEnrolment({ course, method, now, plan }) {
  const resolvedPlan = plan || (now !== undefined && now < course.price ? 'half' : 'full');
  const body = { course: course.id, method, plan: resolvedPlan };
  if (now !== undefined) body.amount = now;
  return bormApi.post('/api/fg/enrol', body);
}

// Atomic server-side balance payment via POST /api/fg/pay-balance.
// Server re-reads the enrollment inside a transaction and calculates the remaining balance.
export async function payBalance(enrollmentId, method) {
  const res = await bormApi.post('/api/fg/pay-balance', {
    enrollment: enrollmentId,
    method,
  });
  return res.payment;
}
