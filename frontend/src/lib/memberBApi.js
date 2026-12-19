// Every PocketBase call used by Member B's pages lives in this ONE file (owner: Member B).
// Pages never talk to PocketBase directly, so if a collection or field name changes, fix it here only.
//
// Needs lib/pb.js (A's file) to export the PocketBase client, either as the default export
// or as a named export called `pb`. We accept both.

import * as pbModule from './pb';
import { format } from 'date-fns';
import { splitGst } from './paymentHelpers';

const pb = pbModule.default ?? pbModule.pb;

// PocketBase cancels two identical requests that run at the same time. React runs effects twice
// in development, so we switch that off for every call.
const NO_CANCEL = { requestKey: null };

// ---------- small helpers ----------

// The logged-in user's id. Every learner collection links to the learner by this id.
function me() {
  const id = pb.authStore.record?.id;
  if (!id) throw new Error('Please log in first.');
  return id;
}

export const currentUserName = () => pb.authStore.record?.name || '';
const isNotFound = (e) => e?.status === 404;

// Turns any error into a sentence we can show next to the form (never a browser alert).
export function friendlyError(err) {
  if (!err) return 'Something went wrong.';
  if (err.status === 0) return 'Cannot reach the server. Is PocketBase running?';
  if (err.status === 401 || err.status === 403) return 'You do not have access. Please log in again.';
  const fields =
    err.response?.data &&
    Object.entries(err.response.data)
      .map(([key, v]) => `${key}: ${v.message}`)
      .join(', ');
  return fields || err.response?.message || err.message || 'Something went wrong.';
}

// start_time may be stored as "07:15" or as minutes since midnight (435). Show either as "7:15 AM".
export function showTime(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value);
  let hours;
  let mins;
  if (/^\d{1,4}$/.test(text)) {
    hours = Math.floor(Number(text) / 60);
    mins = Number(text) % 60;
  } else {
    const parts = text.match(/^(\d{1,2}):(\d{2})/);
    if (!parts) return text;
    hours = Number(parts[1]);
    mins = Number(parts[2]);
  }
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

// ---------- courses (anyone can read them) ----------

