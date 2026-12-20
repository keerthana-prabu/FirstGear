import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchMyNotifications, markRead, markAllRead } from '../../services/notificationService';
import { fetchMyPendingReassignments, respondToReassignment } from '../../services/lessonService';
import { REASSIGNMENT_PROMPT_MESSAGE } from '../../lib/constants';
import { showTime } from '../../lib/timeFormat';
import { dateTime } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

export default function Notifications() {
  const { data, loading, error, reload } = useLoad(async () => {
    const [items, pendingReassignments] = await Promise.all([
      fetchMyNotifications(),
      fetchMyPendingReassignments().catch(() => []),
    ]);
    return { items, pendingReassignments };
  });
  const items = data?.items || [];
  const pendingReassignments = data?.pendingReassignments || [];
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [busyId, setBusyId] = useState('');

  async function handleReassign(req, decision) {
    setActionError('');
    setActionMessage('');
    setBusyId(req.id);
    try {
      await respondToReassignment({ requestId: req.id, decision });
      setActionMessage(
        decision === 'accept'
          ? `Accepted reassignment to ${req.proposedInstructorName}.`
          : `Declined reassignment. Original instructor retained.`,
      );
      reload();
    } catch (err) {
      setActionError(friendlyError(err));
    } finally {
      setBusyId('');
    }
  }

  async function handleRead(id) {
    setActionError('');
    try {
      await markRead(id);
      reload();
    } catch (err) {
      setActionError(friendlyError(err));
    }
  }

  async function handleReadAll() {
    setActionError('');
    try {
      await markAllRead();
      reload();
    } catch (err) {
      setActionError(friendlyError(err));
    }
  }

  const hasUnread = (items || []).some((n) => !n.read);

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-ink">Notifications</h1>
        {hasUnread && (
          <button
            type="button"
            onClick={handleReadAll}
            className="rounded-lg border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary hover:text-white"
          >
            Mark all read
          </button>
        )}
      </div>

      {actionError && <p className="text-sm text-danger">{actionError}</p>}
      {actionMessage && <p className="rounded-lg bg-success/10 p-3 text-sm text-success">{actionMessage}</p>}

      {pendingReassignments.length > 0 && (
        <div className="space-y-3">
          {pendingReassignments.map((req) => (
            <div key={req.id} className="space-y-2 rounded-xl border border-warning bg-warning/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-warning">Action required</p>
              <p className="text-sm font-medium text-ink">{req.message || REASSIGNMENT_PROMPT_MESSAGE}</p>
              <p className="text-xs text-muted">
                {req.date} · {showTime(req.startTime)} - {showTime(req.endTime)} · {req.previousInstructorName} → {req.proposedInstructorName}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => handleReassign(req, 'accept')}
                  className="rounded-lg bg-success px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  Accept reassignment
                </button>
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => handleReassign(req, 'decline')}
                  className="rounded-lg border border-danger bg-surface px-3 py-1.5 text-sm font-medium text-danger disabled:opacity-50"
                >
                  Decline reassignment
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {items?.length === 0 ? (
          <div className="rounded-xl bg-surface p-8 text-center text-muted shadow">
            You have no notifications yet.
          </div>
        ) : (
          <ul className="space-y-3">
            {items?.map((n) => (
              <li
                key={n.id}
                className={`rounded-xl border p-4 ${
                  n.read ? 'border-border bg-surface' : 'border-primary/40 bg-primary/5'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">{n.title}</p>
                    <p className="mt-1 text-sm text-ink">{n.body}</p>
                    <p className="mt-1 text-xs text-muted">{dateTime(n.created)}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => handleRead(n.id)}
                      className="whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-primary"
                    >
                      Mark read
                    </button>
                  )}
                </div>
                {n.link && (
                  <Link
                    to={n.link}
                    className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
                  >
                    Open
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </PageState>
    </div>
  );
}
