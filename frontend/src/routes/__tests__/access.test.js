import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getAccessDecision } from '../access.js';
import { NAV_BY_ROLE, getNavItems, getRoleHome } from '../navConfig.js';
import { ROLES, ROLE_HOME } from '../../lib/constants.js';

describe('navConfig', () => {
  it('returns learner and admin nav items and empty arrays for other/unknown roles', () => {
    assert.equal(NAV_BY_ROLE[ROLES.learner].length, 9);
    assert.ok(getNavItems(ROLES.learner).some((i) => i.to === '/learner/book'));
    assert.ok(getNavItems(ROLES.learner).some((i) => i.to === '/learner/my-lessons'));
    const adminPaths = getNavItems(ROLES.admin).map((i) => i.to);
    assert.deepEqual(adminPaths, [
      '/admin/schedule',
      '/admin/enquiries',
      '/admin/learners',
      '/admin/courses',
      '/admin/instructors',
      '/admin/leave-requests',
      '/admin/vehicles',
      '/admin/payments',
      '/admin/licence',
    ]);
    assert.deepEqual(getNavItems(ROLES.instructor), [
      { label: 'My schedule', to: '/instructor' },
      { label: 'My lessons', to: '/instructor/lessons' },
      { label: 'Leave requests', to: '/instructor/leave' },
    ]);
    assert.deepEqual(getNavItems(ROLES.parent), [{ label: 'Linked learners', to: '/parent' }]);
    assert.deepEqual(getNavItems('unknown'), []);
  });

  it('resolves role home routes and defaults unknown role to /login', () => {
    assert.equal(getRoleHome(ROLES.learner), ROLE_HOME.learner);
    assert.equal(getRoleHome(ROLES.admin), '/admin');
    assert.equal(getRoleHome(ROLES.instructor), '/instructor');
    assert.equal(getRoleHome(ROLES.parent), '/parent');
    assert.equal(getRoleHome('unknown'), '/login');
    assert.equal(getRoleHome(undefined), '/login');
  });
});

describe('getAccessDecision', () => {
  it('waits while loading even if user is missing', () => {
    assert.deepEqual(getAccessDecision({ user: null, loading: true }), { action: 'wait' });
  });

  it('sends unauthenticated user to login', () => {
    assert.deepEqual(getAccessDecision({ user: null, loading: false, allowedRoles: ['learner'] }), {
      action: 'login',
    });
  });

  it('allows authenticated user when no role restriction is provided', () => {
    assert.deepEqual(getAccessDecision({ user: { id: 'u1', role: 'learner' }, loading: false }), {
      action: 'allow',
    });
    assert.deepEqual(
      getAccessDecision({ user: { id: 'u1', role: 'admin' }, loading: false, allowedRoles: [] }),
      { action: 'allow' },
    );
  });

  it('allows matching role and redirects mismatched role to its own home', () => {
    assert.deepEqual(
      getAccessDecision({ user: { id: 'u1', role: 'learner' }, loading: false, allowedRoles: ['learner'] }),
      { action: 'allow' },
    );
    assert.deepEqual(
      getAccessDecision({ user: { id: 'u2', role: 'admin' }, loading: false, allowedRoles: ['learner'] }),
      { action: 'redirect', to: '/admin' },
    );
    assert.deepEqual(
      getAccessDecision({ user: { id: 'u3', role: 'weird' }, loading: false, allowedRoles: ['learner'] }),
      { action: 'redirect', to: '/login' },
    );
  });
});