// In the database `includes` is one text field, one item per line. The pages want a list.
function normaliseCourse(r) {
  return {
    id: r.id,
    name: r.name,
    vehicle_type: r.vehicle_type,
    price: r.price,
    price_type: r.price_type,
    lessons_count: r.lessons_count || null,
    lesson_minutes: r.lesson_minutes,
    description: r.description,
    includes: String(r.includes || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  };
}

export async function fetchCourses() {
  const rows = await pb.collection('courses').getFullList({ sort: 'created', ...NO_CANCEL });
  return rows.map(normaliseCourse);
}

export async function fetchCourse(id) {
  try {
    return normaliseCourse(await pb.collection('courses').getOne(id, NO_CANCEL));
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
}

// ---------- enquiry (public: no login needed) ----------

export async function createEnquiry(data) {
  return pb.collection('enquiries').create(data, NO_CANCEL);
}

// ---------- profile and documents ----------

// A learner has at most one profile (unique index on `user`). Returns null if none yet.
export async function fetchMyProfile() {
  try {
    return await pb
      .collection('learner_profiles')
      .getFirstListItem(pb.filter('user = {:id}', { id: me() }), NO_CANCEL);
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
}

export const fileUrl = (record, filename) => (filename ? pb.files.getURL(record, filename) : '');

// Create or update the profile. Files must be sent as FormData.
export async function saveProfile(existing, { dob, address, files }) {
  const fd = new FormData();
  fd.append('dob', dob);
  fd.append('address', address);
  let anyNewFile = false;
  for (const [key, file] of Object.entries(files)) {
    if (file) {
      fd.append(key, file);
      anyNewFile = true;
    }
  }
  // New documents (or a fix after a rejection) go back to the admin for checking
  if (!existing || existing.verification_status === 'rejected' || anyNewFile) {
    fd.append('verification_status', 'pending');
  }
  if (existing) return pb.collection('learner_profiles').update(existing.id, fd, NO_CANCEL);

  fd.append('user', me());
  fd.append('stage', 'documents_pending');
  return pb.collection('learner_profiles').create(fd, NO_CANCEL);
}

// Consent tick + typed name + drawn signature (a PNG made from the canvas).
export async function saveConsent(profile, { name, signatureDataUrl }) {
  if (!profile) throw new Error('Please complete your profile first, then sign the form.');
  const fd = new FormData();
  fd.append('consent_name', name);
  fd.append('consent_signed_at', new Date().toISOString());
  if (signatureDataUrl) {
    const blob = await (await fetch(signatureDataUrl)).blob();
    fd.append('signature', new File([blob], 'signature.png', { type: 'image/png' }));
  }
  return pb.collection('learner_profiles').update(profile.id, fd, NO_CANCEL);
}

// ---------- enrolment and payments ----------

function normaliseEnrollment(r) {
  if (!r) return null;
  return { ...r, course: r.expand?.course ? normaliseCourse(r.expand.course) : null };
}

// The learner's current enrolment (newest one that is not cancelled), or null.
export async function fetchMyEnrollment() {
  const res = await pb.collection('enrollments').getList(1, 1, {
    filter: pb.filter('learner = {:id} && status != "cancelled"', { id: me() }),
    sort: '-created',
    expand: 'course',
    ...NO_CANCEL,
  });
  return normaliseEnrollment(res.items[0]);
}

// Saves one payment. The invoice number is temporary: the server hook (pb_hooks/invoice.pb.js)
// replaces it with FG-2026-0001 style numbers. The temporary one is unique too.
function recordPayment({ enrollmentId, amount, method, type = 'course', govtFee = 0 }) {
  return pb.collection('payments').create(
    {
      enrollment: enrollmentId,
      learner: me(),
      amount,
      method,
      type,
      gst_amount: splitGst(amount).gst,
      govt_fee: govtFee,
      invoice_no: `TMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      paid_at: new Date().toISOString(),
    },
    NO_CANCEL,
  );
}

// Enrol + first payment. Order matters: the enrolment only becomes ACTIVE after the payment is saved,
// so a failed payment never leaves an active enrolment behind.
export async function createEnrolment({ course, method, now }) {
  const enrollment = await pb.collection('enrollments').create(
    {
      learner: me(),
      course: course.id,
      status: 'pending_payment',
      lessons_total: course.lessons_count || 0,
      lessons_used: 0,
      extra_lessons: 0,
      amount_total: course.price,
      amount_paid: 0,
    },
    NO_CANCEL,
  );
  const payment = await recordPayment({ enrollmentId: enrollment.id, amount: now, method });
  await pb.collection('enrollments').update(enrollment.id, { status: 'active', amount_paid: now }, NO_CANCEL);
  return { enrollment, payment };
}

// Pay whatever is still owed on an enrolment (the second instalment).
export async function payBalance(enrollmentId, method) {
  const fresh = await pb.collection('enrollments').getOne(enrollmentId, NO_CANCEL); // never trust a stale number
  const due = Math.max(0, fresh.amount_total - fresh.amount_paid);
  if (due === 0) throw new Error('Nothing left to pay.');
  const payment = await recordPayment({ enrollmentId, amount: due, method });
  await pb.collection('enrollments').update(enrollmentId, { amount_paid: fresh.amount_total }, NO_CANCEL);
  return payment;
}

export async function fetchPayments() {
  return pb.collection('payments').getFullList({
    filter: pb.filter('learner = {:id}', { id: me() }),
    sort: '-created',
    ...NO_CANCEL,
  });
}

export async function fetchPayment(id) {
  return pb.collection('payments').getOne(id, { expand: 'enrollment.course', ...NO_CANCEL });
}

// ---------- lessons, progress, practice tests ----------

// The next booked lesson from today on, or null.
export async function fetchNextLesson() {
  const today = format(new Date(), 'yyyy-MM-dd');
  const res = await pb.collection('lessons').getList(1, 1, {
    filter: pb.filter('learner = {:id} && status = "booked" && date >= {:today}', { id: me(), today }),
    sort: 'date,start_time',
    expand: 'instructor.user,vehicle',
    ...NO_CANCEL,
  });
  const lesson = res.items[0];
  if (!lesson) return null;
  const vehicle = lesson.expand?.vehicle;
  return {
    date: lesson.date,
    startTime: showTime(lesson.start_time),
    // learners cannot read other users, so the name may be missing (see note to A in the zip)
    instructor: lesson.expand?.instructor?.expand?.user?.name || 'Your instructor',
    vehicle: vehicle ? `${vehicle.model} (${vehicle.reg_no})` : '',
    pickup: lesson.pickup ? lesson.pickup_address : '',
  };
}

export async function fetchNotes() {
  return pb.collection('progress_notes').getFullList({
    filter: pb.filter('learner = {:id}', { id: me() }),
    sort: '-created',
    expand: 'instructor.user',
    ...NO_CANCEL,
  });
}

export async function fetchAttempts() {
  return pb.collection('practice_attempts').getFullList({
    filter: pb.filter('learner = {:id}', { id: me() }),
    sort: '-taken_at',
    ...NO_CANCEL,
  });
}

export async function saveAttempt(score, total) {
  return pb
    .collection('practice_attempts')
    .create({ learner: me(), score, total, taken_at: new Date().toISOString() }, NO_CANCEL);
}

// ---------- licence ----------

export async function fetchLicence() {
  try {
    return await pb
      .collection('licence_records')
      .getFirstListItem(pb.filter('learner = {:id}', { id: me() }), { sort: '-created', ...NO_CANCEL });
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
}

export async function saveReview(licence, rating, text) {
  if (!licence) throw new Error('No test result has been recorded yet.');
  return pb.collection('licence_records').update(licence.id, { review_rating: rating, review_text: text }, NO_CANCEL);
}

export async function saveTestDate(licence, date) {
  if (licence) return pb.collection('licence_records').update(licence.id, { test_date: date }, NO_CANCEL);
  return pb
    .collection('licence_records')
    .create({ learner: me(), test_date: date, test_result: 'pending' }, NO_CANCEL);
}
