/// <reference path="../pb_data/types.d.ts" />

// Feature updates migration:
// 1. Update instructors.shift to support morning, evening, and both.
// 2. Add licence holder fields to learner_profiles (has_licence, licence_number, licence_type, licence_expiry).
// 3. Add lesson_type, completion metadata, and reschedule metadata to lessons.
// 4. Add cash payment confirmation fields to payments (status, reference, received_by, confirmed_at)
//    with unique partial index on non-empty reference and backfill existing payments to status='paid'.
// 5. Update courses.lesson_minutes to 60 for the 1-hour driving class requirement.
// 6. Create reassignment_requests collection with unique partial index preventing multiple pending requests per lesson.
migrate((app) => {
  const usersCol = app.findCollectionByNameOrId('users');
  const instructorsCol = app.findCollectionByNameOrId('instructors');
  const vehiclesCol = app.findCollectionByNameOrId('vehicles');
  const lessonsCol = app.findCollectionByNameOrId('lessons');
  const learnerProfilesCol = app.findCollectionByNameOrId('learner_profiles');
  const paymentsCol = app.findCollectionByNameOrId('payments');

  // 1. Instructors: allow 'both' shift alongside 'morning' and 'evening'.
  const shiftField = instructorsCol.fields.getByName('shift');
  if (shiftField) {
    shiftField.values = ['morning', 'evening', 'both'];
  }
  app.save(instructorsCol);

  // 2. Learner profiles: existing licence holder information.
  if (!learnerProfilesCol.fields.getByName('has_licence')) {
    learnerProfilesCol.fields.add(new BoolField({ name: 'has_licence' }));
  }
  if (!learnerProfilesCol.fields.getByName('licence_number')) {
    learnerProfilesCol.fields.add(new TextField({ name: 'licence_number' }));
  }
  if (!learnerProfilesCol.fields.getByName('licence_type')) {
    learnerProfilesCol.fields.add(new TextField({ name: 'licence_type' }));
  }
  if (!learnerProfilesCol.fields.getByName('licence_expiry')) {
    learnerProfilesCol.fields.add(new DateField({ name: 'licence_expiry' }));
  }
  app.save(learnerProfilesCol);

  // 3. Lessons: lesson_type, completion & reschedule metadata.
  if (!lessonsCol.fields.getByName('lesson_type')) {
    lessonsCol.fields.add(new SelectField({
      name: 'lesson_type',
      maxSelect: 1,
      values: ['regular', 'refresher', 'practice', 'trial'],
    }));
  }
  if (!lessonsCol.fields.getByName('completed_at')) {
    lessonsCol.fields.add(new DateField({ name: 'completed_at' }));
  }
  if (!lessonsCol.fields.getByName('completed_by')) {
    lessonsCol.fields.add(new RelationField({
      name: 'completed_by',
      collectionId: usersCol.id,
      maxSelect: 1,
    }));
  }
  if (!lessonsCol.fields.getByName('completion_note')) {
    lessonsCol.fields.add(new TextField({ name: 'completion_note' }));
  }
  if (!lessonsCol.fields.getByName('rescheduled_at')) {
    lessonsCol.fields.add(new DateField({ name: 'rescheduled_at' }));
  }
  if (!lessonsCol.fields.getByName('rescheduled_from')) {
    lessonsCol.fields.add(new TextField({ name: 'rescheduled_from' }));
  }
  app.save(lessonsCol);

  // 4. Payments: cash confirmation tracking & reference uniqueness.
  if (!paymentsCol.fields.getByName('status')) {
    paymentsCol.fields.add(new SelectField({
      name: 'status',
      maxSelect: 1,
      values: ['pending', 'paid', 'cancelled'],
    }));
  }
  if (!paymentsCol.fields.getByName('reference')) {
    paymentsCol.fields.add(new TextField({ name: 'reference' }));
  }
  if (!paymentsCol.fields.getByName('received_by')) {
    paymentsCol.fields.add(new RelationField({
      name: 'received_by',
      collectionId: usersCol.id,
      maxSelect: 1,
    }));
  }
  if (!paymentsCol.fields.getByName('confirmed_at')) {
    paymentsCol.fields.add(new DateField({ name: 'confirmed_at' }));
  }
  const hasRefIdx = paymentsCol.indexes.some((idx) => String(idx).includes('idx_payments_reference'));
  if (!hasRefIdx) {
    paymentsCol.indexes.push(
      "CREATE UNIQUE INDEX `idx_payments_reference` ON `payments` (`reference`) WHERE `reference` != ''",
    );
  }
  app.save(paymentsCol);

  // Backfill existing payments to status='paid' for backward compatibility.
  try {
    const existingPayments = app.findRecordsByFilter('payments', 'status = ""', '', 5000, 0);
    for (const p of existingPayments) {
      p.set('status', 'paid');
      if (!p.get('confirmed_at') && p.get('paid_at')) {
        p.set('confirmed_at', p.get('paid_at'));
      }
      app.save(p);
    }
  } catch {
    // No existing payment rows to backfill.
  }

  // 5. Courses: standardize all driving lessons to 60 minutes (1 hour).
  try {
    const courses = app.findRecordsByFilter('courses', 'lesson_minutes != 60', '', 500, 0);
    for (const c of courses) {
      c.set('lesson_minutes', 60);
      app.save(c);
    }
  } catch {
    // No courses yet.
  }

  // 6. Reassignment requests collection (learner consent workflow).
  let existingReassign = null;
  try {
    existingReassign = app.findCollectionByNameOrId('reassignment_requests');
  } catch {
    existingReassign = null;
  }
  if (!existingReassign) {
    const reassignCol = new Collection({
      id: 'reassignreqcol0',
      name: 'reassignment_requests',
      type: 'base',
      listRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin" || previous_instructor.user = @request.auth.id || proposed_instructor.user = @request.auth.id)',
      viewRule: '@request.auth.id != "" && (learner = @request.auth.id || @request.auth.role = "admin" || previous_instructor.user = @request.auth.id || proposed_instructor.user = @request.auth.id)',
      createRule: '@request.auth.role = "admin"',
      updateRule: '@request.auth.role = "admin"',
      deleteRule: '@request.auth.role = "admin"',
      fields: [
        {
          name: 'lesson',
          type: 'relation',
          required: true,
          collectionId: lessonsCol.id,
          maxSelect: 1,
        },
        {
          name: 'learner',
          type: 'relation',
          required: true,
          collectionId: usersCol.id,
          maxSelect: 1,
        },
        {
          name: 'previous_instructor',
          type: 'relation',
          required: true,
          collectionId: instructorsCol.id,
          maxSelect: 1,
        },
        {
          name: 'proposed_instructor',
          type: 'relation',
          required: true,
          collectionId: instructorsCol.id,
          maxSelect: 1,
        },
        {
          name: 'previous_vehicle',
          type: 'relation',
          collectionId: vehiclesCol.id,
          maxSelect: 1,
        },
        {
          name: 'proposed_vehicle',
          type: 'relation',
          collectionId: vehiclesCol.id,
          maxSelect: 1,
        },
        { name: 'proposed_date', type: 'text' },
        { name: 'proposed_start_time', type: 'text' },
        { name: 'proposed_end_time', type: 'text' },
        {
          name: 'requested_by',
          type: 'relation',
          collectionId: usersCol.id,
          maxSelect: 1,
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['pending', 'accepted', 'declined'],
        },
        { name: 'reason', type: 'text' },
        { name: 'responded_at', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX `idx_reassignment_pending_lesson` ON `reassignment_requests` (`lesson`) WHERE `status` = 'pending'",
      ],
    });
    app.save(reassignCol);
  }
}, (app) => {
  try {
    const reassignCol = app.findCollectionByNameOrId('reassignment_requests');
    app.delete(reassignCol);
  } catch {
    // Already removed.
  }

  try {
    const paymentsCol = app.findCollectionByNameOrId('payments');
    paymentsCol.indexes = paymentsCol.indexes.filter((idx) => !String(idx).includes('idx_payments_reference'));
    for (const name of ['status', 'reference', 'received_by', 'confirmed_at']) {
      paymentsCol.fields.removeByName(name);
    }
    app.save(paymentsCol);
  } catch {
    // Ignore rollback failure.
  }

  try {
    const lessonsCol = app.findCollectionByNameOrId('lessons');
    for (const name of ['lesson_type', 'completed_at', 'completed_by', 'completion_note', 'rescheduled_at', 'rescheduled_from']) {
      lessonsCol.fields.removeByName(name);
    }
    app.save(lessonsCol);
  } catch {
    // Ignore rollback failure.
  }

  try {
    const learnerProfilesCol = app.findCollectionByNameOrId('learner_profiles');
    for (const name of ['has_licence', 'licence_number', 'licence_type', 'licence_expiry']) {
      learnerProfilesCol.fields.removeByName(name);
    }
    app.save(learnerProfilesCol);
  } catch {
    // Ignore rollback failure.
  }

  try {
    const instructorsCol = app.findCollectionByNameOrId('instructors');
    const shiftField = instructorsCol.fields.getByName('shift');
    if (shiftField) {
      shiftField.values = ['morning', 'evening'];
    }
    app.save(instructorsCol);
  } catch {
    // Ignore rollback failure.
  }
});
