import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BaseModel } from '../../borm/index.js';
import {
  deleteCourse,
  createInstructor,
  approveLearnerProfile,
  rejectLearnerProfile,
  updateLicenceRecord,
  addVehicleLog,
  fetchParentAccounts,
  linkParentToProfile,
  fetchAdminDashboard,
} from '../adminService.js';
import { markInstructorAbsent, decideLeave, bookTrialLesson } from '../scheduleService.js';

function createAdminMockAdapter() {
  const calls = [];
  let failOnCreateCollection = null;
  let enrollmentLinked = null;
  let foundProfile = null;
  let counter = 1;

  const adapter = {
    calls,
    setFailOnCreate(col) {
      failOnCreateCollection = col;
    },
    setLinkedEnrollment(val) {
      enrollmentLinked = val;
    },
    setFoundProfile(val) {
      foundProfile = val;
    },
    getAuthRecord() {
      return { id: 'admin1', name: 'Admin', role: 'admin' };
    },
    async create(collection, data) {
      calls.push({ op: 'create', collection, data });
      if (collection === failOnCreateCollection) {
        throw new Error(`create failed on ${collection}`);
      }
      return { id: `${collection}_${counter++}`, ...data, _expanded: {} };
    },
    async update(collection, id, data) {
      calls.push({ op: 'update', collection, id, data });
      return { id, ...data, _expanded: {} };
    },
    async delete(collection, id) {
      calls.push({ op: 'delete', collection, id });
      return true;
    },
    async getFirst(collection, query) {
      calls.push({ op: 'getFirst', collection, query });
      if (collection === 'enrollments') return enrollmentLinked;
      if (collection === 'learner_profiles') return foundProfile;
      return null;
    },
    async request(path, opts) {
      calls.push({ op: 'request', path, opts });
      return { ok: true, path, body: opts?.body };
    },
  };

  return adapter;
}

