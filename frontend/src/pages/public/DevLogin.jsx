// TEMPORARY login page so you can test your pages before A's real Login exists (owner: Member B).
// Delete this file and its route once A's Login.jsx is in.
// First create a learner in the PocketBase admin page (users collection, role = learner).

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as pbModule from '../../lib/pb';
import Field from '../../components/shared/Field';
import { inputClass } from '../../lib/bFormat';
import { friendlyError } from '../../lib/memberBApi';

const pb = pbModule.default ?? pbModule.pb;

export default function DevLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await pb.collection('users').authWithPassword(email.trim(), password);
      navigate('/learner/dashboard');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-2xl font-bold text-ink">Dev login</h1>
      <p className="text-sm text-muted">Temporary page for testing. Logged in as: {pb.authStore.record?.email || 'nobody'}</p>
      <Field label="Email">
        <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password">
        <input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-primary py-3 text-white disabled:opacity-50">
        {busy ? 'Logging in...' : 'Log in'}
      </button>
      <button type="button" onClick={() => { pb.authStore.clear(); navigate(0); }} className="text-sm text-muted underline">
        Log out
      </button>
    </form>
  );
}
