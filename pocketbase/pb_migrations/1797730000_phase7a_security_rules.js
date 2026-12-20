/// <reference path="../pb_data/types.d.ts" />

// Phase 7A: Lock direct writes on enrollments and payments to admins only
// (learners enrol and pay balances via /api/fg/enrol and /api/fg/pay-balance),
// and add explicit @request.auth.id != "" guards on enrollment/licence read/update rules.
migrate((app) => {
  const enrollments = app.findCollectionByNameOrId('enrollments');
  unmarshal({
    listRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
    viewRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
    createRule: '@request.auth.role = "admin"',
    updateRule: '@request.auth.role = "admin"',
  }, enrollments);
  app.save(enrollments);

  const payments = app.findCollectionByNameOrId('payments');
  unmarshal({
    createRule: '@request.auth.role = "admin"',
  }, payments);
  app.save(payments);

  const licenceRecords = app.findCollectionByNameOrId('licence_records');
  unmarshal({
    listRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
    viewRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
    updateRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
  }, licenceRecords);
  app.save(licenceRecords);
}, (app) => {
  const enrollments = app.findCollectionByNameOrId('enrollments');
  unmarshal({
    listRule: 'learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"',
    viewRule: 'learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"',
    createRule: '@request.auth.id != ""',
    updateRule: 'learner = @request.auth.id || @request.auth.role = "admin"',
  }, enrollments);
  app.save(enrollments);

  const payments = app.findCollectionByNameOrId('payments');
  unmarshal({
    createRule: '@request.auth.id != "" && (@request.body.learner = @request.auth.id || @request.auth.role = "admin")',
  }, payments);
  app.save(payments);

  const licenceRecords = app.findCollectionByNameOrId('licence_records');
  unmarshal({
    listRule: 'learner = @request.auth.id || @request.auth.role = "admin"',
    viewRule: 'learner = @request.auth.id || @request.auth.role = "admin"',
    updateRule: 'learner = @request.auth.id || @request.auth.role = "admin"',
  }, licenceRecords);
  app.save(licenceRecords);
});
