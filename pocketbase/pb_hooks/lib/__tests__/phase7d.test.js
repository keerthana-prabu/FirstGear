const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { validateParentLinkRequest, toParentOption } = require('../phase7d.js');

describe('phase7d parent linking validation', () => {
  it('allows unlinking when parentId is empty', () => {
    assert.deepEqual(
      validateParentLinkRequest({ profile: { id: 'lp1', user: 'u1' }, parentId: '' }),
      { ok: true, action: 'unlink', parentId: '' },
    );
  });

  it('allows linking a valid parent role account different from the learner', () => {
    assert.deepEqual(
      validateParentLinkRequest({
        profile: { id: 'lp1', user: 'u1' },
        parentId: 'p1',
        parentUser: { id: 'p1', role: 'parent' },
      }),
      { ok: true, action: 'link', parentId: 'p1' },
    );
  });

  it('rejects missing profile, missing user, non-parent role, and self-link', () => {
    assert.equal(validateParentLinkRequest({ profile: null, parentId: 'p1' }).status, 404);
    assert.equal(
      validateParentLinkRequest({ profile: { id: 'lp1', user: 'u1' }, parentId: 'p1', parentUser: null }).status,
      404,
    );
    assert.equal(
      validateParentLinkRequest({
        profile: { id: 'lp1', user: 'u1' },
        parentId: 'u2',
        parentUser: { id: 'u2', role: 'learner' },
      }).status,
      400,
    );
    assert.equal(
      validateParentLinkRequest({
        profile: { id: 'lp1', user: 'u1' },
        parentId: 'u1',
        parentUser: { id: 'u1', role: 'parent' },
      }).status,
      400,
    );
  });

  it('projects only safe fields for parent dropdown options', () => {
    const opt = toParentOption({ id: 'p1', name: 'Parent One', email: 'p@test.local', phone: '9999999999', role: 'parent' });
    assert.deepEqual(opt, { id: 'p1', name: 'Parent One', email: 'p@test.local' });
    assert.equal('phone' in opt, false);
    assert.equal('role' in opt, false);
  });
});
