// Global React auth state backed by authService (never touches PocketBase or authStore).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './authContextValue';
import {
  currentUser,
  login as loginRequest,
  logout as logoutRequest,
  refreshSession,
  register as registerRequest,
  subscribe,
} from '../services/authService';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => currentUser());
  // Only block rendering while validating an existing stored session.
  const [loading, setLoading] = useState(() => Boolean(currentUser()));

  useEffect(() => {
    let active = true; // protects against React 19 StrictMode double-effect cleanup

    const unsubscribe = subscribe((nextUser) => {
      if (active) setUser(nextUser);
    });

    if (currentUser()) {
      refreshSession()
        .then((refreshed) => {
          if (active) setUser(refreshed);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const loggedIn = await loginRequest(email, password);
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const register = useCallback(async (details) => {
    const created = await registerRequest(details);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(() => {
    logoutRequest();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout }),
    [user, loading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
