// Public learner registration page. Role is always "learner" (not selectable).

import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Field from '../../components/shared/Field';
import PageState from '../../components/shared/PageState';
import useAuth from '../../hooks/useAuth';
import { validateRegistration } from '../../lib/authValidation';
import { inputClass } from '../../lib/bFormat';
import { getRoleHome } from '../../routes/navConfig';
import { friendlyError } from '../../borm/errors';

const emptyForm = {
  name: '',
  phone: '',
  email: '',
  password: '',
  passwordConfirm: '',
};

export default function Register() {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <PageState loading />;
  if (user) return <Navigate to={getRoleHome(user.role)} replace />;

  const set = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
  };

  async function submit(e) {
    e.preventDefault();
    setSubmitError('');
    const found = validateRegistration(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      await register({
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        password: form.password,
        passwordConfirm: form.passwordConfirm,
      });
      navigate('/learner/dashboard', { replace: true });
    } catch (err) {
      setSubmitError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <div className="rounded-xl bg-surface p-6 shadow">
        <h1 className="text-2xl font-bold text-ink">Create learner account</h1>
        <p className="mt-1 text-sm text-muted">Join FirstGear to track lessons, progress, and your licence.</p>

        <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
          <Field label="Full name" error={errors.name}>
            <input className={inputClass} autoComplete="name" value={form.name} onChange={set('name')} />
          </Field>

          <Field label="Mobile number" error={errors.phone} hint="10 digits">
            <input
              className={inputClass}
              inputMode="numeric"
              maxLength={10}
              autoComplete="tel"
              value={form.phone}
              onChange={set('phone')}
            />
          </Field>

          <Field label="Email" error={errors.email}>
            <input
              className={inputClass}
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={set('email')}
            />
          </Field>

          <Field label="Password" error={errors.password} hint="At least 8 characters">
            <input
              className={inputClass}
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
            />
          </Field>

          <Field label="Confirm password" error={errors.passwordConfirm}>
            <input
              className={inputClass}
              type="password"
              autoComplete="new-password"
              value={form.passwordConfirm}
              onChange={set('passwordConfirm')}
            />
          </Field>

          {submitError && <p className="text-sm text-danger">{submitError}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-primary py-3 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
          >
            {busy ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-muted">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
