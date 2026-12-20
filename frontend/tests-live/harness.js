// Disposable PocketBase test harness for live integration checks.
// Never touches pocketbase/pb_data and never persists credentials to disk.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const FRONTEND_ROOT = path.resolve(__dirname, '..');
export const REPO_ROOT = path.resolve(FRONTEND_ROOT, '..');
export const POCKETBASE_DIR = path.join(REPO_ROOT, 'pocketbase');
export const PB_BIN = path.join(
  POCKETBASE_DIR,
  process.platform === 'win32' ? 'pocketbase.exe' : 'pocketbase',
);
export const MIGRATIONS_DIR = path.join(POCKETBASE_DIR, 'pb_migrations');
export const HOOKS_DIR = path.join(POCKETBASE_DIR, 'pb_hooks');
export const SEED_SCRIPT = path.join(POCKETBASE_DIR, 'seed', 'seed.mjs');

export const TEST_PORT = Number(process.env.FG_LIVE_PORT || 8091);
export const PB_URL = `http://127.0.0.1:${TEST_PORT}`;

// Minimal valid 1x1 transparent PNG.
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

export function tinyPngFile(name = 'photo.png') {
  const bytes = Buffer.from(TINY_PNG_BASE64, 'base64');
  return new File([bytes], name, { type: 'image/png' });
}

export function tinyPdfFile(name = 'doc.pdf') {
  const bytes = Buffer.from(
    '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n',
    'utf8',
  );
  return new File([bytes], name, { type: 'application/pdf' });
}

export function tinyPngDataUrl() {
  return `data:image/png;base64,${TINY_PNG_BASE64}`;
}

