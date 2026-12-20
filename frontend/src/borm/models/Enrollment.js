import { BaseModel } from '../BaseModel.js';
import { User } from './User.js';
import { Course } from './Course.js';

export class Enrollment extends BaseModel {
  static collectionName = 'enrollments';

  static fields = {
    learner: { type: 'relation', required: true },
    course: { type: 'relation', required: true },
    status: { type: 'select', values: ['pending_payment', 'active', 'completed', 'cancelled'] },
    lessons_total: { type: 'number' },
    lessons_used: { type: 'number' },
    extra_lessons: { type: 'number' },
    amount_total: { type: 'number' },
    amount_paid: { type: 'number' },
  };

  static relations = {
    learner: () => User,
    course: () => Course,
  };
}
