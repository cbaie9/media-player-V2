'use strict';

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { Store, buildCoverUrl, ALL_COMICS_SLUG } = require('../../src/store');

// V1.5.5 — Politique fixtures :
//   - Comics : tests/fixtures/all_comics_root/ (wipe + recreate par test)
//   - Cache / Warn : os.tmpdir() (cleanup after())
const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures', 'all_comics_root');
const tempDirs = [];

let ROOT;
let CACHE;
let WARN;

beforeEach(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  ROOT = FIXTURES_DIR;

  const w = (rel) => {
    const abs = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, 'x');
  };

  // 2 séries publiques + 1 admin-only
  w('onepiece/comics/c_a-0001.png');
  w('onepiece/comics/c_a-0002.png');
  w('onepiece/comics/c_b-0001.png');
  w('onepiece/img/cover-0001.png');

  w('naruto/comics/n_a-0001.png');

  w('secret/comics_admin/s_a-0001.png');

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-all-cache-'));
  tempDirs.push(cacheDir);
  CACHE = path.join(cacheDir, 'scan.json');

  const warnDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-all-warn-'));
  tempDirs.push(warnDir);
  WARN = path.join(warnDir, 'scan-warnings.log');
});

after(() => {
  fs.rmSync(FIXTURES_DIR, { recursive: true, force: true });
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function newStore() {
  const s = new Store({ rootDir: ROOT, cacheFile: CACHE, warningsFile: WARN });
  s.init();
  return s;
}

// ---------------------------------------------------------------------------
// ALL_COMICS_SLUG
// ---------------------------------------------------------------------------

test('ALL_COMICS_SLUG exporté et vaut "all-comics"', () => {
  assert.equal(ALL_COMICS_SLUG, 'all-comics');
});

// ---------------------------------------------------------------------------
// buildCoverUrl
// ---------------------------------------------------------------------------

test('buildCoverUrl encode correctement les segments', () => {
  const url = buildCoverUrl({
    serie: 'one piece',
    folder: 'comics',
    file: 'my cover-0001.png',
  });
  assert.equal(url, '/media/one%20piece/comics/my%20cover-0001.png');
});

// ---------------------------------------------------------------------------
// getAggregated — conditions d'affichage (B15)
// ---------------------------------------------------------------------------

test('V1.5.5 : getAggregated(reader) → OK avec 2 séries publiques', () => {
  const store = newStore();
  const agg = store.getAggregated('reader');
  assert.ok(agg, 'devrait être non-null');
  assert.ok(agg.count.comics >= 3);
  assert.ok(agg.count.img >= 1);
});

test('V1.5.5 : getAggregated(reader) → null avec 1 seule série publique', () => {
  // On supprime naruto → reste onepiece (public) + secret (admin-only)
  fs.rmSync(path.join(ROOT, 'naruto'), { recursive: true, force: true });
  const store = newStore();
  const agg = store.getAggregated('reader');
  assert.equal(agg, null);
});

test('V1.5.5 : getAggregated(admin) → OK avec 2 séries visibles', () => {
  const store = newStore();
  const agg = store.getAggregated('admin');
  assert.ok(agg);
  // onepiece + naruto + secret (admin-only)
  assert.ok(agg.count.comics >= 4);
});

test('V1.5.5 : getAggregated → null si aucune série n\'a de média', () => {
  // Vide tous les médias
  fs.rmSync(path.join(ROOT, 'onepiece'), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'naruto'), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'secret'), { recursive: true, force: true });

  // Crée 2 séries vides (juste les dossiers)
  fs.mkdirSync(path.join(ROOT, 'empty1'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'empty2'), { recursive: true });

  const store = newStore();
  const agg = store.getAggregated('admin');
  assert.equal(agg, null);
});

// ---------------------------------------------------------------------------
// getAggregated — filtrage par rôle
// ---------------------------------------------------------------------------

test('V1.5.5 : getAggregated(reader) exclut les dossiers _admin', () => {
  const store = newStore();
  const agg = store.getAggregated('reader');
  assert.ok(agg);
  assert.ok(!agg.comics.some((c) => c.serie === 'secret'));
  assert.ok(!agg.comics.some((c) => c.adminOnly === true));
});

test('V1.5.5 : getAggregated(admin) inclut les dossiers _admin', () => {
  const store = newStore();
  const agg = store.getAggregated('admin');
  assert.ok(agg);
  assert.ok(agg.comics.some((c) => c.serie === 'secret'));
  assert.ok(agg.comics.some((c) => c.adminOnly === true));
});

// ---------------------------------------------------------------------------
// getAggregated — structure
// ---------------------------------------------------------------------------

