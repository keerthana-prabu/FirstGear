const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  currentYearIST,
  formatInvoiceNo,
  validateUserRoleCreate,
  validateUserRoleUpdate,
  validateAdminLicencePayload,
  toSafeProgressNote,
} = require('../phase7b.js');

describe('phase7b invoice helpers', () => {
  it('computes calendar year in IST across midnight year boundary', () => {
    // 2026-12-31 18:29:59 UTC == 2026-12-31 23:59:59 IST -> still 2026
    assert.equal(currentYearIST(new Date('2026-12-31T18:29:59Z')), 2026);
    // 2026-12-31 18:30:00 UTC == 2027-01-01 00:00:00 IST -> 2027
    assert.equal(currentYearIST(new Date('2026-12-31T18:30:00Z')), 2027);
  });

  it('formats sequential FG-YYYY-NNNN invoice numbers', () => {
    assert.equal(formatInvoiceNo(2026, 1), 'FG-2026-0001');
    assert.equal(formatInvoiceNo(2026, 42), 'FG-2026-0042');
    assert.equal(formatInvoiceNo(2027, 1), 'FG-2027-0001');
    assert.equal(formatInvoiceNo(2026, 12345), 'FG-2026-12345');
  });
});

describe('phase7b user role escalation guards', () => {
  it('blocks non-admin role creation above learner', () => {
    assert.equal(validateUserRoleCreate({ body: { role: 'learner' }, isAdminOrSuperuser: false }).ok, true);
    assert.equal(validateUserRoleCreate({ body: { role: 'admin' }, isAdminOrSuperuser: false }).ok, false);
    assert.equal(validateUserRoleCreate({ body: { role: 'instructor' }, isAdminOrSuperuser: false }).ok, false);
    assert.equal(validateUserRoleCreate({ body: { role: 'instructor' }, isAdminOrSuperuser: true }).ok, true);
  });

  it('blocks non-admin role changes on update and permits admins', () => {
    assert.equal(
      validateUserRoleUpdate({ originalRole: 'learner', nextRole: 'learner', body: { name: 'New' }, isAdminOrSuperuser: false }).ok,
      true,
    );
    assert.equal(
      validateUserRoleUpdate({ originalRole: 'learner', nextRole: 'admin', body: { role: 'admin' }, isAdminOrSuperuser: false }).ok,
      false,
    );
    assert.equal(
      validateUserRoleUpdate({ originalRole: 'instructor', nextRole: 'admin', body: { role: 'admin' }, isAdminOrSuperuser: false }).ok,
      false,
    );
    assert.equal(
      validateUserRoleUpdate({ originalRole: 'learner', nextRole: 'instructor', body: { role: 'instructor' }, isAdminOrSuperuser: true }).ok,
      true,
    );
  });
});

describe('phase7b licence update validation & safe progress note mapping', () => {
  it('validates admin licence payload', () => {
    assert.equal(validateAdminLicencePayload({}).ok, false);
    assert.equal(validateAdminLicencePayload({ licence: 'l1', test_result: 'cheat' }).ok, false);
    assert.equal(validateAdminLicencePayload({ licence: 'l1', test_date: 'not-a-date' }).ok, false);
    assert.deepEqual(
      validateAdminLicencePayload({ licence: 'l1', ll_applied_date: '2026-12-01', test_result: 'pass' }),
      {
        ok: true,
        licenceId: 'l1',
        ll_applied_date: '2026-12-01',
        ll_issue_date: '',
        test_date: '',
        test_result: 'pass',
      },
    );
  });

  it('returns only safe fields and instructorName fallback for progress notes', () => {
    const safe = toSafeProgressNote(
      { id: 'n1', learner: 'u1', instructor: 'i1', skills: { Braking: 4 }, remark: 'Good', ready_for_test: true, email: 'secret@x.com' },
      'Meena',
    );
    assert.equal(safe.instructorName, 'Meena');
    assert.equal('email' in safe, false);

    const fallback = toSafeProgressNote({ id: 'n2', learner: 'u1', instructor: 'i1' }, '');
    assert.equal(fallback.instructorName, 'Your instructor');
  });
});
