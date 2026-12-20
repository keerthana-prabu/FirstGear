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
    if (!form.dob) found.dob = 'Enter your date of birth';
    if (form.address.trim().length < 5) found.address = 'Enter your address';
    // A document counts as done if it is already uploaded OR a new file was chosen
    for (const [key] of docs) {
      if (!files[key] && !profile?.[key]) found[key] = 'Please upload this document';
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setStatus('saving');
    try {
      const saved = await saveProfile(profile, { dob: form.dob, address: form.address.trim(), files });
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

      {status === 'saved' && <p className="text-sm text-success">Saved. The school will verify your documents.</p>}
      {status === 'error' && <p className="text-sm text-danger">{saveError}</p>}

      <button
        type="submit"
        disabled={status === 'saving'}
        className="w-full rounded-lg bg-primary py-3 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
      >
        {status === 'saving' ? 'Saving...' : 'Save and submit for verification'}
      </button>
    </form>
  );
}
