import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import {
  fetchVehicles,
  saveVehicle,
  vehicleDocUrl,
  fetchVehicleLogs,
  addVehicleLog,
} from '../../services/adminService';
import { expiryBadge } from '../../lib/adminHelpers';
import { badgeClass, inputClass, money } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const emptyVehicle = {
  reg_no: '',
  model: '',
  type: 'car',
  dual_control: true,
  status: 'available',
  expected_back: '',
  rc_expiry: '',
  insurance_expiry: '',
  puc_expiry: '',
  next_service_date: '',
};

const emptyLog = {
  kind: 'service',
  cost: '',
  note: '',
  date: new Date().toISOString().slice(0, 10),
  incident_at: '',
};

function dateInputValue(value) {
  return value ? String(value).slice(0, 10) : '';
}

function ExpiryChip({ label, value }) {
  const badge = expiryBadge(value);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${badgeClass[badge.tone]}`}>
      {label}: {badge.label}
    </span>
  );
}

export default function Vehicles() {
  const { data: vehicles, loading, error, reload } = useLoad(fetchVehicles);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [files, setFiles] = useState([]);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const [logVehicle, setLogVehicle] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logForm, setLogForm] = useState(emptyLog);

  function startCreate() {
    setEditing(null);
    setFiles([]);
    setForm({ ...emptyVehicle });
  }

  function startEdit(v) {
    setEditing(v);
    setFiles([]);
    setForm({
      reg_no: v.reg_no || '',
      model: v.model || '',
      type: v.type || 'car',
      dual_control: Boolean(v.dual_control),
      status: v.status || 'available',
      expected_back: dateInputValue(v.expected_back),
      rc_expiry: dateInputValue(v.rc_expiry),
      insurance_expiry: dateInputValue(v.insurance_expiry),
      puc_expiry: dateInputValue(v.puc_expiry),
      next_service_date: dateInputValue(v.next_service_date),
    });
  }

  async function submitVehicle(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      let payload;
      if (files.length > 0) {
        const fd = new FormData();
        fd.append('reg_no', form.reg_no.trim());
        fd.append('model', form.model.trim());
        fd.append('type', form.type);
        fd.append('dual_control', String(Boolean(form.dual_control)));
        fd.append('status', form.status);
        fd.append('expected_back', form.expected_back || '');
        fd.append('rc_expiry', form.rc_expiry || '');
        fd.append('insurance_expiry', form.insurance_expiry || '');
        fd.append('puc_expiry', form.puc_expiry || '');
        fd.append('next_service_date', form.next_service_date || '');
        for (const f of files) fd.append('documents', f);
        payload = fd;
      } else {
        payload = {
          reg_no: form.reg_no.trim(),
          model: form.model.trim(),
          type: form.type,
          dual_control: Boolean(form.dual_control),
          status: form.status,
          expected_back: form.expected_back || '',
          rc_expiry: form.rc_expiry || '',
          insurance_expiry: form.insurance_expiry || '',
          puc_expiry: form.puc_expiry || '',
          next_service_date: form.next_service_date || '',
        };
      }
      await saveVehicle(editing?.id || null, payload);
      setNotice({ type: 'success', text: editing ? 'Vehicle updated.' : 'Vehicle added.' });
      setForm(null);
      setEditing(null);
      setFiles([]);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function openLogs(vehicle) {
    setLogVehicle(vehicle);
    setLogForm({ ...emptyLog, date: new Date().toISOString().slice(0, 10) });
    setLogsLoading(true);
    try {
      const rows = await fetchVehicleLogs(vehicle.id);
      setLogs(rows);
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
      setLogs([]);
    } finally {
      setLogsLoading(false);
    }
  }

  async function submitLog(e) {
    e.preventDefault();
    if (!logVehicle) return;
    setBusy(true);
    setNotice(null);
    try {
      await addVehicleLog({
        vehicleId: logVehicle.id,
        kind: logForm.kind,
        cost: Number(logForm.cost) || 0,
        note: logForm.note,
        date: logForm.date,
        incidentAt: logForm.incident_at,
      });
      const rows = await fetchVehicleLogs(logVehicle.id);
      setLogs(rows);
      setLogForm({ ...emptyLog, date: new Date().toISOString().slice(0, 10) });
      setNotice({ type: 'success', text: 'Log entry added.' });
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-ink">Vehicles</h1>
        <button
          type="button"
          onClick={startCreate}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
        >
          Add vehicle
        </button>
      </div>

      {notice && (
        <p className={`rounded-lg p-3 text-sm ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>
          {notice.text}
        </p>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {vehicles?.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No vehicles found.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {vehicles?.map((v) => {
              const docs = Array.isArray(v.documents) ? v.documents : v.documents ? [v.documents] : [];
              return (
                <div key={v.id} className="space-y-3 rounded-xl border border-border bg-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-ink">{v.model || 'Vehicle'}</h2>
                      <p className="text-sm text-muted">
                        {v.reg_no} · <span className="capitalize">{v.type}</span>
                        {v.dual_control ? ' · Dual control' : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                        v.status === 'available' ? badgeClass.success : badgeClass.warning
                      }`}
                    >
                      {String(v.status || 'available').replace('_', ' ')}
                    </span>
                  </div>

                  {v.expected_back && v.status !== 'available' && (
                    <p className="text-xs text-muted">Expected back: {dateInputValue(v.expected_back)}</p>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    <ExpiryChip label="RC" value={v.rc_expiry} />
                    <ExpiryChip label="Insurance" value={v.insurance_expiry} />
                    <ExpiryChip label="PUC" value={v.puc_expiry} />
                    <ExpiryChip label="Service" value={v.next_service_date} />
                  </div>

                  {docs.length > 0 && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {docs.map((filename) => (
                        <a
                          key={filename}
                          href={vehicleDocUrl(v, filename)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary underline hover:text-primary-dark"
                        >
                          {filename}
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => startEdit(v)}
                      className="rounded-lg border border-border px-3 py-1.5 text-sm text-ink hover:border-primary"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openLogs(v)}
                      className="rounded-lg border border-border px-3 py-1.5 text-sm text-ink hover:border-primary"
                    >
                      Logs
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PageState>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitVehicle} className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-ink">{editing ? 'Edit vehicle' : 'Add vehicle'}</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Reg no">
                <input required className={inputClass} value={form.reg_no} onChange={(e) => setForm({ ...form, reg_no: e.target.value })} />
              </Field>
              <Field label="Model">
                <input required className={inputClass} value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <select className={inputClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="car">car</option>
                  <option value="scooter">scooter</option>
                </select>
              </Field>
              <Field label="Status">
                <select className={inputClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="available">available</option>
                  <option value="broken_down">broken_down</option>
                  <option value="in_workshop">in_workshop</option>
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={form.dual_control}
                onChange={(e) => setForm({ ...form, dual_control: e.target.checked })}
              />
              Dual control
            </label>
            <Field label="Expected back (optional)">
              <input type="date" className={inputClass} value={form.expected_back} onChange={(e) => setForm({ ...form, expected_back: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="RC expiry">
                <input type="date" className={inputClass} value={form.rc_expiry} onChange={(e) => setForm({ ...form, rc_expiry: e.target.value })} />
              </Field>
              <Field label="Insurance expiry">
                <input type="date" className={inputClass} value={form.insurance_expiry} onChange={(e) => setForm({ ...form, insurance_expiry: e.target.value })} />
              </Field>
              <Field label="PUC expiry">
                <input type="date" className={inputClass} value={form.puc_expiry} onChange={(e) => setForm({ ...form, puc_expiry: e.target.value })} />
              </Field>
              <Field label="Next service date">
                <input type="date" className={inputClass} value={form.next_service_date} onChange={(e) => setForm({ ...form, next_service_date: e.target.value })} />
              </Field>
            </div>
            <Field label="Upload documents (optional)">
              <input
                type="file"
                multiple
                className={inputClass}
                onChange={(e) => setFiles(Array.from(e.target.files || []))}
              />
            </Field>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => { setForm(null); setEditing(null); setFiles([]); }} className="flex-1 rounded-lg border border-border py-2 text-ink">Cancel</button>
              <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-primary py-2 font-medium text-white disabled:opacity-50">
                {busy ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {logVehicle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">Logs · {logVehicle.model} ({logVehicle.reg_no})</h2>
              <button type="button" onClick={() => setLogVehicle(null)} className="text-sm text-muted hover:text-ink">Close</button>
            </div>

            <form onSubmit={submitLog} className="space-y-3 rounded-lg border border-border p-3">
              <h3 className="text-sm font-semibold text-ink">Add log entry</h3>
              <div className="grid grid-cols-3 gap-2">
                <Field label="Kind">
                  <select className={inputClass} value={logForm.kind} onChange={(e) => setLogForm({ ...logForm, kind: e.target.value })}>
                    <option value="fuel">fuel</option>
                    <option value="service">service</option>
                    <option value="repair">repair</option>
                    <option value="breakdown">breakdown</option>
                    <option value="fine">fine</option>
                  </select>
                </Field>
                <Field label="Cost">
                  <input type="number" min={0} className={inputClass} value={logForm.cost} onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })} />
                </Field>
                <Field label="Date">
                  <input type="date" required className={inputClass} value={logForm.date} onChange={(e) => setLogForm({ ...logForm, date: e.target.value })} />
                </Field>
              </div>
              {logForm.kind === 'breakdown' && (
                <Field label="Incident date">
                  <input type="date" className={inputClass} value={logForm.incident_at} onChange={(e) => setLogForm({ ...logForm, incident_at: e.target.value })} />
                </Field>
              )}
              <Field label="Note">
                <input className={inputClass} value={logForm.note} onChange={(e) => setLogForm({ ...logForm, note: e.target.value })} />
              </Field>
              <button type="submit" disabled={busy} className="w-full rounded-lg bg-primary py-2 text-sm font-medium text-white disabled:opacity-50">
                {busy ? 'Adding...' : 'Add log'}
              </button>
            </form>

            {logsLoading ? (
              <p className="text-sm text-muted">Loading logs...</p>
            ) : logs.length === 0 ? (
              <p className="text-sm text-muted">No logs recorded for this vehicle yet.</p>
            ) : (
              <div className="space-y-2">
                {logs.map((log) => (
                  <div key={log.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium capitalize text-ink">{log.kind}</span>
                      <span className="text-muted">{dateInputValue(log.date)} · {money(log.cost)}</span>
                    </div>
                    {log.incident_at && <p className="text-xs text-warning">Incident: {dateInputValue(log.incident_at)}</p>}
                    {log.note && <p className="text-xs text-muted">{log.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
