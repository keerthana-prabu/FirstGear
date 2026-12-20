import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  toMinutes,
  toHHMM,
  startsAtFromLesson,
  remainingLessons,
  nextLessonNo,
  categoriseLesson,
  isLeaveCoveringDate,
} from '../lessonHelpers.js';

describe('lessonHelpers', () => {
  it('converts between HH:MM and minutes and builds local Date', () => {
    assert.equal(toMinutes('07:15'), 435);
    assert.equal(toMinutes('435'), 435);
    assert.equal(toHHMM(435), '07:15');
    const dt = startsAtFromLesson('2026-12-25', '07:15');
    assert.equal(dt.getFullYear(), 2026);
    assert.equal(dt.getMonth(), 11);
    assert.equal(dt.getDate(), 25);
    assert.equal(dt.getHours(), 7);
    assert.equal(dt.getMinutes(), 15);
  });

  it('counts only booked, completed, cancelled_late, and no_show against remaining lessons', () => {
    const enrollment = { lessons_total: 10, extra_lessons: 2 };
    const lessons = [
      { status: 'booked' },
      { status: 'completed' },
      { status: 'cancelled_late' },
      { status: 'no_show' },
      { status: 'cancelled_free' },
      { status: 'cancelled_by_school' },
      { status: 'needs_reschedule' },
    ];
    assert.equal(remainingLessons(enrollment, lessons), 8);
    assert.equal(nextLessonNo(lessons), 5);
  });

  it('categorises lessons into upcoming, completed, and cancelled tabs', () => {
    assert.equal(categoriseLesson({ status: 'booked' }), 'upcoming');
    assert.equal(categoriseLesson({ status: 'completed' }), 'completed');
    assert.equal(categoriseLesson({ status: 'no_show' }), 'completed');
    assert.equal(categoriseLesson({ status: 'cancelled_free' }), 'cancelled');
    assert.equal(categoriseLesson({ status: 'cancelled_late' }), 'cancelled');
    assert.equal(categoriseLesson({ status: 'cancelled_by_school' }), 'cancelled');
    assert.equal(categoriseLesson({ status: 'needs_reschedule' }), 'cancelled');
  });

  it('detects approved leave date ranges including PocketBase timestamps', () => {
    const leave = { status: 'approved', from_date: '2026-12-20 00:00:00.000Z', to_date: '2026-12-22 00:00:00.000Z' };
    assert.equal(isLeaveCoveringDate(leave, '2026-12-19'), false);
    assert.equal(isLeaveCoveringDate(leave, '2026-12-21'), true);
    assert.equal(isLeaveCoveringDate(leave, '2026-12-23'), false);
    assert.equal(isLeaveCoveringDate({ ...leave, status: 'pending' }, '2026-12-21'), false);
  });
});
