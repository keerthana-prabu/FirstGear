import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import TrialLessonModal from '../../components/shared/TrialLessonModal';
import useLoad from '../../hooks/useLoad';
import { fetchDaySchedule, markInstructorAbsent, bookTrialLesson, reassignLesson } from '../../services/scheduleService';
import { fetchEnquiriesWithoutTrial, fetchAllInstructors, fetchVehicles } from '../../services/adminService';
import { showTime } from '../../lib/timeFormat';
import { toHHMM } from '../../lib/lessonHelpers';
import { inputClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const STATUS_STYLE = {
  booked: 'bg-primary/10 text-primary',
  completed: 'bg-success/10 text-success',
  needs_reschedule: 'bg-warning/10 text-warning',
  cancelled_free: 'bg-background text-muted',
  cancelled_late: 'bg-danger/10 text-danger',
  cancelled_by_school: 'bg-warning/10 text-warning',
  no_show: 'bg-danger/10 text-danger',
};

const STATUS_LABEL = {
  booked: 'Booked',
  completed: 'Completed',
  needs_reschedule: 'Needs reschedule',
  cancelled_free: 'Cancelled (free)',
  cancelled_late: 'Cancelled (late)',
  cancelled_by_school: 'Cancelled by school',
  no_show: 'No show',
};

export default function Schedule() {
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const { data: instructors, loading, error, reload } = useLoad(() => fetchDaySchedule(date), [date]);
  const [notice, setNotice] = useState(null);

  // Mark absent modal state
  const [absentTarget, setAbsentTarget] = useState(null);
  const [absentForm, setAbsentForm] = useState({ fromDate: '', toDate: '', type: 'sick', reason: '' });
  const [absentBusy, setAbsentBusy] = useState(false);

  // Trial booking state
  const [pickingEnquiry, setPickingEnquiry] = useState(false);
  const [trialEnquiry, setTrialEnquiry] = useState(null);
  const enquiries = useLoad(() => (pickingEnquiry ? fetchEnquiriesWithoutTrial() : []), [pickingEnquiry]);

  // Manual reassignment state
  const [reassignTarget, setReassignTarget] = useState(null);
  const [reassignForm, setReassignForm] = useState({ instructorId: '', vehicleId: '', date: '', startTime: '' });
  const [reassignBusy, setReassignBusy] = useState(false);
  const [reassignError, setReassignError] = useState('');
  const allInstructors = useLoad(() => (reassignTarget ? fetchAllInstructors() : []), [Boolean(reassignTarget)]);
  const allVehicles = useLoad(() => (reassignTarget ? fetchVehicles() : []), [Boolean(reassignTarget)]);

  // Close open dialogs on Escape key.
  useEffect(() => {
    if (!absentTarget && !pickingEnquiry && !reassignTarget) return;
    function onKeyDown(e) {
      if (e.key !== 'Escape' || absentBusy || reassignBusy) return;
      if (reassignTarget) setReassignTarget(null);
      else if (absentTarget) setAbsentTarget(null);
      else if (pickingEnquiry) setPickingEnquiry(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [absentTarget, absentBusy, pickingEnquiry, reassignTarget, reassignBusy]);

  function openReassign(lesson, currentInstName) {
    setReassignError('');
    setReassignTarget({ ...lesson, currentInstName });
    setReassignForm({
      instructorId: lesson.instructorId || '',
      vehicleId: lesson.vehicleId || '',
      date: lesson.date || date,
      startTime: lesson.startTime || toHHMM(lesson.start),
    });
  }

  async function submitReassign(e) {
    e.preventDefault();
    if (!reassignTarget) return;
    setReassignBusy(true);
    setReassignError('');
    setNotice(null);
    try {
      await reassignLesson({
        lessonId: reassignTarget.id,
        instructorId: reassignForm.instructorId,
        vehicleId: reassignForm.vehicleId,
        date: reassignForm.date,
        startTime: reassignForm.startTime,
      });
      setNotice({
        type: 'success',
        text: `Reassigned ${reassignTarget.learner}'s lesson to ${reassignForm.date} at ${showTime(reassignForm.startTime)}.`,
      });
      setReassignTarget(null);
      reload();
    } catch (err) {
      setReassignError(friendlyError(err));
    } finally {
      setReassignBusy(false);
    }
  }

  function openAbsent(inst) {
    setAbsentTarget(inst);
    setAbsentForm({ fromDate: date, toDate: date, type: 'sick', reason: '' });
  }

  async function submitAbsent(e) {
    e.preventDefault();
    setAbsentBusy(true);
    setNotice(null);
    try {
      const res = await markInstructorAbsent({
        instructorId: absentTarget.id,
        fromDate: absentForm.fromDate,
        toDate: absentForm.toDate || absentForm.fromDate,
        type: absentForm.type,
        reason: absentForm.reason,
      });
      setNotice({
        type: 'success',
        text: `${absentTarget.name} marked absent. ${res.affectedLessons} lesson(s) flagged for rescheduling.`,
      });
      setAbsentTarget(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setAbsentBusy(false);
    }
  }

  async function handleTrialBooked(trial) {
    setNotice(null);
    try {
      await bookTrialLesson({
        enquiryId: trial.enquiryId,
        date: trial.date,
        startTime: toHHMM(trial.start),
        vehicleType: trial.type,
      });
      setNotice({
        type: 'success',
        text: `Trial lesson booked for ${trial.learner} on ${trial.date} at ${showTime(trial.start)}.`,
      });
      setTrialEnquiry(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Schedule</h1>
          <p className="text-sm text-muted">Each instructor with their lessons for the selected day</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Schedule date"
          />
          <button
            type="button"
            onClick={() => setPickingEnquiry(true)}
            className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary-dark"
          >
            Book trial
          </button>
        </div>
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
        {instructors?.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-6 text-center text-muted">
            No active instructors found.
          </div>
        ) : (
          instructors?.map((inst) => (
            <div key={inst.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-ink">{inst.name}</p>
                  {inst.absent && (
                    <span className="mt-1 inline-block rounded-lg bg-danger/10 px-2 py-1 text-xs font-medium text-danger">
                      Absent (approved leave)
                    </span>
                  )}
                </div>
                {!inst.absent && (
                  <button
                    type="button"
                    onClick={() => openAbsent(inst)}
                    className="rounded-lg border border-danger px-3 py-2 text-sm font-medium text-danger hover:bg-danger/10"
                  >
                    Mark absent
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-2">
                {inst.lessons.length === 0 && (
                  <p className="text-sm text-muted">No lessons for this date</p>
                )}
                {inst.lessons.map((l) => (
                  <div key={l.id} className="rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-ink">
                          {showTime(l.start)} - {showTime(l.end)} · {l.learner}
                        </p>
                        {l.vehicle && <p className="text-xs text-muted">{l.vehicle}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium ${
                            STATUS_STYLE[l.status] || 'bg-background text-muted'
                          }`}
                        >
                          {STATUS_LABEL[l.status] || l.status}
                        </span>
                        {(l.status === 'booked' || l.status === 'needs_reschedule') && (
                          <button
                            type="button"
                            onClick={() => openReassign(l, inst.name)}
                            className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-ink hover:border-primary"
                          >
                            Reassign
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </PageState>

      {/* Mark absent dialog */}
      {absentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form role="dialog" aria-modal="true" aria-label="Mark instructor absent" onSubmit={submitAbsent} className="w-full max-w-sm space-y-3 rounded-xl bg-surface p-5 shadow-lg">
            <h2 className="font-semibold text-ink">Mark {absentTarget.name} absent</h2>
            <p className="text-xs text-muted">
              Booked lessons inside this date range will move to &ldquo;Needs reschedule&rdquo; and learners will be notified.
            </p>
            <Field label="From date">
              <input
                type="date"
                required
                className={inputClass}
                value={absentForm.fromDate}
                onChange={(e) => setAbsentForm({ ...absentForm, fromDate: e.target.value })}
              />
            </Field>
            <Field label="To date">
              <input
                type="date"
                required
                className={inputClass}
                value={absentForm.toDate}
                onChange={(e) => setAbsentForm({ ...absentForm, toDate: e.target.value })}
              />
            </Field>
            <Field label="Type">
              <select
                className={inputClass}
                value={absentForm.type}
                onChange={(e) => setAbsentForm({ ...absentForm, type: e.target.value })}
              >
                <option value="sick">Sick</option>
                <option value="leave">Leave</option>
              </select>
            </Field>
            <Field label="Reason">
              <input
                className={inputClass}
                value={absentForm.reason}
                onChange={(e) => setAbsentForm({ ...absentForm, reason: e.target.value })}
                placeholder="Optional note"
              />
            </Field>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={absentBusy}
                onClick={() => setAbsentTarget(null)}
                className="flex-1 rounded-lg border border-border py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={absentBusy}
                className="flex-1 rounded-lg bg-danger py-2 font-medium text-white disabled:opacity-50"
              >
                {absentBusy ? 'Saving...' : 'Confirm absent'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Enquiry picker for trial lesson */}
      {pickingEnquiry && !trialEnquiry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" aria-label="Select enquiry for trial" className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl bg-surface p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-ink">Select enquiry for trial</h2>
              <button type="button" onClick={() => setPickingEnquiry(false)} className="text-xl text-muted">×</button>
            </div>
            <PageState loading={enquiries.loading} error={enquiries.error} onRetry={enquiries.reload}>
              {enquiries.data?.length === 0 ? (
                <p className="mt-4 text-sm text-muted">No open enquiries awaiting a trial lesson.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {enquiries.data?.map((enq) => (
                    <button
                      key={enq.id}
                      type="button"
                      onClick={() => {
                        setTrialEnquiry({
                          id: enq.id,
                          name: enq.name,
                          phone: enq.phone,
                          interest: enq.vehicle_type === 'scooter' ? 'Two-Wheeler' : 'Car Learner',
                        });
                        setPickingEnquiry(false);
                      }}
                      className="w-full rounded-lg border border-border p-3 text-left hover:border-primary"
                    >
                      <p className="font-medium text-ink">{enq.name}</p>
                      <p className="text-xs text-muted">
                        {enq.phone} · {enq.vehicle_type} · {enq.status}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </PageState>
          </div>
        </div>
      )}

      {trialEnquiry && (
        <TrialLessonModal
          enquiry={trialEnquiry}
          onClose={() => setTrialEnquiry(null)}
          onBooked={handleTrialBooked}
        />
      )}

      {/* Manual reassignment dialog */}
      {reassignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form role="dialog" aria-modal="true" aria-label="Reassign lesson" onSubmit={submitReassign} className="w-full max-w-md space-y-3 rounded-xl bg-surface p-5 shadow-lg">
            <div>
              <h2 className="font-semibold text-ink">Reassign lesson</h2>
              <p className="text-xs text-muted">
                {reassignTarget.learner} · Currently {reassignTarget.currentInstName} · {reassignTarget.vehicle || 'No vehicle'}
              </p>
            </div>
            <Field label="Instructor">
              <select
                required
                className={inputClass}
                value={reassignForm.instructorId}
                onChange={(e) => setReassignForm({ ...reassignForm, instructorId: e.target.value })}
              >
                <option value="">Select instructor</option>
                {(allInstructors.data || [])
                  .filter((i) => i.active)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.shift} · {(i.vehicle_types || []).join('/')})
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Vehicle">
              <select
                required
                className={inputClass}
                value={reassignForm.vehicleId}
                onChange={(e) => setReassignForm({ ...reassignForm, vehicleId: e.target.value })}
              >
                <option value="">Select vehicle</option>
                {(allVehicles.data || [])
                  .filter((v) => v.status === 'available')
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.model} ({v.reg_no}) · {v.type}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date">
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={reassignForm.date}
                  onChange={(e) => setReassignForm({ ...reassignForm, date: e.target.value })}
                />
              </Field>
              <Field label="Start time (HH:MM)">
                <input
                  type="time"
                  required
                  className={inputClass}
                  value={reassignForm.startTime}
                  onChange={(e) => setReassignForm({ ...reassignForm, startTime: e.target.value })}
                />
              </Field>
            </div>
            {reassignError && <p className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{reassignError}</p>}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={reassignBusy}
                onClick={() => setReassignTarget(null)}
                className="flex-1 rounded-lg border border-border py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reassignBusy}
                className="flex-1 rounded-lg bg-primary py-2 font-medium text-white disabled:opacity-50"
              >
                {reassignBusy ? 'Saving...' : 'Confirm reassign'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
