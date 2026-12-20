import { BaseModel } from '../BaseModel.js';
import { Lesson } from './Lesson.js';
import { User } from './User.js';
import { Instructor } from './Instructor.js';

export class ProgressNote extends BaseModel {
  static collectionName = 'progress_notes';

  static fields = {
    lesson: { type: 'relation' },
    learner: { type: 'relation', required: true },
    instructor: { type: 'relation' },
    skills: { type: 'json' },
    remark: { type: 'text' },
    ready_for_test: { type: 'bool' },
  };

  static relations = {
    lesson: () => Lesson,
    learner: () => User,
    instructor: () => Instructor,
  };
}
