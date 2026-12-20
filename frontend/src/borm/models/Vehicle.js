import { BaseModel } from '../BaseModel.js';

export class Vehicle extends BaseModel {
  static collectionName = 'vehicles';

  static fields = {
    reg_no: { type: 'text', required: true },
    type: { type: 'select', values: ['car', 'scooter'] },
    model: { type: 'text' },
    dual_control: { type: 'bool' },
    status: { type: 'select', values: ['available', 'broken_down', 'in_workshop'] },
    expected_back: { type: 'date' },
    rc_expiry: { type: 'date' },
    insurance_expiry: { type: 'date' },
    puc_expiry: { type: 'date' },
    next_service_date: { type: 'date' },
    documents: { type: 'file', multiple: true },
  };

  static relations = {};
}
