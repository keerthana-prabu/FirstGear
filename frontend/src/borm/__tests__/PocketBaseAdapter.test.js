import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PocketBaseAdapter, normalizeRecord } from '../PocketBaseAdapter.js';
import { BormNotFoundError, BormValidationError } from '../errors.js';

function createFakeClient() {
  const calls = [];
  const listeners = new Set();
  const store = {
    record: null,
    isValid: false,
    clear() {
      this.record = null;
      this.isValid = false;
      for (const cb of listeners) cb('', null);
    },
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };

  const client = {
    authStore: store,
    filter(expression, params) {
      calls.push({ op: 'filter', expression, params });
      return `BOUND(${expression};${JSON.stringify(params)})`;
    },
    files: {
      getURL(record, filename, opts) {
        calls.push({ op: 'getURL', record, filename, opts });
        return `https://files.test/${record.collectionName}/${record.id}/${filename}${opts?.thumb ? `?thumb=${opts.thumb}` : ''}`;
      },
    },
    async send(path, opts) {
      calls.push({ op: 'send', path, opts });
      if (path === '/api/fail') throw { status: 403, response: { message: 'Forbidden' } };
      return { ok: true, path, query: opts.query, body: opts.body };
    },
    collection(name) {
      return {
        async create(data, opts) {
          calls.push({ op: 'create', name, data, opts });
          if (data?.__fail400) {
            throw { status: 400, response: { message: 'Bad', data: { name: { message: 'Required' } } } };
          }
          return { id: 'c1', collectionId: 'col1', collectionName: name, name: data.name || 'ok', created: '2026-01-01', updated: '2026-01-01' };
        },
        async getOne(id, opts) {
          calls.push({ op: 'getOne', name, id, opts });
          if (id === 'missing') throw { status: 404, response: { message: 'Not found' } };
          return { id, collectionId: 'col1', collectionName: name, title: 'Found', created: '2026-01-01', updated: '2026-01-01' };
        },
        async getList(page, perPage, opts) {
          calls.push({ op: 'getList', name, page, perPage, opts });
          if (opts?.filter?.includes('empty')) {
            return { items: [], page, perPage, totalItems: 0, totalPages: 0 };
          }
          return {
            items: [{ id: 'l1', collectionId: 'col1', collectionName: name, status: 'booked', created: '2026-01-01', updated: '2026-01-01' }],
            page,
            perPage,
            totalItems: 1,
            totalPages: 1,
          };
        },
        async getFullList(opts) {
          calls.push({ op: 'getFullList', name, opts });
          return [{ id: 'f1', collectionId: 'col1', collectionName: name, name: 'All' }];
        },
        async update(id, data, opts) {
          calls.push({ op: 'update', name, id, data, opts });
          return { id, collectionId: 'col1', collectionName: name, ...data };
        },
        async delete(id) {
          calls.push({ op: 'delete', name, id });
          return true;
        },
        async authWithPassword(email, password) {
          calls.push({ op: 'authWithPassword', name, email, password });
          const rec = { id: 'u1', collectionId: 'users', collectionName: 'users', email, name: 'Alice', role: 'learner' };
          store.record = rec;
          store.isValid = true;
          for (const cb of listeners) cb('tok', rec);
          return { token: 'tok', record: rec };
        },
        async authRefresh() {
          calls.push({ op: 'authRefresh', name });
          return { token: 'tok2', record: store.record };
        },
      };
    },
  };

  return { client, calls, store };
}

describe('normalizeRecord', () => {
  it('strips collectionId/Name and converts expand recursively including arrays', () => {
    const raw = {
      id: 'l1',
      collectionId: 'lessonscol',
      collectionName: 'lessons',
      date: '2026-12-20',
      start_time: '07:15',
      expand: {
        instructor: {
          id: 'i1',
          collectionId: 'instcol',
          collectionName: 'instructors',
          expand: {
            user: { id: 'u2', collectionId: 'users', collectionName: 'users', name: 'Meena' },
          },
        },
        tags: [
          { id: 't1', collectionId: 'tagcol', collectionName: 'tags', label: 'A' },
        ],
      },
    };
    const norm = normalizeRecord(raw);
    assert.equal('collectionId' in norm, false);
    assert.equal('collectionName' in norm, false);
    assert.equal('expand' in norm, false);
    assert.equal(norm.date, '2026-12-20');
    assert.equal(norm._expanded.instructor.id, 'i1');
    assert.equal('collectionName' in norm._expanded.instructor, false);
    assert.equal(norm._expanded.instructor._expanded.user.name, 'Meena');
    assert.equal(norm._expanded.tags[0].label, 'A');
  });
});

