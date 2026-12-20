// Pure CommonJS validation helpers shared by PocketBase hooks and Node tests:
// 1. Strict 18+ minimum learner age validation (exact DOB comparison in IST).
// 2. Refresher course eligibility (valid unexpired driving licence required).
// 3. Instructor overlap error constant.

const { todayIST } = require('./schedule.js');

const MIN_LEARNER_AGE = 18;

const AGE_RESTRICTION_MESSAGE =
  'You must be at least 18 years old to register for driving courses.';

const REFRESHER_ELIGIBILITY_MESSAGE =
  'The Refresher Course is available only for existing driving licence holders. If you are learning to drive or preparing to obtain your licence, please explore our regular driving courses.';

const INSTRUCTOR_OVERLAP_MESSAGE =
  'This instructor already has a lesson scheduled during the selected time. Please choose another time or instructor.';

function normStr(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

// Parse YYYY-MM-DD (or PocketBase "YYYY-MM-DD HH:MM:SS.sssZ") strictly.
// Rejects impossible calendar dates such as 2008-02-30 or 2008-13-01.
function parseISODate(value) {
  const raw = normStr(value).slice(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return { date: raw, year, month, day };
}

function calculateExactAge(dobValue, referenceDate = new Date()) {
  const birth = parseISODate(dobValue);
  if (!birth) return NaN;
  const todayStr = typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
    ? referenceDate.slice(0, 10)
    : todayIST(referenceDate instanceof Date ? referenceDate : new Date(referenceDate));
  const today = parseISODate(todayStr);
  if (!today) return NaN;

  let age = today.year - birth.year;
  if (today.month < birth.month || (today.month === birth.month && today.day < birth.day)) {
    age -= 1;
  }
  return age;
}

function validateLearnerDob(dobValue, referenceDate = new Date(), { required = true } = {}) {
  const raw = normStr(dobValue);
  if (!raw) {
    if (!required) return { ok: true, age: null, reason: '', message: '' };
    return {
      ok: false,
      age: null,
      reason: 'missing',
      message: `Please enter your date of birth. ${AGE_RESTRICTION_MESSAGE}`,
    };
  }

  const birth = parseISODate(raw);
  if (!birth) {
    return {
      ok: false,
      age: null,
      reason: 'invalid',
      message: 'Please enter a valid date of birth (YYYY-MM-DD).',
    };
  }

  const todayStr = typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
    ? referenceDate.slice(0, 10)
    : todayIST(referenceDate instanceof Date ? referenceDate : new Date(referenceDate));

  if (birth.date > todayStr) {
    return {
      ok: false,
      age: null,
      reason: 'future',
      message: 'Date of birth cannot be in the future.',
    };
  }

  const age = calculateExactAge(birth.date, todayStr);
  if (age < MIN_LEARNER_AGE) {
    return {
      ok: false,
      age,
      reason: 'underage',
      message: AGE_RESTRICTION_MESSAGE,
    };
  }

  return { ok: true, age, dob: birth.date, reason: '', message: '' };
}

function isRefresherCourse(course) {
  if (!course) return false;
  const name = normStr(course.name).toLowerCase();
  const priceType = normStr(course.price_type).toLowerCase();
  return priceType === 'per_lesson' || name.includes('refresher');
}

// Verify that a learner holds an actual valid (non-expired) driving licence.
// Does NOT trust a bare boolean checkbox without licence number + unexpired expiry date,
// unless the learner already passed their RTO driving test via FirstGear (licenceRecord.test_result === 'pass').
function checkRefresherEligibility({
  profile = null,
  licenceRecord = null,
  candidateLicence = null,
  referenceDate = new Date(),
} = {}) {
  // Learners who passed their licence test with FirstGear hold a valid licence.
  if (licenceRecord && normStr(licenceRecord.test_result) === 'pass') {
    return { ok: true, source: 'school_passed', reason: '', message: '' };
  }

  const todayStr = typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
    ? referenceDate.slice(0, 10)
    : todayIST(referenceDate instanceof Date ? referenceDate : new Date(referenceDate));

  const cand =
    candidateLicence &&
    candidateLicence.has_licence &&
    (normStr(candidateLicence.licence_number) || normStr(candidateLicence.licence_expiry))
      ? candidateLicence
      : null;
  const src = cand || (profile && profile.has_licence ? profile : null);

  if (!src || !src.has_licence) {
    return {
      ok: false,
      reason: 'no_licence',
      message: REFRESHER_ELIGIBILITY_MESSAGE,
    };
  }

  const licNo = normStr(src.licence_number);
  if (licNo.length < 4) {
    return {
      ok: false,
      reason: 'missing_licence_number',
      message: REFRESHER_ELIGIBILITY_MESSAGE,
    };
  }

  const expiryRaw = normStr(src.licence_expiry);
  const expiryParsed = parseISODate(expiryRaw);
  if (!expiryParsed) {
    return {
      ok: false,
      reason: 'missing_licence_expiry',
      message: REFRESHER_ELIGIBILITY_MESSAGE,
    };
  }

  if (expiryParsed.date < todayStr) {
    return {
      ok: false,
      reason: 'expired_licence',
      message: REFRESHER_ELIGIBILITY_MESSAGE,
    };
  }

  return {
    ok: true,
    source: cand ? 'submitted_licence' : 'profile_licence',
    licenceNumber: licNo,
    licenceExpiry: expiryParsed.date,
    reason: '',
    message: '',
  };
}

module.exports = {
  MIN_LEARNER_AGE,
  AGE_RESTRICTION_MESSAGE,
  REFRESHER_ELIGIBILITY_MESSAGE,
  INSTRUCTOR_OVERLAP_MESSAGE,
  parseISODate,
  calculateExactAge,
  validateLearnerDob,
  isRefresherCourse,
  checkRefresherEligibility,
};
