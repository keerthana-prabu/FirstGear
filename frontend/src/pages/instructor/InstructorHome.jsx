import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import { fetchUpcomingInstructorLessons, completeLesson } from '../../services/instructorService';
import { SKILL_LIST } from '../../lib/progressHelpers';
import { SHIFT_LABELS } from '../../lib/constants';
import { showTime } from '../../lib/timeFormat';
import { badgeClass, inputClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const STATUS_TONE = {
  booked: 'info',
  completed: 'success',
  no_show: 'danger',
};

const STATUS_LABEL = {
  booked: 'Booked',
  completed: 'Completed',
  no_show: 'No show',
};

function defaultSkills() {
  return Object.fromEntries(SKILL_LIST.map((skill) => [skill, 3]));
}

export default function InstructorHome() {
  const { data, loading, error, reload } = useLoad(() => fetchUpcomingInstructorLessons(7));
  const [completeTarget, setCompleteTarget] = useState(null);
  const [skills, setSkills] = useState(defaultSkills);
  const [remark, setRemark] = useState('');
  const [readyForTest, setReadyForTest] = useState(false);
  const [noShowTarget, setNoShowTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  function openComplete(lesson) {
    setCompleteTarget(lesson);
    setSkills(defaultSkills());
    setRemark('');
    setReadyForTest(false);
  }

  async function submitComplete(e) {
    e.preventDefault();
    if (!completeTarget) return;
    setBusy(true);
    setNotice(null);
    try {
      const note = completeTarget.isTrial
        ? null
        : {
            skills,
            remark,
            ready_for_test: readyForTest,
          };
      await completeLesson({
        lessonId: completeTarget.id,
        outcome: 'completed',
        note,
        completionNote: remark,
      });
      setNotice({
        type: 'success',
        text: `Marked ${completeTarget.learnerName}'s lesson completed.`,
      });
      setCompleteTarget(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function confirmNoShow() {
    if (!noShowTarget) return;
    setBusy(true);
    setNotice(null);
    try {
      await completeLesson({ lessonId: noShowTarget.id, outcome: 'no_show' });
      setNotice({
        type: 'success',
        text: `Marked ${noShowTarget.learnerName} as no-show.`,
      });
      setNoShowTarget(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-ink">My schedule</h1>
          <p className="text-sm text-muted">
            Your 1-hour lessons for the next 7 days
          </p>
        </div>
        {data?.instructor?.shift && (
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            Assigned shift: {SHIFT_LABELS[data.instructor.shift] || data.instructor.shift}
          </span>
        )}
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-lg p-3 text-sm font-medium ${
            notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-3 text-lg leading-none">×</button>
        </div>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {!data?.instructor ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No instructor profile is linked to your account yet. Please contact the admin.
          </p>
        ) : (
          <div className="space-y-4">
            {data.days.map((day) => (
              <section key={day.value} className="space-y-2 rounded-xl border border-border bg-surface p-4">
                <h2 className="font-semibold text-ink">
                  {day.weekday}, {day.dayNumber} {day.monthName}
                </h2>
                {day.lessons.length === 0 ? (
                  <p className="text-sm text-muted">No lessons scheduled.</p>
                ) : (
                  <div className="space-y-2">
                    {day.lessons.map((l) => (
                      <div key={l.id} className="space-y-2 rounded-lg border border-border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-ink">
                              {showTime(l.startTime)} - {showTime(l.endTime)} · {l.learnerName}
                            </p>
                            <p className="text-xs text-muted">
                              {[l.courseName, l.vehicle].filter(Boolean).join(' · ')}
                            </p>
                            {l.pickup && l.pickupAddress && (
                              <p className="text-xs text-primary">Pick-up: {l.pickupAddress}</p>
                            )}
                          </div>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeClass[STATUS_TONE[l.status] || 'neutral']}`}>
                            {STATUS_LABEL[l.status] || l.status}
                          </span>
                        </div>

                        {l.status === 'booked' && l.hasStarted && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => openComplete(l)}
                              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-dark"
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => setNoShowTarget(l)}
                              className="rounded-lg border border-danger px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger/10"
                            >
                              No-show
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </PageState>

      {completeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitComplete} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg">
            <div>
              <h2 className="text-lg font-semibold text-ink">Complete lesson · {completeTarget.learnerName}</h2>
              <p className="text-xs text-muted">
                {completeTarget.date} · {showTime(completeTarget.startTime)} - {showTime(completeTarget.endTime)}
              </p>
            </div>

            {completeTarget.isTrial ? (
              <p className="text-sm text-muted">Trial lessons do not record a learner progress note.</p>
            ) : (
              <>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-ink">Skill ratings (1 = needs work, 5 = strong)</p>
                  {SKILL_LIST.map((skill) => (
                    <div key={skill} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-ink">{skill}</span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((score) => (
                          <button
                            key={score}
                            type="button"
                            onClick={() => setSkills((prev) => ({ ...prev, [skill]: score }))}
                            className={`h-8 w-8 rounded-lg border text-xs font-medium ${
                              skills[skill] === score
                                ? 'border-primary bg-primary text-white'
                                : 'border-border bg-surface text-ink hover:border-primary'
                            }`}
                          >
                            {score}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <Field label="Remark (optional)">
                  <textarea
                    rows={3}
                    className={inputClass}
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="What went well and what to practise next"
                  />
                </Field>

                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={readyForTest}
                    onChange={(e) => setReadyForTest(e.target.checked)}
                  />
                  Ready for licence test
                </label>
              </>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setCompleteTarget(null)}
                className="flex-1 rounded-lg border border-border py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-primary py-2 font-medium text-white disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save completed'}
              </button>
            </div>
          </form>
        </div>
      )}

      {noShowTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-surface p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-ink">Mark no-show?</h2>
            <p className="text-sm text-muted">
              Mark {noShowTarget.learnerName}&apos;s lesson on {noShowTarget.date} at {showTime(noShowTarget.startTime)} as a no-show?
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setNoShowTarget(null)}
                className="flex-1 rounded-lg border border-border py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={confirmNoShow}
                className="flex-1 rounded-lg bg-danger py-2 font-medium text-white disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Confirm no-show'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
