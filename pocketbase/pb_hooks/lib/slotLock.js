// Atomic per-instructor-per-date lock helper for PocketBase SQLite transactions.
// Performing an UPSERT write on `scheduling_locks` at the start of `runInTransaction`
// forces SQLite to acquire its write lock BEFORE reading existing `lessons`,
// preventing race conditions between concurrent overlapping bookings (e.g. 11:00-12:00 & 11:30-12:30).

function makeLockId(key) {
  // Deterministic 15-char safe alphanumeric id derived from key hash.
  let h1 = 0x811c9dc5;
  let h2 = 0x12345678;
  const text = String(key || '');
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return ('sl' + h1.toString(36) + h2.toString(36)).slice(0, 15).padEnd(15, '0');
}

function acquireSlotLocks(txApp, keys) {
  const uniqueSorted = [...new Set((keys || []).filter(Boolean))].sort();
  for (const key of uniqueSorted) {
    const id = makeLockId(key);
    txApp
      .db()
      .newQuery(
        'INSERT INTO scheduling_locks (id, lock_key, seq, created, updated) ' +
          "VALUES ({:id}, {:key}, 1, strftime('%Y-%m-%d %H:%M:%fZ','now'), strftime('%Y-%m-%d %H:%M:%fZ','now')) " +
          "ON CONFLICT(lock_key) DO UPDATE SET seq = seq + 1, updated = strftime('%Y-%m-%d %H:%M:%fZ','now')",
      )
      .bind({ id, key })
      .execute();
  }
}

module.exports = { acquireSlotLocks, makeLockId };
