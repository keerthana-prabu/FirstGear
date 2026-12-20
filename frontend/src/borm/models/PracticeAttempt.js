import { BaseModel } from '../BaseModel.js';
import { User } from './User.js';

export class PracticeAttempt extends BaseModel {
  static collectionName = 'practice_attempts';

  static fields = {
    learner: { type: 'relation', required: true },
    score: { type: 'number' },
    total: { type: 'number' },
    taken_at: { type: 'date' },
  };

  static relations = {
    learner: () => User,
  };
}
