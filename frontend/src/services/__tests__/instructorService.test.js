import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BaseModel } from '../../borm/index.js';
import {
  fetchMyInstructor,
  fetchUpcomingInstructorLessons,
  completeLesson,
  fetchAllInstructorLessons,
  saveInstructorProgressNote,
  submitLeaveRequest,
} from '../instructorService.js';

function createInstructorMockAdapter() {
  const calls = [];
  const state = {
    instructor: { id: 'inst1', user: 'u_inst', gender: 'female', shift: 'morning', vehicle_types: ['car'], active: true, _expanded: { user: { id: 'u_inst', name: 'Meena' } } },
    lessons: [],
  };

  const adapter = {
    calls,
    state,
    getAuthRecord() {
      return { id: 'u_inst', name: 'Meena', role: 'instructor' };
    },
    async getFirst(collection, query) {
      calls.push({ op: 'getFirst', collection, query });
      if (collection === 'instructors') return state.instructor;
      return null;
    },
    async getFullList(collection, query) {
      calls.push({ op: 'getFullList', collection, query });
      if (collection === 'lessons') return state.lessons;
      return [];
    },
    async create(collection, data) {
      calls.push({ op: 'create', collection, data });
      return { id: 'lv1', ...data, _expanded: {} };
    },
    async request(path, opts) {
      calls.push({ op: 'request', path, opts });
      return { id: opts?.body?.lesson, status: opts?.body?.outcome, noteId: opts?.body?.note ? 'n1' : null };
    },
  };

  return adapter;
}

describe('instructorService', () => {
  let adapter;

  beforeEach(() => {
    adapter = createInstructorMockAdapter();
    BaseModel.setAdapter(adapter);
  });

  it('fetchMyInstructor returns instructor with expanded user name', async () => {
    const inst = await fetchMyInstructor();
    assert.equal(inst.id, 'inst1');
    assert.equal(inst.name, 'Meena');
  });

  it('fetchUpcomingInstructorLessons groups lessons by day and flags started ones', async () => {
    const refDate = new Date(2026, 11, 20, 10, 0, 0); // 20 Dec 2026, 10:00
    adapter.state.lessons = [
      {
        id: 'l1',
        date: '2026-12-20',
        start_time: '09:00',
        end_time: '09:45',
        status: 'booked',
        is_trial: false,
        pickup: true,
        pickup_address: 'MG Road',
        _expanded: {
          learner: { id: 'u1', name: 'Asha' },
          vehicle: { id: 'v1', model: 'Swift', reg_no: 'MH12 AB 1234' },
          enrollment: { id: 'e1', _expanded: { course: { id: 'c1', name: 'Car Learner' } } },
        },
      },
      {
        id: 'l2',
        date: '2026-12-20',
        start_time: '11:00',
        end_time: '11:45',
        status: 'booked',
        is_trial: false,
        _expanded: {
          learner: { id: 'u2', name: 'Rohan' },
          vehicle: { id: 'v1', model: 'Swift', reg_no: 'MH12 AB 1234' },
        },
      },
    ];

    const res = await fetchUpcomingInstructorLessons(7, refDate);
    assert.equal(res.days.length, 7);
    assert.equal(res.days[0].value, '2026-12-20');
    assert.equal(res.days[0].lessons.length, 2);
    assert.equal(res.days[0].lessons[0].hasStarted, true);
    assert.equal(res.days[0].lessons[0].courseName, 'Car Learner');
    assert.equal(res.days[0].lessons[1].hasStarted, false);
  });

  it('completeLesson posts outcome and optional note to /api/fg/complete-lesson', async () => {
    await completeLesson({
      lessonId: 'l1',
      outcome: 'completed',
      note: { skills: { Braking: 4 }, remark: 'Good stop', ready_for_test: true },
    });
    assert.equal(adapter.calls[0].path, '/api/fg/complete-lesson');
    assert.deepEqual(adapter.calls[0].opts.body, {
      lesson: 'l1',
      outcome: 'completed',
      note: { skills: { Braking: 4 }, remark: 'Good stop', ready_for_test: true },
    });
  });

  it('submitLeaveRequest validates dates and creates pending leave request for instructor', async () => {
    await assert.rejects(
      () => submitLeaveRequest({ fromDate: '2026-12-25', toDate: '2026-12-24', type: 'leave', reason: 'Trip' }),
      /cannot be before/i,
    );
    const created = await submitLeaveRequest({ fromDate: '2026-12-25', type: 'sick', reason: 'Flu' });
    assert.equal(created.instructor, 'inst1');
    assert.equal(created.to_date, '2026-12-25');
    assert.equal(created.type, 'sick');
    assert.equal(created.status, 'pending');
  });

  it('fetchAllInstructorLessons and saveInstructorProgressNote delegate to /api/fg/instructor/*', async () => {
    const res = await fetchAllInstructorLessons();
    assert.equal(adapter.calls[0].path, '/api/fg/instructor/lessons');
    assert.ok(res);

    await saveInstructorProgressNote({
      lessonId: 'l1',
      skills: { 'Clutch control': 4, Braking: 5 },
      remark: 'Improved control',
      ready_for_test: true,
    });
    assert.equal(adapter.calls[1].path, '/api/fg/instructor/progress-note');
    assert.deepEqual(adapter.calls[1].opts.body, {
      lesson: 'l1',
      skills: { 'Clutch control': 4, Braking: 5 },
      remark: 'Improved control',
      ready_for_test: true,
    });
  });
});
