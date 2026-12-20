// Public enquiry submission service.

import { Enquiry } from '../borm/index.js';

export async function createEnquiry(data) {
  const record = await Enquiry.create(data);
  return record.toJSON();
}
