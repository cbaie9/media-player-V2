#!/usr/bin/env node
'use strict';

/**
 * Zero-dependency architecture lint.
 *
 * Enforces invariants that used to live as prose in AGENTS.md / docs/:
 * - package entry/test/rescan ordering
 * - config templates agree on the JSONL log path
 * - startup rescan and shutdown-kill happen in the right order
 * - scrapper never uses a shell
 * - MIME registration happens before static/media serving
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const failures = [];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function assert(cond, message) {
  if (!cond) failures.push(message);
}

function requireOrder(source, first, second, label) {
  const a = source.indexOf(first);
  const b = source.indexOf(second);
  assert(
    a !== -1 && b !== -1 && a < b,
    `${label}: expected "${first}" before "${second}"`
  );
}

// --- package scripts -------------------------------------------------------
const pkg = JSON.parse(read('package.json'));
assert(pkg.engines && pkg.engines.node === '>=20', 'package.json engines.node must be >=20');
assert(
  pkg.scripts.start === 'node scripts/rescan.js && node scripts/start.js',
  'npm start must rescan before starting the server'
);
assert(
  pkg.scripts.test ===
    'npm run lint && npm run test:unit && npm run test:integration && npm run test:e2e',
  'npm test must run lint -> unit -> integration -> e2e'
);

// --- config templates ------------------------------------------------------
const example = JSON.parse(read('config/config.example.json'));
assert(
  example.APP_LOG_FILE === './logs/app.jsonl',
  'config/config.example.json APP_LOG_FILE must be ./logs/app.jsonl'
);
assert(
  example.python_module &&
    example.python_module.rate_limit.maxAttempts === 10 &&
    example.python_module.rate_limit.windowMinutes === 5,
  'config/config.example.json python_module rate limit must be 5 min / 10 attempts'
);
assert(
  example.python_module &&
    example.python_module.script_path === './scripts/process_task.py',
  'config/config.example.json python_module.script_path must point to process_task.py'
);
assert(
  fs.existsSync(path.join(ROOT, 'scripts', 'process_task.py')),
  'scripts/process_task.py referenced by config.example.json must exist'
);

// --- server lifecycle ------------------------------------------------------
const server = read('src/server.js');
requireOrder(server, 'store.rescan()', 'app.listen(', 'src/server.js startup');
requireOrder(
  server,
  'scrapper.shutdown(',
  'server.close(() =>',
  'src/server.js shutdown'
);
assert(
  server.includes("process.on('SIGINT'") && server.includes("process.on('SIGTERM'"),
  'src/server.js must handle SIGINT and SIGTERM'
);

// --- app middleware order --------------------------------------------------
const app = read('src/app.js');
requireOrder(
  app,
  'express.static.mime.define(mimeGroups())',
  "express.static(path.join(PROJECT_ROOT, 'public')",
  'src/app.js MIME registration'
);
requireOrder(
  app,
  'express.static.mime.define(mimeGroups())',
  'buildMediaRouter(',
  'src/app.js media router'
);

// --- scrapper safety -------------------------------------------------------
const scrapperFiles = fs
  .readdirSync(path.join(ROOT, 'src', 'scrapper'))
  .filter((f) => f.endsWith('.js'));
for (const file of scrapperFiles) {
  const src = read(path.join('src', 'scrapper', file));
  assert(
    !/\bshell\s*:\s*true\b/.test(src),
    `src/scrapper/${file}: shell:true is forbidden`
  );
}

// --- no stray agent instruction files -------------------------------------
const forbidden = [
  '.cursorrules',
  '.github/copilot-instructions.md',
  '.opencode/instructions.md',
];
for (const rel of forbidden) {
  assert(!fs.existsSync(path.join(ROOT, rel)), `${rel} is forbidden`);
}

if (failures.length > 0) {
  console.error('Architecture lint failed:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('Architecture lint passed.');
