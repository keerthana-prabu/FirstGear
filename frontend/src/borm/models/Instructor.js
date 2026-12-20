import { BaseModel } from '../BaseModel.js';
import { User } from './User.js';

export class Instructor extends BaseModel {
  static collectionName = 'instructors';

  static fields = {
    user: { type: 'relation', required: true },
    gender: { type: 'select', values: ['male', 'female'] },
    shift: { type: 'select', values: ['morning', 'evening', 'both'] },
    vehicle_types: { type: 'select', multiple: true, values: ['car', 'scooter'] },
    hourly_rate: { type: 'number' },
    active: { type: 'bool' },
  };

  static relations = {
    user: () => User,
  };
}
