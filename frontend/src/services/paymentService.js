// Payment history and invoice lookup service.
// Payments are created server-side only (via /api/fg/enrol and /api/fg/pay-balance).

import { Payment, BormNotFoundError } from '../borm/index.js';
import { requireUserId } from './authService.js';

export async function fetchPayments() {
  const rows = await Payment.findAll({
    where: { learner: requireUserId() },
    sort: '-created',
  });
  return rows.map((row) => row.toJSON());
}

export async function fetchPayment(id) {
  const payment = await Payment.findById(id, { expand: ['enrollment.course'] });
  if (!payment) {
    throw new BormNotFoundError('Payment not found.');
  }
  const course = payment.getExpanded('enrollment.course');
  return {
    ...payment.toJSON(),
    courseName: course?.name || '',
  };
}
