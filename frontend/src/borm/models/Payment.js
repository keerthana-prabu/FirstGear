import { BaseModel } from '../BaseModel.js';
import { Enrollment } from './Enrollment.js';
import { User } from './User.js';

export class Payment extends BaseModel {
  static collectionName = 'payments';

  static fields = {
    enrollment: { type: 'relation' },
    learner: { type: 'relation', required: true },
    amount: { type: 'number' },
    method: { type: 'select', values: ['upi', 'card', 'cash'] },
    type: { type: 'select', values: ['course', 'extra', 'refresher', 'licence_service'] },
    gst_amount: { type: 'number' },
    govt_fee: { type: 'number' },
    invoice_no: { type: 'text' },
    paid_at: { type: 'date' },
    status: { type: 'select', values: ['pending', 'paid', 'cancelled'] },
    reference: { type: 'text' },
    received_by: { type: 'relation' },
    confirmed_at: { type: 'date' },
  };

  static relations = {
    enrollment: () => Enrollment,
    learner: () => User,
    received_by: () => User,
  };
}
