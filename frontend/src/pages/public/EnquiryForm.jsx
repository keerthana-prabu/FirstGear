// Public enquiry form (owner: Member B). Anyone can submit, no login needed.
// Saves to the `enquiries` collection (PocketBase rule: public can only create).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import Field from '../../components/shared/Field';
import { inputClass } from '../../lib/bFormat';
import { createEnquiry } from '../../services/enquiryService';
import { friendlyError } from '../../borm/errors';

const emptyForm = {
  name: '',
  phone: '',
  email: '',
  vehicle_type: 'car',
  has_learner_licence: false,
  preferred_time: 'morning',
  pickup_address: '',
  message: '',
};

// Returns an object like { phone: 'message' }. Empty object means the form is valid.
function validate(f) {
  const errors = {};
  if (f.name.trim().length < 2) errors.name = 'Please enter your name';
  if (!/^[6-9]\d{9}$/.test(f.phone.trim())) errors.phone = 'Enter a 10-digit mobile number';
  if (f.email && !/^\S+@\S+\.\S+$/.test(f.email.trim())) errors.email = 'Enter a valid email';
  return errors;
}

export default function EnquiryForm() {
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | saving | done | error
  const [submitError, setSubmitError] = useState('');

  // One change handler for every field (checkboxes use `checked`, others use `value`)
  const set = (key) => (e) =>
    setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function submit(e) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return; // stop, show the errors

    setStatus('saving');
    try {
      // trim the text fields, and tag where the enquiry came from
      await createEnquiry({
        ...form,
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        source: 'web',
        status: 'new',
      });
      setStatus('done');
    } catch (err) {
      setSubmitError(friendlyError(err));
      setStatus('error');
    }
  }

  // Thank you screen
  if (status === 'done') {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <h1 className="text-2xl font-bold text-ink">Thank you!</h1>
        <p className="mt-2 text-muted">We have your enquiry and will call you soon.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/" className="rounded-lg bg-primary px-5 py-2 text-white hover:bg-primary-dark">
            Back to home
          </Link>
          <button
            onClick={() => {
              setForm(emptyForm);
              setStatus('idle');
            }}
            className="rounded-lg border border-border px-5 py-2 text-ink"
          >
            Send another
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-lg space-y-4 p-4" noValidate>
      <h1 className="text-2xl font-bold text-ink">Enquire about a course</h1>
      <p className="text-muted">Tell us a little about you and we will get back to you.</p>

      <Field label="Full name" error={errors.name}>
        <input className={inputClass} value={form.name} onChange={set('name')} />
      </Field>

      <Field label="Mobile number" error={errors.phone} hint="10 digits">
        <input className={inputClass} inputMode="numeric" maxLength={10} value={form.phone} onChange={set('phone')} />
      </Field>

      <Field label="Email (optional)" error={errors.email}>
        <input className={inputClass} type="email" value={form.email} onChange={set('email')} />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="I want to learn">
          <select className={inputClass} value={form.vehicle_type} onChange={set('vehicle_type')}>
            <option value="car">Car</option>
            <option value="scooter">Two-wheeler</option>
          </select>
        </Field>
        <Field label="Preferred time">
          <select className={inputClass} value={form.preferred_time} onChange={set('preferred_time')}>
            <option value="morning">Morning</option>
            <option value="afternoon">Afternoon</option>
            <option value="evening">Evening</option>
          </select>
        </Field>
      </div>

      <label className="flex items-center gap-2 text-ink">
        <input type="checkbox" checked={form.has_learner_licence} onChange={set('has_learner_licence')} />
        I already have a learner&apos;s licence
      </label>

      <Field label="Pick-up address (optional)">
        <input className={inputClass} value={form.pickup_address} onChange={set('pickup_address')} />
      </Field>

      <Field label="Message (optional)">
        <textarea className={inputClass} rows={3} value={form.message} onChange={set('message')} />
      </Field>

      {status === 'error' && <p className="text-sm text-danger">{submitError}</p>}

      <button
        type="submit"
        disabled={status === 'saving'}
        className="w-full rounded-lg bg-primary py-3 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
      >
        {status === 'saving' ? 'Sending...' : 'Send enquiry'}
      </button>
    </form>
  );
}
