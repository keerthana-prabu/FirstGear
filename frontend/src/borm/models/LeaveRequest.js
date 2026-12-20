import { BaseModel } from '../BaseModel.js';
import { Instructor } from './Instructor.js';

export class LeaveRequest extends BaseModel {
  static collectionName = 'leave_requests';

  static fields = {
    instructor: { type: 'relation', required: true },
    from_date: { type: 'date' },
    to_date: { type: 'date' },
    type: { type: 'select', values: ['leave', 'sick'] },
    reason: { type: 'text' },
    status: { type: 'select', values: ['pending', 'approved', 'rejected'] },
  };

  static relations = {
    instructor: () => Instructor,
  };
}
