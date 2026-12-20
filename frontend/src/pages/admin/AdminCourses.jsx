import { useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import { fetchCourses } from '../../services/courseService';
import { createCourse, updateCourse, deleteCourse } from '../../services/adminService';
import { inputClass, money } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const emptyForm = {
  name: '',
  vehicle_type: 'car',
  price: 0,
  price_type: 'fixed',
  lessons_count: 20,
  lesson_minutes: 45,
  description: '',
  includes: '',
};

export default function AdminCourses() {
  const { data: courses, loading, error, reload } = useLoad(fetchCourses);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
  }

  function startEdit(c) {
    setEditingId(c.id);
    setForm({
      name: c.name,
      vehicle_type: c.vehicle_type,
      price: c.price,
      price_type: c.price_type,
      lessons_count: c.lessons_count || 0,
      lesson_minutes: c.lesson_minutes,
      description: c.description || '',
      includes: (c.includes || []).join('\n'),
    });
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    const payload = {
      name: form.name.trim(),
      vehicle_type: form.vehicle_type,
      price: Number(form.price),
      price_type: form.price_type,
      lessons_count: Number(form.lessons_count) || 0,
      lesson_minutes: Number(form.lesson_minutes) || 0,
      description: form.description.trim(),
      includes: form.includes,
    };
    try {
      if (editingId) await updateCourse(editingId, payload);
      else await createCourse(payload);
      setNotice({ type: 'success', text: editingId ? 'Course updated.' : 'Course created.' });
      setForm(null);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(course) {
    setNotice(null);
    try {
      await deleteCourse(course.id);
      setNotice({ type: 'success', text: `Deleted ${course.name}.` });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-ink">Courses</h1>
        <button
          type="button"
          onClick={startCreate}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
        >
          New course
        </button>
      </div>

      {notice && (
        <p className={`rounded-lg p-3 text-sm ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}>
          {notice.text}
        </p>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        <div className="grid gap-4 sm:grid-cols-2">
          {courses?.map((c) => (
            <div key={c.id} className="space-y-2 rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-ink">{c.name}</h2>
                  <p className="text-sm text-primary font-bold">
                    {money(c.price)} {c.price_type === 'per_lesson' ? '/ lesson' : ''}
                  </p>
                </div>
                <span className="text-xs uppercase text-muted">{c.vehicle_type}</span>
              </div>
              <p className="text-sm text-muted">
                {c.lessons_count ? `${c.lessons_count} lessons · ` : ''}{c.lesson_minutes} min each
              </p>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => startEdit(c)} className="rounded-lg border border-border px-3 py-1.5 text-sm text-ink hover:border-primary">
                  Edit
                </button>
                <button type="button" onClick={() => remove(c)} className="rounded-lg border border-danger px-3 py-1.5 text-sm text-danger hover:bg-danger/10">
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </PageState>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={save} className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-ink">{editingId ? 'Edit course' : 'New course'}</h2>
            <Field label="Name">
              <input required className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vehicle type">
                <select className={inputClass} value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}>
                  <option value="car">car</option>
                  <option value="scooter">scooter</option>
                </select>
              </Field>
              <Field label="Price type">
                <select className={inputClass} value={form.price_type} onChange={(e) => setForm({ ...form, price_type: e.target.value })}>
                  <option value="fixed">fixed</option>
                  <option value="per_lesson">per_lesson</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Price">
                <input type="number" className={inputClass} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
              <Field label="Lessons">
                <input type="number" className={inputClass} value={form.lessons_count} onChange={(e) => setForm({ ...form, lessons_count: e.target.value })} />
              </Field>
              <Field label="Minutes">
                <input type="number" className={inputClass} value={form.lesson_minutes} onChange={(e) => setForm({ ...form, lesson_minutes: e.target.value })} />
              </Field>
            </div>
            <Field label="Description">
              <textarea rows={2} className={inputClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="Includes (one item per line)">
              <textarea rows={4} className={inputClass} value={form.includes} onChange={(e) => setForm({ ...form, includes: e.target.value })} />
            </Field>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setForm(null)} className="flex-1 rounded-lg border border-border py-2 text-ink">Cancel</button>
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
