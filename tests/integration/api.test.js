'use strict';

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const express = require('express');
const request = require('supertest');
const session = require('express-session');

const { Store } = require('../../src/store');
const { buildApiRouter } = require('../../src/routes/api');

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures', 'api_root');
const tempDirs = [];

let app;
let ROOT;
let CACHE;
let WARN;

function makeApp({ user = { username: 'reader', role: 'reader' } } = {}) {
  const store = new Store({
    rootDir: ROOT,
    cacheFile: CACHE,
    warningsFile: WARN,
  });
  store.rescan();

  const a = express();
  a.use(express.json());
  a.use(
    session({
      secret: 'test_secret_'.repeat(8),
      resave: false,
      saveUninitialized: false,
      name: 'connect.sid',
    })
  );

  a.use((req, res, next) => {
    if (user) req.session.user = user;
    next();
  });

  a.use('/api', buildApiRouter({ store }));
  return a;
}

beforeEach(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  ROOT = FIXTURES_DIR;

  const w = (rel) => {
    const abs = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, 'x');
  };

  // onepiece — série publique
  w('onepiece/comics/c_a-0001.png');
  w('onepiece/comics/c_a-0002.png');
  w('onepiece/comics/c_b-0001.png');
  w('onepiece/comics/c_c-0001.png');
  w('onepiece/comics_admin/admin_x-0001.png');
  w('onepiece/comics_admin/admin_y-0001.png');
  w('onepiece/img/cover_a-0001.png');
  w('onepiece/img_admin/cover_secret-0001.png');

  // V1.5.5 — manga_x : 2e série PUBLIQUE
  // Sans elle, un reader ne verrait qu'1 série → All Comics absent
  w('manga_x/comics/m_a-0001.png');
  w('manga_x/comics/m_b-0001.png');
  w('manga_x/img/m_cover-0001.png');

  // naruto — admin-only
  w('naruto/comics_admin/chap01-0001.png');

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-api-cache-'));
  tempDirs.push(cacheDir);
  CACHE = path.join(cacheDir, 'scan.json');

  const warnDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-api-warn-'));
  tempDirs.push(warnDir);
  WARN = path.join(warnDir, 'scan-warnings.log');
});

after(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// GET /api/series — V1.5.5 : all-comics apparaît
//
// Fixture :
//   - onepiece (public)      : c_a, c_b, c_c / cover_a      → reader visible
//   - manga_x (public)       : m_a, m_b / m_cover           → reader visible
//   - naruto  (admin-only)   : chap01                       → reader INVISIBLE
//
// Reader : 2 séries accessibles → all-comics apparaît
// Admin  : 3 séries accessibles → all-comics apparaît
// ---------------------------------------------------------------------------

test('GET /api/series (reader) → séries publiques + all-comics (naruto exclue)', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series');
  assert.equal(res.status, 200);
  const names = res.body.series.map((s) => s.name).sort();
  assert.deepEqual(names, ['all-comics', 'manga_x', 'onepiece']);
});

test('GET /api/series (admin) → toutes les séries + all-comics', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get('/api/series');
  assert.equal(res.status, 200);
  const names = res.body.series.map((s) => s.name).sort();
  assert.deepEqual(names, ['all-comics', 'manga_x', 'naruto', 'onepiece']);
});

test('GET /api/series (reader) → all-comics en 1re position', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series');
  assert.equal(res.body.series[0].name, 'all-comics');
  assert.equal(res.body.series[0].virtual, true);
  assert.equal(res.body.series[0].adminOnly, false);
});

test('GET /api/series (admin) marque naruto adminOnly', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get('/api/series');
  const naruto = res.body.series.find((s) => s.name === 'naruto');
  assert.equal(naruto.adminOnly, true);
});

test('GET /api/series (reader) compte uniquement les comics visibles', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series');
  const onepiece = res.body.series.find((s) => s.name === 'onepiece');
  assert.equal(onepiece.comicsCount, 3);
  assert.equal(onepiece.imgCount, 1);
});

test('GET /api/series (admin) compte TOUS les comics', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get('/api/series');
  const onepiece = res.body.series.find((s) => s.name === 'onepiece');
  assert.equal(onepiece.comicsCount, 5);
  assert.equal(onepiece.imgCount, 2);
});

