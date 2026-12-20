// Learner profile, KYC document upload, and consent signature service.
// Verification status, reject_reason, and stage are enforced server-side (fg_security.pb.js).

import { LearnerProfile } from '../borm/index.js';
import { requireUserId } from './authService.js';

// A learner has at most one profile (unique index on `user`). Returns null if none yet.
export async function fetchMyProfile() {
  const profile = await LearnerProfile.findFirst({
    where: { user: requireUserId() },
  });
  return profile ? profile.toJSON() : null;
}

export function fileUrl(record, filename) {
  return filename ? LearnerProfile.fileUrl(record, filename) : '';
}

// Create or update the profile. Files must be sent as FormData.
// Server automatically sets initial verification_status/stage on create and resets
// verification_status to "pending" when new KYC documents are uploaded or after rejection.
export async function saveProfile(existing, { dob, address, files }) {
  const fd = new FormData();
  fd.append('dob', dob);
  fd.append('address', address);
  for (const [key, file] of Object.entries(files || {})) {
    if (file) {
      fd.append(key, file);
    }
  }

  if (existing) {
    const updated = await LearnerProfile.update(existing.id, fd);
    return updated.toJSON();
  }

  fd.append('user', requireUserId());
  const created = await LearnerProfile.create(fd);
  return created.toJSON();
}

// Consent tick + typed name + drawn signature (a PNG made from the canvas).
export async function saveConsent(profile, { name, signatureDataUrl }) {
  if (!profile) throw new Error('Please complete your profile first, then sign the form.');
  const fd = new FormData();
  fd.append('consent_name', name);
  fd.append('consent_signed_at', new Date().toISOString());
  if (signatureDataUrl) {
    const blob = await (await fetch(signatureDataUrl)).blob();
    fd.append('signature', new File([blob], 'signature.png', { type: 'image/png' }));
  }
  const updated = await LearnerProfile.update(profile.id, fd);
  return updated.toJSON();
}
