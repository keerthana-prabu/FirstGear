// Pure Phase 7D helpers (CommonJS, no PocketBase globals).
// Tested directly in Node via `npm run test:hooks`.

function normStr(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

function validateParentLinkRequest({ profile, parentId, parentUser }) {
  if (!profile) {
    return { ok: false, status: 404, message: 'Learner profile not found.' };
  }

  const pid = normStr(parentId);
  if (!pid) {
    return { ok: true, action: 'unlink', parentId: '' };
  }

  if (!parentUser) {
    return { ok: false, status: 404, message: 'Parent user account not found.' };
  }

  if (normStr(parentUser.role) !== 'parent') {
    return { ok: false, status: 400, message: 'Selected account must have the parent role.' };
  }

  if (normStr(parentUser.id) === normStr(profile.user)) {
    return { ok: false, status: 400, message: 'A learner cannot be linked as their own parent.' };
  }

  return { ok: true, action: 'link', parentId: normStr(parentUser.id) };
}

// Safe projection for admin parent-account dropdowns (id, name, email only).
function toParentOption(userObj) {
  return {
    id: userObj.id,
    name: normStr(userObj.name) || 'Parent',
    email: normStr(userObj.email),
  };
}

module.exports = {
  validateParentLinkRequest,
  toParentOption,
};
