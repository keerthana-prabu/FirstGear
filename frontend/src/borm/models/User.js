import { BaseModel } from '../BaseModel.js';

export class User extends BaseModel {
  static collectionName = 'users';

  static fields = {
    email: { type: 'email', required: true },
    name: { type: 'text' },
    avatar: { type: 'file' },
    phone: { type: 'text' },
    dob: { type: 'date' },
    role: { type: 'select', required: true, values: ['learner', 'parent', 'instructor', 'admin'] },
  };

  // Auth-only write fields accepted by PocketBase when creating/updating users.
  static extraWriteFields = {
    password: { type: 'text' },
    passwordConfirm: { type: 'text' },
    emailVisibility: { type: 'bool' },
  };

  static relations = {};
}
