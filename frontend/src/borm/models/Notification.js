import { BaseModel } from '../BaseModel.js';
import { User } from './User.js';

export class Notification extends BaseModel {
  static collectionName = 'notifications';

  static fields = {
    user: { type: 'relation', required: true },
    title: { type: 'text' },
    body: { type: 'text' },
    read: { type: 'bool' },
    link: { type: 'text' },
  };

  static relations = {
    user: () => User,
  };
}
