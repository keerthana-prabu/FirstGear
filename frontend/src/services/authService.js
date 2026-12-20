// Application-level auth helpers wrapping bormAuth.

import { bormAuth, BormAuthError } from '../borm/index.js';

export function login(email, password) {
  return bormAuth.login(email, password);
}

export function register(details) {
  return bormAuth.register(details);
}

export function logout() {
  return bormAuth.logout();
}

export function currentUser() {
  return bormAuth.getCurrentUser();
}

export function currentUserName() {
  return bormAuth.getCurrentUser()?.name || '';
}

export function requireUserId() {
  return bormAuth.requireUser().id;
}

// Validate the stored token against the server.
// Only an auth failure (401) logs the user out; network/offline errors keep the local session.
export async function refreshSession() {
  try {
    return await bormAuth.refresh();
  } catch (err) {
    if (err instanceof BormAuthError) {
      bormAuth.logout();
      return null;
    }
    return bormAuth.getCurrentUser();
  }
}

export function subscribe(callback) {
  return bormAuth.onChange(callback);
}
