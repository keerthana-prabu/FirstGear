// Payment history, invoice lookup, and admin cash payment management service.
// Payments are created/confirmed server-side only (via /api/fg/*).

import { Payment, BormNotFoundError, bormApi } from '../borm/index.js';
import { requireUserId } from './authService.js';

export async function fetchPayments() {
  const rows = await Payment.findAll({
    where: { learner: requireUserId() },
    sort: '-created',
  });
  return rows.map((row) => row.toJSON());
}

export async function fetchPayment(id) {
  const payment = await Payment.findById(id, { expand: ['enrollment.course', 'received_by'] });
  if (!payment) {
    throw new BormNotFoundError('Payment not found.');
  }
  const course = payment.getExpanded('enrollment.course');
  const receiver = payment.getExpanded('received_by');
  return {
    ...payment.toJSON(),
    status: payment.status || 'paid',
    courseName: course?.name || '',
    receivedByName: receiver?.name || '',
  };
}

export async function fetchAdminPayments() {
  const res = await bormApi.get('/api/fg/admin/payments');
  return res?.items || [];
}

export async function fetchLearnerPaymentOptions() {
  const res = await bormApi.get('/api/fg/admin/learners-options');
  return res?.items || [];
}

export function recordCashPayment({ learnerId, enrollmentId = '', amount, paidAt, reference, type = 'course' }) {
  return bormApi.post('/api/fg/admin/record-cash-payment', {
    learner: learnerId,
    enrollment: enrollmentId || '',
    amount: Number(amount),
    paid_at: paidAt || '',
    reference: String(reference || '').trim(),
    type,
  });
}

export function confirmCashPayment({ paymentId, reference = '', paidAt = '' }) {
  return bormApi.post('/api/fg/admin/confirm-cash-payment', {
    payment: paymentId,
    reference: String(reference || '').trim(),
    paid_at: paidAt || '',
  });
}
