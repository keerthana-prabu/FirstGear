// Reusable, idempotent CSV importer for FirstGear PocketBase.
// Imports instructors.csv (100 instructors) and learners.csv (400 learners),
// creates real PocketBase auth accounts + profiles, establishes real relational links
// via scheduling demonstration lessons through /api/fg/* hooks (never bypassing validation),
// and verifies counts, logins, RBAC, age/licence checks, and instructor overlap rejection.
//
// Never deletes existing data, never resets PocketBase, never modifies the CSV files,
// and never stores plaintext passwords in profile collections.
//
// Usage (PowerShell):
//   $env:PB_URL="http://127.0.0.1:8090"
//   $env:PB_SUPERUSER_EMAIL="you@example.com"
//   $env:PB_SUPERUSER_PASSWORD="<your-superuser-password>"
//   node pocketbase/seed/import_csv.mjs
//
// Optional flags:
//   --dry-run   Validate CSVs and print summary without writing to PocketBase.
//   --json      Print machine-readable JSON summary at the end.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const JSON_OUT = args.has('--json');

const PB_URL = (process.env.PB_URL || 'http://127.0.0.1:8090').replace(/\/+$/, '');
const SUPERUSER_EMAIL = process.env.PB_SUPERUSER_EMAIL || '';
const SUPERUSER_PASSWORD = process.env.PB_SUPERUSER_PASSWORD || '';
const LEARNERS_CSV = process.env.LEARNERS_CSV || path.join(REPO_ROOT, 'learners.csv');
const INSTRUCTORS_CSV = process.env.INSTRUCTORS_CSV || path.join(REPO_ROOT, 'instructors.csv');

const IST_OFFSET_MS = 330 * 60 * 1000;
const VALID_VERIFICATION = new Set(['pending', 'verified', 'rejected']);
const VALID_STAGES = new Set([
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
]);
const VALID_GENDERS = new Set(['male', 'female']);
const VALID_SHIFTS = new Set(['morning', 'evening', 'both']);
const VALID_VEHICLE_TYPES = new Set(['car', 'scooter']);
const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

function todayIST() {
  const ist = new Date(Date.now() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseBool(val) {
  return String(val || '').trim().toLowerCase() === 'true';
}

function parseISODate(val) {
  const raw = String(val || '').trim().slice(0, 10);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return { date: raw, year, month, day };
}

function exactAge(dobStr, refStr) {
  const birth = parseISODate(dobStr);
  const ref = parseISODate(refStr);
  if (!birth || !ref) return NaN;
  let age = ref.year - birth.year;
  if (ref.month < birth.month || (ref.month === birth.month && ref.day < birth.day)) {
    age -= 1;
  }
  return age;
}

// RFC-4180 compliant CSV parser (supports quoted fields, escaped quotes, CRLF/LF).
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      // ignore CR
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows
    .slice(1)
    .filter((r) => r.some((cell) => String(cell).trim() !== ''))
    .map((r, idx) => {
      const obj = { _row: idx + 2 };
      headers.forEach((h, i) => {
        obj[h] = (r[i] ?? '').trim();
      });
      return obj;
    });
}

function escapeFilterValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

async function apiFetch(urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${PB_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json, text };
}

async function fetchAllRecords(token, collection, filter = '') {
  const all = [];
  let page = 1;
  const filterParam = filter ? `&filter=${encodeURIComponent(filter)}` : '';
  while (true) {
    const r = await apiFetch(
      `/api/collections/${collection}/records?page=${page}&perPage=500${filterParam}`,
      { token },
    );
    if (!r.ok) {
      throw new Error(`Failed listing ${collection}: HTTP ${r.status} ${r.text}`);
    }
    const items = r.json?.items || [];
    all.push(...items);
    if (page >= (r.json?.totalPages || 1)) break;
    page += 1;
  }
  return all;
}

function resolvePasswordConfirm(row) {
  const pw = row.password || '';
  const confirm = row.password_confirm || '';
  if (!confirm || confirm.toUpperCase() === 'SAME_AS_PASSWORD') {
    return pw;
  }
  return confirm;
}

function validateInstructorRow(row, seenEmails, today) {
  const errors = [];
  const email = (row.email || '').toLowerCase();
  if (!EMAIL_REGEX.test(email)) errors.push('invalid email');
  if (seenEmails.has(email)) errors.push('duplicate email in CSV');
  seenEmails.add(email);

  if (!row.password || row.password.length < 8) errors.push('password < 8 chars');
  if (resolvePasswordConfirm(row) !== row.password) errors.push('password mismatch');
  if (!row.name || row.name.length < 2) errors.push('missing name');
  if (row.role && row.role !== 'instructor') errors.push(`unexpected role "${row.role}"`);
  if (row.gender && !VALID_GENDERS.has(row.gender)) errors.push(`invalid gender "${row.gender}"`);
  if (!VALID_SHIFTS.has(row.shift)) errors.push(`invalid shift "${row.shift}"`);

  const vehicleTypes = (row.vehicle_types || '')
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean);
  if (vehicleTypes.length === 0 || vehicleTypes.some((v) => !VALID_VEHICLE_TYPES.has(v))) {
    errors.push(`invalid vehicle_types "${row.vehicle_types}"`);
  }

  if (row.dob) {
    const dobParsed = parseISODate(row.dob);
    if (!dobParsed) errors.push(`invalid dob "${row.dob}"`);
    else if (dobParsed.date > today) errors.push(`future dob "${row.dob}"`);
  }

  const rate = Number(row.hourly_rate);
  if (Number.isNaN(rate) || rate < 0) errors.push(`invalid hourly_rate "${row.hourly_rate}"`);

  return { ok: errors.length === 0, errors, vehicleTypes, hourlyRate: rate };
}

