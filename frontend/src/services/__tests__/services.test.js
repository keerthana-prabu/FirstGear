import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BaseModel, BormAuthError, BormConflictError, BormNetworkError, BormNotFoundError } from '../../borm/index.js';
import { requireUserId, refreshSession, register, subscribe } from '../authService.js';
import { fetchCourses } from '../courseService.js';
import { saveProfile, saveConsent } from '../learnerService.js';
import { fetchMyEnrollment, createEnrolment, payBalance } from '../enrollmentService.js';
import { fetchPayment } from '../paymentService.js';
import { fetchNextLesson, fetchAvailability, bookLesson, cancelLesson, rescheduleLesson, joinWaitlist, fetchMyLessons, fetchMyLessonSummary } from '../lessonService.js';
import { fetchMyNotifications, unreadCount, markRead, markAllRead } from '../notificationService.js';
import { fetchDaySchedule } from '../scheduleService.js';
import { fetchNotes } from '../progressService.js';
import { saveTestDate } from '../licenceService.js';

function createServiceMockAdapter(initialUser = { id: 'u1', name: 'Asha', role: 'learner' }) {
  const calls = [];
  const store = {
    courses: [],
    enrollments: {},
    payments: {},
    lessons: [],
    instructors: [],
    leave_requests: [],
    waitlist: [],
    notifications: [],
    progress_notes: [],
  };
  let user = initialUser;
  let idCounter = 1;

  const adapter = {
    calls,
    store,
    setUser(next) {
      user = next;
    },
    getAuthRecord() {
      return user;
    },
    async create(collection, data) {
      calls.push({ op: 'create', collection, data });
      const id = `${collection}_${idCounter++}`;
      const plain = data instanceof FormData ? Object.fromEntries(data.entries()) : { ...data };
      const rec = { id, created: '2026-12-19', updated: '2026-12-19', ...plain, _expanded: {} };
      if (collection === 'enrollments') store.enrollments[id] = rec;
      if (collection === 'payments') store.payments[id] = rec;
      return rec;
    },
    async getOne(collection, id, options) {
      calls.push({ op: 'getOne', collection, id, options });
      const rec = store[collection]?.[id];
      if (!rec) throw new BormNotFoundError('Not found');
      return rec;
    },
    async getFirst(collection, query) {
      calls.push({ op: 'getFirst', collection, query });
      if (collection === 'enrollments') {
        return Object.values(store.enrollments).find((e) => e.status !== 'cancelled') || null;
      }
      if (collection === 'lessons') {
        return store.lessons[0] || null;
      }
      if (collection === 'waitlist') {
        return store.waitlist.find((w) => w.status === 'waiting') || null;
      }
      return null;
    },
    async getFullList(collection, query) {
      calls.push({ op: 'getFullList', collection, query });
      if (collection === 'notifications') {
        const wantsUnread = (query?.where || []).some?.((w) => w.field === 'read' && w.value === false);
        return wantsUnread ? store.notifications.filter((n) => !n.read) : store.notifications;
      }
      return store[collection] || [];
    },
    async update(collection, id, data) {
      calls.push({ op: 'update', collection, id, data });
      const plain = data instanceof FormData ? Object.fromEntries(data.entries()) : { ...data };
      const existing = store[collection]?.[id] || { id };
      const updated = { ...existing, ...plain, _expanded: existing._expanded || {} };
      if (collection === 'enrollments') store.enrollments[id] = updated;
      return updated;
    },
    async delete(collection, id) {
      calls.push({ op: 'delete', collection, id });
      return true;
    },
    async request(path, opts) {
      calls.push({ op: 'request', path, opts });
      return { date: opts.query.date, lessonMinutes: 45, vehicleType: 'car', slots: [] };
    },
  };

  return adapter;
}

