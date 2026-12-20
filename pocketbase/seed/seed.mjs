// Development-only idempotent seed script using PocketBase REST API (no SDK).
// Never hardcode credentials or run this against production data.

const PB_URL = (process.env.PB_URL || 'http://127.0.0.1:8090').replace(/\/+$/, '');
const SUPERUSER_EMAIL = process.env.PB_SUPERUSER_EMAIL;
const SUPERUSER_PASSWORD = process.env.PB_SUPERUSER_PASSWORD;
const SEED_USER_PASSWORD = process.env.SEED_USER_PASSWORD;

const missing = [];
if (!SUPERUSER_EMAIL) missing.push('PB_SUPERUSER_EMAIL');
if (!SUPERUSER_PASSWORD) missing.push('PB_SUPERUSER_PASSWORD');
if (!SEED_USER_PASSWORD) missing.push('SEED_USER_PASSWORD');

if (missing.length > 0) {
  console.error(`Missing required environment variable(s): ${missing.join(', ')}`);
  console.error('Example (PowerShell):');
  console.error('  $env:PB_URL="http://127.0.0.1:8090"');
  console.error('  $env:PB_SUPERUSER_EMAIL="admin@example.com"');
  console.error('  $env:PB_SUPERUSER_PASSWORD="<superuser-password>"');
  console.error('  $env:SEED_USER_PASSWORD="<dev-user-password>"');
  console.error('  node pocketbase/seed/seed.mjs');
  process.exit(1);
}

const COURSES = [
  {
    name: 'Two-Wheeler',
    vehicle_type: 'scooter',
    price: 3500,
    price_type: 'fixed',
    lessons_count: 10,
    lesson_minutes: 30,
    description: 'Learn to ride a scooter with confidence.',
    includes: ['10 lessons of 30 min on a scooter', 'Road signs class'].join('\n'),
  },
  {
    name: 'Car Learner',
    vehicle_type: 'car',
    price: 7500,
    price_type: 'fixed',
    lessons_count: 20,
    lesson_minutes: 45,
    description: 'Learn to drive a car in a dual-control vehicle.',
    includes: [
      '20 lessons of 45 min in a dual-control car',
      'Home pick-up',
      'Theory classes',
      '4 simulator sessions',
    ].join('\n'),
  },
  {
    name: 'Car + Licence',
    vehicle_type: 'car',
    price: 10500,
    price_type: 'fixed',
    lessons_count: 20,
    lesson_minutes: 45,
    description: 'Everything you need to learn and get your licence.',
    includes: [
      'Everything in Car Learner',
      'Help with licence forms',
      'RTO test booking',
      'School car on test day',
    ].join('\n'),
  },
  {
    name: 'Refresher',
    vehicle_type: 'car',
    price: 700,
    price_type: 'per_lesson',
    lessons_count: 0,
    lesson_minutes: 60,
    description: 'Brush up your skills. For licence holders only.',
    includes: ['Pay per lesson', '1 hour each', 'For licence holders only'].join('\n'),
  },
];

const INSTRUCTORS = [
  {
    name: 'Meena',
    email: 'meena@firstgear.test',
    phone: '9800000001',
    gender: 'female',
    shift: 'morning',
    vehicle_types: ['car', 'scooter'],
    hourly_rate: 400,
    active: true,
  },
  {
    name: 'Ravi',
    email: 'ravi@firstgear.test',
    phone: '9800000002',
    gender: 'male',
    shift: 'morning',
    vehicle_types: ['car', 'scooter'],
    hourly_rate: 400,
    active: true,
  },
  {
    name: 'Suresh',
    email: 'suresh@firstgear.test',
    phone: '9800000003',
    gender: 'male',
    shift: 'evening',
    vehicle_types: ['car'],
    hourly_rate: 400,
    active: true,
  },
  {
    name: 'Divya',
    email: 'divya@firstgear.test',
    phone: '9800000004',
    gender: 'female',
    shift: 'evening',
    vehicle_types: ['car'],
    hourly_rate: 400,
    active: true,
  },
];