function validateLearnerRow(row, seenEmails, today) {
  const errors = [];
  const warnings = [];
  const email = (row.email || '').toLowerCase();
  if (!EMAIL_REGEX.test(email)) errors.push('invalid email');
  if (seenEmails.has(email)) errors.push('duplicate email in CSV');
  seenEmails.add(email);

  if (!row.password || row.password.length < 8) errors.push('password < 8 chars');
  if (resolvePasswordConfirm(row) !== row.password) errors.push('password mismatch');
  if (!row.name || row.name.length < 2) errors.push('missing name');
  if (row.role && row.role !== 'learner') errors.push(`unexpected role "${row.role}"`);

  const dobParsed = parseISODate(row.dob);
  if (!dobParsed) {
    errors.push(`invalid dob "${row.dob}"`);
  } else if (dobParsed.date > today) {
    errors.push(`future dob "${row.dob}"`);
  } else {
    const age = exactAge(dobParsed.date, today);
    if (age < 18) errors.push(`underage (${age} years old; minimum is 18)`);
  }

  const vStatus = row.verification_status || 'pending';
  if (!VALID_VERIFICATION.has(vStatus)) {
    errors.push(`invalid verification_status "${vStatus}"`);
  }
  const stage = row.stage || 'documents_pending';
  if (!VALID_STAGES.has(stage)) {
    errors.push(`invalid stage "${stage}"`);
  }

  const hasLicence = parseBool(row.has_licence);
  let licenceExpiry = '';
  if (hasLicence) {
    if (!row.licence_number || row.licence_number.length < 4) {
      warnings.push('has_licence=True but missing/short licence_number (blocked from Refresher)');
    }
    if (!row.licence_expiry) {
      warnings.push('has_licence=True but missing licence_expiry (blocked from Refresher)');
    } else {
      const exp = parseISODate(row.licence_expiry);
      if (!exp) {
        warnings.push(`invalid licence_expiry "${row.licence_expiry}"`);
      } else {
        licenceExpiry = exp.date;
        if (exp.date < today) {
          warnings.push(`expired licence (${exp.date}; blocked from Refresher)`);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    hasLicence,
    licenceExpiry,
    verificationStatus: vStatus,
    stage,
  };
}

async function runWithConcurrency(items, limit, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

async function main() {
  const today = todayIST();
  if (!fs.existsSync(LEARNERS_CSV)) throw new Error(`Missing learners CSV: ${LEARNERS_CSV}`);
  if (!fs.existsSync(INSTRUCTORS_CSV)) throw new Error(`Missing instructors CSV: ${INSTRUCTORS_CSV}`);

  const instructorRows = parseCSV(fs.readFileSync(INSTRUCTORS_CSV, 'utf8'));
  const learnerRows = parseCSV(fs.readFileSync(LEARNERS_CSV, 'utf8'));

  const summary = {
    todayIST: today,
    pbUrl: PB_URL,
    dryRun: DRY_RUN,
    instructors: {
      totalCsv: instructorRows.length,
      usersCreated: 0,
      usersExisting: 0,
      profilesCreated: 0,
      profilesExisting: 0,
      failed: [],
    },
    learners: {
      totalCsv: learnerRows.length,
      usersCreated: 0,
      usersExisting: 0,
      profilesCreated: 0,
      profilesExisting: 0,
      licenceHolders: 0,
      validLicences: 0,
      expiredOrIncompleteLicences: 0,
      warnings: [],
      failed: [],
    },
    relationships: {
      csvIdCollapseDetected: false,
      note: 'All CSV synthetic IDs are collapsed placeholders (usrL00000000000 / usrI00000000000); emails are used as stable unique mapping keys and lessons link learners to instructors.',
      enrollmentsCreated: 0,
      enrollmentsExisting: 0,
      lessonsCreated: 0,
      lessonsExisting: 0,
      scenarios: [],
    },
    verification: {
      totalLearnerUsers: 0,
      totalLearnerProfiles: 0,
      totalInstructorUsers: 0,
      totalInstructorProfiles: 0,
      sampleLearnerLoginOk: false,
      sampleInstructorLoginOk: false,
      learnerBlockedFromAdminDashboard: false,
      instructorAllowedOwnLessons: false,
      instructorBlockedFromAdminDashboard: false,
      refresherBlockedForNonLicenceHolder: false,
      overlapConflictRejected: false,
    },
  };

  // Detect placeholder ID collapse
  const uniqueLearnerCsvIds = new Set(learnerRows.map((r) => r.user_record_id));
  const uniqueInstCsvIds = new Set(instructorRows.map((r) => r.user_record_id));
  if (uniqueLearnerCsvIds.size < learnerRows.length || uniqueInstCsvIds.size < instructorRows.length) {
    summary.relationships.csvIdCollapseDetected = true;
  }

  // Validate CSVs locally first
  const seenInstEmails = new Set();
  const validInstructors = [];
  for (const row of instructorRows) {
    const check = validateInstructorRow(row, seenInstEmails, today);
    if (!check.ok) {
      summary.instructors.failed.push({ row: row._row, email: row.email, errors: check.errors });
    } else {
      validInstructors.push({ row, ...check });
    }
  }

  const seenLearnerEmails = new Set();
  const validLearners = [];
  for (const row of learnerRows) {
    const check = validateLearnerRow(row, seenLearnerEmails, today);
    if (!check.ok) {
      summary.learners.failed.push({ row: row._row, email: row.email, errors: check.errors });
    } else {
      if (check.hasLicence) {
        summary.learners.licenceHolders += 1;
        if (check.warnings.length === 0) summary.learners.validLicences += 1;
        else summary.learners.expiredOrIncompleteLicences += 1;
      }
      if (check.warnings.length > 0) {
        summary.learners.warnings.push({ row: row._row, email: row.email, warnings: check.warnings });
      }
      validLearners.push({ row, ...check });
    }
  }

  if (DRY_RUN) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (!SUPERUSER_EMAIL || !SUPERUSER_PASSWORD) {
    throw new Error(
      'Missing PB_SUPERUSER_EMAIL or PB_SUPERUSER_PASSWORD environment variable(s). Refusing to run without explicit superuser credentials.',
    );
  }

  // Authenticate as superuser
  const superAuth = await apiFetch('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    body: { identity: SUPERUSER_EMAIL, password: SUPERUSER_PASSWORD },
  });
  if (!superAuth.ok || !superAuth.json?.token) {
    throw new Error(`Superuser authentication failed: HTTP ${superAuth.status} ${superAuth.text}`);
  }
  const token = superAuth.json.token;

  // Preload existing records into email/user lookup maps (idempotent & fast)
  const [existingUsers, existingInstProfiles, existingLearnerProfiles, courses, vehicles] = await Promise.all([
    fetchAllRecords(token, 'users'),
    fetchAllRecords(token, 'instructors'),
    fetchAllRecords(token, 'learner_profiles'),
    fetchAllRecords(token, 'courses'),
    fetchAllRecords(token, 'vehicles'),
  ]);

  const userByEmail = new Map(existingUsers.map((u) => [String(u.email || '').toLowerCase(), u]));
  const instProfileByUser = new Map(existingInstProfiles.map((i) => [i.user, i]));
  const learnerProfileByUser = new Map(existingLearnerProfiles.map((p) => [p.user, p]));

  // ---------- Phase 1: Import Instructors ----------
  const instructorMap = new Map(); // email -> { userId, instructorId, shift, vehicleTypes }
  let instProcessed = 0;
  await runWithConcurrency(validInstructors, 4, async ({ row, vehicleTypes, hourlyRate }) => {
    const email = row.email.toLowerCase();
    try {
      let userRec = userByEmail.get(email);
      if (userRec) {
        summary.instructors.usersExisting += 1;
      } else {
        const res = await apiFetch('/api/collections/users/records', {
          method: 'POST',
          token,
          body: {
            name: row.name,
            email,
            phone: row.phone,
            dob: row.dob || '',
            role: 'instructor',
            password: row.password,
            passwordConfirm: resolvePasswordConfirm(row),
            emailVisibility: parseBool(row.email_visibility),
            verified: true,
          },
        });
        if (!res.ok) throw new Error(`user create HTTP ${res.status}: ${res.text}`);
        userRec = res.json;
        userByEmail.set(email, userRec);
        summary.instructors.usersCreated += 1;
      }

      let instRec = instProfileByUser.get(userRec.id);
      if (instRec) {
        summary.instructors.profilesExisting += 1;
      } else {
        const res = await apiFetch('/api/collections/instructors/records', {
          method: 'POST',
          token,
          body: {
            user: userRec.id,
            gender: row.gender || 'male',
            shift: row.shift,
            vehicle_types: vehicleTypes,
            hourly_rate: hourlyRate,
            active: parseBool(row.active),
          },
        });
        if (!res.ok) throw new Error(`instructor profile HTTP ${res.status}: ${res.text}`);
        instRec = res.json;
        instProfileByUser.set(userRec.id, instRec);
        summary.instructors.profilesCreated += 1;
      }

      instructorMap.set(email, {
        userId: userRec.id,
        instructorId: instRec.id,
        shift: instRec.shift,
        vehicleTypes: instRec.vehicle_types || [],
      });
    } catch (err) {
      summary.instructors.failed.push({ row: row._row, email, errors: [err.message] });
    } finally {
      instProcessed += 1;
      if (!JSON_OUT && (instProcessed % 25 === 0 || instProcessed === validInstructors.length)) {
        console.log(`[Instructors] ${instProcessed}/${validInstructors.length}`);
      }
    }
  });

  // ---------- Phase 2: Import Learners ----------
  const learnerMap = new Map(); // email -> { userId, profileId, row }
  let learnerProcessed = 0;
  await runWithConcurrency(validLearners, 4, async ({ row, hasLicence, licenceExpiry, verificationStatus, stage }) => {
    const email = row.email.toLowerCase();
    try {
      let userRec = userByEmail.get(email);
      if (userRec) {
        summary.learners.usersExisting += 1;
      } else {
        const res = await apiFetch('/api/collections/users/records', {
          method: 'POST',
          token,
          body: {
            name: row.name,
            email,
            phone: row.phone,
            dob: row.dob,
            role: 'learner',
            password: row.password,
            passwordConfirm: resolvePasswordConfirm(row),
            emailVisibility: parseBool(row.email_visibility),
            verified: true,
          },
        });
        if (!res.ok) throw new Error(`user create HTTP ${res.status}: ${res.text}`);
        userRec = res.json;
        userByEmail.set(email, userRec);
        summary.learners.usersCreated += 1;
      }

      let profRec = learnerProfileByUser.get(userRec.id);
      if (profRec) {
        summary.learners.profilesExisting += 1;
      } else {
        const res = await apiFetch('/api/collections/learner_profiles/records', {
          method: 'POST',
          token,
          body: {
            user: userRec.id,
            dob: row.dob,
            address: row.address || '',
            verification_status: verificationStatus,
            reject_reason: row.reject_reason || '',
            stage,
            consent_name: row.consent_name || '',
            consent_signed_at: row.consent_signed_at || '',
            has_licence: hasLicence,
            licence_number: hasLicence ? (row.licence_number || '') : '',
            licence_type: hasLicence ? (row.licence_type || '') : '',
            licence_expiry: hasLicence ? licenceExpiry : '',
          },
        });
        if (!res.ok) throw new Error(`learner_profile HTTP ${res.status}: ${res.text}`);
        profRec = res.json;
        learnerProfileByUser.set(userRec.id, profRec);
        summary.learners.profilesCreated += 1;
      }

      learnerMap.set(email, { userId: userRec.id, profileId: profRec.id, row });
    } catch (err) {
      summary.learners.failed.push({ row: row._row, email, errors: [err.message] });
    } finally {
      learnerProcessed += 1;
      if (!JSON_OUT && (learnerProcessed % 50 === 0 || learnerProcessed === validLearners.length)) {
        console.log(`[Learners] ${learnerProcessed}/${validLearners.length}`);
      }
    }
  });

  // ---------- Phase 3: Demonstration Scheduling Scenarios (strictly through real API hooks) ----------
  const courseByName = new Map(courses.map((c) => [c.name, c]));
  const availableCars = vehicles.filter((v) => v.type === 'car' && v.status === 'available' && v.dual_control);
  const availableScooters = vehicles.filter((v) => v.type === 'scooter' && v.status === 'available');

  // Primary instructor supporting morning/both + BOTH car and scooter for clean overlap & back-to-back demos.
  const primaryInstEntry =
    [...instructorMap.entries()].find(
      ([, info]) =>
        (info.shift === 'both' || info.shift === 'morning') &&
        info.vehicleTypes.includes('car') &&
        info.vehicleTypes.includes('scooter'),
    ) || null;
  const secondaryScooterEntry =
    [...instructorMap.entries()].find(
      ([email, info]) =>
        (!primaryInstEntry || email !== primaryInstEntry[0]) &&
        (info.shift === 'both' || info.shift === 'morning') &&
        info.vehicleTypes.includes('scooter'),
    ) || null;

  async function ensureEnrollment(learnerEmail, learnerPassword, courseName) {
    const lInfo = learnerMap.get(learnerEmail);
    const course = courseByName.get(courseName);
    if (!lInfo || !course) throw new Error(`Missing learner (${learnerEmail}) or course (${courseName})`);
    const auth = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: learnerEmail, password: learnerPassword },
    });
    if (!auth.ok) throw new Error(`Login failed for ${learnerEmail}: ${auth.text}`);
    const userToken = auth.json.token;

    const existing = await fetchAllRecords(
      token,
      'enrollments',
      `learner="${escapeFilterValue(lInfo.userId)}" && status!="cancelled"`,
    );
    if (existing.length > 0) {
      summary.relationships.enrollmentsExisting += 1;
      return { enrollment: existing[0], userToken };
    }
    const enrRes = await apiFetch('/api/fg/enrol', {
      method: 'POST',
      token: userToken,
      body: { course: course.id, method: 'upi', plan: 'full' },
    });
    if (!enrRes.ok) throw new Error(`Enrol failed for ${learnerEmail}: HTTP ${enrRes.status} ${enrRes.text}`);
    summary.relationships.enrollmentsCreated += 1;
    return { enrollment: enrRes.json.enrollment, userToken };
  }

  async function findExistingLesson(learnerId, date, startTime) {
    const rows = await fetchAllRecords(
      token,
      'lessons',
      `learner="${escapeFilterValue(learnerId)}" && date="${escapeFilterValue(date)}" && start_time="${escapeFilterValue(startTime)}" && (status="booked" || status="completed")`,
    );
    return rows[0] || null;
  }

  if (primaryInstEntry && secondaryScooterEntry && availableCars.length >= 1 && availableScooters.length >= 2) {
    const [primaryEmail, primaryInst] = primaryInstEntry;
    const [secondaryEmail, secondaryInst] = secondaryScooterEntry;

    const scenarioRows = [
      {
        email: 'learner001@firstgear.test',
        label: 'STANDARD',
        instEmail: primaryEmail,
        inst: primaryInst,
        vehicle: availableScooters[0],
        expectRejected: false,
      },
      {
        email: 'learner002@firstgear.test',
        label: 'OVERLAP_CONFLICT_WITH_LEARNER_001',
        instEmail: primaryEmail,
        inst: primaryInst,
        vehicle: availableCars[0],
        expectRejected: true,
      },
      {
        email: 'learner003@firstgear.test',
        label: 'BACK_TO_BACK_ALLOWED',
        instEmail: primaryEmail,
        inst: primaryInst,
        vehicle: availableCars[0],
        expectRejected: false,
      },
      {
        email: 'learner004@firstgear.test',
        label: 'SAME_SLOT_DIFFERENT_INSTRUCTOR',
        instEmail: secondaryEmail,
        inst: secondaryInst,
        vehicle: availableScooters[1],
        expectRejected: false,
      },
    ];

    for (const sc of scenarioRows) {
      const lInfo = learnerMap.get(sc.email);
      if (!lInfo) continue;
      const { enrollment, userToken } = await ensureEnrollment(sc.email, lInfo.row.password, lInfo.row.demo_course);
      const date = lInfo.row.demo_booking_date;
      const startTime = lInfo.row.demo_booking_start;

      if (sc.expectRejected) {
        const res = await apiFetch('/api/fg/book-lesson', {
          method: 'POST',
          token: userToken,
          body: {
            enrollment: enrollment.id,
            date,
            start_time: startTime,
            instructor: sc.inst.instructorId,
            vehicle: sc.vehicle.id,
          },
        });
        const rejected = !res.ok;
        summary.verification.overlapConflictRejected = rejected;
        summary.relationships.scenarios.push({
          email: sc.email,
          scenario: sc.label,
          date,
          slot: `${startTime}-${lInfo.row.demo_booking_end}`,
          instructorEmail: sc.instEmail,
          outcome: rejected ? `REJECTED_AS_EXPECTED (HTTP ${res.status}): ${res.json?.message || res.text}` : 'UNEXPECTED_SUCCESS',
        });
      } else {
        const existing = await findExistingLesson(lInfo.userId, date, startTime);
        if (existing) {
          summary.relationships.lessonsExisting += 1;
          summary.relationships.scenarios.push({
            email: sc.email,
            scenario: sc.label,
            date,
            slot: `${startTime}-${lInfo.row.demo_booking_end}`,
            instructorEmail: sc.instEmail,
            outcome: 'EXISTING_BOOKED',
            lessonId: existing.id,
          });
        } else {
          const res = await apiFetch('/api/fg/book-lesson', {
            method: 'POST',
            token: userToken,
            body: {
              enrollment: enrollment.id,
              date,
              start_time: startTime,
              instructor: sc.inst.instructorId,
              vehicle: sc.vehicle.id,
            },
          });
          if (!res.ok) {
            summary.relationships.scenarios.push({
              email: sc.email,
              scenario: sc.label,
              date,
              slot: `${startTime}-${lInfo.row.demo_booking_end}`,
              instructorEmail: sc.instEmail,
              outcome: `FAILED (HTTP ${res.status}): ${res.json?.message || res.text}`,
            });
          } else {
            summary.relationships.lessonsCreated += 1;
            summary.relationships.scenarios.push({
              email: sc.email,
              scenario: sc.label,
              date,
              slot: `${res.json.start_time}-${res.json.end_time}`,
              instructorEmail: sc.instEmail,
              outcome: 'BOOKED',
              lessonId: res.json.id,
            });
          }
        }
      }
    }
  }

  // ---------- Phase 4: Verification ----------
  const [finalUsers, finalLearners, finalInstructors] = await Promise.all([
    fetchAllRecords(token, 'users'),
    fetchAllRecords(token, 'learner_profiles'),
    fetchAllRecords(token, 'instructors'),
  ]);
  summary.verification.totalLearnerUsers = finalUsers.filter((u) => u.role === 'learner').length;
  summary.verification.totalLearnerProfiles = finalLearners.length;
  summary.verification.totalInstructorUsers = finalUsers.filter((u) => u.role === 'instructor').length;
  summary.verification.totalInstructorProfiles = finalInstructors.length;

  const sampleLearner = learnerMap.get('learner001@firstgear.test');
  if (sampleLearner) {
    const lAuth = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: 'learner001@firstgear.test', password: sampleLearner.row.password },
    });
    summary.verification.sampleLearnerLoginOk = lAuth.ok;
    if (lAuth.ok) {
      const admCheck = await apiFetch('/api/fg/admin/dashboard', { token: lAuth.json.token });
      summary.verification.learnerBlockedFromAdminDashboard = admCheck.status === 403;
    }
  }

  const nonLicLearner = learnerMap.get('learner002@firstgear.test');
  const refresherCourse = courseByName.get('Refresher');
  if (nonLicLearner && refresherCourse) {
    const nlAuth = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: 'learner002@firstgear.test', password: nonLicLearner.row.password },
    });
    if (nlAuth.ok) {
      const refTry = await apiFetch('/api/fg/enrol', {
        method: 'POST',
        token: nlAuth.json.token,
        body: { course: refresherCourse.id, method: 'upi' },
      });
      summary.verification.refresherBlockedForNonLicenceHolder = refTry.status === 403;
    }
  }

  const sampleInst = instructorRows.find((r) => r.email.toLowerCase() === 'instructor001@firstgear.test');
  if (sampleInst) {
    const iAuth = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity: 'instructor001@firstgear.test', password: sampleInst.password },
    });
    summary.verification.sampleInstructorLoginOk = iAuth.ok;
    if (iAuth.ok) {
      const ownLessons = await apiFetch('/api/fg/instructor/lessons', { token: iAuth.json.token });
      const admCheck = await apiFetch('/api/fg/admin/dashboard', { token: iAuth.json.token });
      summary.verification.instructorAllowedOwnLessons = ownLessons.ok;
      summary.verification.instructorBlockedFromAdminDashboard = admCheck.status === 403;
    }
  }

  if (JSON_OUT) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('=== FirstGear CSV Import Summary ===');
    console.log(`Instructors CSV: ${summary.instructors.totalCsv}`);
    console.log(`  Users created: ${summary.instructors.usersCreated}, existing: ${summary.instructors.usersExisting}`);
    console.log(`  Profiles created: ${summary.instructors.profilesCreated}, existing: ${summary.instructors.profilesExisting}`);
    console.log(`  Failed: ${summary.instructors.failed.length}`);
    console.log(`Learners CSV: ${summary.learners.totalCsv}`);
    console.log(`  Users created: ${summary.learners.usersCreated}, existing: ${summary.learners.usersExisting}`);
    console.log(`  Profiles created: ${summary.learners.profilesCreated}, existing: ${summary.learners.profilesExisting}`);
    console.log(`  Licence holders: ${summary.learners.licenceHolders} (valid: ${summary.learners.validLicences}, expired/incomplete: ${summary.learners.expiredOrIncompleteLicences})`);
    console.log(`  Failed: ${summary.learners.failed.length}`);
    console.log(`Scheduling Scenarios:`);
    for (const sc of summary.relationships.scenarios) {
      console.log(`  - ${sc.email} [${sc.scenario}] ${sc.date} ${sc.slot} w/ ${sc.instructorEmail} => ${sc.outcome}`);
    }
    console.log('Verification:', JSON.stringify(summary.verification, null, 2));
  }
}

main().catch((err) => {
  console.error('Import failed:', err.message);
  process.exit(1);
});
