// Learner profile + document upload (owner: Member B).
// Upload ID, address proof and photo once; they are reused for every later enrolment.
// Admin verifies or rejects (with a reason). Nothing can be booked until verified.

import { useState } from 'react';
import Field from '../../components/shared/Field';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { currentUserName } from '../../services/authService';
import { fetchMyProfile, saveProfile, fileUrl } from '../../services/learnerService';
import { friendlyError } from '../../borm/errors';
import { inputClass, badgeClass } from '../../lib/bFormat';
import { validateLearnerDob, parseISODate, todayIST } from '../../lib/authValidation';

const MAX_MB = 5;
const statusInfo = {
  pending: { tone: 'warning', text: 'Pending verification' },
  verified: { tone: 'success', text: 'Verified' },
  rejected: { tone: 'danger', text: 'Rejected' },
};
const docs = [
  ['id_proof', 'ID proof (Aadhaar, PAN, etc.)'],
  ['address_proof', 'Address proof'],
  ['photo', 'Passport-size photo'],
];

export default function Profile() {
  const { data, loading, error, reload } = useLoad(async () => ({ profile: await fetchMyProfile() }));
  return (
    <PageState loading={loading} error={error} onRetry={reload}>
      {data && <ProfileForm initial={data.profile} />}
    </PageState>
  );
}

