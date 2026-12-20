// Admin CRUD services built strictly on BORM models.

import {
  User,
  Course,
  Instructor,
  Vehicle,
  VehicleLog,
  LearnerProfile,
  Enrollment,
  Enquiry,
  LeaveRequest,
  LicenceRecord,
  bormApi,
} from '../borm/index.js';
import { sortPendingFirst } from '../lib/adminHelpers.js';

export function fetchAdminDashboard() {
  return bormApi.get('/api/fg/admin/dashboard');
}

// ---------- Enquiries ----------

export async function fetchEnquiries(statusFilter = '') {
  const where = statusFilter ? { status: statusFilter } : undefined;
  const rows = await Enquiry.findAll({ where, sort: '-created' });
  return rows.map((r) => r.toJSON());
}

export async function fetchEnquiriesWithoutTrial() {
  const rows = await Enquiry.findAll({
    where: [
      { field: 'status', op: 'notIn', value: ['trial_booked', 'enrolled', 'lost'] },
    ],
    sort: '-created',
  });
  return rows.map((r) => r.toJSON());
}

export async function updateEnquiry(id, { status, notes }) {
  const updated = await Enquiry.update(id, { status, notes });
  return updated.toJSON();
}

// ---------- Learner verification ----------

export async function fetchLearnerProfiles(verificationStatus = 'pending') {
  const where = verificationStatus ? { verification_status: verificationStatus } : undefined;
  const rows = await LearnerProfile.findAll({
    where,
    sort: '-created',
    expand: ['user', 'parent'],
  });
  return rows.map((p) => ({
    ...p.toJSON(),
    userName: p.getExpanded('user')?.name || 'Learner',
    userEmail: p.getExpanded('user')?.email || '',
    userPhone: p.getExpanded('user')?.phone || '',
    parentName: p.getExpanded('parent')?.name || '',
    parentEmail: p.getExpanded('parent')?.email || '',
  }));
}

export async function fetchParentAccounts(query = '') {
  const trimmed = String(query || '').trim();
  const res = await bormApi.get('/api/fg/admin/parents', trimmed ? { q: trimmed } : undefined);
  return res?.items || [];
}

export function linkParentToProfile({ profileId, parentId = '' }) {
  return bormApi.post('/api/fg/admin/link-parent', {
    profile: profileId,
    parent: parentId || '',
  });
}

export function learnerDocUrl(profile, filename) {
  return filename ? LearnerProfile.fileUrl(profile, filename) : '';
}

export async function approveLearnerProfile(profile) {
  const payload = { verification_status: 'verified', reject_reason: '' };
  if (profile.stage === 'documents_pending') {
    payload.stage = 'documents_verified';
  }
  const updated = await LearnerProfile.update(profile.id, payload);
  return updated.toJSON();
}

export async function rejectLearnerProfile(profileId, reason) {
  const trimmed = String(reason || '').trim();
  if (!trimmed) throw new Error('Please enter a rejection reason.');
  const updated = await LearnerProfile.update(profileId, {
    verification_status: 'rejected',
    reject_reason: trimmed,
  });
  return updated.toJSON();
}

// ---------- Courses ----------

export async function createCourse(data) {
  const created = await Course.create(data);
  return created.toJSON();
}

export async function updateCourse(id, data) {
  const updated = await Course.update(id, data);
  return updated.toJSON();
}

export async function deleteCourse(id) {
  const linked = await Enrollment.findFirst({ where: { course: id } });
  if (linked) {
    throw new Error('Cannot delete this course because learners are enrolled in it.');
  }
  return Course.delete(id);
}

// ---------- Instructors ----------

export async function fetchAllInstructors() {
  const rows = await Instructor.findAll({ sort: 'created', expand: ['user'] });
  return rows.map((inst) => ({
    ...inst.toJSON(),
    name: inst.getExpanded('user')?.name || 'Instructor',
    email: inst.getExpanded('user')?.email || '',
    phone: inst.getExpanded('user')?.phone || '',
  }));
}

export async function createInstructor({
  name,
  email,
  phone,
  password,
  gender,
  shift,
  vehicleTypes,
  hourlyRate,
  active = true,
}) {
  const user = await User.create({
    name,
    email,
    phone,
    password,
    passwordConfirm: password,
    role: 'instructor',
  });

  try {
    const inst = await Instructor.create({
      user: user.id,
      gender,
      shift,
      vehicle_types: vehicleTypes,
      hourly_rate: Number(hourlyRate) || 0,
      active: Boolean(active),
    });
    return { ...inst.toJSON(), name: user.name, email: user.email, phone: user.phone };
  } catch (err) {
    // Roll back the created user account so we don't leave an orphan instructor user behind.
    try {
      await User.delete(user.id);
    } catch {
      // Best-effort rollback; surface the original error.
    }
    throw err;
  }
}

export async function updateInstructor(id, data) {
  const updated = await Instructor.update(id, data);
  return updated.toJSON();
}

export async function setInstructorActive(id, active) {
  const updated = await Instructor.update(id, { active: Boolean(active) });
  return updated.toJSON();
}

// ---------- Leave requests ----------

export async function fetchAllLeaveRequests() {
  const rows = await LeaveRequest.findAll({ sort: '-created', expand: ['instructor.user'] });
  const mapped = rows.map((lv) => ({
    ...lv.toJSON(),
    instructorName: lv.getExpanded('instructor.user')?.name || 'Instructor',
  }));
  return sortPendingFirst(mapped);
}

// ---------- Vehicles & logs ----------

export async function fetchVehicles() {
  const rows = await Vehicle.findAll({ sort: 'reg_no' });
  return rows.map((v) => v.toJSON());
}

export async function saveVehicle(existingId, payload) {
  const saved = existingId
    ? await Vehicle.update(existingId, payload)
    : await Vehicle.create(payload);
  return saved.toJSON();
}

export function vehicleDocUrl(vehicle, filename) {
  return filename ? Vehicle.fileUrl(vehicle, filename) : '';
}

export async function fetchVehicleLogs(vehicleId) {
  const rows = await VehicleLog.findAll({
    where: { vehicle: vehicleId },
    sort: '-created',
  });
  return rows.map((r) => r.toJSON());
}

export async function addVehicleLog({ vehicleId, kind, cost, note, date, incidentAt }) {
  const payload = {
    vehicle: vehicleId,
    kind,
    cost: Number(cost) || 0,
    note: String(note || '').trim(),
    date,
  };
  if (kind === 'breakdown' && incidentAt) {
    payload.incident_at = incidentAt;
  }
  const created = await VehicleLog.create(payload);
  return created.toJSON();
}

// ---------- Licence records ----------

export async function fetchAllLicenceRecords() {
  const rows = await LicenceRecord.findAll({ sort: '-created', expand: ['learner'] });
  return rows.map((r) => ({
    ...r.toJSON(),
    learnerName: r.getExpanded('learner')?.name || 'Learner',
    learnerEmail: r.getExpanded('learner')?.email || '',
  }));
}

export async function updateLicenceRecord(record, { llAppliedDate, llIssueDate, testDate, testResult }) {
  // Atomic server-side transaction updates licence_records and learner_profiles.stage together.
  const res = await bormApi.post('/api/fg/update-licence', {
    licence: record.id,
    ll_applied_date: llAppliedDate || '',
    ll_issue_date: llIssueDate || '',
    test_date: testDate || '',
    test_result: testResult || 'pending',
  });
  return res.licence;
}
