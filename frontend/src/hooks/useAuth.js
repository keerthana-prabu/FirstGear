// Consumer hook for AuthContext. Throws clearly if called outside <AuthProvider>.

import { useContext } from 'react';
import { AuthContext } from '../context/authContextValue';

export default function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an <AuthProvider>.');
  }
  return ctx;
}
