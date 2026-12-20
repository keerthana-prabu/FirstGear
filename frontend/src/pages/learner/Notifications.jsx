import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchMyNotifications, markRead, markAllRead } from '../../services/notificationService';
import { dateTime } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

export default function Notifications() {
  const { data: items, loading, error, reload } = useLoad(fetchMyNotifications);
  const [actionError, setActionError] = useState('');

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