test('GET /api/series sans session → 401', async () => {
  app = makeApp({ user: null });
  const res = await request(app).get('/api/series');
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'unauthorized');
});

// ---------------------------------------------------------------------------
// GET /api/series/:serie
// ---------------------------------------------------------------------------

test('GET /api/series/onepiece (reader) → comics sans les admin', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/onepiece');
  assert.equal(res.status, 200);
  assert.equal(res.body.name, 'onepiece');
  const names = res.body.comics.map((c) => c.name).sort();
  assert.deepEqual(names, ['c_a', 'c_b', 'c_c']);
});

test('GET /api/series/onepiece (admin) → tous les comics', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get('/api/series/onepiece');
  const names = res.body.comics.map((c) => c.name).sort();
  assert.deepEqual(names, ['admin_x', 'admin_y', 'c_a', 'c_b', 'c_c']);
});

test('GET /api/series/naruto (reader) → 404 (admin-only)', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/naruto');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'serie_not_found');
});

test('GET /api/series/naruto (admin) → 200', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get('/api/series/naruto');
  assert.equal(res.status, 200);
});

test('GET /api/series/inexistante → 404', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/inexistante');
  assert.equal(res.status, 404);
});

// ---------------------------------------------------------------------------
// V1.5.5 — GET /api/series/all-comics
// ---------------------------------------------------------------------------

test('V1.5.5 : GET /api/series/all-comics (reader) → 200 virtual:true', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/all-comics');
  assert.equal(res.status, 200);
  assert.equal(res.body.name, 'all-comics');
  assert.equal(res.body.virtual, true);
  assert.equal(res.body.adminOnly, false);
  assert.ok(Array.isArray(res.body.comics));
  assert.ok(Array.isArray(res.body.img));
});

test('V1.5.5 : GET /api/series/all-comics (reader) → items de plusieurs séries', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/all-comics');
  const series = new Set(res.body.comics.map((c) => c.serie));
  assert.ok(series.has('onepiece'));
  assert.ok(series.has('manga_x'));
});

test('V1.5.5 : GET /api/series/all-comics (reader) exclut admin-only', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/all-comics');
  assert.ok(!res.body.comics.some((c) => c.serie === 'naruto'));
  assert.ok(!res.body.comics.some((c) => c.adminOnly === true));
});

test('V1.5.5 : GET /api/series/all-comics (admin) inclut admin-only', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get('/api/series/all-comics');
  assert.ok(res.body.comics.some((c) => c.serie === 'naruto'));
  assert.ok(res.body.comics.some((c) => c.adminOnly === true));
});

test('V1.5.5 : GET /api/series/all-comics (reader) → coverUrl présent', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/all-comics');
  assert.equal(typeof res.body.coverUrl, 'string');
  assert.ok(res.body.coverUrl.startsWith('/media/'));
});

test('V1.5.5 : GET /api/series/all-comics → 404 si < 2 séries accessibles', async () => {
  // Supprime manga_x → reste onepiece (public) + naruto (admin-only)
  // Pour un reader : 1 seule série accessible → all-comics absent
  fs.rmSync(path.join(ROOT, 'manga_x'), { recursive: true, force: true });
  app = makeApp();

  const res = await request(app).get('/api/series/all-comics');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'serie_not_found');
});

// ---------------------------------------------------------------------------
// GET /api/series/:serie/:folder/:name
// ---------------------------------------------------------------------------

test('GET comics normal (reader) → 200', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/onepiece/comics/c_a');
  assert.equal(res.status, 200);
  assert.equal(res.body.pages.length, 2);
});

test('GET comics admin en reader → 404', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics_admin/admin_x'
  );
  assert.equal(res.status, 404);
});

test('GET comics admin en admin → 200', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get(
    '/api/series/onepiece/comics_admin/admin_x'
  );
  assert.equal(res.status, 200);
});

test('GET comics : folder invalide → 404', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/onepiece/video/c_a');
  assert.equal(res.status, 404);
});

test('GET comics inconnu → 404', async () => {
  app = makeApp();
  const res = await request(app).get('/api/series/onepiece/comics/zzz');
  assert.equal(res.status, 404);
});

