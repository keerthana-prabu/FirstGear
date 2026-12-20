import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BaseModel } from '../BaseModel.js';
import { bormAuth } from '../auth.js';
import { BormAuthError } from '../errors.js';

function createAuthMockAdapter() {
  let current = null;
  const listeners = new Set();
  const created = [];

  return {
    created,
    async create(collection, data) {
      created.push({ collection, data });
      return { id: 'u9', ...data, _expanded: {} };
    },
    async authWithPassword(_collection, email) {
      current = { id: 'u9', email, name: 'Test User', role: 'learner', _expanded: {} };
      for (const cb of listeners) cb(current);
      return current;
    },
    async authRefresh() {
      return current;
    },
    clearAuth() {
      current = null;
      for (const cb of listeners) cb(null);
    },
    getAuthRecord() {
      return current;
    },
    onAuthChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}

describe('bormAuth', () => {
  it('supports login, register (forces learner role), requireUser, onChange, logout', async () => {
    const adapter = createAuthMockAdapter();
    BaseModel.setAdapter(adapter);

    assert.equal(bormAuth.getCurrentUser(), null);
    assert.throws(() => bormAuth.requireUser(), BormAuthError);
    assert.throws(() => bormAuth.requireUser(), /Please log in first\./);

    const events = [];
    const unsub = bormAuth.onChange((u) => events.push(u));

    const registered = await bormAuth.register({
      email: 'new@fg.test',
      password: 'password123',
      passwordConfirm: 'password123',
      name: 'New Learner',
      phone: '9876543210',
    });
    assert.equal(adapter.created[0].collection, 'users');
    assert.equal(adapter.created[0].data.role, 'learner');
    assert.equal(registered.email, 'new@fg.test');
    assert.equal('_expanded' in registered, false);

    assert.equal(bormAuth.requireUser().id, 'u9');

    bormAuth.logout();
    assert.equal(bormAuth.getCurrentUser(), null);

    unsub();
    await bormAuth.login('again@fg.test', 'pw');
    assert.equal(events.length, 2);
    assert.equal(events[0].email, 'new@fg.test');
    assert.equal(events[1], null);
  });
});
