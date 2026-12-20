// Read-only Parent Portal service backed by server-verified ownership routes.

import { bormApi } from '../borm/index.js';

export async function fetchLinkedLearners() {
  const res = await bormApi.get('/api/fg/parent/learners');
  return res?.items || [];
}

export function fetchParentLearnerDetail(learnerId) {
  return bormApi.get(`/api/fg/parent/learner/${encodeURIComponent(learnerId)}`);
}
