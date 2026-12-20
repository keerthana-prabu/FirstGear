import { BaseModel } from '../BaseModel.js';
import { User } from './User.js';

export class LearnerProfile extends BaseModel {
  static collectionName = 'learner_profiles';

  static fields = {
    user: { type: 'relation', required: true },
    parent: { type: 'relation' },
    dob: { type: 'date' },
    address: { type: 'text' },
    id_proof: { type: 'file' },
    address_proof: { type: 'file' },
    photo: { type: 'file' },
    verification_status: { type: 'select', values: ['pending', 'verified', 'rejected'] },
    reject_reason: { type: 'text' },
    stage: {
      type: 'select',
      values: [
        'documents_pending',
        'documents_verified',
        'enrolled',
        'learning',
        'll_applied',
        'licence_issued',
        'test_eligible',
        'test_booked',
        'passed',
        'failed',
      ],
    },
    consent_name: { type: 'text' },
    consent_signed_at: { type: 'date' },
    signature: { type: 'file' },
    has_licence: { type: 'bool' },
    licence_number: { type: 'text' },
    licence_type: { type: 'text' },
    licence_expiry: { type: 'date' },
  };

  static relations = {
    user: () => User,
    parent: () => User,
  };
}
