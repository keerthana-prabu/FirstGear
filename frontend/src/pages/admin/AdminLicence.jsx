import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import { fetchAllLicenceRecords, updateLicenceRecord } from '../../services/adminService';
import { badgeClass, inputClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const resultTone = {
  pending: 'neutral',
  pass: 'success',
  fail: 'danger',
};

function dateInputValue(value) {
  return value ? String(value).slice(0, 10) : '';
}

export default function AdminLicence() {
  const { data: records, loading, error, reload } = useLoad(fetchAllLicenceRecords);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  function startEdit(rec) {
    setEditing(rec);
    setForm({
      llAppliedDate: dateInputValue(rec.ll_applied_date),
      llIssueDate: dateInputValue(rec.ll_issue_date),
      testDate: dateInputValue(rec.test_date),
      testResult: rec.test_result || 'pending',
    });
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setNotice(null);
    try {
      await updateLicenceRecord(editing, form);
      setNotice({ type: 'success', text: `Updated licence record for ${editing.learnerName}.` });
      setEditing(null);
      setForm(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-ink">Licence records</h1>

      {notice && (
        <p className={`rounded-lg p-3 text-sm ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>
          {notice.text}
        </p>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {records?.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No licence records yet.
          </p>
        ) : (
          <div className="space-y-3">
            {records?.map((rec) => (
              <div key={rec.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold text-ink">{rec.learnerName}</h2>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass[resultTone[rec.test_result] || 'neutral']}`}>
                      {rec.test_result || 'pending'}
                    </span>
                  </div>
                  {rec.learnerEmail && <p className="text-xs text-muted">{rec.learnerEmail}</p>}
                  <p className="text-xs text-muted">
                    LL applied: {dateInputValue(rec.ll_applied_date) || '-'} · LL issued: {dateInputValue(rec.ll_issue_date) || '-'} · Test: {dateInputValue(rec.test_date) || '-'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => startEdit(rec)}
                  className="rounded-lg border border-border px-3 py-1.5 text-sm text-ink hover:border-primary"
                >
                  Edit
                </button>
              </div>
            ))}
          </div>
        )}
      </PageState>

      {editing && form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitEdit} className="w-full max-w-md space-y-3 rounded-xl bg-surface p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-ink">Licence · {editing.learnerName}</h2>
            <Field label="LL applied date">
              <input type="date" className={inputClass} value={form.llAppliedDate} onChange={(e) => setForm({ ...form, llAppliedDate: e.target.value })} />
            </Field>
            <Field label="LL issue date">
              <input type="date" className={inputClass} value={form.llIssueDate} onChange={(e) => setForm({ ...form, llIssueDate: e.target.value })} />
            </Field>
            <Field label="Test date">
              <input type="date" className={inputClass} value={form.testDate} onChange={(e) => setForm({ ...form, testDate: e.target.value })} />
            </Field>
            <Field label="Test result">
              <select className={inputClass} value={form.testResult} onChange={(e) => setForm({ ...form, testResult: e.target.value })}>
                <option value="pending">pending</option>
                <option value="pass">pass</option>
                <option value="fail">fail</option>
              </select>
            </Field>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => { setEditing(null); setForm(null); }} className="flex-1 rounded-lg border border-border py-2 text-ink">Cancel</button>
              <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-primary py-2 font-medium text-white disabled:opacity-50">
                {busy ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