describe('PocketBaseAdapter', () => {
  it('passes plain objects and exact FormData instance through on create/update', async () => {
    const { client, calls } = createFakeClient();
    const adapter = new PocketBaseAdapter({ client });

    const created = await adapter.create('courses', { name: 'Car' }, { expand: ['a'] });
    assert.equal(created.name, 'Car');
    assert.equal('collectionName' in created, false);

    const fd = new FormData();
    fd.append('address', 'Pune');
    await adapter.create('learner_profiles', fd);
    assert.equal(calls.at(-1).data, fd);

    const fd2 = new FormData();
    fd2.append('consent_name', 'Alice');
    await adapter.update('learner_profiles', 'p1', fd2);
    assert.equal(calls.at(-1).data, fd2);
  });

  it('handles getOne, 404 mapping, getFirst, getList, getFullList, delete', async () => {
    const { client, calls } = createFakeClient();
    const adapter = new PocketBaseAdapter({ client });

    const one = await adapter.getOne('courses', 'c1');
    assert.equal(one.id, 'c1');
    await assert.rejects(() => adapter.getOne('courses', 'missing'), BormNotFoundError);

    const firstNull = await adapter.getFirst('lessons', { where: { status: 'empty' } });
    assert.equal(firstNull, null);
    assert.equal(calls.find((c) => c.op === 'getList').page, 1);
    assert.equal(calls.find((c) => c.op === 'getList').perPage, 1);

    const list = await adapter.getList('lessons', { where: { status: 'booked' }, sort: '-created' });
    assert.equal(list.items.length, 1);
    assert.equal(list.totalItems, 1);
    assert.equal(list.totalPages, 1);
    assert.ok(calls.some((c) => c.op === 'filter'));

    const all = await adapter.getFullList('courses', { sort: 'created' });
    assert.equal(all.length, 1);

    const deleted = await adapter.delete('courses', 'c1');
    assert.equal(deleted, true);
  });

  it('maps SDK validation errors', async () => {
    const { client } = createFakeClient();
    const adapter = new PocketBaseAdapter({ client });
    await assert.rejects(() => adapter.create('courses', { __fail400: true }), BormValidationError);
  });

  it('builds file URLs safely and handles empty filename', () => {
    const { client } = createFakeClient();
    const adapter = new PocketBaseAdapter({ client });
    assert.equal(adapter.getFileUrl('learner_profiles', 'p1', ''), '');
    assert.equal(
      adapter.getFileUrl('learner_profiles', 'p1', 'id.png', { thumb: '100x100' }),
      'https://files.test/learner_profiles/p1/id.png?thumb=100x100',
    );
  });

  it('handles auth methods, normalization, and unsubscribe without exposing authStore', async () => {
    const { client } = createFakeClient();
    const adapter = new PocketBaseAdapter({ client });
    const events = [];
    const unsub = adapter.onAuthChange((rec) => events.push(rec));

    const user = await adapter.authWithPassword('users', 'a@b.com', 'secret');
    assert.equal(user.email, 'a@b.com');
    assert.equal('collectionName' in user, false);
    assert.equal('authStore' in user, false);
    assert.equal(adapter.isAuthenticated(), true);
    assert.equal(adapter.getAuthRecord().id, 'u1');

    const refreshed = await adapter.authRefresh('users');
    assert.equal(refreshed.id, 'u1');

    unsub();
    adapter.clearAuth();
    assert.equal(adapter.isAuthenticated(), false);
    assert.equal(adapter.getAuthRecord(), null);
    assert.equal(events.length, 1);
    assert.equal(events[0].name, 'Alice');
  });

  it('handles request() using client.send and maps errors', async () => {
    const { client, calls } = createFakeClient();
    const adapter = new PocketBaseAdapter({ client });
    const res = await adapter.request('/api/fg/availability', { method: 'GET', query: { date: '2026-12-20' } });
    assert.equal(res.ok, true);
    assert.equal(calls.at(-1).op, 'send');
    assert.deepEqual(calls.at(-1).opts, { method: 'GET', query: { date: '2026-12-20' } });

    await assert.rejects(() => adapter.request('/api/fail', { method: 'POST', body: { x: 1 } }), { status: 403 });
  });

  it('constructs with no injected client under plain Node (import.meta.env guard)', () => {
    const adapter = new PocketBaseAdapter();
    assert.equal(adapter.isAuthenticated(), false);
    assert.equal(adapter.getAuthRecord(), null);
  });
});
