import { BaseModel } from '../BaseModel.js';

export class Enquiry extends BaseModel {
  static collectionName = 'enquiries';

  static fields = {
    name: { type: 'text', required: true },
    phone: { type: 'text', required: true },
    email: { type: 'email' },
    vehicle_type: { type: 'select', values: ['car', 'scooter'] },
    has_learner_licence: { type: 'bool' },
    preferred_time: { type: 'text' },
    pickup_address: { type: 'text' },
    message: { type: 'text' },
    source: { type: 'select', values: ['web', 'call', 'walkin', 'whatsapp'] },
    status: { type: 'select', values: ['new', 'contacted', 'trial_booked', 'enrolled', 'lost'] },
    notes: { type: 'text' },
  };

  static relations = {};
}
