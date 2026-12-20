import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import {
  fetchMyLessons,
  fetchMyLessonSummary,
  cancelLesson,
  fetchMyPendingReassignments,
  respondToReassignment,
} from '../../services/lessonService';
import { categoriseLesson } from '../../lib/lessonHelpers';
import { LATE_CANCEL_HOURS, REASSIGNMENT_PROMPT_MESSAGE } from '../../lib/constants';
import { showTime } from '../../lib/timeFormat';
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
    const [lessons, summary, reassignments] = await Promise.all([
      fetchMyLessons(),
      fetchMyLessonSummary(),
      fetchMyPendingReassignments().catch(() => []),
    ]);
    return { lessons, summary, reassignments };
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
            reassignments={data.reassignments || []}
            tab={tab}
            setTab={setTab}
            onChanged={reload}
          />
        )}
      </PageState>
    </div>
  );
}

function MyLessonsBody({ lessons, summary, reassignments, tab, setTab, onChanged }) {
  const [lessonToCancel, setLessonToCancel] = useState(null);
  const [reassignBusyId, setReassignBusyId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function handleReassignDecision(req, decision) {
    setReassignBusyId(req.id);
    setNotice(null);
    try {
      await respondToReassignment({ requestId: req.id, decision });
      setNotice({
        type: 'ok',
        text:
          decision === 'accept'
            ? `Reassignment accepted. Your lesson on ${req.date} (${showTime(req.startTime)} - ${showTime(req.endTime)}) is now with ${req.proposedInstructorName}.`
            : `Reassignment declined. Your original instructor (${req.previousInstructorName}) has been retained and the admin has been notified.`,
      });
      onChanged();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setReassignBusyId('');
    }
  }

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
          role="status"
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

      {/* Pending instructor reassignment consent requests */}
      {reassignments.length > 0 && (
        <div className="mt-4 space-y-3">
          {reassignments.map((req) => (
            <div key={req.id} className="rounded-xl border border-warning bg-warning/10 p-4 space-y-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-warning">
                  Instructor reassignment request
                </p>
                <p className="mt-1 text-sm font-medium text-ink">
                  {req.message || REASSIGNMENT_PROMPT_MESSAGE}
                </p>
                <p className="mt-2 text-xs text-muted">
                  Lesson: {req.date} · {showTime(req.startTime)} - {showTime(req.endTime)}
                  {req.vehicle ? ` · ${req.vehicle}` : ''}
                </p>
                <p className="text-xs text-ink">
                  Current: <span className="font-medium">{req.previousInstructorName}</span> → Proposed:{' '}
                  <span className="font-semibold text-primary">{req.proposedInstructorName}</span>
                </p>
                {req.reason && <p className="mt-1 text-xs text-muted">Reason: {req.reason}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={reassignBusyId === req.id}
                  onClick={() => handleReassignDecision(req, 'accept')}
                  className="rounded-lg bg-success px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  {reassignBusyId === req.id ? 'Processing...' : 'Accept reassignment'}
                </button>
                <button
                  type="button"
                  disabled={reassignBusyId === req.id}
                  onClick={() => handleReassignDecision(req, 'decline')}
                  className="rounded-lg border border-danger bg-surface px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                >
                  Decline reassignment
                </button>
              </div>
            </div>
          ))}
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
                    {lesson.lessonType && lesson.lessonType !== 'regular' && (
                      <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium capitalize text-primary">
                        {lesson.lessonType}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm text-muted">
                    {lesson.lessonNo ? `Lesson ${lesson.lessonNo} · ` : ''}with {lesson.instructorName}
                    {lesson.vehicle ? ` · ${lesson.vehicle}` : ''}
                  </div>
                  {lesson.pickup && <div className="mt-1 text-xs text-muted">Pick-up: {lesson.pickup}</div>}
                  {lesson.rescheduledFrom && (
                    <div className="mt-1 text-xs text-muted">Rescheduled from {lesson.rescheduledFrom}</div>
                  )}
                  {lesson.status === 'completed' && lesson.completionNote && (
                    <div className="mt-1 text-xs text-success">Instructor note: {lesson.completionNote}</div>
                  )}
                </div>
                <span className={'whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ' + status.classes}>
                  {status.label}
                </span>
              </div>

              {lesson.status === 'booked' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {!started && (
                    <Link
                      to={`/learner/reschedule?lesson=${lesson.id}`}
                      className="rounded-lg border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
                    >
                      Reschedule
                    </Link>
                  )}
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
