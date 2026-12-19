'use strict';

/**
 * Executable architecture contract.
 *
 * Every assertion here replaces a prose claim that used to live in
 * AGENTS.md / docs/*.md. Keep this file boring: if a contract changes,
 * update code + test together, never resurrect the prose.
 */

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const pkg = require('../../package.json');
const {
  DEFAULTS,
  PYTHON_MODULE_DEFAULTS,
  validatePythonModule,
} = require('../../src/config');
const {
  EXTENSIONS,
  VALID_EXTENSIONS,
  IMAGE_EXTENSIONS,
  VIDEO_EXTENSIONS,
  MIME_TYPES,
} = require('../../src/utils/extensions');
const {
  ALL_FOLDERS,
  RESERVED_SERIE_SLUGS,
  REASONS,
  isAdminFolder,
  baseFolder,
} = require('../../src/scanner');
const { safeResolveInfo, LoginRateLimiter } = require('../../src/security');
const {
  buildSessionOptions,
  DUMMY_HASH,
} = require('../../src/auth');
const { ALL_COMICS_SLUG } = require('../../src/store');
const {
  MAX_INPUT_LEN,
  VALID_FOLDERS,
} = require('../../src/scrapper/routes');
const {
  buildConfigContent,
} = require('../../scripts/init');

const tempDirs = [];
function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-contract-'));
  tempDirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

test('runtime contract: Node >=20, commonjs, expected npm entrypoints', () => {
  assert.equal(pkg.engines.node, '>=20');
  assert.equal(pkg.type, 'commonjs');
  assert.equal(pkg.scripts.start, 'node scripts/rescan.js && node scripts/start.js');
  assert.equal(
    pkg.scripts.test,
    'npm run lint && npm run test:unit && npm run test:integration && npm run test:e2e'
  );
});

test('config defaults contract', () => {
  assert.deepEqual(DEFAULTS, {
    ROOT_DIR: path.join(ROOT, 'media'),
    USERS_FILE: './config/users.json',
    CACHE_FILE: './cache/scan.json',
    WARNINGS_FILE: './logs/scan-warnings.log',
    APP_LOG_FILE: './logs/app.jsonl',
    SESSION_MAX_AGE_HOURS: 24,
    PORT: 3000,
    HTTPS: false,
    SCAN_ON_START: true,
    LOGIN_RATE_LIMIT: { windowMinutes: 15, maxAttempts: 5 },
  });
  assert.deepEqual(PYTHON_MODULE_DEFAULTS, {
    script_path: null,
    python_executable: 'python3',
    cwd: null,
    timeout_seconds: 600,
    max_concurrent_per_session: 1,
    max_concurrent_global: 3,
    allowed_roles: ['admin'],
    rate_limit: { windowMinutes: 5, maxAttempts: 10 },
    create_dest_if_missing: true,
  });
});

test('generated config and config.example.json stay in sync', () => {
  const generated = JSON.parse(buildConfigContent('/tmp/media'));
  const example = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'config', 'config.example.json'), 'utf8')
  );

  for (const key of Object.keys(generated)) {
    if (key === 'ROOT_DIR') continue; // documented placeholder path
    assert.deepEqual(
      example[key],
      generated[key],
      `config.example.json ${key} must match scripts/init.js output`
    );
  }
  assert.equal(example.APP_LOG_FILE, './logs/app.jsonl');
  assert.equal(example.python_module.rate_limit.maxAttempts, 10);
  assert.equal(example.python_module.rate_limit.windowMinutes, 5);
  assert.equal(example.python_module.timeout_seconds, 600);
  assert.equal(example.python_module.max_concurrent_per_session, 1);
  assert.equal(example.python_module.max_concurrent_global, 3);
  assert.deepEqual(example.python_module.allowed_roles, ['admin']);
  assert.equal(example.python_module.create_dest_if_missing, true);
  assert.ok(
    fs.existsSync(path.resolve(ROOT, example.python_module.script_path)),
    'example python_module.script_path must exist'
  );
});

