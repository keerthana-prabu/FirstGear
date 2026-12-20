// Progress notes and practice test attempts service.
// Progress notes are fetched via /api/fg/my-progress-notes so learners see instructorName
// without exposing instructor user records (emails, phones, roles).

import { PracticeAttempt, bormApi } from '../borm/index.js';
import { requireUserId } from './authService.js';

export async function fetchNotes() {
  const res = await bormApi.get('/api/fg/my-progress-notes');
  return res?.items || [];
}

export async function fetchAttempts() {
  const rows = await PracticeAttempt.findAll({
    where: { learner: requireUserId() },
    sort: '-taken_at',
  });
  return rows.map((row) => row.toJSON());
}

export async function saveAttempt(score, total) {
  const created = await PracticeAttempt.create({
    learner: requireUserId(),
    score,
    total,
    taken_at: new Date().toISOString(),
  });
  return created.toJSON();
}
