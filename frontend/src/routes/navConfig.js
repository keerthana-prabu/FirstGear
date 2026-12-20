// Role-based navigation links and home routes.

import { ROLES, ROLE_HOME } from '../lib/constants.js';

export const NAV_BY_ROLE = {
  [ROLES.learner]: [
    { label: 'Dashboard', to: '/learner/dashboard' },
    { label: 'Book a lesson', to: '/learner/book' },
    { label: 'My lessons', to: '/learner/my-lessons' },
    { label: 'Courses', to: '/learner/courses' },
    { label: 'Payments', to: '/learner/payments' },
    { label: 'Progress', to: '/learner/progress' },
    { label: 'Practice test', to: '/learner/practice-test' },
    { label: 'Licence', to: '/learner/licence' },
    { label: 'Profile', to: '/learner/profile' },
  ],
  [ROLES.parent]: [
    { label: 'Linked learners', to: '/parent' },
  ],
  [ROLES.instructor]: [
    { label: 'My schedule', to: '/instructor' },
    { label: 'My lessons', to: '/instructor/lessons' },
    { label: 'Leave requests', to: '/instructor/leave' },
  ],
  [ROLES.admin]: [
    { label: 'Schedule', to: '/admin/schedule' },
    { label: 'Enquiries', to: '/admin/enquiries' },
    { label: 'Learners', to: '/admin/learners' },
    { label: 'Courses', to: '/admin/courses' },
    { label: 'Instructors', to: '/admin/instructors' },
    { label: 'Leave requests', to: '/admin/leave-requests' },
    { label: 'Vehicles', to: '/admin/vehicles' },
    { label: 'Payments', to: '/admin/payments' },
    { label: 'Licence', to: '/admin/licence' },
  ],
};

export function getNavItems(role) {
  return NAV_BY_ROLE[role] || [];
}

export function getRoleHome(role) {
  return ROLE_HOME[role] || '/login';
}
