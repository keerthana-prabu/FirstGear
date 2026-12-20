import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as models from '../models/index.js';
import { BaseModel } from '../BaseModel.js';

const EXPECTED_COLLECTIONS = [
  'users',
  'courses',
  'instructors',
  'vehicles',
  'learner_profiles',
  'enrollments',
  'payments',
  'enquiries',
  'lessons',
  'waitlist',
  'progress_notes',
  'practice_attempts',
  'leave_requests',
  'licence_records',
  'vehicle_logs',
  'notifications',
  'reassignment_requests',
];

describe('BORM models schema integrity', () => {
  it('exports all 17 models with valid collectionName, fields, and relations', () => {
    const allModels = Object.values(models);
    assert.equal(allModels.length, 17);

    const names = allModels.map((m) => m.collectionName).sort();
    assert.deepEqual(names, [...EXPECTED_COLLECTIONS].sort());

    for (const Model of allModels) {
      assert.ok(Model.prototype instanceof BaseModel, `${Model.name} must extend BaseModel`);
      assert.ok(Object.keys(Model.fields).length > 0, `${Model.name} must declare fields`);
      for (const [relKey, resolver] of Object.entries(Model.relations)) {
        assert.ok(relKey in Model.fields, `${Model.name}.relations.${relKey} must exist in fields`);
        const Target = typeof resolver === 'function' ? resolver() : resolver;
        assert.ok(Target.prototype instanceof BaseModel, `${Model.name}.relations.${relKey} must resolve to a model`);
      }
    }
  });

  it('matches exact snapshot spot checks for required fields and select values', () => {
    assert.equal(models.User.fields.role.required, true);
    assert.deepEqual(models.User.fields.role.values, ['learner', 'parent', 'instructor', 'admin']);
    assert.deepEqual(models.Instructor.fields.gender.values, ['male', 'female']);
    assert.deepEqual(models.Instructor.fields.shift.values, ['morning', 'evening', 'both']);
    assert.equal(models.Instructor.fields.vehicle_types.multiple, true);
    assert.deepEqual(models.Lesson.fields.status.values, [
      'booked',
      'completed',
      'cancelled_free',
      'cancelled_late',
      'cancelled_by_school',
      'needs_reschedule',
      'no_show',
    ]);
    assert.deepEqual(models.Vehicle.fields.status.values, ['available', 'broken_down', 'in_workshop']);
    assert.equal(models.Vehicle.fields.documents.multiple, true);
    assert.equal(models.Enquiry.fields.name.required, true);
    assert.equal(models.Enquiry.fields.phone.required, true);
    assert.deepEqual(models.Payment.fields.type.values, ['course', 'extra', 'refresher', 'licence_service']);
    assert.deepEqual(models.VehicleLog.fields.kind.values, ['fuel', 'service', 'repair', 'breakdown', 'fine']);
  });
});