const VEHICLES = [
  { reg_no: 'MH12 AB 1234', model: 'Swift', type: 'car', dual_control: true, status: 'available' },
  { reg_no: 'MH12 CD 5678', model: 'i10', type: 'car', dual_control: true, status: 'available' },
  { reg_no: 'MH12 XY 4321', model: 'Activa', type: 'scooter', dual_control: false, status: 'available' },
  { reg_no: 'MH12 PQ 7788', model: 'Jupiter', type: 'scooter', dual_control: false, status: 'available' },
];

const EXTRA_USERS = [
  { name: 'Admin User', email: 'admin@firstgear.test', phone: '9800000010', role: 'admin' },
  { name: 'Test Learner', email: 'learner@firstgear.test', phone: '9800000011', role: 'learner' },
];

function escapeFilterValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = token;

  const res = await fetch(`${PB_URL}${path}`, {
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

  if (!res.ok) {
    const detail = json?.message || text || res.statusText;
    const fieldDetails = json?.data && Object.keys(json.data).length > 0 ? ` (${JSON.stringify(json.data)})` : '';
    throw new Error(`${method} ${path} failed with HTTP ${res.status}: ${detail}${fieldDetails}`);
  }

  return json;
}

async function findOneByField(token, collection, field, value) {
  const filter = encodeURIComponent(`${field}="${escapeFilterValue(value)}"`);
  const data = await apiRequest(`/api/collections/${collection}/records?page=1&perPage=1&filter=${filter}`, { token });
  return data.items?.[0] || null;
}

async function ensureUser(token, { name, email, phone, role }) {
  const existing = await findOneByField(token, 'users', 'email', email);
  if (existing) {
    console.log(`SKIP user ${email} (already exists)`);
    return existing;
  }
  const created = await apiRequest('/api/collections/users/records', {
    method: 'POST',
    token,
    body: {
      name,
      email,
      phone,
      role,
      password: SEED_USER_PASSWORD,
      passwordConfirm: SEED_USER_PASSWORD,
      emailVisibility: false,
      verified: true,
    },
  });
  console.log(`CREATE user ${email} (${role})`);
  return created;
}

async function main() {
  console.log(`Connecting to PocketBase at ${PB_URL}...`);
  const auth = await apiRequest('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    body: { identity: SUPERUSER_EMAIL, password: SUPERUSER_PASSWORD },
  });
  const token = auth.token;
  if (!token) throw new Error('Superuser authentication succeeded but no token was returned.');

  // 1. Courses (idempotent by name)
  for (const course of COURSES) {
    const existing = await findOneByField(token, 'courses', 'name', course.name);
    if (existing) {
      console.log(`SKIP course ${course.name}`);
      continue;
    }
    await apiRequest('/api/collections/courses/records', { method: 'POST', token, body: course });
    console.log(`CREATE course ${course.name}`);
  }

  // 2. Vehicles (idempotent by reg_no)
  for (const vehicle of VEHICLES) {
    const existing = await findOneByField(token, 'vehicles', 'reg_no', vehicle.reg_no);
    if (existing) {
      console.log(`SKIP vehicle ${vehicle.reg_no}`);
      continue;
    }
    await apiRequest('/api/collections/vehicles/records', { method: 'POST', token, body: vehicle });
    console.log(`CREATE vehicle ${vehicle.model} (${vehicle.reg_no})`);
  }

  // 3. Instructor users + instructors rows
  for (const inst of INSTRUCTORS) {
    const user = await ensureUser(token, {
      name: inst.name,
      email: inst.email,
      phone: inst.phone,
      role: 'instructor',
    });
    const existing = await findOneByField(token, 'instructors', 'user', user.id);
    if (existing) {
      console.log(`SKIP instructor row for ${inst.name}`);
      continue;
    }
    await apiRequest('/api/collections/instructors/records', {
      method: 'POST',
      token,
      body: {
        user: user.id,
        gender: inst.gender,
        shift: inst.shift,
        vehicle_types: inst.vehicle_types,
        hourly_rate: inst.hourly_rate,
        active: inst.active,
      },
    });
    console.log(`CREATE instructor row for ${inst.name}`);
  }

  // 4. Admin and test learner users
  for (const u of EXTRA_USERS) {
    await ensureUser(token, u);
  }

  console.log('Seed completed cleanly.');
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
