// Signed enrolment form (owner: Member B): consent tick + typed full name + drawn signature.
// The signature is saved on the learner's profile, so the profile must exist first.
// If time runs out, set REQUIRE_DRAWN_SIGNATURE to false. The tick and typed name still work.

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import SignatureCanvas from 'react-signature-canvas';
import Field from '../../components/shared/Field';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchMyProfile, saveConsent } from '../../services/learnerService';
import { friendlyError } from '../../borm/errors';
import { inputClass, dateTime } from '../../lib/bFormat';

const REQUIRE_DRAWN_SIGNATURE = true;

export default function EnrolForm() {
  const { data, loading, error, reload } = useLoad(async () => ({ profile: await fetchMyProfile() }));
  return (
    <PageState loading={loading} error={error} onRetry={reload}>
      {data && <EnrolBody profile={data.profile} />}
    </PageState>
  );
}

function EnrolBody({ profile }) {
  const [agreed, setAgreed] = useState(false);
  const [fullName, setFullName] = useState('');
  const [errors, setErrors] = useState({});
  const [signedAt, setSignedAt] = useState(profile?.consent_signed_at || null);
  const [saving, setSaving] = useState(false);

  const sigRef = useRef(null); // the signature pad
  const boxRef = useRef(null); // wrapper, used to match the canvas width to the screen
  const [width, setWidth] = useState(300);

  // A canvas needs real pixel width or the pen draws in the wrong place
  useEffect(() => {
    if (boxRef.current) setWidth(boxRef.current.clientWidth);
  }, []);

  // No profile yet: the form has nowhere to save, so send them to the profile page first
  if (!profile) {
    return (
      <div className="mx-auto max-w-md space-y-3 p-6 text-center">
        <h1 className="text-xl font-bold text-ink">Complete your profile first</h1>
        <p className="text-muted">The enrolment form is saved on your profile.</p>
        <Link to="/learner/profile" className="inline-block rounded-lg bg-primary px-5 py-2 text-white">
          Open profile
        </Link>
      </div>
    );
  }

  async function submit(e) {
    e.preventDefault();
    const found = {};
    if (!agreed) found.agreed = 'Please tick to agree';
    if (fullName.trim().length < 3) found.fullName = 'Type your full name';
    if (REQUIRE_DRAWN_SIGNATURE && sigRef.current?.isEmpty()) found.signature = 'Please draw your signature';
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    const signatureDataUrl =
      sigRef.current && !sigRef.current.isEmpty() ? sigRef.current.getCanvas().toDataURL('image/png') : '';
    try {
      const saved = await saveConsent(profile, { name: fullName.trim(), signatureDataUrl });
      setSignedAt(saved.consent_signed_at);
    } catch (err) {
      setErrors({ form: friendlyError(err) });
    } finally {
      setSaving(false);
    }
  }

  if (signedAt) {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <h1 className="text-2xl font-bold text-ink">Form signed</h1>
        <p className="mt-2 text-muted">Signed on {dateTime(signedAt)}.</p>
        <Link to="/learner/courses" className="mt-4 inline-block rounded-lg bg-primary px-5 py-2 text-white">
          Choose a course
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-lg space-y-4 p-4" noValidate>
      <h1 className="text-2xl font-bold text-ink">Enrolment form</h1>
      <p className="text-sm text-muted">
        By signing you agree to the school&apos;s rules: lessons cancelled within 3 hours still count, and fees are
        paid as per the course you choose.
      </p>

      <label className="flex items-start gap-2 text-ink">
        <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        I have read and agree to the terms.
      </label>
      {errors.agreed && <p className="text-sm text-danger">{errors.agreed}</p>}

      <Field label="Full name (type it)" error={errors.fullName}>
        <input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </Field>

      <div>
        <p className="mb-1 text-sm font-medium text-ink">Signature (draw with your finger)</p>
        <div ref={boxRef} className="overflow-hidden rounded-lg border border-border bg-surface">
          <SignatureCanvas ref={sigRef} penColor="#0F172A" canvasProps={{ width, height: 160 }} />
        </div>
        {errors.signature && <p className="mt-1 text-sm text-danger">{errors.signature}</p>}
        <button type="button" onClick={() => sigRef.current?.clear()} className="mt-2 text-sm text-primary">
          Clear signature
        </button>
      </div>

      {errors.form && <p className="text-sm text-danger">{errors.form}</p>}

      <button
        type="submit"
        disabled={saving}
        className="w-full rounded-lg bg-primary py-3 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
      >
        {saving ? 'Saving...' : 'Sign and submit'}
      </button>
    </form>
  );
}