// ---------------------------------------------------------------------------
// GET /api/series/:serie/:folder/:name/suggestions — mode normal
// ---------------------------------------------------------------------------

test('suggestions (reader) → uniquement comics normal, max 6', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions'
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.suggestions.length, 2);
  assert.ok(res.body.suggestions.every((s) => s.adminOnly === false));
  assert.ok(!res.body.suggestions.some((s) => s.name === 'c_a'));
});

test('suggestions (admin) → cross comics + comics_admin', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions'
  );
  assert.equal(res.body.suggestions.length, 4);
  assert.ok(res.body.suggestions.some((s) => s.adminOnly === true));
});

test('suggestions : ne traverse jamais comics ↔ img', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions'
  );
  assert.ok(!res.body.suggestions.some((s) => s.name.startsWith('cover_')));
});

test('suggestions : chaque item expose folder + adminOnly', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions'
  );
  for (const s of res.body.suggestions) {
    assert.ok('folder' in s);
    assert.ok('adminOnly' in s);
    assert.ok('hasVideo' in s);
  }
});

test('suggestions sur comics inconnu → 404', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics/zzz/suggestions'
  );
  assert.equal(res.status, 404);
});

// ---------------------------------------------------------------------------
// V1.5.5 — suggestions ?from=all-comics
// ---------------------------------------------------------------------------

test('V1.5.5 : suggestions ?from=all-comics (reader) → pool cross-série', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions?from=all-comics'
  );
  assert.equal(res.status, 200);
  // Fixture reader : onepiece (3 comics) + manga_x (2 comics) = 5 comics
  // Exclu : c_a → 4 candidats → 4 suggestions (max 6)
  assert.equal(res.body.suggestions.length, 4);
  const series = new Set(res.body.suggestions.map((s) => s.serie));
  assert.ok(series.has('onepiece') || series.has('manga_x'));
  // Doit y avoir des suggestions de manga_x
  assert.ok(res.body.suggestions.some((s) => s.serie === 'manga_x'));
});

test('V1.5.5 : suggestions ?from=all-comics (reader) exclut admin-only', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions?from=all-comics'
  );
  assert.ok(!res.body.suggestions.some((s) => s.serie === 'naruto'));
  assert.ok(!res.body.suggestions.some((s) => s.adminOnly === true));
});

test('V1.5.5 : suggestions ?from=all-comics (admin) inclut admin-only', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions?from=all-comics'
  );
  // Avec admin, on a 3 séries × plusieurs comics → au moins 6 suggestions
  assert.equal(res.body.suggestions.length, 6);
  // Peut contenir naruto (admin-only) ou comics_admin de onepiece
  assert.ok(
    res.body.suggestions.some((s) => s.adminOnly === true) ||
    res.body.suggestions.some((s) => s.serie === 'naruto')
  );
});

test('V1.5.5 : suggestions ?from=all-comics → chaque item porte `serie`', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions?from=all-comics'
  );
  for (const s of res.body.suggestions) {
    assert.equal(typeof s.serie, 'string');
  }
});

test('V1.5.5 : suggestions SANS from → pas de champ `serie` (rétro-compat)', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics/c_a/suggestions'
  );
  for (const s of res.body.suggestions) {
    assert.equal(s.serie, undefined);
  }
});

test('V1.5.5 : suggestions ?from=all-comics sur comics inconnu → 404', async () => {
  app = makeApp();
  const res = await request(app).get(
    '/api/series/onepiece/comics/zzz/suggestions?from=all-comics'
  );
  assert.equal(res.status, 404);
});

// ---------------------------------------------------------------------------
// POST /api/rescan
// ---------------------------------------------------------------------------

test('POST /api/rescan en reader → 403', async () => {
  app = makeApp({ user: { username: 'reader', role: 'reader' } });
  const res = await request(app).post('/api/rescan');
  assert.equal(res.status, 403);
});

test('POST /api/rescan en admin → 200', async () => {
  app = makeApp({ user: { username: 'admin', role: 'admin' } });
  const res = await request(app).post('/api/rescan');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});