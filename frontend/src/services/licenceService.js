// Learner's licence tracking, review, and test date service.

import { LicenceRecord } from '../borm/index.js';
import { requireUserId } from './authService.js';

export async function fetchLicence() {
  const record = await LicenceRecord.findFirst({
    where: { learner: requireUserId() },
    sort: '-created',
  });
  return record ? record.toJSON() : null;
}

export async function saveReview(licence, rating, text) {
  if (!licence) throw new Error('No test result has been recorded yet.');
  const updated = await LicenceRecord.update(licence.id, {
    review_rating: rating,
    review_text: text,
  });
  return updated.toJSON();
}

export async function saveTestDate(licence, date) {
  if (licence) {
    const updated = await LicenceRecord.update(licence.id, { test_date: date });
    return updated.toJSON();
  }
  const created = await LicenceRecord.create({
    learner: requireUserId(),
    test_date: date,
    test_result: 'pending',
  });
  return created.toJSON();
}