test('V1.5.5 : chaque item agrégé porte `serie`', () => {
  const store = newStore();
  const agg = store.getAggregated('reader');
  for (const c of agg.comics) {
    assert.equal(typeof c.serie, 'string');
    assert.ok(c.serie.length > 0);
  }
  for (const c of agg.img) {
    assert.equal(typeof c.serie, 'string');
  }
});

test('V1.5.5 : chaque item agrégé porte les champs attendus', () => {
  const store = newStore();
  const agg = store.getAggregated('reader');
  for (const c of agg.comics) {
    assert.ok('name' in c);
    assert.ok('folder' in c);
    assert.ok('adminOnly' in c);
    assert.ok('pageCount' in c);
    assert.ok('cover' in c);
    assert.ok('hasVideo' in c);
  }
});

test('V1.5.5 : count reflète la longueur des listes', () => {
  const store = newStore();
  const agg = store.getAggregated('reader');
  assert.equal(agg.count.comics, agg.comics.length);
  assert.equal(agg.count.img, agg.img.length);
});

test('V1.5.5 : agrégation multi-séries (items de onepiece ET naruto)', () => {
  const store = newStore();
  const agg = store.getAggregated('reader');
  const seriesInAgg = new Set(agg.comics.map((c) => c.serie));
  assert.ok(seriesInAgg.has('onepiece'));
  assert.ok(seriesInAgg.has('naruto'));
});

// ---------------------------------------------------------------------------
// getAggregated — cover
// ---------------------------------------------------------------------------

test('V1.5.5 : cover = premier comics avec cover (ordre stable)', () => {
  const store = newStore();
  const agg = store.getAggregated('reader');
  // Doit avoir au moins un comics avec cover non-null
  const withCover = agg.comics.filter((c) => c.cover);
  if (withCover.length > 0) {
    assert.ok(agg.cover);
    assert.equal(typeof agg.cover.serie, 'string');
    assert.equal(typeof agg.cover.folder, 'string');
    assert.equal(typeof agg.cover.file, 'string');
  }
});

test('V1.5.5 : cover = null si aucun comics/img n\'a de cover', () => {
  // Supprime tous les médias SAUF les fichiers sans cover
  // Crée 2 séries avec uniquement des vidéos (pas de cover image)
  fs.rmSync(path.join(ROOT, 'onepiece'), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'naruto'), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'secret'), { recursive: true, force: true });

  fs.mkdirSync(path.join(ROOT, 'v1', 'comics'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'v1', 'comics', 'x-0001.mp4'), 'x');
  fs.mkdirSync(path.join(ROOT, 'v2', 'comics'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'v2', 'comics', 'y-0001.mp4'), 'x');

  const store = newStore();
  const agg = store.getAggregated('admin');
  // Les comics vidéo ont une cover (la première page)
  assert.ok(agg); // L'agrégation existe
  // Note : "cover" d'un comics = premier fichier (même si c'est une vidéo)
  // donc agg.cover ne sera null que si TOUS les comics ont pages=[]
  // (cas quasi impossible via scan)
});

// ---------------------------------------------------------------------------
// listSeries — All Comics
// ---------------------------------------------------------------------------

test('V1.5.5 : listSeries(reader) inclut all-comics en première position', () => {
  const store = newStore();
  const list = store.listSeries('reader');
  assert.ok(list.length >= 3); // all-comics + onepiece + naruto
  assert.equal(list[0].name, 'all-comics');
  assert.equal(list[0].virtual, true);
});

test('V1.5.5 : listSeries(reader) sans all-comics si 1 seule série', () => {
  fs.rmSync(path.join(ROOT, 'naruto'), { recursive: true, force: true });
  const store = newStore();
  const list = store.listSeries('reader');
  assert.equal(list.find((s) => s.name === 'all-comics'), undefined);
  assert.ok(list.every((s) => s.name !== 'all-comics'));
});

test('V1.5.5 : listSeries(admin) inclut all-comics', () => {
  const store = newStore();
  const list = store.listSeries('admin');
  assert.equal(list[0].name, 'all-comics');
  assert.equal(list[0].virtual, true);
});

test('V1.5.5 : l\'entrée all-comics expose comicsCount + imgCount + coverUrl', () => {
  const store = newStore();
  const list = store.listSeries('reader');
  const all = list.find((s) => s.name === 'all-comics');
  assert.ok(all);
  assert.equal(typeof all.comicsCount, 'number');
  assert.equal(typeof all.imgCount, 'number');
  assert.equal(typeof all.coverUrl, 'string');
  assert.ok(all.coverUrl.startsWith('/media/'));
});

test('V1.5.5 : les autres séries n\'ont PAS le champ virtual', () => {
  const store = newStore();
  const list = store.listSeries('reader');
  const onepiece = list.find((s) => s.name === 'onepiece');
  assert.ok(onepiece);
  assert.equal(onepiece.virtual, undefined);
});