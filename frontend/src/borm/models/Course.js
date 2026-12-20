import { BaseModel } from '../BaseModel.js';

export class Course extends BaseModel {
  static collectionName = 'courses';

  static fields = {
    name: { type: 'text', required: true },
    vehicle_type: { type: 'select', values: ['car', 'scooter'] },
    price: { type: 'number' },
    price_type: { type: 'select', values: ['fixed', 'per_lesson'] },
    lessons_count: { type: 'number' },
    lesson_minutes: { type: 'number' },
    description: { type: 'text' },
    includes: { type: 'text' },
  };

  static relations = {};
}
