import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import TrialLessonModal from '../../components/shared/TrialLessonModal';
import useLoad from '../../hooks/useLoad';
import { fetchEnquiries, updateEnquiry } from '../../services/adminService';
import { bookTrialLesson } from '../../services/scheduleService';
import { toHHMM } from '../../lib/lessonHelpers';
import { showTime } from '../../lib/timeFormat';
import { inputClass, badgeClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const STATUSES = ['new', 'contacted', 'trial_booked', 'enrolled', 'lost'];

export default function Enquiries() {
  const [statusFilter, setStatusFilter] = useState('');
  const { data: items, loading, error, reload } = useLoad(() => fetchEnquiries(statusFilter), [statusFilter]);
  const [drafts, setDrafts] = useState({});
  const [notice, setNotice] = useState(null);
  const [trialEnquiry, setTrialEnquiry] = useState(null);

  function getDraft(enq) {
    return drafts[enq.id] || { status: enq.status || 'new', notes: enq.notes || '' };
  }

  function setDraftField(enq, key, value) {
    setDrafts((prev) => ({
      ...prev,
      [enq.id]: { ...getDraft(enq), [key]: value },
    }));
  }

  async function save(enq) {
    setNotice(null);
    try {
      await updateEnquiry(enq.id, getDraft(enq));
      setNotice({ type: 'success', text: `Updated enquiry for ${enq.name}.` });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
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
        text: `Trial booked for ${trial.learner} on ${trial.date} at ${showTime(trial.start)}.`,
      });
      setTrialEnquiry(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">Enquiries</h1>
        <select
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {notice && (
        <p className={`rounded-lg p-3 text-sm ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>
          {notice.text}
        </p>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {items?.length === 0 ? (
          <p className="rounded-xl bg-surface p-6 text-center text-muted shadow">No enquiries found.</p>
        ) : (
          <div className="space-y-3">
            {items?.map((enq) => {
              const draft = getDraft(enq);
              return (
                <div key={enq.id} className="space-y-3 rounded-xl border border-border bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{enq.name}</p>
                      <p className="text-sm text-muted">
                        {enq.phone} {enq.email ? `· ${enq.email}` : ''} · {enq.vehicle_type} · {enq.preferred_time}
                      </p>
                      {enq.message && <p className="mt-1 text-sm text-ink">{enq.message}</p>}
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeClass.info}`}>
                      {enq.status}
                    </span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    <select
                      className={inputClass}
                      value={draft.status}
                      onChange={(e) => setDraftField(enq, 'status', e.target.value)}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <input
                      className={`${inputClass} sm:col-span-2`}
                      placeholder="Notes"
                      value={draft.notes}
                      onChange={(e) => setDraftField(enq, 'notes', e.target.value)}
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => save(enq)}
                      className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-white hover:bg-primary-dark"
                    >
                      Save
                    </button>
                    {!['trial_booked', 'enrolled', 'lost'].includes(enq.status) && (
                      <button
                        type="button"
                        onClick={() =>
                          setTrialEnquiry({
                            id: enq.id,
                            name: enq.name,
                            phone: enq.phone,
                            interest: enq.vehicle_type === 'scooter' ? 'Two-Wheeler' : 'Car Learner',
                          })
                        }
                        className="rounded-lg border border-primary px-4 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
                      >
                        Book trial
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PageState>

      {trialEnquiry && (
        <TrialLessonModal
          enquiry={trialEnquiry}
          onClose={() => setTrialEnquiry(null)}
          onBooked={handleTrialBooked}
        />
      )}
    </div>
  );
}
