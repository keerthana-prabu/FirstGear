import { BaseModel } from '../BaseModel.js';
import { User } from './User.js';

export class LicenceRecord extends BaseModel {
  static collectionName = 'licence_records';

  static fields = {
    learner: { type: 'relation', required: true },
    ll_applied_date: { type: 'date' },
    ll_issue_date: { type: 'date' },
    test_date: { type: 'date' },
    test_result: { type: 'select', values: ['pending', 'pass', 'fail'] },
    review_rating: { type: 'number' },
    review_text: { type: 'text' },
    marked_by: { type: 'relation' },
  };

  static relations = {
    learner: () => User,
    marked_by: () => User,
  };
}
