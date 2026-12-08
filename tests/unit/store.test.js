'use strict';

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { Store, ALL_COMICS_SLUG } = require('../../src/store');

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures', 'store_root');
const tempDirs = [];

let ROOT;
let CACHE;
let WARN;

beforeEach(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  ROOT = FIXTURES_DIR;

  const w = (rel, content = 'x') => {
    const abs = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  };

  w('onepiece/comics/c_a-0001.png');
  w('onepiece/comics/c_a-0002.png');
  w('onepiece/comics/c_b-0001.png');
  w('onepiece/comics_admin/c_admin-0001.png');
  w('onepiece/img/cover-0001.png');
  w('onepiece/img_admin/secret-0001.png');
  w('naruto/comics_admin/chap01-0001.png');

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-store-cache-'));
  tempDirs.push(cacheDir);
  CACHE = path.join(cacheDir, 'scan.json');

  const warnDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-store-warn-'));
  tempDirs.push(warnDir);
  WARN = path.join(warnDir, 'scan-warnings.log');
});

after(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function newStore() {
  return new Store({ rootDir: ROOT, cacheFile: CACHE, warningsFile: WARN });
}

// ---------------------------------------------------------------------------
// init / rescan / loadFromCache
// ---------------------------------------------------------------------------

test('init() scanne si cache absent', () => {
  const store = newStore();
  const res = store.init();
  assert.equal(res.source, 'scan');
  assert.equal(res.seriesCount, 2);
  assert.ok(fs.existsSync(CACHE));
});

test('init() charge depuis le cache si présent', () => {
  const s1 = newStore();
  s1.init();
  const s2 = newStore();
  const res = s2.init();
  assert.equal(res.source, 'cache');
});

test('loadFromCache refuse un cache dont rootDir diffère', () => {
  const s1 = newStore();
  s1.init();

  const other = new Store({
    rootDir: '/tmp/autre',
    cacheFile: CACHE,
    warningsFile: WARN,
  });
  assert.equal(other.loadFromCache(), false);
});

// ---------------------------------------------------------------------------
// listSeries — V1.2 filtré par rôle
//
// NOTE (V1.5.5) :
//  - Avant V1.5.5, listSeries('reader') renvoyait ['onepiece']
//    (naruto est admin-only).
//  - Depuis V1.5.5, all-comics apparaît SI ≥ 2 séries accessibles.
//  - Pour le reader, 1 seule série est accessible (onepiece) → all-comics
//    n'apparaît PAS. On conserve donc ['onepiece'] pour le reader.
//  - Pour l'admin, 2 séries accessibles → all-comics apparaît en 1re
//    position → ['all-comics', 'naruto', 'onepiece'].
// ---------------------------------------------------------------------------

test('listSeries(reader) → uniquement les séries non-admin (all-comics absent)', () => {
  const store = newStore();
  store.init();
  const list = store.listSeries('reader');
  const names = list.map((s) => s.name).sort();
  assert.deepEqual(names, ['onepiece']);
});

test('listSeries(admin) → toutes les séries + all-comics', () => {
  const store = newStore();
  store.init();
  const list = store.listSeries('admin');
  const names = list.map((s) => s.name).sort();
  assert.deepEqual(names, ['all-comics', 'naruto', 'onepiece']);
});

test('listSeries(reader) ne compte que les comics visibles', () => {
  const store = newStore();
  store.init();
  const onepiece = store.listSeries('reader').find((s) => s.name === 'onepiece');
  assert.equal(onepiece.comicsCount, 2);
  assert.equal(onepiece.imgCount, 1);
});

test('listSeries(admin) compte TOUS les comics', () => {
  const store = newStore();
  store.init();
  const onepiece = store.listSeries('admin').find((s) => s.name === 'onepiece');
  assert.equal(onepiece.comicsCount, 3);
  assert.equal(onepiece.imgCount, 2);
});

test('listSeries expose adminOnly sur chaque série', () => {
  const store = newStore();
  store.init();
  const list = store.listSeries('admin');
  assert.equal(list.find((s) => s.name === 'naruto').adminOnly, true);
  assert.equal(list.find((s) => s.name === 'onepiece').adminOnly, false);
});

// ---------------------------------------------------------------------------
// V1.5.5 — all-comics en liste
// ---------------------------------------------------------------------------

test('V1.5.5 : listSeries(admin) place all-comics en PREMIÈRE position', () => {
  const store = newStore();
  store.init();
  const list = store.listSeries('admin');
  assert.equal(list[0].name, ALL_COMICS_SLUG);
  assert.equal(list[0].virtual, true);
});

test('V1.5.5 : listSeries(reader) sans all-comics si < 2 séries', () => {
  const store = newStore();
  store.init();
  const list = store.listSeries('reader');
  assert.equal(list.find((s) => s.name === ALL_COMICS_SLUG), undefined);
});

test('V1.5.5 : listSeries(reader) AVEC all-comics si on ajoute une 2e série publique', () => {
  // Ajoute une 2e série publique
  fs.mkdirSync(path.join(ROOT, 'manga_x', 'comics'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'manga_x', 'comics', 'm_a-0001.png'), 'x');

  const store = newStore();
  store.init();
  const list = store.listSeries('reader');
  const all = list.find((s) => s.name === ALL_COMICS_SLUG);
  assert.ok(all, 'all-comics doit apparaître avec 2 séries');
  assert.equal(all.virtual, true);
  assert.equal(all.adminOnly, false);
});

test('V1.5.5 : entrée all-comics expose comicsCount + imgCount + coverUrl', () => {
  const store = newStore();
  store.init();
  const all = store.listSeries('admin').find((s) => s.name === ALL_COMICS_SLUG);
  assert.ok(all);
  assert.equal(typeof all.comicsCount, 'number');
  assert.equal(typeof all.imgCount, 'number');
  // coverUrl peut être null si aucun comics n'a de cover, sinon string
  assert.ok(all.coverUrl === null || typeof all.coverUrl === 'string');
});

// ---------------------------------------------------------------------------
// V1.5.5 — getAggregated(role)
// ---------------------------------------------------------------------------

test('V1.5.5 : getAggregated("reader") avec 1 série → null', () => {
  const store = newStore();
  store.init();
  assert.equal(store.getAggregated('reader'), null);
});

test('V1.5.5 : getAggregated("admin") avec 2 séries → OK', () => {
  const store = newStore();
  store.init();
  const agg = store.getAggregated('admin');
  assert.ok(agg);
  assert.ok(agg.count.comics >= 1);
});

test('V1.5.5 : getAggregated("admin") inclut les comics_admin', () => {
  const store = newStore();
  store.init();
  const agg = store.getAggregated('admin');
  assert.ok(agg.comics.some((c) => c.adminOnly === true));
  assert.ok(agg.comics.some((c) => c.folder === 'comics_admin'));
});

test('V1.5.5 : getAggregated("reader") avec 2 séries publiques → OK', () => {
  fs.mkdirSync(path.join(ROOT, 'manga_x', 'comics'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'manga_x', 'comics', 'm_a-0001.png'), 'x');

  const store = newStore();
  store.init();
  const agg = store.getAggregated('reader');
  assert.ok(agg);
  // Aucun item admin
  assert.ok(agg.comics.every((c) => c.adminOnly === false));
  assert.ok(agg.img.every((c) => c.adminOnly === false));
});

test('V1.5.5 : getAggregated items portent `serie`', () => {
  const store = newStore();
  store.init();
  const agg = store.getAggregated('admin');
  for (const c of agg.comics) {
    assert.equal(typeof c.serie, 'string');
    assert.ok(c.serie.length > 0);
  }
});

test('V1.5.5 : getAggregated count cohérent avec les listes', () => {
  const store = newStore();
  store.init();
  const agg = store.getAggregated('admin');
  assert.equal(agg.count.comics, agg.comics.length);
  assert.equal(agg.count.img, agg.img.length);
});

// ---------------------------------------------------------------------------
// getSerie — V1.2 role-aware
// ---------------------------------------------------------------------------

test('getSerie(reader) exclut les comics admin-only', () => {
  const store = newStore();
  store.init();
  const s = store.getSerie('onepiece', 'reader');
  const names = s.comics.map((c) => c.name).sort();
  assert.deepEqual(names, ['c_a', 'c_b']);
  assert.equal(s.img.length, 1);
});

test('getSerie(admin) inclut les comics admin-only', () => {
  const store = newStore();
  store.init();
  const s = store.getSerie('onepiece', 'admin');
  const names = s.comics.map((c) => c.name).sort();
  assert.deepEqual(names, ['c_a', 'c_admin', 'c_b']);
  assert.equal(s.img.length, 2);
});

test('getSerie(reader) sur série admin-only → null', () => {
  const store = newStore();
  store.init();
  assert.equal(store.getSerie('naruto', 'reader'), null);
});

test('getSerie(admin) sur série admin-only → OK', () => {
  const store = newStore();
  store.init();
  const s = store.getSerie('naruto', 'admin');
  assert.ok(s);
  assert.equal(s.adminOnly, true);
});

// ---------------------------------------------------------------------------
// getComics
// ---------------------------------------------------------------------------

test('getComics(reader, folder=comics) → OK', () => {
  const store = newStore();
  store.init();
  const c = store.getComics('onepiece', 'comics', 'c_a', 'reader');
  assert.ok(c);
  assert.equal(c.pages.length, 2);
});

test('getComics(reader, folder=comics_admin) → null', () => {
  const store = newStore();
  store.init();
  assert.equal(store.getComics('onepiece', 'comics_admin', 'c_admin', 'reader'), null);
});

test('getComics(admin, folder=comics_admin) → OK', () => {
  const store = newStore();
  store.init();
  const c = store.getComics('onepiece', 'comics_admin', 'c_admin', 'admin');
  assert.ok(c);
  assert.equal(c.adminOnly, true);
});

test('getComics : folder inconnu → null', () => {
  const store = newStore();
  store.init();
  assert.equal(store.getComics('onepiece', 'video', 'c_a', 'admin'), null);
});

// ---------------------------------------------------------------------------
// getComicsListForRole
// ---------------------------------------------------------------------------

test('getComicsListForRole(reader, comics) exclut admin', () => {
  const store = newStore();
  store.init();
  const list = store.getComicsListForRole('onepiece', 'comics', 'reader');
  assert.equal(list.length, 2);
  assert.ok(list.every((c) => !c.adminOnly));
});

test('getComicsListForRole(admin, comics) inclut admin', () => {
  const store = newStore();
  store.init();
  const list = store.getComicsListForRole('onepiece', 'comics', 'admin');
  assert.equal(list.length, 3);
});

// ---------------------------------------------------------------------------
// rescan
// ---------------------------------------------------------------------------

test('rescan écrase le cache et met à jour la structure', () => {
  const store = newStore();
  store.init();

  fs.mkdirSync(path.join(ROOT, 'naruto', 'comics'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'naruto', 'comics', 'new-0001.png'), 'x');
  store.rescan();

  const s = store.getSerie('naruto', 'reader');
  assert.ok(s);
  assert.equal(s.adminOnly, false);
});

test('ROOT_DIR cassé → error root_dir_unavailable, séries vides', () => {
  const store = new Store({
    rootDir: '/nonexistent/xyz',
    cacheFile: CACHE,
    warningsFile: WARN,
  });
  const res = store.rescan();
  assert.equal(res.error, 'root_dir_unavailable');
  assert.deepEqual(store.listSeries('admin'), []);
});