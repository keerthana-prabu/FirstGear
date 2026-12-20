// Public BORM barrel. Configures the default PocketBaseAdapter once.
// Never exports the PocketBase SDK, client instance, or authStore.

import { BaseModel } from './BaseModel.js';
import { PocketBaseAdapter } from './PocketBaseAdapter.js';

const defaultAdapter = new PocketBaseAdapter();
BaseModel.setAdapter(defaultAdapter);

// Thin HTTP helper for custom server routes (e.g. /api/fg/availability) without exposing the SDK.
export const bormApi = {
  get(path, query) {
    return BaseModel.getAdapter().request(path, { method: 'GET', query });
  },
  post(path, body) {
    return BaseModel.getAdapter().request(path, { method: 'POST', body });
  },
};

export { BaseModel } from './BaseModel.js';
export { bormAuth } from './auth.js';
export { compileQuery } from './query.js';
export {
  BormError,
  BormNetworkError,
  BormAuthError,
  BormForbiddenError,
  BormNotFoundError,
  BormValidationError,
  BormConflictError,
  mapSdkError,
  friendlyError,
} from './errors.js';

export {
  User,
  Course,
  Instructor,
  Vehicle,
  LearnerProfile,
  Enrollment,
  Payment,
  Enquiry,
  Lesson,
  Waitlist,
  ProgressNote,
  PracticeAttempt,
  LeaveRequest,
  LicenceRecord,
  VehicleLog,
  Notification,
  ReassignmentRequest,
} from './models/index.js';
