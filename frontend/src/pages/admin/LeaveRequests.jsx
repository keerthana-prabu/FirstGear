import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchAllLeaveRequests } from '../../services/adminService';
import { decideLeave } from '../../services/scheduleService';
import { badgeClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const statusTone = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
};

function shortDate(value) {
  return String(value || '').slice(0, 10) || '-';
}

export default function LeaveRequests() {
  const { data: requests, loading, error, reload } = useLoad(fetchAllLeaveRequests);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState(null);

  async function handleDecision(req, decision) {
    setBusyId(req.id);
    setNotice(null);
    try {
      const res = await decideLeave({ leaveId: req.id, decision });
      const count = Number(res?.affectedLessons) || 0;
      const msg = decision === 'approved'
        ? `Approved ${req.instructorName}'s request. ${count} lesson${count === 1 ? '' : 's'} flagged for reschedule.`
        : `Rejected ${req.instructorName}'s request.`;
      setNotice({ type: 'success', text: msg });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-ink">Leave requests</h1>

      {notice && (
        <p className={`rounded-lg p-3 text-sm ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>
          {notice.text}
        </p>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {requests?.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No leave requests yet.
          </p>
        ) : (
          <div className="space-y-3">
            {requests?.map((req) => (
              <div key={req.id} className="space-y-2 rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-ink">{req.instructorName}</h2>
                    <p className="text-sm text-muted">
                      {shortDate(req.from_date)} to {shortDate(req.to_date || req.from_date)} · <span className="capitalize">{req.type || 'leave'}</span>
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass[statusTone[req.status] || 'neutral']}`}>
                    {req.status}
                  </span>
                </div>

                {req.reason && <p className="text-sm text-ink">{req.reason}</p>}

                {req.status === 'pending' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleDecision(req, 'approved')}
                      className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleDecision(req, 'rejected')}
                      className="rounded-lg border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger/10 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </PageState>
    </div>
  );
}