test('validatePythonModule normalizes defaults and rejects invalid config', () => {
  const dir = tmpDir();
  const script = path.join(dir, 'task.py');
  fs.writeFileSync(script, 'print("ok")\n');

  const ok = validatePythonModule({
    script_path: script,
    python_executable: process.execPath,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.timeout_seconds, 600);
  assert.equal(ok.value.max_concurrent_per_session, 1);
  assert.equal(ok.value.max_concurrent_global, 3);
  assert.deepEqual(ok.value.allowed_roles, ['admin']);
  assert.deepEqual(ok.value.rate_limit, { windowMinutes: 5, maxAttempts: 10 });
  assert.equal(ok.value.create_dest_if_missing, true);

  assert.deepEqual(validatePythonModule(undefined), { ok: false, reason: 'absent' });
  assert.equal(validatePythonModule({ python_executable: process.execPath }).ok, false);
  assert.equal(
    validatePythonModule({
      script_path: script,
      python_executable: process.execPath,
      create_dest_if_missing: 'yes',
    }).reason,
    'invalid_create_dest_if_missing'
  );
  assert.equal(
    validatePythonModule({
      script_path: script,
      python_executable: '/definitely/missing/python',
    }).reason,
    'python_executable_not_found'
  );
});

test('extension contract: exact ordered list and MIME map are single-source', () => {
  assert.deepEqual(EXTENSIONS, [
    { ext: 'avif', type: 'image', mime: 'image/avif' },
    { ext: 'gif', type: 'image', mime: 'image/gif' },
    { ext: 'jpeg', type: 'image', mime: 'image/jpeg' },
    { ext: 'jpg', type: 'image', mime: 'image/jpeg' },
    { ext: 'jxl', type: 'image', mime: 'image/jxl' },
    { ext: 'png', type: 'image', mime: 'image/png' },
    { ext: 'webp', type: 'image', mime: 'image/webp' },
    { ext: 'mp4', type: 'video', mime: 'video/mp4' },
    { ext: 'webm', type: 'video', mime: 'video/webm' },
  ]);
  assert.deepEqual(VALID_EXTENSIONS, [
    'avif',
    'gif',
    'jpeg',
    'jpg',
    'jxl',
    'png',
    'webp',
    'mp4',
    'webm',
  ]);
  assert.deepEqual(IMAGE_EXTENSIONS, [
    'avif',
    'gif',
    'jpeg',
    'jpg',
    'jxl',
    'png',
    'webp',
  ]);
  assert.deepEqual(VIDEO_EXTENSIONS, ['mp4', 'webm']);
  assert.deepEqual(MIME_TYPES, {
    avif: 'image/avif',
    gif: 'image/gif',
    jpeg: 'image/jpeg',
    jpg: 'image/jpeg',
    jxl: 'image/jxl',
    png: 'image/png',
    webp: 'image/webp',
    mp4: 'video/mp4',
    webm: 'video/webm',
  });
});

test('role/folder contract: four folders, admin mapping, reserved slug', () => {
  assert.deepEqual(ALL_FOLDERS, ['comics', 'comics_admin', 'img', 'img_admin']);
  assert.equal(isAdminFolder('comics'), false);
  assert.equal(isAdminFolder('comics_admin'), true);
  assert.equal(isAdminFolder('img'), false);
  assert.equal(isAdminFolder('img_admin'), true);
  assert.equal(baseFolder('comics'), 'comics');
  assert.equal(baseFolder('comics_admin'), 'comics');
  assert.equal(baseFolder('img'), 'img');
  assert.equal(baseFolder('img_admin'), 'img');
  assert.deepEqual([...VALID_FOLDERS], ALL_FOLDERS);
  assert.deepEqual([...RESERVED_SERIE_SLUGS], ['all-comics']);
  assert.equal(ALL_COMICS_SLUG, 'all-comics');
  assert.equal(REASONS.SLUG_RESERVE, 'slug_reserve');
  assert.equal(MAX_INPUT_LEN, 2048);
});

test('log event contract: documented lifecycle/API/scrapper events stay emitted', () => {
  const sources = [
    ['src/server.js', ['server_start', 'server_stop']],
    ['src/app.js', ['login_success', 'login_failure', 'login_rate_limited']],
    [
      'src/routes/api.js',
      ['all_comics_served', 'suggestions_global_served', 'chapter_series_served'],
    ],
    [
      'src/scrapper/runner.js',
      ['scrapper_run_start', 'scrapper_run_end', 'scrapper_kill', 'scrapper_run_error'],
    ],
  ];
  for (const [rel, events] of sources) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const event of events) {
      assert.ok(src.includes(`'${event}'`), `${rel} must emit ${event}`);
    }
  }
});

test('security contract: traversal reasons, rate limit, session cookie, dummy hash', () => {
  const root = tmpDir();
  fs.mkdirSync(path.join(root, 'serie', 'comics'), { recursive: true });
  const file = path.join(root, 'serie', 'comics', 'a-0001.png');
  fs.writeFileSync(file, 'x');

  assert.equal(safeResolveInfo(root, 'serie/comics/a-0001.png').ok, true);
  assert.equal(safeResolveInfo(root, 'no-such-dir/missing.png').reason, 'not_found');
  assert.equal(safeResolveInfo(root, '../outside').reason, 'traversal');
  assert.equal(safeResolveInfo(root, 'bad\0path').reason, 'invalid');
  assert.equal(safeResolveInfo(null, 'x').reason, 'invalid');
  assert.equal(safeResolveInfo(path.join(root, 'missing-root'), 'x').reason, 'invalid');

  const rl = new LoginRateLimiter();
  assert.equal(rl.windowMs, 15 * 60 * 1000);
  assert.equal(rl.maxAttempts, 5);

  const opts = buildSessionOptions({
    sessionSecret: 's',
    sessionMaxAgeHours: 24,
    https: false,
  });
  assert.equal(opts.cookie.httpOnly, true);
  assert.equal(opts.cookie.sameSite, 'strict');
  assert.equal(opts.cookie.secure, false);
  assert.equal(
    buildSessionOptions({ sessionSecret: 's', sessionMaxAgeHours: 24, https: true })
      .cookie.secure,
    true
  );
  assert.match(DUMMY_HASH, /^\$2[aby]\$12\$/);
});
