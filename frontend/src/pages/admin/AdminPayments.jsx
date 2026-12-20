import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import {
  fetchAdminPayments,
  fetchLearnerPaymentOptions,
  recordCashPayment,
  confirmCashPayment,
} from '../../services/paymentService';
import { money, dateTime, inputClass, badgeClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const STATUS_BADGE = {
  paid: { label: 'Paid', tone: 'success' },
  pending: { label: 'Pending confirmation', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

export default function AdminPayments() {
  const { data, loading, error, reload } = useLoad(async () => {
    const [payments, learners] = await Promise.all([
      fetchAdminPayments(),
      fetchLearnerPaymentOptions(),
    ]);
    return { payments, learners };
  });

  const [statusFilter, setStatusFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [notice, setNotice] = useState(null);

  // Record cash modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordForm, setRecordForm] = useState({
    learnerId: '',
    enrollmentId: '',
    amount: '',
    paidAt: new Date().toISOString().slice(0, 10),
    reference: '',
    type: 'course',
  });
  const [recordError, setRecordError] = useState('');
  const [recordBusy, setRecordBusy] = useState(false);

  // Confirm pending cash modal
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmForm, setConfirmForm] = useState({
    reference: '',
    paidAt: new Date().toISOString().slice(0, 10),
  });
  const [confirmError, setConfirmError] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);

  const payments = data?.payments || [];
  const learners = data?.learners || [];

  const filtered = payments.filter((p) => {
    if (statusFilter && (p.status || 'paid') !== statusFilter) return false;
    if (methodFilter && p.method !== methodFilter) return false;
    return true;
  });

  const pendingCashCount = payments.filter((p) => p.method === 'cash' && p.status === 'pending').length;

  function openRecordModal() {
    setRecordError('');
    setRecordForm({
      learnerId: '',
      enrollmentId: '',
      amount: '',
      paidAt: new Date().toISOString().slice(0, 10),
      reference: '',
      type: 'course',
    });
    setRecordOpen(true);
  }

  function handleSelectLearner(learnerId) {
    const found = learners.find((l) => l.id === learnerId);
    setRecordForm((prev) => ({
      ...prev,
      learnerId,
      enrollmentId: found?.enrollment?.id || '',
      amount: found?.enrollment?.balance_due ? String(found.enrollment.balance_due) : prev.amount,
    }));
  }

  async function submitRecord(e) {
    e.preventDefault();
    setRecordBusy(true);
    setRecordError('');
    setNotice(null);
    try {
      const res = await recordCashPayment({
        learnerId: recordForm.learnerId,
        enrollmentId: recordForm.enrollmentId,
        amount: Number(recordForm.amount),
        paidAt: recordForm.paidAt,
        reference: recordForm.reference,
        type: recordForm.type,
      });
      setNotice({
        type: 'success',
        text: `Cash payment of ${money(res.amount)} recorded and confirmed (Ref: ${res.reference}, Invoice: ${res.invoice_no}).`,
      });
      setRecordOpen(false);
      reload();
    } catch (err) {
      setRecordError(friendlyError(err));
    } finally {
      setRecordBusy(false);
    }
  }

  function openConfirm(payment) {
    setConfirmError('');
    setConfirmTarget(payment);
    setConfirmForm({
      reference: payment.reference || `CASH-${payment.invoice_no || ''}`,
      paidAt: new Date().toISOString().slice(0, 10),
    });
  }

  async function submitConfirm(e) {
    e.preventDefault();
    if (!confirmTarget) return;
    setConfirmBusy(true);
    setConfirmError('');
    setNotice(null);
    try {
      const res = await confirmCashPayment({
        paymentId: confirmTarget.id,
        reference: confirmForm.reference,
        paidAt: confirmForm.paidAt,
      });
      setNotice({
        type: 'success',
        text: `Confirmed cash payment ${res.invoice_no} (Ref: ${res.reference || '—'}).`,
      });
      setConfirmTarget(null);
      reload();
    } catch (err) {
      setConfirmError(friendlyError(err));
    } finally {
      setConfirmBusy(false);
    }
  }

  const selectedLearner = learners.find((l) => l.id === recordForm.learnerId);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Payments</h1>
          <p className="text-sm text-muted">
            Record received cash payments, confirm pending cash receipts, and review payment history
          </p>
        </div>
        <button
          type="button"
          onClick={openRecordModal}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
        >
          Record cash payment
        </button>
      </div>

      {pendingCashCount > 0 && (
        <div className="rounded-xl border border-warning bg-warning/10 p-3 text-sm font-medium text-warning">
          {pendingCashCount} cash payment{pendingCashCount === 1 ? '' : 's'} awaiting confirmation.
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-lg p-3 text-sm font-medium ${
            notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-3 text-lg leading-none">×</button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Filter payments by status"
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="pending">Pending confirmation</option>
          <option value="paid">Paid</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          aria-label="Filter payments by method"
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
        >
          <option value="">All methods</option>
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
          <option value="card">Card</option>
        </select>
      </div>

      <PageState loading={loading} error={error} onRetry={reload}>
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No payment records match the selected filters.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((p) => {
              const info = STATUS_BADGE[p.status || 'paid'] || STATUS_BADGE.paid;
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">
                        {p.learnerName} · {money(p.amount)}
                      </p>
                      <span className="rounded-full bg-background px-2 py-0.5 text-[11px] font-semibold uppercase text-ink">
                        {p.method}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeClass[info.tone]}`}>
                        {info.label}
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      Invoice: {p.invoice_no || '—'} · Type: {p.type}
                      {p.courseName ? ` · ${p.courseName}` : ''}
                      {p.reference ? ` · Ref: ${p.reference}` : ''}
                    </p>
                    <p className="text-xs text-muted">
                      {p.paid_at ? `Paid: ${dateTime(p.paid_at)}` : 'Awaiting cash receipt'}
                      {p.receivedByName ? ` · Received by: ${p.receivedByName}` : ''}
                    </p>
                  </div>

                  {p.method === 'cash' && p.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => openConfirm(p)}
                      className="rounded-lg bg-success px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
                    >
                      Confirm cash received
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </PageState>

      {/* Record cash payment modal */}
      {recordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Record cash payment"
            onSubmit={submitRecord}
            className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg"
          >
            <h2 className="text-lg font-semibold text-ink">Record cash payment</h2>
            <p className="text-xs text-muted">
              Only record payments that have physically been received. Duplicate reference numbers are blocked.
            </p>

            <Field label="Learner">
              <select
                required
                className={inputClass}
                value={recordForm.learnerId}
                onChange={(e) => handleSelectLearner(e.target.value)}
              >
                <option value="">Select learner</option>
                {learners.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.email})
                  </option>
                ))}
              </select>
            </Field>

            {selectedLearner?.enrollment && (
              <div className="rounded-lg bg-background p-2.5 text-xs text-ink">
                Active enrolment: <span className="font-semibold">{selectedLearner.enrollment.courseName}</span> · Balance due:{' '}
                <span className="font-semibold text-warning">{money(selectedLearner.enrollment.balance_due)}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount (₹)">
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  className={inputClass}
                  value={recordForm.amount}
                  onChange={(e) => setRecordForm({ ...recordForm, amount: e.target.value })}
                />
              </Field>
              <Field label="Payment date">
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={recordForm.paidAt}
                  onChange={(e) => setRecordForm({ ...recordForm, paidAt: e.target.value })}
                />
              </Field>
            </div>

            <Field label="Payment type">
              <select
                className={inputClass}
                value={recordForm.type}
                onChange={(e) => setRecordForm({ ...recordForm, type: e.target.value })}
              >
                <option value="course">Course fee</option>
                <option value="refresher">Refresher / practice lesson</option>
                <option value="extra">Extra lesson</option>
                <option value="licence_service">Licence service</option>
              </select>
            </Field>

            <Field label="Payment reference / receipt no.">
              <input
                required
                className={inputClass}
                placeholder="e.g. RCPT-2026-001"
                value={recordForm.reference}
                onChange={(e) => setRecordForm({ ...recordForm, reference: e.target.value })}
              />
            </Field>

            {recordError && <p className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{recordError}</p>}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={recordBusy}
                onClick={() => setRecordOpen(false)}
                className="flex-1 rounded-lg border border-border py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={recordBusy}
                className="flex-1 rounded-lg bg-primary py-2 font-medium text-white disabled:opacity-50"
              >
                {recordBusy ? 'Recording...' : 'Confirm & record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm pending cash payment modal */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Confirm cash received"
            onSubmit={submitConfirm}
            className="w-full max-w-sm space-y-3 rounded-xl bg-surface p-5 shadow-lg"
          >
            <h2 className="text-lg font-semibold text-ink">Confirm cash received</h2>
            <p className="text-sm text-muted">
              {confirmTarget.learnerName} · {money(confirmTarget.amount)} · Invoice {confirmTarget.invoice_no}
            </p>
            <Field label="Receipt / reference number">
              <input
                required
                className={inputClass}
                value={confirmForm.reference}
                onChange={(e) => setConfirmForm({ ...confirmForm, reference: e.target.value })}
              />
            </Field>
            <Field label="Date received">
              <input
                type="date"
                required
                className={inputClass}
                value={confirmForm.paidAt}
                onChange={(e) => setConfirmForm({ ...confirmForm, paidAt: e.target.value })}
              />
            </Field>
            {confirmError && <p className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{confirmError}</p>}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmTarget(null)}
                className="flex-1 rounded-lg border border-border py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={confirmBusy}
                className="flex-1 rounded-lg bg-success py-2 font-medium text-white disabled:opacity-50"
              >
                {confirmBusy ? 'Confirming...' : 'Mark as paid'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
