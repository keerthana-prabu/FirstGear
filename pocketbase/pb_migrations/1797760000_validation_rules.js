/// <reference path="../pb_data/types.d.ts" />

// Validation rules & atomic scheduling lock migration:
// 1. Add optional `dob` (date) field on `users` so 18+ age validation can be enforced
//    during registration without breaking existing learner accounts.
// 2. Add internal-only `scheduling_locks` collection to serialize concurrent lesson
//    booking/reschedule/reassignment writes per instructor+date inside SQLite transactions.
migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  if (!users.fields.getByName('dob')) {
    users.fields.add(new DateField({ name: 'dob' }));
    app.save(users);
  }

  let existingLock = null;
  try {
    existingLock = app.findCollectionByNameOrId('scheduling_locks');
  } catch {
    existingLock = null;
  }
  if (!existingLock) {
    const col = new Collection({
      id: 'schedlockcol000',
      name: 'scheduling_locks',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'lock_key', type: 'text', required: true },
        { name: 'seq', type: 'number', required: false, onlyInt: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_scheduling_locks_key` ON `scheduling_locks` (`lock_key`)',
      ],
    });
    app.save(col);
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId('scheduling_locks');
    app.delete(col);
  } catch {
    // Already removed.
  }

  try {
    const users = app.findCollectionByNameOrId('users');
    users.fields.removeByName('dob');
    app.save(users);
  } catch {
    // Ignore rollback failure.
  }
});
