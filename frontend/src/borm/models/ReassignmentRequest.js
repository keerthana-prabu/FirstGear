import { BaseModel } from '../BaseModel.js';
import { Lesson } from './Lesson.js';
import { User } from './User.js';
import { Instructor } from './Instructor.js';
import { Vehicle } from './Vehicle.js';

export class ReassignmentRequest extends BaseModel {
  static collectionName = 'reassignment_requests';

  static fields = {
    lesson: { type: 'relation', required: true },
    learner: { type: 'relation', required: true },
    previous_instructor: { type: 'relation', required: true },
    proposed_instructor: { type: 'relation', required: true },
    previous_vehicle: { type: 'relation' },
    proposed_vehicle: { type: 'relation' },
    proposed_date: { type: 'text' },
    proposed_start_time: { type: 'text' },
    proposed_end_time: { type: 'text' },
    requested_by: { type: 'relation' },
    status: { type: 'select', required: true, values: ['pending', 'accepted', 'declined'] },
    reason: { type: 'text' },
    responded_at: { type: 'date' },
  };

  static relations = {
    lesson: () => Lesson,
    learner: () => User,
    previous_instructor: () => Instructor,
    proposed_instructor: () => Instructor,
    previous_vehicle: () => Vehicle,
    proposed_vehicle: () => Vehicle,
    requested_by: () => User,
  };
}
