// Enforces the BORM boundary: only src/borm/PocketBaseAdapter.js may import `pocketbase`,
// and no file may import legacy `lib/pb`.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(scriptDir, '..');
const srcRoot = path.join(frontendRoot, 'src');

const ADAPTER_REL = 'src/borm/PocketBaseAdapter.js';

// No legacy allowlist: every file except PocketBaseAdapter.js must pass strictly.
const LEGACY_WARN_FILES = new Set();

const PB_IMPORT_PATTERNS = [
  /\bfrom\s+['"]pocketbase['"]/,
  /\bimport\s+['"]pocketbase['"]/,
  /\bimport\s*\(\s*['"]pocketbase['"]\s*\)/,
  /\brequire\s*\(\s*['"]pocketbase['"]\s*\)/,
];

const LEGACY_PB_PATTERNS = [
  /\bfrom\s+['"][^'"]*lib\/pb(?:\.js)?['"]/,
  /\bfrom\s+['"]\.\/pb(?:\.js)?['"]/,
  /\bimport\s*\(\s*['"][^'"]*lib\/pb(?:\.js)?['"]\s*\)/,
  /\brequire\s*\(\s*['"][^'"]*lib\/pb(?:\.js)?['"]\s*\)/,
];

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else if (/\.(js|jsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const files = walk(srcRoot);
const errors = [];
const warnings = [];

for (const file of files) {
  const rel = path.relative(frontendRoot, file).replace(/\\/g, '/');
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;

    const importsSdk = PB_IMPORT_PATTERNS.some((re) => re.test(line));
    const importsLegacyPb = LEGACY_PB_PATTERNS.some((re) => re.test(line));

    if (importsSdk && rel !== ADAPTER_REL) {
      const msg = `${rel}:${index + 1} imports 'pocketbase' directly: ${trimmed}`;
      if (LEGACY_WARN_FILES.has(rel)) warnings.push(msg);
      else errors.push(msg);
    }

    if (importsLegacyPb) {
      const msg = `${rel}:${index + 1} imports legacy lib/pb: ${trimmed}`;
      if (LEGACY_WARN_FILES.has(rel)) warnings.push(msg);
      else errors.push(msg);
    }
  });
}

for (const w of warnings) {
  console.warn(`WARN: ${w}`);
}

if (errors.length > 0) {
  for (const e of errors) {
    console.error(`ERROR: ${e}`);
  }
  console.error(`\nBoundary check failed with ${errors.length} error(s).`);
  process.exit(1);
}

console.log(`Boundary check passed (${files.length} files scanned, ${warnings.length} legacy warning(s)).`);
