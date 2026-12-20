// Payment history, balance due and Pay balance (owner: Member B).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchMyEnrollment, payBalance } from '../../services/enrollmentService';
import { fetchPayments } from '../../services/paymentService';
import { friendlyError } from '../../borm/errors';
import { money, dateTime, badgeClass } from '../../lib/bFormat';
import { balanceDue } from '../../lib/paymentHelpers';

export default function Payments() {
  const { data, loading, error, reload } = useLoad(async () => {
    const [enrollment, payments] = await Promise.all([fetchMyEnrollment(), fetchPayments()]);
    return { enrollment, payments };
  });
  const [method, setMethod] = useState('upi');
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState('');
  const [payError, setPayError] = useState('');

  // Record the second instalment, then reload so the balance and history update
  async function pay() {
    setPaying(true);
    setPayError('');
    setMessage('');
    try {
      const payment = await payBalance(data.enrollment.id, method);
      if (payment.status === 'pending') {
        setMessage(`Cash payment submitted (${payment.invoice_no}). It will be marked paid once an admin confirms receipt.`);
      } else {
        setMessage(`Balance paid. Invoice ${payment.invoice_no} is ready.`);
      }
      reload();
    } catch (err) {
      setPayError(friendlyError(err));
    } finally {
      setPaying(false);
    }
  }

  const enrollment = data?.enrollment;
  const payments = data?.payments || [];
  const due = enrollment ? balanceDue(enrollment) : 0;

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4">
      <h1 className="text-2xl font-bold text-ink">Payments</h1>

      <PageState loading={loading} error={error} onRetry={reload}>
        {/* Balance card */}
        {enrollment ? (
          <div className="rounded-xl bg-surface p-5 shadow">
            <p className="text-sm text-muted">{enrollment.course?.name}</p>
            <p className="text-sm text-muted">
              Paid {money(enrollment.amount_paid)} of {money(enrollment.amount_total)}
            </p>
            <p className={`text-2xl font-bold ${due > 0 ? 'text-warning' : 'text-success'}`}>
              {due > 0 ? `${money(due)} due` : 'Fully paid'}
            </p>

            {due > 0 && (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-muted">The balance must be cleared before your RTO test can be booked.</p>
                <div className="flex gap-2">
                  {['upi', 'card', 'cash'].map((m) => (
                    <button
                      key={m}
                      onClick={() => setMethod(m)}
                      className={`flex-1 rounded-lg border py-2 text-sm font-medium uppercase ${
                        method === m ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <button
                  onClick={pay}
                  disabled={paying}
                  className="w-full rounded-lg bg-primary py-3 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
                >
                  {paying
                    ? 'Submitting...'
                    : method === 'cash'
                      ? `Submit cash payment ${money(due)} (pending confirmation)`
                      : `Pay balance ${money(due)}`}
                </button>
                {method === 'cash' && (
                  <p className="text-xs text-warning">
                    Cash payments are only marked as Paid after authorized confirmation by an administrator.
                  </p>
                )}
              </div>
            )}
            {payError && <p className="mt-3 text-sm text-danger">{payError}</p>}
            {message && <p className="mt-3 text-sm text-success">{message}</p>}
          </div>
        ) : (
          <div className="rounded-xl bg-surface p-5 shadow">
            <p className="text-muted">You have not enrolled in a course yet.</p>
            <Link to="/learner/courses" className="text-primary">See courses</Link>
          </div>
        )}

        {/* History */}
        <div className="rounded-xl bg-surface p-5 shadow">
          <h2 className="mb-2 font-semibold text-ink">Payment history</h2>
          {payments.length === 0 ? (
            <p className="text-sm text-muted">No payments yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {payments.map((p) => {
                const status = p.status || 'paid';
                const statusLabel = status === 'pending' ? 'Pending confirmation' : status === 'cancelled' ? 'Cancelled' : 'Paid';
                const statusTone = status === 'pending' ? 'warning' : status === 'cancelled' ? 'danger' : 'success';
                return (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-ink">{money(p.amount)} · {String(p.method || '').toUpperCase()}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass[statusTone]}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-xs text-muted">
                        {p.paid_at ? `${dateTime(p.paid_at)} · ` : 'Awaiting receipt · '}
                        {p.invoice_no}
                        {p.reference ? ` · Ref: ${p.reference}` : ''}
                      </p>
                    </div>
                    <Link to={`/learner/invoice/${p.id}`} className="text-primary">
                      Invoice
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PageState>
    </div>
  );
}
