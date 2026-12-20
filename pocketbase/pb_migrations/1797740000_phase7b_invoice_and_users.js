/// <reference path="../pb_data/types.d.ts" />

// Phase 7B:
// 1. Add internal-only `invoice_counters` collection for concurrency-safe FG-YYYY-NNNN numbering.
// 2. Add explicit @request.auth.id != "" guard to users.updateRule (role changes already blocked).
migrate((app) => {
  const col = new Collection({
    name: 'invoice_counters',
    type: 'base',
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      {
        name: 'year',
        type: 'number',
        required: true,
        onlyInt: true,
      },
      {
        name: 'last_seq',
        type: 'number',
        required: false,
        onlyInt: true,
      },
    ],
    indexes: [
      'CREATE UNIQUE INDEX `idx_invoice_counters_year` ON `invoice_counters` (`year`)',
    ],
  });
  app.save(col);

  const users = app.findCollectionByNameOrId('users');
  unmarshal({
    updateRule: '@request.auth.id != "" && ((id = @request.auth.id && @request.body.role:isset = false) || @request.auth.role = "admin")',
  }, users);
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  unmarshal({
    updateRule: '(id = @request.auth.id && @request.body.role:isset = false) || @request.auth.role = "admin"',
  }, users);
  app.save(users);

  try {
    const col = app.findCollectionByNameOrId('invoice_counters');
    app.delete(col);
  } catch {
    // Already deleted.
  }
});
