import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BaseModel } from '../BaseModel.js';
import { BormNotFoundError, BormValidationError } from '../errors.js';
import { Lesson, Instructor, User, LearnerProfile } from '../models/index.js';

function createMockAdapter() {
  const calls = [];
  const data = {
    lessons: {
      l1: {
        id: 'l1',
        created: '2026-01-01',
        updated: '2026-01-01',
        learner: 'u1',
        instructor: 'i1',
        status: 'booked',
        date: '2026-12-20',
        start_time: '07:15',
        _expanded: {
          instructor: {
            id: 'i1',
            user: 'u2',
            gender: 'female',
            _expanded: {
              user: { id: 'u2', email: 'meena@fg.test', name: 'Meena', role: 'instructor', _expanded: {} },
            },
          },
        },
      },
    },
    learner_profiles: {},
  };

  return {
    calls,
    async create(collection, payload, options) {
      calls.push({ op: 'create', collection, payload, options });
      const rec = { id: 'new1', created: '2026-01-02', updated: '2026-01-02', ...(payload instanceof FormData ? { address: payload.get('address') } : payload), _expanded: {} };
      return rec;
    },
    async getOne(collection, id) {
      const rec = data[collection]?.[id];
      if (!rec) throw new BormNotFoundError('Not found');
      return rec;
    },
    async getFirst(collection, query) {
      calls.push({ op: 'getFirst', collection, query });
      return Object.values(data[collection] || {})[0] || null;
    },
    async getList(collection, query) {
      calls.push({ op: 'getList', collection, query });
      const items = Object.values(data[collection] || {});
      return { items, page: query.page || 1, perPage: query.perPage || 20, totalItems: items.length, totalPages: 1 };
    },
    async getFullList(collection, query) {
      calls.push({ op: 'getFullList', collection, query });
      return Object.values(data[collection] || {});
    },
    async update(collection, id, payload) {
      calls.push({ op: 'update', collection, id, payload });
      const existing = data[collection]?.[id] || { id };
      return { ...existing, ...(payload instanceof FormData ? {} : payload), _expanded: existing._expanded || {} };
    },
    async delete(collection, id) {
      calls.push({ op: 'delete', collection, id });
      return true;
    },
    getFileUrl(collection, recordId, filename, opts) {
      if (!filename) return '';
      return `/files/${collection}/${recordId}/${filename}${opts?.thumb ? `?t=${opts.thumb}` : ''}`;
    },
  };
}

describe('BaseModel', () => {
  let adapter;
  beforeEach(() => {
    adapter = createMockAdapter();
    BaseModel.setAdapter(adapter);
  });

  it('validates unknown keys, missing required fields, and bad select values', async () => {
    await assert.rejects(() => Lesson.create({ bogus_field: 1 }), BormValidationError);
    await assert.rejects(() => User.create({ name: 'No email/role' }), BormValidationError);
    await assert.rejects(() => Lesson.create({ status: 'flying' }), BormValidationError);
    await assert.rejects(() => Lesson.create({ lesson_no: 'three' }), BormValidationError);
    await assert.rejects(() => Lesson.create({ is_trial: 'yes' }), BormValidationError);
  });

  it('allows auth-only write fields on User only and still rejects unknown keys', async () => {
    const created = await User.create({
      email: 'new@fg.test',
      password: 'password123',
      passwordConfirm: 'password123',
      name: 'New Learner',
      phone: '9876543210',
      role: 'learner',
    });
    assert.equal(created.email, 'new@fg.test');
    assert.equal('password' in created.toJSON(), false);

    await assert.rejects(
      () => User.create({ email: 'x@y.com', role: 'learner', unknown_key: 'bad' }),
      BormValidationError,
    );
    await assert.rejects(
      () => Lesson.create({ password: 'secret' }),
      BormValidationError,
    );
  });

  it('passes FormData untouched on create/update', async () => {
    const fd = new FormData();
    fd.append('address', 'Pune');
    const created = await LearnerProfile.create(fd);
    assert.equal(created.address, 'Pune');
    assert.equal(adapter.calls[0].payload, fd);
  });

  it('supports findById (found and null on 404), findFirst, findMany, findAll', async () => {
    const found = await Lesson.findById('l1');
    assert.ok(found instanceof Lesson);
    assert.equal(await Lesson.findById('nope'), null);

    const first = await Lesson.findFirst({ where: { status: 'booked' } });
    assert.ok(first instanceof Lesson);

    const page = await Lesson.findMany({ page: 1, perPage: 10 });
    assert.equal(page.totalItems, 1);
    assert.ok(page.items[0] instanceof Lesson);

    const all = await Lesson.findAll();
    assert.equal(all.length, 1);
    assert.ok(all[0] instanceof Lesson);
  });

  it('preserves FK id strings while hydrating expanded models recursively', async () => {
    const lesson = await Lesson.findById('l1');
    assert.equal(lesson.instructor, 'i1');
    assert.equal(lesson.learner, 'u1');

    const inst = lesson.expanded.instructor;
    assert.ok(inst instanceof Instructor);
    assert.equal(inst.user, 'u2');

    const user = lesson.getExpanded('instructor.user');
    assert.ok(user instanceof User);
    assert.equal(user.name, 'Meena');
    assert.equal(lesson.getExpanded('instructor.missing'), null);
  });

  it('toJSON excludes expanded by default and save/remove work', async () => {
    const lesson = await Lesson.findById('l1');
    const json = lesson.toJSON();
    assert.equal(json.instructor, 'i1');
    assert.equal('expanded' in json, false);

    lesson.status = 'completed';
    await lesson.save();
    assert.equal(adapter.calls.at(-1).op, 'update');
    assert.equal(lesson.status, 'completed');

    assert.equal(await lesson.remove(), true);
    assert.equal(adapter.calls.at(-1).op, 'delete');
  });

  it('builds fileUrl from field name or raw filename', () => {
    const profile = new LearnerProfile({ id: 'p1', photo: 'pic_123.png' });
    assert.equal(LearnerProfile.fileUrl(profile, 'photo'), '/files/learner_profiles/p1/pic_123.png');
    assert.equal(LearnerProfile.fileUrl(profile, profile.photo, { thumb: '80x80' }), '/files/learner_profiles/p1/pic_123.png?t=80x80');
    assert.equal(LearnerProfile.fileUrl(profile, 'id_proof'), '');
  });
});
