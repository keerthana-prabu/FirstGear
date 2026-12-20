import { BaseModel } from '../BaseModel.js';
import { User } from './User.js';

export class Waitlist extends BaseModel {
  static collectionName = 'waitlist';

  static fields = {
    learner: { type: 'relation', required: true },
    date: { type: 'text' },
    start_time: { type: 'text' },
    vehicle_type: { type: 'select', values: ['car', 'scooter'] },
    status: { type: 'select', values: ['waiting', 'promoted', 'expired'] },
  };

  static relations = {
    learner: () => User,
  };
}