export function randomEmail(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}@firstgear.test`;
}

export function randomPassword() {
  return `Fg!${crypto.randomUUID()}`;
}

export function tomorrowIST() {
  const IST_OFFSET_MS = 330 * 60 * 1000;
  const nowIst = new Date(Date.now() + IST_OFFSET_MS + 24 * 60 * 60 * 1000);
  const y = nowIst.getUTCFullYear();
  const m = String(nowIst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowIst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function offsetDateIST(daysOffset) {
  const IST_OFFSET_MS = 330 * 60 * 1000;
  const target = new Date(Date.now() + IST_OFFSET_MS + daysOffset * 24 * 60 * 60 * 1000);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function apiFetch(urlPath, { method = 'GET', token, body } = {}) {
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

async function waitForHealth(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${PB_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // Server not ready yet.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`PocketBase did not respond on ${PB_URL}/api/health within ${timeoutMs}ms`);
}

export async function startThrowawayPocketBase() {
  if (!fs.existsSync(PB_BIN)) {
    throw new Error(`PocketBase binary not found at ${PB_BIN}`);
  }

  // Ensure port is not already in use.
  try {
    const probe = await fetch(`${PB_URL}/api/health`);
    if (probe.ok) {
      throw new Error(`Port ${TEST_PORT} already has a running service.`);
    }
  } catch (err) {
    if (err.message.includes('already has a running service')) throw err;
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-live-pb-'));
  const superuserEmail = randomEmail('super');
  const superuserPassword = randomPassword();
  const seedUserPassword = randomPassword();
  const logs = [];

  // Create throwaway superuser before starting the server.
  const upsert = spawnSync(
    PB_BIN,
    [
      'superuser',
      'upsert',
      superuserEmail,
      superuserPassword,
      `--dir=${tempDir}`,
      `--migrationsDir=${MIGRATIONS_DIR}`,
      `--hooksDir=${HOOKS_DIR}`,
    ],
    { encoding: 'utf8' },
  );
  if (upsert.stdout) logs.push(...upsert.stdout.split(/\r?\n/).filter(Boolean).map((l) => `[upsert:out] ${l}`));
  if (upsert.stderr) logs.push(...upsert.stderr.split(/\r?\n/).filter(Boolean).map((l) => `[upsert:err] ${l}`));
  if (upsert.status !== 0) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw new Error(`superuser upsert failed (exit ${upsert.status}): ${upsert.stderr || upsert.stdout}`);
  }

  const proc = spawn(
    PB_BIN,
    [
      'serve',
      `--http=127.0.0.1:${TEST_PORT}`,
      `--dir=${tempDir}`,
      `--migrationsDir=${MIGRATIONS_DIR}`,
      `--hooksDir=${HOOKS_DIR}`,
      '--dev',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  proc.stdout.on('data', (chunk) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      if (line.trim()) logs.push(`[out] ${line}`);
    }
  });
  proc.stderr.on('data', (chunk) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      if (line.trim()) logs.push(`[err] ${line}`);
    }
  });

  let stopped = false;
  async function stop() {
    if (stopped) return;
    stopped = true;
    if (proc.exitCode === null && !proc.killed) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try {
            proc.kill('SIGKILL');
          } catch {
            // already exited
          }
          resolve();
        }, 5000);
        proc.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
        try {
          proc.kill();
        } catch {
          clearTimeout(timer);
          resolve();
        }
      });
    }
  }

  async function cleanup() {
    await stop();
    // Retry briefly on Windows in case SQLite releases file handles asynchronously.
    for (let i = 0; i < 10; i++) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  try {
    await waitForHealth(15000);
  } catch (err) {
    await cleanup();
    throw new Error(`${err.message}\nServer logs:\n${logs.join('\n')}`);
  }

  const authRes = await apiFetch('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    body: { identity: superuserEmail, password: superuserPassword },
  });
  if (!authRes.ok || !authRes.json?.token) {
    await cleanup();
    throw new Error(`Superuser login failed: HTTP ${authRes.status} ${authRes.text}`);
  }

  return {
    url: PB_URL,
    tempDir,
    superuserEmail,
    superuserPassword,
    seedUserPassword,
    superuserToken: authRes.json.token,
    logs,
    stop,
    cleanup,
  };
}

export function runSeedScript(ctx) {
  return spawnSync(process.execPath, [SEED_SCRIPT], {
    env: {
      ...process.env,
      PB_URL: ctx.url,
      PB_SUPERUSER_EMAIL: ctx.superuserEmail,
      PB_SUPERUSER_PASSWORD: ctx.superuserPassword,
      SEED_USER_PASSWORD: ctx.seedUserPassword,
    },
    encoding: 'utf8',
  });
}

// Test-only fallback if seed.mjs ever fails.
export async function fallbackSeed(ctx) {
  const token = ctx.superuserToken;
  const courses = [
    { name: 'Two-Wheeler', vehicle_type: 'scooter', price: 3500, price_type: 'fixed', lessons_count: 10, lesson_minutes: 30, description: 'Scooter', includes: '10 lessons\nRoad signs' },
    { name: 'Car Learner', vehicle_type: 'car', price: 7500, price_type: 'fixed', lessons_count: 20, lesson_minutes: 45, description: 'Car', includes: '20 lessons\nHome pick-up' },
    { name: 'Car + Licence', vehicle_type: 'car', price: 10500, price_type: 'fixed', lessons_count: 20, lesson_minutes: 45, description: 'Car+Lic', includes: 'Everything\nRTO booking' },
    { name: 'Refresher', vehicle_type: 'car', price: 700, price_type: 'per_lesson', lessons_count: 0, lesson_minutes: 60, description: 'Refresher', includes: 'Pay per lesson' },
  ];
  for (const c of courses) {
    await apiFetch('/api/collections/courses/records', { method: 'POST', token, body: c });
  }
  const vehicles = [
    { reg_no: 'MH12 AB 1234', model: 'Swift', type: 'car', dual_control: true, status: 'available' },
    { reg_no: 'MH12 CD 5678', model: 'i10', type: 'car', dual_control: true, status: 'available' },
    { reg_no: 'MH12 XY 4321', model: 'Activa', type: 'scooter', dual_control: false, status: 'available' },
    { reg_no: 'MH12 PQ 7788', model: 'Jupiter', type: 'scooter', dual_control: false, status: 'available' },
  ];
  for (const v of vehicles) {
    await apiFetch('/api/collections/vehicles/records', { method: 'POST', token, body: v });
  }
  const instructors = [
    { name: 'Meena', email: 'meena@firstgear.test', phone: '9800000001', gender: 'female', shift: 'morning', vehicle_types: ['car', 'scooter'] },
    { name: 'Ravi', email: 'ravi@firstgear.test', phone: '9800000002', gender: 'male', shift: 'morning', vehicle_types: ['car', 'scooter'] },
    { name: 'Suresh', email: 'suresh@firstgear.test', phone: '9800000003', gender: 'male', shift: 'evening', vehicle_types: ['car'] },
    { name: 'Divya', email: 'divya@firstgear.test', phone: '9800000004', gender: 'female', shift: 'evening', vehicle_types: ['car'] },
  ];
  for (const i of instructors) {
    const u = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token,
      body: { name: i.name, email: i.email, phone: i.phone, role: 'instructor', password: ctx.seedUserPassword, passwordConfirm: ctx.seedUserPassword, verified: true },
    });
    await apiFetch('/api/collections/instructors/records', {
      method: 'POST',
      token,
      body: { user: u.json.id, gender: i.gender, shift: i.shift, vehicle_types: i.vehicle_types, hourly_rate: 400, active: true },
    });
  }
  await apiFetch('/api/collections/users/records', {
    method: 'POST',
    token,
    body: { name: 'Admin User', email: 'admin@firstgear.test', phone: '9800000010', role: 'admin', password: ctx.seedUserPassword, passwordConfirm: ctx.seedUserPassword, verified: true },
  });
  await apiFetch('/api/collections/users/records', {
    method: 'POST',
    token,
    body: { name: 'Test Learner', email: 'learner@firstgear.test', phone: '9800000011', role: 'learner', password: ctx.seedUserPassword, passwordConfirm: ctx.seedUserPassword, verified: true },
  });
}
