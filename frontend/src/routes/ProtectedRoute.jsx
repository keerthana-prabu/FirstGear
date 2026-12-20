// Route guard using getAccessDecision.
// NOTE: Client-side role checks are a UX convenience only.
// Real authorization and data protection are enforced by PocketBase API rules.

import { Navigate, Outlet, useLocation } from 'react-router-dom';
import PageState from '../components/shared/PageState';
import useAuth from '../hooks/useAuth';
import { getAccessDecision } from './access';

export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const decision = getAccessDecision({ user, loading, allowedRoles: roles });

  if (decision.action === 'wait') {
    return <PageState loading />;
  }

  if (decision.action === 'login') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (decision.action === 'redirect') {
    return <Navigate to={decision.to} replace />;
  }

  return children ?? <Outlet />;
}
