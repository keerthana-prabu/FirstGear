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

// Every driving lesson has a fixed duration of 1 hour (60 minutes).
export const ONE_HOUR_MINUTES = 60;

export const SHIFT_LABELS = {
  morning: 'Morning (6:00 AM – 1:00 PM)',
  evening: 'Evening (1:00 PM – 8:00 PM)',
  both: 'Morning & Evening (6:00 AM – 8:00 PM)',
};

export const REASSIGNMENT_PROMPT_MESSAGE =
  'Your driving lesson instructor has been proposed for reassignment. Are you comfortable with the new instructor?';

export const MIN_LEARNER_AGE = 18;

export const AGE_RESTRICTION_MESSAGE =
  'You must be at least 18 years old to register for driving courses.';

export const REFRESHER_ELIGIBILITY_MESSAGE =
  'The Refresher Course is available only for existing driving licence holders. If you are learning to drive or preparing to obtain your licence, please explore our regular driving courses.';

export const INSTRUCTOR_OVERLAP_MESSAGE =
  'This instructor already has a lesson scheduled during the selected time. Please choose another time or instructor.';
