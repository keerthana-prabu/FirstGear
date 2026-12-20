// Shared role identifiers and default landing paths per role.

export const ROLES = {
  learner: 'learner',
  parent: 'parent',
  instructor: 'instructor',
  admin: 'admin',
};

export const ROLE_HOME = {
  [ROLES.learner]: '/learner/dashboard',
  [ROLES.admin]: '/admin',
  [ROLES.instructor]: '/instructor',
  [ROLES.parent]: '/parent',
};

// Charge for extra lessons booked after a course or failed test.
export const EXTRA_LESSON_PRICE = 450;

// Keep in sync with pocketbase/pb_hooks/lib/workflows.js (LATE_CANCEL_HOURS).
export const LATE_CANCEL_HOURS = 3;
