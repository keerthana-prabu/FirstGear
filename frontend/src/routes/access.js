// Pure route-access decision helper (tested independently of React Router).

import { getRoleHome } from './navConfig.js';

export function getAccessDecision({ user, loading, allowedRoles } = {}) {
  if (loading) return { action: 'wait' };
  if (!user) return { action: 'login' };
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return { action: 'redirect', to: getRoleHome(user.role) };
  }
  return { action: 'allow' };
}
