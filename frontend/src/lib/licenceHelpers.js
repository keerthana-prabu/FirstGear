// Licence date rules (owner: Member B). Pure functions, no React, no database.
// Rules from the blueprint:
//   test eligible date = issue date + 30 days
//   licence expiry     = issue date + 6 months
//   states: waiting -> eligible -> expiring soon (under 30 days left) -> expired

import { addDays, addMonths, differenceInCalendarDays, startOfDay } from 'date-fns';
import { REFRESHER_ELIGIBILITY_MESSAGE } from './constants.js';
import { parseISODate, todayIST } from './authValidation.js';

export function isRefresherCourse(course) {
  if (!course) return false;
  const name = String(course.name || '').trim().toLowerCase();
  const priceType = String(course.price_type || '').trim().toLowerCase();
  return priceType === 'per_lesson' || name.includes('refresher');
}

export function checkRefresherEligibility({
  profile = null,
  licenceRecord = null,
  candidateLicence = null,
  referenceDate = new Date(),
} = {}) {
  if (licenceRecord && String(licenceRecord.test_result || '').trim() === 'pass') {
    return { ok: true, source: 'school_passed', reason: '', message: '' };
  }

  const todayStr =
    typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
      ? referenceDate.slice(0, 10)
      : todayIST(referenceDate instanceof Date ? referenceDate : new Date(referenceDate));

  const cand =
    candidateLicence &&
    candidateLicence.has_licence &&
    (String(candidateLicence.licence_number || '').trim() || String(candidateLicence.licence_expiry || '').trim())
      ? candidateLicence
      : null;
  const src = cand || (profile && profile.has_licence ? profile : null);

  if (!src || !src.has_licence) {
    return { ok: false, reason: 'no_licence', message: REFRESHER_ELIGIBILITY_MESSAGE };
  }

  const licNo = String(src.licence_number || '').trim();
  if (licNo.length < 4) {
    return { ok: false, reason: 'missing_licence_number', message: REFRESHER_ELIGIBILITY_MESSAGE };
  }

  const expiry = parseISODate(src.licence_expiry);
  if (!expiry) {
    return { ok: false, reason: 'missing_licence_expiry', message: REFRESHER_ELIGIBILITY_MESSAGE };
  }

  if (expiry.date < todayStr) {
    return { ok: false, reason: 'expired_licence', message: REFRESHER_ELIGIBILITY_MESSAGE };
  }

  return {
    ok: true,
    source: cand ? 'submitted_licence' : 'profile_licence',
    licenceNumber: licNo,
    licenceExpiry: expiry.date,
    reason: '',
    message: '',
  };
}

// PocketBase sends dates like "2026-12-09 00:00:00.000Z" (a space, not a T).
// Some browsers (Safari) cannot parse that, so we swap the space for a T first.
export function toDate(value) {
  if (value instanceof Date) return value;
  return new Date(String(value).replace(' ', 'T'));
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// Eligible date and expiry date from the issue date.
export function getLicenceDates(issueDate) {
  const issue = startOfDay(toDate(issueDate));
  return {
    eligibleDate: addDays(issue, 30),
    expiryDate: addMonths(issue, 6),
  };
}

// Works out which state the licence is in.
// `tone` matches the Badge tones (neutral = grey, success = green, warning = amber, danger = red).
// `today` can be passed in so we can test with fixed dates.
export function getLicenceStatus(issueDate, today = new Date()) {
  if (!issueDate) {
    return { state: 'not_issued', tone: 'neutral', label: "Learner's licence not issued yet" };
  }

  const now = startOfDay(today);
  const { eligibleDate, expiryDate } = getLicenceDates(issueDate);
  const daysToEligible = differenceInCalendarDays(eligibleDate, now);
  const daysToExpiry = differenceInCalendarDays(expiryDate, now);

  // Check the worst case first: already expired (red)
  if (daysToExpiry < 0) {
    return {
      state: 'expired',
      tone: 'danger',
      label: `Expired ${plural(-daysToExpiry, 'day')} ago. Apply again.`,
      eligibleDate,
      expiryDate,
      daysToEligible,
      daysToExpiry,
    };
  }
  // Under 30 days left (amber)
  if (daysToExpiry < 30) {
    return {
      state: 'expiring_soon',
      tone: 'warning',
      label: `Expires in ${plural(daysToExpiry, 'day')}`,
      eligibleDate,
      expiryDate,
      daysToEligible,
      daysToExpiry,
    };
  }
  // Still inside the 30 day waiting period (grey)
  if (daysToEligible > 0) {
    return {
      state: 'waiting',
      tone: 'neutral',
      label: `Test eligible in ${plural(daysToEligible, 'day')}`,
      eligibleDate,
      expiryDate,
      daysToEligible,
      daysToExpiry,
    };
  }
  // Past the waiting period and not close to expiry (green)
  return {
    state: 'eligible',
    tone: 'success',
    label: 'Eligible for the licence test',
    eligibleDate,
    expiryDate,
    daysToEligible,
    daysToExpiry,
  };
}
