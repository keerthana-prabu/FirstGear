import { useEffect, useState } from 'react';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import {
  fetchLearnerProfiles,
  fetchParentAccounts,
  linkParentToProfile,
  learnerDocUrl,
  approveLearnerProfile,
  rejectLearnerProfile,
} from '../../services/adminService';
import { inputClass, badgeClass } from '../../lib/bFormat';
import { friendlyError } from '../../borm/errors';

const FILTERS = ['pending', 'verified', 'rejected', ''];
const TONE = { pending: 'warning', verified: 'success', rejected: 'danger' };

export default function Learners() {
  const [statusFilter, setStatusFilter] = useState('');
  const { data: profiles, loading, error, reload } = useLoad(
    () => fetchLearnerProfiles(statusFilter),
    [statusFilter],
  );
  const [selected, setSelected] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [parentSearch, setParentSearch] = useState('');
  const [selectedParentId, setSelectedParentId] = useState('');
  const [parentOptions, setParentOptions] = useState([]);
  const [parentLoading, setParentLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [modalError, setModalError] = useState('');
  const [busy, setBusy] = useState(false);

  // Close review dialog on Escape key.
  useEffect(() => {
    if (!selected) return;
    function onKeyDown(e) {
      if (e.key === 'Escape' && !busy) setSelected(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, busy]);

  // Fetch matching parent accounts whenever the review modal is open or search changes.
  useEffect(() => {
    if (!selected) return;
    let active = true;
    fetchParentAccounts(parentSearch)
      .then((items) => {
        if (active) setParentOptions(items);
      })
      .catch(() => {
        if (active) setParentOptions([]);
      })
      .finally(() => {
        if (active) setParentLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selected, parentSearch]);

  function openReview(profile) {
    setSelected(profile);
    setRejectReason(profile.reject_reason || '');
    setParentSearch('');
    setParentLoading(true);
    setSelectedParentId(profile.parent || '');
    setModalError('');
  }

  async function approve(profile) {
    setBusy(true);
    setNotice(null);
    setModalError('');
    try {
      await approveLearnerProfile(profile);
      setNotice({ type: 'success', text: `Approved ${profile.userName}.` });
      setSelected(null);
      reload();
    } catch (err) {
      setModalError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function reject(profile) {
    setBusy(true);
    setNotice(null);
    setModalError('');
    try {
      await rejectLearnerProfile(profile.id, rejectReason);
      setNotice({ type: 'success', text: `Rejected ${profile.userName}.` });
      setSelected(null);
      setRejectReason('');
      reload();
    } catch (err) {
      setModalError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkParent(parentId) {
    if (!selected) return;
    setBusy(true);
    setNotice(null);
    setModalError('');
    try {
      const updated = await linkParentToProfile({ profileId: selected.id, parentId });
      setSelected({
        ...selected,
        parent: updated.parentId,
        parentName: updated.parentName,
        parentEmail: updated.parentEmail,
      });
      setSelectedParentId(updated.parentId);
      setNotice({
        type: 'success',
        text: updated.parentId
          ? `Linked ${updated.parentName} to ${selected.userName}.`
          : `Unlinked parent from ${selected.userName}.`,
      });
      reload();
    } catch (err) {
      setModalError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Learners</h1>
          <p className="text-sm text-muted">
            Review KYC documents and manage linked parent accounts
            {profiles ? ` · Showing ${profiles.length} learner${profiles.length === 1 ? '' : 's'}` : ''}
          </p>
        </div>
        <select
          aria-label="Filter learners by verification status"
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          {FILTERS.map((f) => (
            <option key={f || 'all'} value={f}>{f ? f : 'All statuses'}</option>
          ))}
        </select>
      </div>

      {notice && (
        <p
          role="status"
          className={`rounded-lg p-3 text-sm font-medium ${notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}
        >
          {notice.text}
        </p>
      )}

      <PageState loading={loading} error={error} onRetry={reload}>
        {profiles?.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No learner profiles found for this filter.
          </p>
        ) : (
          <div className="space-y-3">
            {profiles?.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
                <div className="space-y-0.5">
                  <p className="font-semibold text-ink">{p.userName}</p>
                  <p className="text-sm text-muted">
                    {p.userEmail} {p.userPhone ? `· ${p.userPhone}` : ''} · Stage: {(p.stage || '—').replaceAll('_', ' ')}
                  </p>
                  {p.parentName && (
                    <p className="text-xs text-primary">Parent: {p.parentName}{p.parentEmail ? ` (${p.parentEmail})` : ''}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass[TONE[p.verification_status] || 'neutral']}`}>
                    {p.verification_status || 'unknown'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openReview(p)}
                    className="rounded-lg border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
                  >
                    Review
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageState>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-learner-title"
            className="max-h-[90vh] w-full max-w-lg space-y-5 overflow-y-auto rounded-xl bg-surface p-5 shadow-lg"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="review-learner-title" className="text-lg font-semibold text-ink">{selected.userName}</h2>
                <p className="text-sm text-muted">{selected.userEmail} · {selected.userPhone || 'No phone'}</p>
              </div>
              <button
                type="button"
                aria-label="Close review dialog"
                onClick={() => setSelected(null)}
                className="rounded px-2 text-xl text-muted hover:text-ink"
              >
                ×
              </button>
            </div>

            {modalError && (
              <p role="alert" className="rounded-lg bg-danger/10 p-2.5 text-sm text-danger">
                {modalError}
              </p>
            )}

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-ink">Profile &amp; KYC documents</h3>
              <div className="space-y-1 text-sm text-ink">
                <p>DOB: {selected.dob ? selected.dob.slice(0, 10) : '—'}</p>
                <p>Address: {selected.address || '—'}</p>
                <p>Stage: {(selected.stage || '—').replaceAll('_', ' ')}</p>
                <p>Consent: {selected.consent_name || 'Not signed'}</p>
              </div>

              <div className="flex flex-wrap gap-2 text-sm">
                {['id_proof', 'address_proof', 'photo', 'signature'].map((field) =>
                  selected[field] ? (
                    <a
                      key={field}
                      href={learnerDocUrl(selected, selected[field])}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-border px-3 py-1.5 text-primary hover:border-primary"
                    >
                      View {field.replace('_', ' ')}
                    </a>
                  ) : null,
                )}
              </div>

              <Field label="Rejection reason (required when rejecting)">
                <input
                  className={inputClass}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Blurry ID proof"
                />
              </Field>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => approve(selected)}
                  className="flex-1 rounded-lg bg-success py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => reject(selected)}
                  className="flex-1 rounded-lg bg-danger py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </section>

            <section className="space-y-3 border-t border-border pt-4">
              <div>
                <h3 className="text-sm font-semibold text-ink">Linked parent account</h3>
                <p className="text-xs text-muted">
                  Current: {selected.parentName ? `${selected.parentName} (${selected.parentEmail})` : 'None linked'}
                </p>
              </div>

              <Field label="Search parent accounts">
                <input
                  className={inputClass}
                  value={parentSearch}
                  onChange={(e) => {
                    setParentLoading(true);
                    setParentSearch(e.target.value);
                  }}
                  placeholder="Search by name or email"
                />
              </Field>

              <Field label="Select parent account">
                <select
                  className={inputClass}
                  value={selectedParentId}
                  onChange={(e) => setSelectedParentId(e.target.value)}
                  disabled={parentLoading}
                >
                  <option value="">{parentLoading ? 'Loading parents...' : 'Select a parent account'}</option>
                  {parentOptions.map((parent) => (
                    <option key={parent.id} value={parent.id}>
                      {parent.name} ({parent.email})
                    </option>
                  ))}
                </select>
              </Field>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy || !selectedParentId || selectedParentId === selected.parent}
                  onClick={() => handleLinkParent(selectedParentId)}
                  className="flex-1 rounded-lg bg-primary py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Link parent
                </button>
                {selected.parent && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLinkParent('')}
                    className="rounded-lg border border-danger px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                  >
                    Unlink
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
