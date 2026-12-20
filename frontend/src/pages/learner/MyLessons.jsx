import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchMyLessons, fetchMyLessonSummary, cancelLesson } from '../../services/lessonService';
import { categoriseLesson } from '../../lib/lessonHelpers';
import { LATE_CANCEL_HOURS } from '../../lib/constants';
import { friendlyError } from '../../borm/errors';

const STATUS_STYLES = {
  booked: { label: 'Booked', classes: 'bg-primary/10 text-primary' },
  completed: { label: 'Completed', classes: 'bg-success/10 text-success' },
  no_show: { label: 'No show', classes: 'bg-danger/10 text-danger' },
  cancelled_free: { label: 'Cancelled (free)', classes: 'bg-background text-muted' },
  cancelled_late: { label: 'Cancelled (late)', classes: 'bg-danger/10 text-danger' },
  cancelled_by_school: { label: 'Cancelled by school', classes: 'bg-warning/10 text-warning' },
  needs_reschedule: { label: 'Needs reschedule', classes: 'bg-warning/10 text-warning' },
};

const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];

function hoursUntil(startsAt) {
  return (startsAt.getTime() - Date.now()) / (60 * 60 * 1000);
}

export default function MyLessons() {
  const [tab, setTab] = useState('upcoming');
  const { data, loading, error, reload } = useLoad(async () => {
    const [lessons, summary] = await Promise.all([fetchMyLessons(), fetchMyLessonSummary()]);
    return { lessons, summary };
  });

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-ink">My lessons</h1>
        <Link
          to="/learner/book"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
        >
          Book a lesson
        </Link>
      </div>

      <PageState loading={loading} error={error} onRetry={reload}>
        {data && (
          <MyLessonsBody
            lessons={data.lessons}
            summary={data.summary}
            tab={tab}
            setTab={setTab}
            onChanged={reload}
          />
        )}
      </PageState>
    </div>
  );
}

function MyLessonsBody({ lessons, summary, tab, setTab, onChanged }) {
  const [lessonToCancel, setLessonToCancel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const visibleLessons = lessons
    .filter((lesson) => categoriseLesson(lesson) === tab)
    .sort((a, b) => (tab === 'upcoming' ? a.startsAt - b.startsAt : b.startsAt - a.startsAt));

  const pct = summary && summary.total > 0 ? Math.min(100, (summary.used / summary.total) * 100) : 0;

  // Warning preview only — the server always makes the final free/late decision.
  const cancelHoursLeft = lessonToCancel ? hoursUntil(lessonToCancel.startsAt) : 0;
  const cancelIsLate = cancelHoursLeft < LATE_CANCEL_HOURS;

  async function confirmCancel() {
    if (!lessonToCancel) return;
    setBusy(true);
    try {
      const result = await cancelLesson(lessonToCancel.id);
      if (result.status === 'cancelled_late') {
        setNotice({ type: 'warn', text: 'Lesson cancelled late. It still counts as used.' });
      } else {
        setNotice({ type: 'ok', text: 'Lesson cancelled for free. It is back in your course balance.' });
      }
      setLessonToCancel(null);
      onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
      setLessonToCancel(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {summary ? (
        <div className="mt-4 rounded-xl bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-ink">{summary.courseName}</span>
            <span className="text-muted">
              {summary.used} / {summary.total} used ({summary.remaining} left)
            </span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-background">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-xl bg-surface p-4 text-sm text-muted shadow-sm">
          No active course enrolment yet.{' '}
          <Link to="/learner/courses" className="text-primary underline">
            See courses
          </Link>
        </div>
      )}

      {notice && (
        <div
          className={
            'mt-4 flex items-center justify-between rounded-xl p-3 text-sm font-medium ' +
            (notice.type === 'ok'
              ? 'bg-success/10 text-success'
              : notice.type === 'warn'
                ? 'bg-warning/10 text-warning'
                : 'bg-danger/10 text-danger')
          }
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-4 text-lg leading-none">
            ×
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="mt-6 flex gap-2">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={
              'rounded-full border px-4 py-1.5 text-sm font-medium transition ' +
              (tab === item.key
                ? 'border-primary bg-primary text-white'
                : 'border-border bg-surface text-ink hover:bg-background')
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Lesson cards */}
      <div className="mt-4 space-y-3">
        {visibleLessons.length === 0 && (
          <div className="rounded-xl bg-surface p-8 text-center text-muted">
            No lessons here yet.
          </div>
        )}

        {visibleLessons.map((lesson) => {
          const status = STATUS_STYLES[lesson.status] || {
            label: lesson.status,
            classes: 'bg-background text-muted',
          };
          const started = hoursUntil(lesson.startsAt) <= 0;

          return (
            <div key={lesson.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-ink">
                    {lesson.date} · {lesson.startTime}
                    {lesson.endTime ? ` - ${lesson.endTime}` : ''}
                  </div>
                  <div className="mt-1 text-sm text-muted">
                    {lesson.lessonNo ? `Lesson ${lesson.lessonNo} · ` : ''}with {lesson.instructorName}
                    {lesson.vehicle ? ` · ${lesson.vehicle}` : ''}
                  </div>
                  {lesson.pickup && <div className="mt-1 text-xs text-muted">Pick-up: {lesson.pickup}</div>}
                </div>
                <span className={'whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ' + status.classes}>
                  {status.label}
                </span>
              </div>

              {lesson.status === 'booked' && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={started}
                    onClick={() => setLessonToCancel(lesson)}
                    className="rounded-lg border border-danger px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:border-border disabled:text-muted disabled:opacity-60"
                  >
                    {started ? 'Already started' : 'Cancel'}
                  </button>
                </div>
              )}

              {lesson.status === 'needs_reschedule' && (
                <div className="mt-3">
                  <Link
                    to="/learner/reschedule"
                    className="inline-block rounded-lg bg-warning px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
                  >
                    Reschedule now
                  </Link>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Confirm cancel popup */}
      {lessonToCancel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-xl bg-surface p-6 shadow-lg">
            <h2 className="text-lg font-bold text-ink">Cancel this lesson?</h2>
            <p className="mt-2 text-sm text-muted">
              {lessonToCancel.date} · {lessonToCancel.startTime}
            </p>
            <p
              className={
                'mt-4 rounded-lg p-3 text-sm ' +
                (cancelIsLate ? 'bg-danger/10 text-danger' : 'bg-success/10 text-success')
              }
            >
              {cancelIsLate
                ? `This is within ${LATE_CANCEL_HOURS} hours of the lesson, so it will count as used (late cancellation).`
                : `This is at least ${LATE_CANCEL_HOURS} hours ahead, so cancellation will be free.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setLessonToCancel(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-background"
              >
                Keep lesson
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={confirmCancel}
                className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Cancelling...' : 'Confirm cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
