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
import { saveLicenceStatus } from '../../services/learnerService';

const emptyForm = {
  name: '',
  phone: '',
  email: '',
  dob: '',
  password: '',
  passwordConfirm: '',
  hasLicence: false,
  licenceNumber: '',
  licenceType: 'LMV',
  licenceExpiry: '',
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
        dob: form.dob,
        password: form.password,
        passwordConfirm: form.passwordConfirm,
      });
      // Save driving licence status and DOB to profile during registration.
      try {
        await saveLicenceStatus(null, {
          hasLicence: form.hasLicence,
          licenceNumber: form.licenceNumber,
          licenceType: form.licenceType,
          licenceExpiry: form.licenceExpiry,
        });
      } catch {
        // Profile licence status can also be updated later in Profile or Book.
      }
      navigate(form.hasLicence ? '/learner/book?type=refresher' : '/learner/dashboard', { replace: true });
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

          <Field label="Date of birth" error={errors.dob} hint="You must be at least 18 years old">
            <input
              className={inputClass}
              type="date"
              required
              autoComplete="bday"
              value={form.dob}
              onChange={set('dob')}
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

          <div className="space-y-2 rounded-lg border border-border bg-background/60 p-3">
            <p className="text-sm font-medium text-ink">Driving licence status</p>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
              <input
                type="radio"
                name="hasLicence"
                checked={!form.hasLicence}
                onChange={() => setForm((prev) => ({ ...prev, hasLicence: false }))}
              />
              I do not have a driving licence
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
              <input
                type="radio"
                name="hasLicence"
                checked={form.hasLicence}
                onChange={() => setForm((prev) => ({ ...prev, hasLicence: true }))}
              />
              I already have a driving licence
            </label>

            {form.hasLicence && (
              <div className="mt-2 space-y-2 pt-2 border-t border-border">
                <Field label="Licence number" error={errors.licenceNumber}>
                  <input
                    className={inputClass}
                    required
                    placeholder="e.g. MH12 20200012345"
                    value={form.licenceNumber}
                    onChange={set('licenceNumber')}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Licence class">
                    <select className={inputClass} value={form.licenceType} onChange={set('licenceType')}>
                      <option value="LMV">LMV (Car)</option>
                      <option value="MCWG">MCWG (Two-wheeler)</option>
                      <option value="LMV + MCWG">Car &amp; Two-wheeler</option>
                    </select>
                  </Field>
                  <Field label="Expiry date" error={errors.licenceExpiry}>
                    <input
                      type="date"
                      required
                      className={inputClass}
                      value={form.licenceExpiry}
                      onChange={set('licenceExpiry')}
                    />
                  </Field>
                </div>
              </div>
            )}
          </div>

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
