'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const express = require('express');
const request = require('supertest');
const session = require('express-session');

const { Store } = require('../../src/store');
const { buildApiRouter } = require('../../src/routes/api');
const { buildMediaRouter } = require('../../src/routes/media');

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures', 'api_chapters_root');
const tempDirs = [];

let ROOT;
let CACHE;
let WARN;

function makeApp({ role = 'reader' } = {}) {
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
    req.session.user = { username: role, role };
    next();
  });
  a.use('/api', buildApiRouter({ store }));
  a.use('/media', buildMediaRouter({ rootDir: ROOT, logger: null, store }));
  return a;
}

before(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  ROOT = FIXTURES_DIR;

  const w = (rel) => {
    const abs = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, 'x');
  };

  // Série s1 — publique
  w('s1/comics/foo-0001.png');
  w('s1/comics/foo-0002.png');
  w('s1/comics/111111111_foo-001-0001.png');
  w('s1/comics/111111111_foo-001-0002.png');
  w('s1/comics/222222222_foo-002-0001.png');
  w('s1/comics/333333333_p1-paged.png');
  w('s1/comics/333333333_p15-paged.png');
  w('s1/comics/single-0001.png');
  w('s1/comics_admin/999999999_secret-001-0001.png');
  w('s1/comics_admin/999999999_secret-002-0001.png');
  // 2e série publique (All Comics)
  w('s2/comics/other-0001.png');

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-it156-cache-'));
  tempDirs.push(cacheDir);
  CACHE = path.join(cacheDir, 'scan.json');

  const warnDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-it156-warn-'));
  tempDirs.push(warnDir);
  WARN = path.join(warnDir, 'scan-warnings.log');
});

after(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// API — formats & chapitres
// ---------------------------------------------------------------------------

test('V1.5.6 API : GET /api/series/s1 expose les chapitres + displayName', async () => {
  const app = makeApp();
  const res = await request(app).get('/api/series/s1');
  assert.equal(res.status, 200);
  const base = res.body.comics.find((c) => c.name === 'foo');
  const ch1 = res.body.comics.find((c) => c.name === 'foo~ch001');
  const paged = res.body.comics.find((c) => c.name === 'paged');
  assert.ok(base && ch1 && paged);
  assert.equal(base.displayName, 'foo');
  assert.equal(base.hasChapterSeries, true);
  assert.equal(ch1.displayName, 'foo');
  assert.equal(ch1.chapterRaw, '001');
  assert.equal(ch1.chapterPosition, 2);
  assert.equal(ch1.hasPrevious, true);
  assert.equal(paged.displayName, 'paged');
  assert.equal(paged.pageCount, 2);
  assert.ok(!res.body.comics.some((c) => c.folder === 'comics_admin'));
});

test('V1.5.6 API : GET comics chapitre expose previousComic / nextComic', async () => {
  const app = makeApp();
  const res = await request(app).get('/api/series/s1/comics/foo~ch001');
  assert.equal(res.status, 200);
  assert.equal(res.body.displayName, 'foo');
  assert.equal(res.body.chapterRaw, '001');
  assert.equal(res.body.hasPrevious, true);
  assert.equal(res.body.hasPrevious, true);
  assert.equal(res.body.previous, 'foo');
  assert.equal(res.body.previousComic.name, 'foo');
  assert.equal(res.body.next, 'foo~ch002');
  assert.equal(res.body.nextComic.name, 'foo~ch002');
  assert.equal(res.body.firstChapter, 'foo');
  assert.equal(res.body.hasChapterSeries, true);
  assert.equal(res.body.chapterSeriesUrl, '/chapters/s1/comics/foo');
  assert.equal(res.body.pages.length, 2);
});

test('V1.5.6 API : GET comics dernier chapitre → nextComic null', async () => {
  const app = makeApp();
  const res = await request(app).get('/api/series/s1/comics/foo~ch002');
  assert.equal(res.status, 200);
  assert.equal(res.body.hasNext, false);
  assert.equal(res.body.nextComic, null);
  assert.equal(res.body.hasPrevious, true);
});

test('V1.5.6 API : GET comics PAGE_ID → pages triées 1 puis 15', async () => {
  const app = makeApp();
  const res = await request(app).get('/api/series/s1/comics/paged');
  assert.equal(res.status, 200);
  assert.equal(res.body.displayName, 'paged');
  assert.deepEqual(res.body.pages.map((p) => p.num), [1, 15]);
  assert.equal(res.body.pages[1].file, '333333333_p15-paged.png');
});

test('V1.5.6 API : GET chapters → ordre, positions, covers', async () => {
  const app = makeApp();
  const res = await request(app).get('/api/series/s1/comics/foo/chapters');
  assert.equal(res.status, 200);
  assert.equal(res.body.name, 'foo');
  assert.equal(res.body.hasChapterSeries, true);
  assert.deepEqual(
    res.body.chapters.map((c) => c.name),
    ['foo', 'foo~ch001', 'foo~ch002']
  );
  assert.deepEqual(res.body.chapters.map((c) => c.position), [1, 2, 3]);
  assert.equal(res.body.chapters[0].cover, 'foo-0001.png');
  assert.equal(res.body.chapters[1].cover, '111111111_foo-001-0001.png');
  assert.equal(res.body.chapters[1].chapterRaw, '001');
  assert.equal(res.body.chapters[1].displayName, 'foo');
});

test('V1.5.6 API : GET chapters sur comics isolé / inconnu → 404', async () => {
  const app = makeApp();
  const single = await request(app).get('/api/series/s1/comics/single/chapters');
  assert.equal(single.status, 404);
  assert.equal(single.body.error, 'chapters_not_found');

  const unknown = await request(app).get('/api/series/s1/comics/zzz/chapters');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'chapters_not_found');
});

