// Adapter-agnostic authentication facade. Never exposes PocketBase authStore.

import { BaseModel } from './BaseModel.js';
import { BormAuthError } from './errors.js';

const AUTH_COLLECTION = 'users';

function stripExpanded(record) {
  if (!record) return null;
  const out = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === '_expanded') continue;
    out[key] = value;
  }
  return out;
}

export const bormAuth = {
  async login(email, password) {
    const record = await BaseModel.getAdapter().authWithPassword(AUTH_COLLECTION, email, password);
    return stripExpanded(record);
  },

  async register({ email, password, passwordConfirm, name = '', phone = '', dob = '' }) {
    const adapter = BaseModel.getAdapter();
    // Self-registration is always restricted to the learner role (enforced by PocketBase rule too).
    const payload = {
      email,
      password,
      passwordConfirm,
      name,
      phone,
      role: 'learner',
    };
    if (dob) {
      payload.dob = dob;
    }
    await adapter.create(AUTH_COLLECTION, payload);
    const record = await adapter.authWithPassword(AUTH_COLLECTION, email, password);
    return stripExpanded(record);
  },

  logout() {
    BaseModel.getAdapter().clearAuth();
  },

  async refresh() {
    const record = await BaseModel.getAdapter().authRefresh(AUTH_COLLECTION);
    return stripExpanded(record);
  },

  getCurrentUser() {
    const record = BaseModel.getAdapter().getAuthRecord();
    return stripExpanded(record);
  },

  requireUser() {
    const user = this.getCurrentUser();
    if (!user?.id) {
      throw new BormAuthError('Please log in first.');
    }
    return user;
  },

  onChange(callback) {
    return BaseModel.getAdapter().onAuthChange((record) => {
      callback(stripExpanded(record));
    });
  },
};
