/// <reference path="../pb_data/types.d.ts" />

// Phase 7D hooks:
// 1. GET /api/fg/admin/parents (admin-only parent account search; id/name/email only).
// 2. POST /api/fg/admin/link-parent (admin-only transactional link/unlink on learner_profiles.parent).

routerAdd('GET', '/api/fg/admin/parents', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { toParentOption } = require(`${__hooks}/lib/phase7d.js`);
  const query = String(e.request.url.query().get('q') || '').trim().toLowerCase();
  const rows = e.app.findRecordsByFilter('users', 'role = "parent"', 'name', 200, 0);

  const items = rows
    .map((u) => toParentOption({ id: u.id, name: u.get('name'), email: u.get('email') }))
    .filter((u) => !query || u.name.toLowerCase().includes(query) || u.email.toLowerCase().includes(query));

  return e.json(200, { items });
}, $apis.requireAuth());

routerAdd('POST', '/api/fg/admin/link-parent', (e) => {
  if (!e.auth) throw new UnauthorizedError('Please log in first.');
  if (e.auth.get('role') !== 'admin') {
    throw new ForbiddenError('Admin access required.');
  }

  const { validateParentLinkRequest } = require(`${__hooks}/lib/phase7d.js`);
  const body = e.requestInfo().body || {};
  const profileId = String(body.profile || '').trim();
  const parentId = body.parent === null || body.parent === undefined ? '' : String(body.parent).trim();

  if (!profileId) throw new BadRequestError('Missing learner profile id.');

  let result;
  e.app.runInTransaction((txApp) => {
    let profileRec = null;
    try {
      profileRec = txApp.findRecordById('learner_profiles', profileId);
    } catch {
      profileRec = null;
    }

    let parentRec = null;
    if (parentId) {
      try {
        parentRec = txApp.findRecordById('users', parentId);
      } catch {
        parentRec = null;
      }
    }

    const check = validateParentLinkRequest({
      profile: profileRec ? { id: profileRec.id, user: profileRec.get('user') } : null,
      parentId,
      parentUser: parentRec ? { id: parentRec.id, role: parentRec.get('role') } : null,
    });
    if (!check.ok) {
      if (check.status === 404) throw new NotFoundError(check.message);
      throw new BadRequestError(check.message);
    }

    profileRec.set('parent', check.parentId);
    txApp.save(profileRec);

    result = {
      profileId: profileRec.id,
      learnerId: profileRec.get('user'),
      parentId: check.parentId,
      parentName: parentRec ? (parentRec.get('name') || 'Parent') : '',
      parentEmail: parentRec ? (parentRec.get('email') || '') : '',
    };
  });

  console.log(
    `[AUDIT] link-parent profile=${result.profileId} learner=${result.learnerId} parent=${result.parentId || 'NONE'} by=${e.auth.id}`,
  );
  return e.json(200, result);
}, $apis.requireAuth());