test('V1.5.6 API : GET chapters dossier admin → 404 reader / 200 admin', async () => {
  const readerApp = makeApp({ role: 'reader' });
  const r = await request(readerApp).get(
    '/api/series/s1/comics_admin/secret/chapters'
  );
  assert.equal(r.status, 404);

  const adminApp = makeApp({ role: 'admin' });
  const a = await request(adminApp).get(
    '/api/series/s1/comics_admin/secret/chapters'
  );
  assert.equal(a.status, 200);
  assert.equal(a.body.chapters.length, 2);
  assert.equal(a.body.chapters[0].adminOnly, true);
});

test('V1.5.6 API : suggestions propagent les champs chapitres', async () => {
  const app = makeApp();
  const res = await request(app).get(
    '/api/series/s1/comics/single/suggestions'
  );
  assert.equal(res.status, 200);
  const ch1 = res.body.suggestions.find((s) => s.name === 'foo~ch001');
  assert.ok(ch1);
  assert.equal(ch1.displayName, 'foo');
  assert.equal(ch1.chapterRaw, '001');
  assert.equal(ch1.hasPrevious, true);
  assert.equal(ch1.firstChapter, 'foo');
  assert.ok(!res.body.suggestions.some((s) => s.adminOnly === true));
});

// ---------------------------------------------------------------------------
// Média — nouveaux formats servis correctement
// ---------------------------------------------------------------------------

test('V1.5.6 media : fichier PAGE_ID servi (200)', async () => {
  const app = makeApp();
  const res = await request(app).get('/media/s1/comics/333333333_p1-paged.png');
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'image/png');
});

test('V1.5.6 media : fichier chapitre servi (200)', async () => {
  const app = makeApp();
  const res = await request(app).get(
    '/media/s1/comics/111111111_foo-001-0001.png'
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'image/png');
});

test('V1.5.6 media : fichier chapitre admin → 404 reader / 200 admin', async () => {
  const readerApp = makeApp({ role: 'reader' });
  const r = await request(readerApp).get(
    '/media/s1/comics_admin/999999999_secret-001-0001.png'
  );
  assert.equal(r.status, 404);

  const adminApp = makeApp({ role: 'admin' });
  const a = await request(adminApp).get(
    '/media/s1/comics_admin/999999999_secret-001-0001.png'
  );
  assert.equal(a.status, 200);
});

test('V1.5.6 media : nom malformé préfixé id9 → 404', async () => {
  const app = makeApp();
  const res = await request(app).get('/media/s1/comics/123456789_foo-01-0001.png');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'file_not_found');
});
