import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { expiryBadge, sortPendingFirst } from '../adminHelpers.js';

describe('adminHelpers', () => {
  const today = new Date('2026-12-20T00:00:00Z');

  it('classifies expired, expiring soon (<=30d), ok, and empty dates', () => {
    assert.equal(expiryBadge('', today).state, 'none');
    assert.equal(expiryBadge('2026-12-10 00:00:00.000Z', today).state, 'expired');
    assert.equal(expiryBadge('2026-12-20 00:00:00.000Z', today).label, 'Due today');
    assert.equal(expiryBadge('2027-01-19 00:00:00.000Z', today).state, 'expiring_soon');
    assert.equal(expiryBadge('2027-02-01 00:00:00.000Z', today).state, 'ok');
  });

  it('sorts pending leave requests before approved and rejected', () => {
    const sorted = sortPendingFirst([
      { id: '1', status: 'rejected' },
      { id: '2', status: 'approved' },
      { id: '3', status: 'pending' },
    ]);
    assert.deepEqual(sorted.map((r) => r.id), ['3', '2', '1']);
  });
});
