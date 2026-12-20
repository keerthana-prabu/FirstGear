/// <reference path="../pb_data/types.d.ts" />

// Phase 6: restrict direct lesson writes to admin (learner/instructor actions go through /api/fg/*)
// and allow admins to create instructor/staff accounts. Empty-relation guards stay intact.
migrate((app) => {
  const lessons = app.findCollectionByNameOrId('lessons');
  unmarshal({
    createRule: '@request.auth.role = "admin"',
    updateRule: '@request.auth.role = "admin"',
  }, lessons);
  app.save(lessons);

  const users = app.findCollectionByNameOrId('users');
  unmarshal({
    createRule: '@request.body.role = "learner" || @request.auth.role = "admin"',
  }, users);
  app.save(users);
}, (app) => {
  const lessons = app.findCollectionByNameOrId('lessons');
  unmarshal({
    createRule: '@request.auth.id != "" && (@request.body.learner = @request.auth.id || @request.auth.role = "admin")',
    updateRule: '@request.auth.id != "" && (learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin")',
  }, lessons);
  app.save(lessons);

  const users = app.findCollectionByNameOrId('users');
  unmarshal({
    createRule: '@request.body.role = "learner"',
  }, users);
  app.save(users);
});
