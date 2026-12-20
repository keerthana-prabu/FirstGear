// Separate file so AuthContext.jsx exports only the AuthProvider component (fast-refresh safe).

import { createContext } from 'react';

export const AuthContext = createContext(null);
