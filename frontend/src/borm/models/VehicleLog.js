import { BaseModel } from '../BaseModel.js';
import { Vehicle } from './Vehicle.js';

export class VehicleLog extends BaseModel {
  static collectionName = 'vehicle_logs';

  static fields = {
    vehicle: { type: 'relation', required: true },
    kind: { type: 'select', values: ['fuel', 'service', 'repair', 'breakdown', 'fine'] },
    cost: { type: 'number' },
    note: { type: 'text' },
    date: { type: 'date' },
    incident_at: { type: 'date' },
  };

  static relations = {
    vehicle: () => Vehicle,
  };
}
