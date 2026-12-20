import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import { fetchMyLeaveRequests, submitLeaveRequest } from '../../services/instructorService';
import { badgeClass, inputClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const STATUS_TONE = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
};

function shortDate(value) {
  return String(value || '').slice(0, 10) || '-';
}

export default function InstructorLeave() {
  const { data: requests, loading, error, reload } = useLoad(fetchMyLeaveRequests);
  const [form, setForm] = useState({
    fromDate: '',
    toDate: '',
    type: 'leave',
    reason: '',
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await submitLeaveRequest({
        fromDate: form.fromDate,
        toDate: form.toDate || form.fromDate,
        type: form.type,
        reason: form.reason,
      });
      setNotice({ type: 'success', text: 'Leave request submitted for admin approval.' });
      setForm({ fromDate: '', toDate: '', type: 'leave', reason: '' });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <h1 className="text-2xl font-bold text-ink">Leave requests</h1>

      {notice && (
        <p className={`rounded-lg p-3 text-sm ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>
          {notice.text}
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <h2 className="font-semibold text-ink">Request leave</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="From date">
            <input
              type="date"
              required
              className={inputClass}
              value={form.fromDate}
              onChange={(e) => setForm({ ...form, fromDate: e.target.value })}
            />
          </Field>
          <Field label="To date">
            <input
              type="date"
              className={inputClass}
              value={form.toDate}
              onChange={(e) => setForm({ ...form, toDate: e.target.value })}
            />
          </Field>
          <Field label="Type">
            <select
              className={inputClass}
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
            >
              <option value="leave">Leave</option>
              <option value="sick">Sick</option>
            </select>
          </Field>
        </div>
        <Field label="Reason">
          <input
            className={inputClass}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="Brief reason"
          />
        </Field>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {busy ? 'Submitting...' : 'Submit request'}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-semibold text-ink">My requests</h2>
        <PageState loading={loading} error={error} onRetry={reload}>
          {requests?.length === 0 ? (
            <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
              No leave requests submitted yet.
            </p>
          ) : (
            <div className="space-y-2">
              {requests?.map((req) => (
                <div key={req.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-surface p-4">
                  <div>
                    <p className="text-sm font-medium text-ink">
                      {shortDate(req.from_date)} to {shortDate(req.to_date || req.from_date)} · <span className="capitalize">{req.type || 'leave'}</span>
                    </p>
                    {req.reason && <p className="text-xs text-muted">{req.reason}</p>}
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass[STATUS_TONE[req.status] || 'neutral']}`}>
                    {req.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </PageState>
      </section>
    </div>
  );
}
