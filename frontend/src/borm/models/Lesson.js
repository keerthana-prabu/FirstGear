import { BaseModel } from '../BaseModel.js';
import { Enrollment } from './Enrollment.js';
import { User } from './User.js';
import { Enquiry } from './Enquiry.js';
import { Instructor } from './Instructor.js';
import { Vehicle } from './Vehicle.js';

export class Lesson extends BaseModel {
  static collectionName = 'lessons';

  static fields = {
    enrollment: { type: 'relation' },
    learner: { type: 'relation' },
    enquiry: { type: 'relation' },
    is_trial: { type: 'bool' },
    instructor: { type: 'relation' },
    vehicle: { type: 'relation' },
    date: { type: 'text' },
    start_time: { type: 'text' },
    end_time: { type: 'text' },
    lesson_no: { type: 'number' },
    status: {
      type: 'select',
      values: [
        'booked',
        'completed',
        'cancelled_free',
        'cancelled_late',
        'cancelled_by_school',
        'needs_reschedule',
        'no_show',
      ],
    },
    pickup: { type: 'bool' },
    pickup_address: { type: 'text' },
    lesson_type: { type: 'select', values: ['regular', 'refresher', 'practice', 'trial'] },
    completed_at: { type: 'date' },
    completed_by: { type: 'relation' },
    completion_note: { type: 'text' },
    rescheduled_at: { type: 'date' },
    rescheduled_from: { type: 'text' },
  };

  static relations = {
    enrollment: () => Enrollment,
    learner: () => User,
    enquiry: () => Enquiry,
    instructor: () => Instructor,
    vehicle: () => Vehicle,
    completed_by: () => User,
  };
}
