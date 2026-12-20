import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nextCourseSuggestion } from '../courseHelpers.js';

const sampleCourses = [
  { id: 'c1', name: 'Two-Wheeler', vehicle_type: 'scooter', price: 3500, price_type: 'fixed' },
  { id: 'c2', name: 'Car + Licence', vehicle_type: 'car', price: 10500, price_type: 'fixed' },
  { id: 'c3', name: 'Car Learner', vehicle_type: 'car', price: 7500, price_type: 'fixed' },
  { id: 'c4', name: 'Refresher', vehicle_type: 'car', price: 700, price_type: 'per_lesson' },
];

describe('nextCourseSuggestion', () => {
  it('suggests the cheapest fixed-price car course after a scooter course', () => {
    assert.equal(nextCourseSuggestion(sampleCourses[0], sampleCourses)?.id, 'c3');
  });

  it('suggests the per_lesson course after a car course', () => {
    assert.equal(nextCourseSuggestion(sampleCourses[2], sampleCourses)?.id, 'c4');
  });

  it('suggests the per_lesson course for refresher or missing current course', () => {
    assert.equal(nextCourseSuggestion(sampleCourses[3], sampleCourses)?.id, 'c4');
    assert.equal(nextCourseSuggestion(null, sampleCourses)?.id, 'c4');
  });

  it('returns null when course list is empty or no matching course exists', () => {
    assert.equal(nextCourseSuggestion(sampleCourses[0], []), null);
    assert.equal(nextCourseSuggestion(sampleCourses[0], [sampleCourses[0], sampleCourses[3]]), null);
    assert.equal(nextCourseSuggestion(sampleCourses[2], [sampleCourses[0], sampleCourses[2]]), null);
  });
});