describe('application services', () => {
  let adapter;
  beforeEach(() => {
    adapter = createServiceMockAdapter();
    BaseModel.setAdapter(adapter);
  });

  it('requireUserId throws BormAuthError when logged out', () => {
    adapter.setUser(null);
    assert.throws(() => requireUserId(), BormAuthError);
    assert.throws(() => requireUserId(), /Please log in first\./);
  });

  it('refreshSession clears session on BormAuthError and keeps it on network error', async () => {
    let cleared = false;
    let mode = 'auth-fail';
    const listeners = new Set();
    const authAdapter = {
      ...adapter,
      async authRefresh() {
        if (mode === 'auth-fail') throw new BormAuthError('Token expired');
        if (mode === 'network-fail') throw new BormNetworkError();
        return { id: 'u1', name: 'Asha', role: 'learner', _expanded: {} };
      },
      clearAuth() {
        cleared = true;
        adapter.setUser(null);
        for (const cb of listeners) cb(null);
      },
      async authWithPassword(_col, email) {
        const u = { id: 'u2', email, name: 'New', role: 'learner', _expanded: {} };
        adapter.setUser(u);
        for (const cb of listeners) cb(u);
        return u;
      },
      onAuthChange(cb) {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
    };
    BaseModel.setAdapter(authAdapter);

    const events = [];
    const unsub = subscribe((u) => events.push(u));

    // Auth error clears session and returns null.
    const afterAuthFail = await refreshSession();
    assert.equal(afterAuthFail, null);
    assert.equal(cleared, true);
    assert.equal(events.at(-1), null);

    // Network error does NOT clear session and keeps current user.
    cleared = false;
    const savedUser = { id: 'u1', name: 'Asha', role: 'learner' };
    adapter.setUser(savedUser);
    mode = 'network-fail';
    const afterNetworkFail = await refreshSession();
    assert.equal(cleared, false);
    assert.deepEqual(afterNetworkFail, savedUser);

    // Register forces learner role and logs the user in.
    const registered = await register({
      email: 'new@fg.test',
      password: 'password123',
      passwordConfirm: 'password123',
      name: 'New',
      phone: '9876543210',
    });
    assert.equal(authAdapter.calls.at(-1).collection, 'users');
    assert.equal(authAdapter.calls.at(-1).data.role, 'learner');
    assert.equal(registered.email, 'new@fg.test');
    unsub();
  });

  it('fetchCourses normalises newline-delimited includes', async () => {
    adapter.store.courses = [
      {
        id: 'c1',
        name: 'Car Learner',
        vehicle_type: 'car',
        price: 7500,
        price_type: 'fixed',
        lessons_count: 20,
        lesson_minutes: 45,
        description: 'Learn car',
        includes: ' 20 lessons \n\n Home pick-up \n Theory ',
        _expanded: {},
      },
    ];
    const courses = await fetchCourses();
    assert.equal(courses.length, 1);
    assert.deepEqual(courses[0].includes, ['20 lessons', 'Home pick-up', 'Theory']);
  });

  it('createEnrolment delegates to POST /api/fg/enrol with plan and amount', async () => {
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      return {
        enrollment: { id: 'e1', status: 'active', amount_total: 7500, amount_paid: 3750 },
        payment: { id: 'p1', amount: 3750, method: 'upi', invoice_no: 'TMP-1' },
      };
    };
    const course = { id: 'c1', price: 7500, lessons_count: 20 };
    const result = await createEnrolment({ course, method: 'upi', now: 3750 });

    assert.equal(adapter.calls.length, 1);
    assert.equal(adapter.calls[0].op, 'request');
    assert.equal(adapter.calls[0].path, '/api/fg/enrol');
    assert.deepEqual(adapter.calls[0].opts.body, {
      course: 'c1',
      method: 'upi',
      plan: 'half',
      amount: 3750,
    });
    assert.equal(result.enrollment.status, 'active');
    assert.equal(result.enrollment.amount_paid, 3750);
    assert.equal(result.payment.amount, 3750);
  });

  it('payBalance delegates to POST /api/fg/pay-balance and returns payment', async () => {
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      return {
        enrollment: { id: 'e1', status: 'active', amount_total: 7500, amount_paid: 7500 },
        payment: { id: 'p2', amount: 3750, method: 'card', invoice_no: 'TMP-2' },
      };
    };
    const payment = await payBalance('e1', 'card');
    assert.equal(adapter.calls.length, 1);
    assert.equal(adapter.calls[0].path, '/api/fg/pay-balance');
    assert.deepEqual(adapter.calls[0].opts.body, { enrollment: 'e1', method: 'card' });
    assert.equal(payment.amount, 3750);
    assert.equal(payment.id, 'p2');
  });

  it('fetchMyEnrollment excludes cancelled and normalises expanded course', async () => {
    adapter.store.enrollments.eCancelled = {
      id: 'eCancelled',
      learner: 'u1',
      course: 'c1',
      status: 'cancelled',
      _expanded: {},
    };
    assert.equal(await fetchMyEnrollment(), null);

    const filterWhere = adapter.calls[0].query.where;
    assert.ok(filterWhere.some((w) => w.field === 'status' && w.op === '!=' && w.value === 'cancelled'));

    adapter.store.enrollments.eActive = {
      id: 'eActive',
      learner: 'u1',
      course: 'c1',
      status: 'active',
      _expanded: {
        course: { id: 'c1', name: 'Car Learner', includes: 'Line A\nLine B', _expanded: {} },
      },
    };
    const found = await fetchMyEnrollment();
    assert.equal(found.id, 'eActive');
    assert.deepEqual(found.course.includes, ['Line A', 'Line B']);
  });

  it('saveProfile sends only learner-controlled fields (server enforces status and stage)', async () => {
    await saveProfile(null, { dob: '2000-01-01', address: 'Pune 1', files: {} });
    const createFd = adapter.calls[0].data;
    assert.ok(createFd instanceof FormData);
    assert.equal(createFd.get('user'), 'u1');
    assert.equal(createFd.get('stage'), null);
    assert.equal(createFd.get('verification_status'), null);

    adapter.calls.length = 0;
    const file = new Blob(['img'], { type: 'image/png' });
    await saveProfile({ id: 'p1', verification_status: 'verified' }, { dob: '2000-01-01', address: 'Pune 4', files: { photo: file } });
    assert.equal(adapter.calls[0].data.get('verification_status'), null);
    assert.equal(adapter.calls[0].data.get('stage'), null);
    assert.ok(adapter.calls[0].data.get('photo'));
  });

  it('saveConsent throws when profile does not exist', async () => {
    await assert.rejects(
      () => saveConsent(null, { name: 'Asha', signatureDataUrl: '' }),
      /Please complete your profile first, then sign the form\./,
    );
  });

  it('saveTestDate creates when licence is null and updates when existing', async () => {
    await saveTestDate(null, '2026-12-30');
    assert.equal(adapter.calls[0].op, 'create');
    assert.equal(adapter.calls[0].data.test_result, 'pending');
    assert.equal(adapter.calls[0].data.test_date, '2026-12-30');

    await saveTestDate({ id: 'lic1' }, '2027-01-05');
    assert.equal(adapter.calls[1].op, 'update');
    assert.equal(adapter.calls[1].id, 'lic1');
    assert.equal(adapter.calls[1].data.test_date, '2027-01-05');
  });

  it('fetchNextLesson returns formatted shape from safe /api/fg/my-lessons endpoint', async () => {
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      assert.equal(path, '/api/fg/my-lessons');
      return {
        items: [
          {
            id: 'l1',
            date: '2026-12-25',
            start_time: '07:15',
            end_time: '08:00',
            status: 'booked',
            pickup: true,
            pickup_address: 'FC Road',
            instructorName: 'Meena',
            vehicle: 'Swift (MH12 AB 1234)',
          },
        ],
      };
    };
    const next = await fetchNextLesson();
    assert.deepEqual(next, {
      date: '2026-12-25',
      startTime: '7:15 AM',
      endTime: '8:00 AM',
      lessonType: 'regular',
      instructor: 'Meena',
      vehicle: 'Swift (MH12 AB 1234)',
      pickup: 'FC Road',
    });
  });

  it('fetchPayment includes courseName and fetchNotes includes instructorName', async () => {
    adapter.store.payments.pay1 = {
      id: 'pay1',
      amount: 3750,
      govt_fee: 0,
      method: 'upi',
      invoice_no: 'TMP-1',
      paid_at: '2026-12-19',
      _expanded: {
        enrollment: {
          id: 'e1',
          _expanded: {
            course: { id: 'c1', name: 'Car Learner', _expanded: {} },
          },
        },
      },
    };
    const pay = await fetchPayment('pay1');
    assert.equal(pay.courseName, 'Car Learner');

    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      assert.equal(path, '/api/fg/my-progress-notes');
      return { items: [{ id: 'n1', remark: 'Good braking', skills: { Braking: 4 }, instructorName: 'Meena' }] };
    };
    const notes = await fetchNotes();
    assert.equal(notes[0].instructorName, 'Meena');
  });

  it('bookLesson, cancelLesson, and rescheduleLesson delegate to /api/fg/* and propagate conflicts', async () => {
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      if (opts.body?.start_time === 'conflict') {
        throw new BormConflictError('This slot was just taken.');
      }
      return { id: 'l_srv', status: path.includes('cancel') ? 'cancelled_free' : 'booked' };
    };

    const booked = await bookLesson({
      enrollmentId: 'e1',
      date: '2026-12-25',
      startTime: '09:00',
      instructorId: 'i1',
      vehicleId: 'v1',
      pickup: true,
      pickupAddress: ' FC Road ',
    });
    assert.equal(booked.id, 'l_srv');
    assert.equal(adapter.calls.at(-1).path, '/api/fg/book-lesson');
    assert.equal(adapter.calls.at(-1).opts.body.pickup_address, 'FC Road');

    await assert.rejects(
      () => bookLesson({ enrollmentId: 'e1', date: '2026-12-25', startTime: 'conflict' }),
      BormConflictError,
    );

    const cancelled = await cancelLesson('l_srv');
    assert.equal(cancelled.status, 'cancelled_free');
    assert.equal(adapter.calls.at(-1).path, '/api/fg/cancel-lesson');

    await rescheduleLesson({ lessonId: 'l_srv', date: '2026-12-26', startTime: '10:00', instructorId: 'i2', vehicleId: 'v2' });
    assert.equal(adapter.calls.at(-1).path, '/api/fg/reschedule-lesson');
  });

  it('joinWaitlist prevents duplicate waiting entries and notificationService handles read state', async () => {
    const w = await joinWaitlist({ date: '2026-12-25', startTime: '09:00', vehicleType: 'car' });
    assert.equal(w.status, 'waiting');

    adapter.store.waitlist = [w];
    await assert.rejects(
      () => joinWaitlist({ date: '2026-12-25', startTime: '09:00', vehicleType: 'car' }),
      /already on the waitlist/,
    );

    adapter.store.notifications = [
      { id: 'n1', user: 'u1', title: 'T1', body: 'B1', read: false, _expanded: {} },
      { id: 'n2', user: 'u1', title: 'T2', body: 'B2', read: true, _expanded: {} },
    ];
    assert.equal((await fetchMyNotifications()).length, 2);
    assert.equal(await unreadCount(), 1);
    await markRead('n1');
    assert.equal(adapter.calls.at(-1).op, 'update');
    assert.equal(await markAllRead(), 1);
  });

  it('fetchAvailability, fetchMyLessons, and fetchMyLessonSummary work cleanly', async () => {
    const avail = await fetchAvailability({ enrollmentId: 'e1', date: '2026-12-25', gender: 'female' });
    assert.equal(avail.lessonMinutes, 45);
    assert.equal(adapter.calls.at(-1).op, 'request');

    adapter.store.lessons = [
      {
        id: 'l1',
        enrollment: 'e1',
        date: '2026-12-25',
        start_time: '09:00',
        end_time: '09:45',
        lesson_no: 2,
        status: 'booked',
      },
    ];
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      assert.equal(path, '/api/fg/my-lessons');
      return {
        items: [
          {
            id: 'l1',
            enrollment: 'e1',
            date: '2026-12-25',
            start_time: '09:00',
            end_time: '09:45',
            lesson_no: 2,
            status: 'booked',
            pickup: true,
            pickup_address: 'FC Road',
            instructorName: 'Meena',
            vehicle: 'Swift (MH12 AB 1234)',
          },
        ],
      };
    };
    const myLessons = await fetchMyLessons();
    assert.equal(myLessons[0].startTime, '9:00 AM');
    assert.equal(myLessons[0].endTime, '9:45 AM');
    assert.equal(myLessons[0].instructorName, 'Meena');
    assert.equal(myLessons[0].vehicle, 'Swift (MH12 AB 1234)');

    adapter.store.enrollments.e1 = {
      id: 'e1',
      learner: 'u1',
      status: 'active',
      lessons_total: 20,
      extra_lessons: 0,
      _expanded: { course: { id: 'c1', name: 'Car Learner', includes: '', _expanded: {} } },
    };
    const summary = await fetchMyLessonSummary();
    assert.deepEqual(summary, { courseName: 'Car Learner', total: 20, used: 1, remaining: 19 });
  });

  it('fetchDaySchedule returns active instructors with absence and minute-based lessons', async () => {
    adapter.store.instructors = [
      { id: 'i1', active: true, _expanded: { user: { id: 'u2', name: 'Meena', _expanded: {} } } },
      { id: 'i2', active: true, _expanded: { user: { id: 'u3', name: 'Ravi', _expanded: {} } } },
    ];
    adapter.store.leave_requests = [
      { id: 'lv1', instructor: 'i2', from_date: '2026-12-22 00:00:00.000Z', to_date: '2026-12-22 00:00:00.000Z', status: 'approved' },
    ];
    adapter.store.lessons = [
      {
        id: 'l1',
        instructor: 'i1',
        vehicle: 'v1',
        date: '2026-12-22',
        start_time: '09:00',
        end_time: '09:45',
        status: 'booked',
        _expanded: {
          learner: { id: 'u1', name: 'Asha', _expanded: {} },
          vehicle: { id: 'v1', model: 'Swift', reg_no: 'MH12 AB 1234', _expanded: {} },
        },
      },
    ];
    const schedule = await fetchDaySchedule('2026-12-22');
    assert.equal(schedule.length, 2);
    assert.equal(schedule[0].name, 'Meena');
    assert.equal(schedule[0].absent, false);
    assert.deepEqual(schedule[0].lessons[0], {
      id: 'l1',
      learnerId: '',
      learner: 'Asha',
      isTrial: false,
      lessonType: 'regular',
      date: '2026-12-22',
      startTime: '09:00',
      endTime: '09:45',
      start: 540,
      end: 585,
      instructorId: 'i1',
      vehicleId: 'v1',
      vehicle: 'Swift (MH12 AB 1234)',
      status: 'booked',
      completionNote: '',
      reassignment: null,
    });
    assert.equal(schedule[1].name, 'Ravi');
    assert.equal(schedule[1].absent, true);
  });
});
