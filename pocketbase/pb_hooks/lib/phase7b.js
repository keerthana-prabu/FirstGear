// Pure Phase 7B helpers (CommonJS, no PocketBase globals).
// Tested directly in Node via `npm run test:hooks`.

const IST_OFFSET_MS = 330 * 60 * 1000;
const LICENCE_RESULTS = ['pending', 'pass', 'fail'];

function hasOwn(obj, key) {
  return Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);
}

function normStr(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

// Compute the 4-digit calendar year in IST (UTC+5:30).
function currentYearIST(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return new Date(d.getTime() + IST_OFFSET_MS).getUTCFullYear();
}

function formatInvoiceNo(year, seq) {
  return `FG-${year}-${String(seq).padStart(4, '0')}`;
}

function validateUserRoleCreate({ body, isAdminOrSuperuser }) {
  if (isAdminOrSuperuser) return { ok: true };
  const role = normStr(body && body.role);
  if (role && role !== 'learner') {
    return { ok: false, message: 'Self-registration is restricted to the learner role.' };
  }
  return { ok: true };
}

function validateUserRoleUpdate({ originalRole, nextRole, body, isAdminOrSuperuser }) {
  if (isAdminOrSuperuser) return { ok: true };
  const orig = normStr(originalRole);
  const nxt = normStr(nextRole);
  if (nxt !== orig) {
    return { ok: false, message: 'Only an admin can change user roles.' };
  }
  if (hasOwn(body, 'role') && normStr(body.role) !== orig) {
    return { ok: false, message: 'Only an admin can change user roles.' };
  }
  return { ok: true };
}

function isValidOptionalDate(val) {
  const s = normStr(val);
  if (s === '') return true;
  return /^\d{4}-\d{2}-\d{2}/.test(s);
}

function validateAdminLicencePayload(body) {
  const b = body || {};
  const licenceId = normStr(b.licence);
  if (!licenceId) return { ok: false, message: 'Missing licence id.' };

  const testResult = normStr(b.test_result) || 'pending';
  if (!LICENCE_RESULTS.includes(testResult)) {
    return { ok: false, message: 'test_result must be pending, pass, or fail.' };
  }

  for (const key of ['ll_applied_date', 'll_issue_date', 'test_date']) {
    if (!isValidOptionalDate(b[key])) {
      return { ok: false, message: `${key} must be in YYYY-MM-DD format.` };
    }
  }

  return {
    ok: true,
    licenceId,
    ll_applied_date: normStr(b.ll_applied_date),
    ll_issue_date: normStr(b.ll_issue_date),
    test_date: normStr(b.test_date),
    test_result: testResult,
  };
}

// Map a raw progress_note record + resolved instructor display name to a safe learner payload.
function toSafeProgressNote(noteObj, instructorName) {
  return {
    id: noteObj.id,
    lesson: noteObj.lesson || '',
    learner: noteObj.learner || '',
    instructor: noteObj.instructor || '',
    skills: noteObj.skills || {},
    remark: noteObj.remark || '',
    ready_for_test: Boolean(noteObj.ready_for_test),
    created: noteObj.created,
    updated: noteObj.updated,
    instructorName: normStr(instructorName) || 'Your instructor',
  };
}

module.exports = {
  IST_OFFSET_MS,
  LICENCE_RESULTS,
  currentYearIST,
  formatInvoiceNo,
  validateUserRoleCreate,
  validateUserRoleUpdate,
  validateAdminLicencePayload,
  toSafeProgressNote,
};
