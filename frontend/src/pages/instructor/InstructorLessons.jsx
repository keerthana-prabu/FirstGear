import { useEffect, useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import {
  fetchAllInstructorLessons,
  completeLesson,
  saveInstructorProgressNote,
} from '../../services/instructorService';
import { categoriseLesson } from '../../lib/lessonHelpers';
import { SKILL_LIST } from '../../lib/progressHelpers';
import { SHIFT_LABELS } from '../../lib/constants';
import { showTime } from '../../lib/timeFormat';
import { badgeClass, inputClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];

const STATUS_TONE = {
  booked: 'info',
  completed: 'success',
  no_show: 'danger',
  needs_reschedule: 'warning',
  cancelled_free: 'neutral',
  cancelled_late: 'danger',
  cancelled_by_school: 'warning',
};

const STATUS_LABEL = {
  booked: 'Booked',
  completed: 'Completed',
  no_show: 'No show',
  needs_reschedule: 'Needs reschedule',
  cancelled_free: 'Cancelled (free)',
  cancelled_late: 'Cancelled (late)',
  cancelled_by_school: 'Cancelled by school',
};

function defaultSkills(existing) {
  const base = Object.fromEntries(SKILL_LIST.map((skill) => [skill, 3]));
  if (existing && typeof existing === 'object') {
    for (const skill of SKILL_LIST) {
      const val = Number(existing[skill]);
      if (Number.isInteger(val) && val >= 1 && val <= 5) {
        base[skill] = val;
      }
    }
  }
  return base;
}

export default function InstructorLessons() {
  const { data, loading, error, reload } = useLoad(fetchAllInstructorLessons);
  const [tab, setTab] = useState('upcoming');
  const [selected, setSelected] = useState(null);
  const [skills, setSkills] = useState(() => defaultSkills());
  const [remark, setRemark] = useState('');
  const [readyForTest, setReadyForTest] = useState(false);
  const [confirmNoShow, setConfirmNoShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (!selected) return;
    function onKeyDown(e) {
      if (e.key === 'Escape' && !busy) setSelected(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, busy]);

  function openLesson(lesson) {
    setSelected(lesson);
    setSkills(defaultSkills(lesson.progressNote?.skills));
    setRemark(lesson.progressNote?.remark || '');
    setReadyForTest(Boolean(lesson.progressNote?.ready_for_test));
    setConfirmNoShow(false);
    setModalError('');
  }

  async function handleComplete(e) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setModalError('');
    setNotice(null);
    try {
      const note = selected.isTrial ? null : { skills, remark, ready_for_test: readyForTest };
      await completeLesson({ lessonId: selected.id, outcome: 'completed', note, completionNote: remark });
      setNotice({ type: 'success', text: `Marked ${selected.learnerName}'s lesson completed.` });
      setSelected(null);
      reload();
    } catch (err) {
      setModalError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleNoShow() {
    if (!selected) return;
    setBusy(true);
    setModalError('');
    setNotice(null);
    try {
      await completeLesson({ lessonId: selected.id, outcome: 'no_show' });
      setNotice({ type: 'success', text: `Marked ${selected.learnerName} as no-show.` });
      setSelected(null);
      reload();
    } catch (err) {
      setModalError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNote(e) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setModalError('');
    setNotice(null);
    try {
      await saveInstructorProgressNote({
        lessonId: selected.id,
        skills,
        remark,
        ready_for_test: readyForTest,
      });
      setNotice({ type: 'success', text: `Saved progress note for ${selected.learnerName}.` });
      setSelected(null);
      reload();
    } catch (err) {
      setModalError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const allItems = data?.items || [];
  const grouped = {
    upcoming: allItems.filter((l) => categoriseLesson(l) === 'upcoming'),
    completed: allItems.filter((l) => categoriseLesson(l) === 'completed'),
    cancelled: allItems.filter((l) => categoriseLesson(l) === 'cancelled'),
  };
  const visible = grouped[tab] || [];

  const canComplete = selected && selected.status === 'booked' && selected.hasStarted;
  const canEditNote = selected && selected.status === 'completed' && !selected.isTrial;

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-ink">My lessons</h1>
          <p className="text-sm text-muted">View all assigned 1-hour lessons, mark attendance, and record driving skill assessments.</p>
        </div>
        {data?.instructor?.shift && (
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            Shift: {SHIFT_LABELS[data.instructor.shift] || data.instructor.shift}
          </span>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-lg p-3 text-sm font-medium ${
            notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-3 text-lg leading-none" aria-label="Dismiss notice">×</button>
        </div>
      )}

      <div className="flex gap-2 border-b border-border pb-2" role="tablist" aria-label="Lesson categories">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              tab === t.key ? 'bg-primary text-white' : 'text-ink hover:bg-surface'
            }`}
          >
            {t.label} ({grouped[t.key].length})
          </button>
        ))}
      </div>

      <PageState loading={loading} error={error} onRetry={reload}>
        {!data?.instructor ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No instructor profile is linked to your account yet. Please contact the admin.
          </p>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No {tab} lessons found.
          </p>
        ) : (
          <div className="space-y-3">
            {visible.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
                <div className="space-y-0.5">
                  <p className="font-semibold text-ink">
                    {l.date} · {showTime(l.startTime)} - {showTime(l.endTime)}
                  </p>
                  <p className="text-sm text-ink">{l.learnerName}</p>
                  <p className="text-xs text-muted">
                    {[l.courseName, l.vehicle].filter(Boolean).join(' · ')}
                  </p>
                  {l.progressNote && (
                    <p className="text-xs text-success">Progress note recorded</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeClass[STATUS_TONE[l.status] || 'neutral']}`}>
                    {STATUS_LABEL[l.status] || l.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => openLesson(l)}
                    className="rounded-lg border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
                  >
                    Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageState>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="instructor-lesson-title"
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="instructor-lesson-title" className="text-lg font-semibold text-ink">
                  {selected.learnerName}
                </h2>
                <p className="text-xs text-muted">
                  {selected.date} · {showTime(selected.startTime)} - {showTime(selected.endTime)} · {selected.courseName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close lesson details"
                onClick={() => setSelected(null)}
                className="rounded px-2 text-xl text-muted hover:text-ink"
              >
                ×
              </button>
            </div>

            {modalError && (
              <p role="alert" className="rounded-lg bg-danger/10 p-2.5 text-sm text-danger">
                {modalError}
              </p>
            )}

            <div className="space-y-1 rounded-lg border border-border p-3 text-sm">
              <p><span className="text-muted">Status:</span> <span className="font-medium text-ink">{STATUS_LABEL[selected.status] || selected.status}</span></p>
              <p><span className="text-muted">Vehicle:</span> <span className="text-ink">{selected.vehicle || 'Not assigned'}</span></p>
              {selected.pickup && selected.pickupAddress && (
                <p><span className="text-muted">Pick-up:</span> <span className="text-primary">{selected.pickupAddress}</span></p>
              )}
            </div>

            {selected.status === 'booked' && !selected.hasStarted && (
              <p className="rounded-lg bg-background p-3 text-sm text-muted">
                Attendance, completion, and skill ratings unlock once this lesson has started.
              </p>
            )}

            {(canComplete || canEditNote) && (
              <form onSubmit={canComplete ? handleComplete : handleSaveNote} className="space-y-4">
                {selected.isTrial ? (
                  <p className="text-sm text-muted">Trial lessons do not record a learner progress note.</p>
                ) : (
                  <>
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-ink">Driving skill ratings (1 = needs work, 5 = strong)</p>
                      {SKILL_LIST.map((skill) => (
                        <div key={skill} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="text-ink">{skill}</span>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4, 5].map((score) => (
                              <button
                                key={score}
                                type="button"
                                aria-label={`${skill} rating ${score}`}
                                aria-pressed={skills[skill] === score}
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

                    <Field label="Instructor remark (optional)">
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

                {confirmNoShow ? (
                  <div className="space-y-2 rounded-lg border border-danger/40 bg-danger/5 p-3">
                    <p className="text-sm text-danger">Confirm marking {selected.learnerName} as a no-show?</p>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => setConfirmNoShow(false)} className="flex-1 rounded-lg border border-border bg-surface py-2 text-sm text-ink">Cancel</button>
                      <button type="button" disabled={busy} onClick={handleNoShow} className="flex-1 rounded-lg bg-danger py-2 text-sm font-medium text-white disabled:opacity-50">
                        {busy ? 'Saving...' : 'Confirm no-show'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-50"
                    >
                      {busy ? 'Saving...' : (canComplete ? 'Mark completed' : 'Save progress note')}
                    </button>
                    {canComplete && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmNoShow(true)}
                        className="rounded-lg border border-danger px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                      >
                        No-show
                      </button>
                    )}
                  </div>
                )}
              </form>
            )}

            {!canComplete && !canEditNote && selected.progressNote && (
              <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-ink">Recorded progress note</p>
                {selected.progressNote.remark && <p className="text-muted">{selected.progressNote.remark}</p>}
                <div className="flex flex-wrap gap-1">
                  {Object.entries(selected.progressNote.skills || {}).map(([skill, rating]) => (
                    <span key={skill} className={`rounded-full px-2 py-0.5 text-xs ${badgeClass.neutral}`}>
                      {skill}: {rating}/5
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