describe('adminService', () => {
  let adapter;

  beforeEach(() => {
    adapter = createAdminMockAdapter();
    BaseModel.setAdapter(adapter);
  });

  it('deleteCourse refuses when enrollments reference the course', async () => {
    adapter.setLinkedEnrollment({ id: 'enr1', course: 'c1' });
    await assert.rejects(() => deleteCourse('c1'), /enrolled in it/i);
    assert.ok(!adapter.calls.some((c) => c.op === 'delete'));

    adapter.setLinkedEnrollment(null);
    assert.equal(await deleteCourse('c1'), true);
    assert.ok(adapter.calls.some((c) => c.op === 'delete' && c.collection === 'courses' && c.id === 'c1'));
  });

  it('createInstructor rolls back created user if Instructor.create fails', async () => {
    adapter.setFailOnCreate('instructors');
    await assert.rejects(
      () =>
        createInstructor({
          name: 'Meena',
          email: 'meena@test.local',
          phone: '9876543210',
          password: 'password123',
          gender: 'female',
          shift: 'morning',
          vehicleTypes: ['car'],
          hourlyRate: 400,
        }),
      /create failed on instructors/,
    );
    const deleteUser = adapter.calls.find((c) => c.op === 'delete' && c.collection === 'users');
    assert.ok(deleteUser);
    assert.equal(deleteUser.id, 'users_1');
  });

  it('approveLearnerProfile advances stage from documents_pending to documents_verified', async () => {
    await approveLearnerProfile({ id: 'lp1', stage: 'documents_pending' });
    const update1 = adapter.calls.find((c) => c.op === 'update');
    assert.deepEqual(update1.data, {
      verification_status: 'verified',
      reject_reason: '',
      stage: 'documents_verified',
    });

    adapter.calls.length = 0;
    await approveLearnerProfile({ id: 'lp2', stage: 'in_training' });
    const update2 = adapter.calls.find((c) => c.op === 'update');
    assert.deepEqual(update2.data, { verification_status: 'verified', reject_reason: '' });
  });

  it('rejectLearnerProfile requires a non-empty reason', async () => {
    await assert.rejects(() => rejectLearnerProfile('lp1', '   '), /rejection reason/i);
    await rejectLearnerProfile('lp1', 'Blurry ID');
    const update = adapter.calls.find((c) => c.op === 'update');
    assert.deepEqual(update.data, { verification_status: 'rejected', reject_reason: 'Blurry ID' });
  });

  it('updateLicenceRecord delegates atomically to POST /api/fg/update-licence', async () => {
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      return {
        licence: { id: 'lic1', learner: 'u1', test_result: 'pass', marked_by: 'admin1' },
        profileStage: 'passed',
      };
    };
    const updated = await updateLicenceRecord(
      { id: 'lic1', learner: 'u1' },
      { llAppliedDate: '2026-12-01', llIssueDate: '2026-12-05', testDate: '2027-01-10', testResult: 'pass' },
    );
    assert.equal(adapter.calls.length, 1);
    assert.equal(adapter.calls[0].path, '/api/fg/update-licence');
    assert.deepEqual(adapter.calls[0].opts.body, {
      licence: 'lic1',
      ll_applied_date: '2026-12-01',
      ll_issue_date: '2026-12-05',
      test_date: '2027-01-10',
      test_result: 'pass',
    });
    assert.equal(updated.test_result, 'pass');
    assert.equal(updated.marked_by, 'admin1');
  });

  it('addVehicleLog includes incident_at only for breakdowns', async () => {
    await addVehicleLog({ vehicleId: 'v1', kind: 'service', cost: 1500, note: 'Oil', date: '2026-12-20', incidentAt: '2026-12-19' });
    assert.equal('incident_at' in adapter.calls[0].data, false);

    await addVehicleLog({ vehicleId: 'v1', kind: 'breakdown', cost: 2500, note: 'Clutch', date: '2026-12-20', incidentAt: '2026-12-19' });
    assert.equal(adapter.calls[1].data.incident_at, '2026-12-19');
  });
  it('fetchParentAccounts and linkParentToProfile route through /api/fg/admin/*', async () => {
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      return path.includes('parents')
        ? { items: [{ id: 'p1', name: 'Parent One', email: 'p@test.local' }] }
        : { profileId: 'lp1', parentId: opts.body.parent };
    };
    const parents = await fetchParentAccounts('parent');
    assert.equal(parents.length, 1);
    assert.equal(adapter.calls[0].path, '/api/fg/admin/parents');
    assert.deepEqual(adapter.calls[0].opts.query, { q: 'parent' });

    const linked = await linkParentToProfile({ profileId: 'lp1', parentId: 'p1' });
    assert.equal(linked.parentId, 'p1');
    assert.equal(adapter.calls[1].path, '/api/fg/admin/link-parent');
    assert.deepEqual(adapter.calls[1].opts.body, { profile: 'lp1', parent: 'p1' });

    const unlinked = await linkParentToProfile({ profileId: 'lp1', parentId: '' });
    assert.equal(unlinked.parentId, '');
    assert.equal(adapter.calls[2].opts.body.parent, '');
  });

  it('fetchAdminDashboard fetches real summary metrics from /api/fg/admin/dashboard', async () => {
    adapter.request = async (path, opts) => {
      adapter.calls.push({ op: 'request', path, opts });
      return { totalLearners: 5, pendingKyc: 2, totalRevenue: 7500 };
    };
    const stats = await fetchAdminDashboard();
    assert.equal(adapter.calls[0].path, '/api/fg/admin/dashboard');
    assert.equal(stats.totalLearners, 5);
  });
});

describe('scheduleService admin routes', () => {
  let adapter;

  beforeEach(() => {
    adapter = createAdminMockAdapter();
    BaseModel.setAdapter(adapter);
  });

  it('routes markInstructorAbsent, decideLeave, and bookTrialLesson through /api/fg/*', async () => {
    await markInstructorAbsent({ instructorId: 'i1', fromDate: '2026-12-21', type: 'sick', reason: 'Fever' });
    assert.equal(adapter.calls[0].path, '/api/fg/mark-absent');
    assert.deepEqual(adapter.calls[0].opts.body, {
      instructor: 'i1',
      from_date: '2026-12-21',
      to_date: '2026-12-21',
      type: 'sick',
      reason: 'Fever',
    });

    await decideLeave({ leaveId: 'lv1', decision: 'approved' });
    assert.equal(adapter.calls[1].path, '/api/fg/leave-decision');
    assert.deepEqual(adapter.calls[1].opts.body, { leave: 'lv1', decision: 'approved' });

    await bookTrialLesson({ enquiryId: 'e1', date: '2026-12-22', startTime: '10:00', vehicleType: 'car', pickup: true, pickupAddress: 'MG Road' });
    assert.equal(adapter.calls[2].path, '/api/fg/book-trial');
    assert.deepEqual(adapter.calls[2].opts.body, {
      enquiry: 'e1',
      date: '2026-12-22',
      start_time: '10:00',
      vehicle_type: 'car',
      pickup: true,
      pickup_address: 'MG Road',
    });
  });
});
