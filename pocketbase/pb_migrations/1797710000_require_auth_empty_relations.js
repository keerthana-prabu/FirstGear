/// <reference path="../pb_data/types.d.ts" />

// Fix unauthenticated empty-string matches ("" = "") in collection API rules
// when comparing optional relations or @request.body fields to @request.auth.id.
migrate((app) => {
  const updates = {
    learner_profiles: {
      listRule: '@request.auth.id != "" && (user = @request.auth.id || parent = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
      viewRule: '@request.auth.id != "" && (user = @request.auth.id || parent = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor")',
      createRule: '@request.auth.id != "" && (@request.body.user = @request.auth.id || @request.auth.role = "admin")',
      updateRule: '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")',
    },
    lessons: {
      listRule: '@request.auth.id != "" && (learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin")',
      viewRule: '@request.auth.id != "" && (learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin")',
      createRule: '@request.auth.id != "" && (@request.body.learner = @request.auth.id || @request.auth.role = "admin")',
      updateRule: '@request.auth.id != "" && (learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin")',
    },
    progress_notes: {
      updateRule: '@request.auth.id != "" && (instructor.user = @request.auth.id || @request.auth.role = "admin")',
    },
    payments: {
      createRule: '@request.auth.id != "" && (@request.body.learner = @request.auth.id || @request.auth.role = "admin")',
    },
    waitlist: {
      createRule: '@request.auth.id != "" && @request.body.learner = @request.auth.id',
    },
    practice_attempts: {
      createRule: '@request.auth.id != "" && @request.body.learner = @request.auth.id',
    },
    licence_records: {
      createRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin")',
    },
  };

  for (const [name, rules] of Object.entries(updates)) {
    const col = app.findCollectionByNameOrId(name);
    unmarshal(rules, col);
    app.save(col);
  }
}, (app) => {
  const previous = {
    learner_profiles: {
      listRule: 'user = @request.auth.id || parent = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"',
      viewRule: 'user = @request.auth.id || parent = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"',
      createRule: '@request.body.user = @request.auth.id || @request.auth.role = "admin"',
      updateRule: 'user = @request.auth.id || @request.auth.role = "admin"',
    },
    lessons: {
      listRule: 'learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin"',
      viewRule: 'learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin"',
      createRule: '@request.body.learner = @request.auth.id || @request.auth.role = "admin"',
      updateRule: 'learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin"',
    },
    progress_notes: {
      updateRule: 'instructor.user = @request.auth.id || @request.auth.role = "admin"',
    },
    payments: {
      createRule: '@request.body.learner = @request.auth.id || @request.auth.role = "admin"',
    },
    waitlist: {
      createRule: '@request.body.learner = @request.auth.id',
    },
    practice_attempts: {
      createRule: '@request.body.learner = @request.auth.id',
    },
    licence_records: {
      createRule: 'learner = @request.auth.id || @request.auth.role = "admin"',
    },
  };

  for (const [name, rules] of Object.entries(previous)) {
    const col = app.findCollectionByNameOrId(name);
    unmarshal(rules, col);
    app.save(col);
  }
});
