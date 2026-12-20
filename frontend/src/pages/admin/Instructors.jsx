import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import {
  fetchAllInstructors,
  createInstructor,
  updateInstructor,
  setInstructorActive,
} from '../../services/adminService';
import { inputClass, badgeClass, money } from '../../lib/bFormat';
import { SHIFT_LABELS } from '../../lib/constants';
import { friendlyError } from '../../borm/errors';

const emptyCreate = {
  name: '',
  email: '',
  phone: '',
  password: '',
  gender: 'male',
  shift: 'morning',
  vehicle_types: ['car'],
  hourly_rate: 400,
};

function toggleType(list, value) {
  return list.includes(value) ? list.filter((t) => t !== value) : [...list, value];
}

export default function Instructors() {
  const { data: instructors, loading, error, reload } = useLoad(fetchAllInstructors);
  const [createForm, setCreateForm] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  function startEdit(inst) {
    setEditTarget(inst);
    setEditForm({
      gender: inst.gender || 'male',
      shift: inst.shift || 'morning',
      vehicle_types: Array.isArray(inst.vehicle_types) ? inst.vehicle_types : [],
      hourly_rate: inst.hourly_rate ?? 0,
    });
  }

  async function submitCreate(e) {
    e.preventDefault();
    if (createForm.vehicle_types.length === 0) {
      setNotice({ type: 'error', text: 'Select at least one vehicle type.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await createInstructor({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim(),
        password: createForm.password,
        gender: createForm.gender,
        shift: createForm.shift,
        vehicleTypes: createForm.vehicle_types,
        hourlyRate: Number(createForm.hourly_rate) || 0,
        active: true,
      });
      setNotice({ type: 'success', text: `Created instructor ${createForm.name.trim()}.` });
      setCreateForm(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (editForm.vehicle_types.length === 0) {
      setNotice({ type: 'error', text: 'Select at least one vehicle type.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await updateInstructor(editTarget.id, {
        gender: editForm.gender,
        shift: editForm.shift,
        vehicle_types: editForm.vehicle_types,
        hourly_rate: Number(editForm.hourly_rate) || 0,
      });
      setNotice({ type: 'success', text: `Updated ${editTarget.name}.` });
      setEditTarget(null);
      setEditForm(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(inst) {
    setBusy(true);
    setNotice(null);
    try {
      await setInstructorActive(inst.id, !inst.active);
      setNotice({
        type: 'success',
        text: `${inst.name} is now ${inst.active ? 'inactive' : 'active'}.`,
      });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-ink">Instructors</h1>
          <p className="text-sm text-muted">
            {instructors ? `Showing ${instructors.length} instructor${instructors.length === 1 ? '' : 's'}` : 'Manage driving instructors and shifts'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateForm({ ...emptyCreate })}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
        >
          Add instructor
        </button>
      </div>

      {notice && (
        <p className={`rounded-lg p-3 text-sm ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>
          {notice.text}
        </p>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {instructors?.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No instructors found.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {instructors?.map((inst) => (
              <div key={inst.id} className="space-y-3 rounded-xl border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-ink">{inst.name}</h2>
                    <p className="text-xs text-muted">{inst.email || 'No email'}</p>
                    <p className="text-xs text-muted">{inst.phone || 'No phone'}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${inst.active ? badgeClass.success : badgeClass.neutral}`}>
                    {inst.active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted">Gender</dt>
                    <dd className="capitalize text-ink">{inst.gender || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Shift</dt>
                    <dd className="text-ink">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                          inst.shift === 'both'
                            ? 'bg-primary/10 text-primary'
                            : inst.shift === 'evening'
                              ? 'bg-warning/10 text-warning'
                              : 'bg-success/10 text-success'
                        }`}
                      >
                        {SHIFT_LABELS[inst.shift] || inst.shift || '-'}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Vehicles</dt>
                    <dd className="capitalize text-ink">{(inst.vehicle_types || []).join(', ') || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Rate</dt>
                    <dd className="text-ink">{money(inst.hourly_rate)} / hr</dd>
                  </div>
                </dl>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => startEdit(inst)}
                    className="rounded-lg border border-border px-3 py-1.5 text-sm text-ink hover:border-primary"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleActive(inst)}
                    className={`rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50 ${
                      inst.active
                        ? 'border-warning text-warning hover:bg-warning/10'
                        : 'border-success text-success hover:bg-success/10'
                    }`}
                  >
                    {inst.active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageState>

      {createForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitCreate} className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-ink">Add instructor</h2>
            <Field label="Full name">
              <input required className={inputClass} value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} />
            </Field>
            <Field label="Email">
              <input required type="email" className={inputClass} value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input required className={inputClass} value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} />
            </Field>
            <Field label="Initial password (min 8 chars)">
              <input required minLength={8} type="password" className={inputClass} value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Gender">
                <select className={inputClass} value={createForm.gender} onChange={(e) => setCreateForm({ ...createForm, gender: e.target.value })}>
                  <option value="male">male</option>
                  <option value="female">female</option>
                </select>
              </Field>
              <Field label="Shift">
                <select className={inputClass} value={createForm.shift} onChange={(e) => setCreateForm({ ...createForm, shift: e.target.value })}>
                  <option value="morning">Morning (6 AM – 1 PM)</option>
                  <option value="evening">Evening (1 PM – 8 PM)</option>
                  <option value="both">Both (Morning &amp; Evening)</option>
                </select>
              </Field>
            </div>
            <Field label="Hourly rate">
              <input type="number" min={0} className={inputClass} value={createForm.hourly_rate} onChange={(e) => setCreateForm({ ...createForm, hourly_rate: e.target.value })} />
            </Field>
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink">Vehicle types</p>
              <div className="flex gap-4 text-sm text-ink">
                {['car', 'scooter'].map((t) => (
                  <label key={t} className="flex items-center gap-2 capitalize">
                    <input
                      type="checkbox"
                      checked={createForm.vehicle_types.includes(t)}
                      onChange={() => setCreateForm({ ...createForm, vehicle_types: toggleType(createForm.vehicle_types, t) })}
                    />
                    {t}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setCreateForm(null)} className="flex-1 rounded-lg border border-border py-2 text-ink">Cancel</button>
              <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-primary py-2 font-medium text-white disabled:opacity-50">
                {busy ? 'Creating...' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editTarget && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submitEdit} className="w-full max-w-md space-y-3 rounded-xl bg-surface p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-ink">Edit {editTarget.name}</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Gender">
                <select className={inputClass} value={editForm.gender} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}>
                  <option value="male">male</option>
                  <option value="female">female</option>
                </select>
              </Field>
              <Field label="Shift">
                <select className={inputClass} value={editForm.shift} onChange={(e) => setEditForm({ ...editForm, shift: e.target.value })}>
                  <option value="morning">Morning (6 AM – 1 PM)</option>
                  <option value="evening">Evening (1 PM – 8 PM)</option>
                  <option value="both">Both (Morning &amp; Evening)</option>
                </select>
              </Field>
            </div>
            <Field label="Hourly rate">
              <input type="number" min={0} className={inputClass} value={editForm.hourly_rate} onChange={(e) => setEditForm({ ...editForm, hourly_rate: e.target.value })} />
            </Field>
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink">Vehicle types</p>
              <div className="flex gap-4 text-sm text-ink">
                {['car', 'scooter'].map((t) => (
                  <label key={t} className="flex items-center gap-2 capitalize">
                    <input
                      type="checkbox"
                      checked={editForm.vehicle_types.includes(t)}
                      onChange={() => setEditForm({ ...editForm, vehicle_types: toggleType(editForm.vehicle_types, t) })}
                    />
                    {t}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => { setEditTarget(null); setEditForm(null); }} className="flex-1 rounded-lg border border-border py-2 text-ink">Cancel</button>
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