function ProfileForm({ initial }) {
  const [profile, setProfile] = useState(initial); // null until the first save
  const [form, setForm] = useState({
    dob: initial?.dob ? initial.dob.slice(0, 10) : '', // "2000-01-31 00:00:00.000Z" -> "2000-01-31"
    address: initial?.address || '',
    has_licence: Boolean(initial?.has_licence),
    licence_number: initial?.licence_number || '',
    licence_type: initial?.licence_type || 'LMV',
    licence_expiry: initial?.licence_expiry ? initial.licence_expiry.slice(0, 10) : '',
  });
  const [files, setFiles] = useState({ id_proof: null, address_proof: null, photo: null });
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | saving | saved | error
  const [saveError, setSaveError] = useState('');

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  // Check the file type and size as soon as it is chosen
  function pickFile(key) {
    return (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const okType = file.type.startsWith('image/') || file.type === 'application/pdf';
      if (!okType) return setErrors({ ...errors, [key]: 'Choose an image or PDF' });
      if (file.size > MAX_MB * 1024 * 1024) return setErrors({ ...errors, [key]: `File must be under ${MAX_MB} MB` });
      setErrors({ ...errors, [key]: '' });
      setFiles({ ...files, [key]: file });
    };
  }

  async function submit(e) {
    e.preventDefault();
    const found = {};
    if (!form.has_licence || form.dob) {
      const dobCheck = validateLearnerDob(form.dob, new Date(), { required: !form.has_licence });
      if (!dobCheck.ok) found.dob = dobCheck.message;
    }
    if (form.has_licence) {
      if (form.licence_number.trim().length < 4) {
        found.licence_number = 'Enter your valid driving licence number';
      }
      const exp = parseISODate(form.licence_expiry);
      if (!exp) {
        found.licence_expiry = 'Enter your driving licence expiry date';
      } else if (exp.date < todayIST()) {
        found.licence_expiry = 'Your driving licence has expired';
      }
    }
    if (!form.has_licence) {
      if (form.address.trim().length < 5) found.address = 'Enter your address';
      // A document counts as done if it is already uploaded OR a new file was chosen
      for (const [key] of docs) {
        if (!files[key] && !profile?.[key]) found[key] = 'Please upload this document';
      }
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setStatus('saving');
    try {
      const saved = await saveProfile(profile, {
        dob: form.dob,
        address: form.address.trim(),
        files,
        has_licence: form.has_licence,
        licence_number: form.has_licence ? form.licence_number.trim() : '',
        licence_type: form.has_licence ? form.licence_type : '',
        licence_expiry: form.has_licence ? form.licence_expiry : '',
      });
      setProfile(saved);
      setFiles({ id_proof: null, address_proof: null, photo: null });
      setStatus('saved');
    } catch (err) {
      setSaveError(friendlyError(err));
      setStatus('error');
    }
  }

  const info = statusInfo[profile?.verification_status] || { tone: 'neutral', text: 'Not submitted' };

  return (
    <form onSubmit={submit} className="mx-auto max-w-lg space-y-4 p-4" noValidate>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-ink">My profile</h1>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${badgeClass[info.tone]}`}>{info.text}</span>
      </div>

      {profile?.verification_status === 'rejected' && (
        <p className="rounded-lg bg-danger/10 p-3 text-sm text-danger">
          Rejected: {profile.reject_reason || 'please upload clearer documents'}. Upload again below.
        </p>
      )}

      <p className="text-ink">{currentUserName()}</p>

      <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
        <p className="text-sm font-semibold text-ink">Driving licence status</p>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input
            type="radio"
            name="profileHasLicence"
            checked={!form.has_licence}
            onChange={() => setForm({ ...form, has_licence: false })}
          />
          I do not have a driving licence
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input
            type="radio"
            name="profileHasLicence"
            checked={form.has_licence}
            onChange={() => setForm({ ...form, has_licence: true })}
          />
          I already have a driving licence
        </label>

        {form.has_licence && (
          <div className="mt-2 space-y-3 border-t border-border pt-3">
            <p className="text-xs text-muted">
              As an existing licence holder, you can book 1-hour refresher and practice lessons directly without completing the new-learner KYC/LL process.
            </p>
            <Field label="Licence number" error={errors.licence_number}>
              <input
                className={inputClass}
                placeholder="e.g. MH12 20200012345"
                value={form.licence_number}
                onChange={set('licence_number')}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Licence class">
                <select className={inputClass} value={form.licence_type} onChange={set('licence_type')}>
                  <option value="LMV">LMV (Car)</option>
                  <option value="MCWG">MCWG (Two-wheeler)</option>
                  <option value="LMV + MCWG">Car &amp; Two-wheeler</option>
                </select>
              </Field>
              <Field label="Expiry date" error={errors.licence_expiry}>
                <input
                  type="date"
                  className={inputClass}
                  value={form.licence_expiry}
                  onChange={set('licence_expiry')}
                />
              </Field>
            </div>
          </div>
        )}
      </div>

      <Field label="Date of birth" error={errors.dob}>
        <input type="date" className={inputClass} value={form.dob} onChange={set('dob')} />
      </Field>

      <Field label="Address" error={errors.address}>
        <textarea className={inputClass} rows={2} value={form.address} onChange={set('address')} />
      </Field>

      {docs.map(([key, label]) => (
        <Field
          key={key}
          label={label}
          error={errors[key]}
          hint={
            files[key]
              ? `Selected: ${files[key].name}`
              : profile?.[key]
                ? 'Already uploaded. Choose a file only to replace it.'
                : 'Image or PDF, up to 5 MB'
          }
        >
          <input type="file" accept="image/*,application/pdf" onChange={pickFile(key)} className="block w-full text-sm text-ink" />
          {profile?.[key] && (
            <a href={fileUrl(profile, profile[key])} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-primary">
              View uploaded file
            </a>
          )}
        </Field>
      ))}

      {status === 'saved' && (
        <p className="text-sm text-success">
          {form.has_licence ? 'Profile and licence details saved.' : 'Saved. The school will verify your documents.'}
        </p>
      )}
      {status === 'error' && <p className="text-sm text-danger">{saveError}</p>}

      <button
        type="submit"
        disabled={status === 'saving'}
        className="w-full rounded-lg bg-primary py-3 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
      >
        {status === 'saving'
          ? 'Saving...'
          : form.has_licence
            ? 'Save profile & licence details'
            : 'Save and submit for verification'}
      </button>
    </form>
  );
}
