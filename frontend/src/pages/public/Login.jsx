// Public login page using AuthContext (no PocketBase SDK imports).

import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Field from '../../components/shared/Field';
import PageState from '../../components/shared/PageState';
import useAuth from '../../hooks/useAuth';
import { getRoleHome } from '../../routes/navConfig';
import { inputClass } from '../../lib/bFormat';
import { loginErrorMessage } from '../../lib/authValidation';
import loginBg from '../../assets/login-bg.jpg';

function canRoleAccessPath(role, pathname) {
  if (!pathname || typeof pathname !== 'string') return false;
  if (pathname.startsWith('/learner')) return role === 'learner';
  if (pathname.startsWith('/admin')) return role === 'admin';
  if (pathname.startsWith('/instructor')) return role === 'instructor';
  if (pathname.startsWith('/parent')) return role === 'parent';
  return false;
}

export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <PageState loading />;
  if (user) return <Navigate to={getRoleHome(user.role)} replace />;

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setBusy(true);
    try {
      const loggedIn = await login(email.trim(), password);
      const from = location.state?.from;
      const fromPath = from?.pathname ? `${from.pathname}${from.search || ''}${from.hash || ''}` : '';
      const target = canRoleAccessPath(loggedIn.role, from?.pathname)
        ? fromPath
        : getRoleHome(loggedIn.role);
      navigate(target, { replace: true });
    } catch (err) {
      setError(loginErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="relative flex min-h-screen w-full items-center overflow-hidden bg-[#38d3f2] bg-cover bg-right bg-no-repeat"
      style={{ backgroundImage: `url(${loginBg})` }}
    >
      {/* Subtle tint on narrow mobile screens for clean contrast; transparent on desktop */}
      <div className="pointer-events-none absolute inset-0 bg-[#38d3f2]/45 md:bg-transparent" aria-hidden="true" />

      <div className="relative z-10 flex w-full justify-center px-5 py-10 sm:px-8 md:w-1/2 md:justify-center md:px-8 lg:px-14 xl:justify-start xl:pl-24">
        <div className="w-full max-w-[390px] rounded-2xl bg-white/95 p-7 shadow-xl ring-1 ring-black/5 backdrop-blur-sm sm:p-8">
          <div className="mb-1 text-sm font-bold tracking-wide text-primary">FirstGear</div>
          <h1 className="text-2xl font-bold text-ink">Log in</h1>
          <p className="mt-1 text-sm text-muted">Sign in to your FirstGear account.</p>

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <Field label="Email">
              <input
                className={inputClass}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>

            <Field label="Password">
              <input
                className={inputClass}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>

            {error && <p className="text-sm text-danger">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-primary py-3 font-medium text-white transition hover:bg-primary-dark disabled:opacity-50"
            >
              {busy ? 'Logging in...' : 'Log in'}
            </button>
          </form>

          <div className="mt-6 space-y-2 text-center text-sm text-muted">
            <p>
              New learner?{' '}
              <Link to="/register" className="font-medium text-primary hover:underline">
                Create an account
              </Link>
            </p>
            <p>
              Just browsing?{' '}
              <Link to="/enquiry" className="font-medium text-primary hover:underline">
                Send an enquiry
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
