'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { scanFolder, scanRoot, FOLDER_COMICS } = require('../../src/scanner');
const { Store } = require('../../src/store');
const { suggestForComics } = require('../../src/suggest');

const FIXTURES_ROOT = path.join(__dirname, '..', 'fixtures', 'v156_root');
const tempDirs = [];

function w(rel) {
  const abs = path.join(FIXTURES_ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, 'x');
}

let STORE;

before(() => {
  fs.rmSync(FIXTURES_ROOT, { recursive: true, force: true });
  fs.mkdirSync(FIXTURES_ROOT, { recursive: true });

  // Série s1 — fixtures V1.5.6
  w('s1/comics/foo-0001.png');
  w('s1/comics/foo-0002.png');
  w('s1/comics/111111111_foo-001-0001.png');
  w('s1/comics/111111111_foo-001-0002.png');
  w('s1/comics/222222222_foo-002-0001.png');
  // Format PAGE_ID : 2 pages sans zéro de tête
  w('s1/comics/333333333_p1-paged.png');
  w('s1/comics/333333333_p15-paged.png');
  // Standalone sans chapitre
  w('s1/comics/single-0001.png');
  // Chaîne sans comics de base (chapitres 005 puis 009)
  w('s1/comics/444444444_solo-005-0001.png');
  w('s1/comics/444444444_solo-009-0001.png');
  // Nouveau format chapitre sans id9 : <nom>-<page>-<chapitre>
  // + un chapitre du format existant sur le même groupe pour vérifier la fusion.
  w('s1/comics/su-rm-salmon-000134-005.jxl');
  w('s1/comics/su-rm-salmon-000135-005.jxl');
  w('s1/comics/555555555_su-rm-salmon-005-000136.jxl');
  w('s1/comics/su-rm-salmon-000001-006.jxl');
  // Dossier admin-only avec une série de chapitres
  w('s1/comics_admin/999999999_secret-001-0001.png');
  w('s1/comics_admin/999999999_secret-002-0001.png');
  // 2e série publique pour All Comics
  w('s2/comics/other-0001.png');

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-v156-cache-'));
  tempDirs.push(cacheDir);
  const warnDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-v156-warn-'));
  tempDirs.push(warnDir);

  STORE = new Store({
    rootDir: FIXTURES_ROOT,
    cacheFile: path.join(cacheDir, 'scan.json'),
    warningsFile: path.join(warnDir, 'scan-warnings.log'),
  });
  STORE.rescan();
});

after(() => {
  fs.rmSync(FIXTURES_ROOT, { recursive: true, force: true });
  for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Scanner — formats & chaînes
// ---------------------------------------------------------------------------

test('V1.5.6 scanner : PAGE_ID regroupe les pages et respecte le tri numérique', () => {
  const comics = STORE.series.s1.comics;
  const paged = comics.find((c) => c.name === 'paged');
  assert.ok(paged);
  assert.equal(paged.displayName, 'paged');
  assert.deepEqual(paged.pages.map((p) => p.num), [1, 15]);
  assert.equal(paged.isChapter, false);
  assert.equal(paged.hasChapterSeries, false);
});

test('V1.5.6 scanner : chapitres regroupés par nom + numéro de chapitre', () => {
  const comics = STORE.series.s1.comics;
  const ch1 = comics.find((c) => c.name === 'foo~ch001');
  assert.ok(ch1);
  assert.equal(ch1.displayName, 'foo');
  assert.equal(ch1.isChapter, true);
  assert.equal(ch1.chapter, 1);
  assert.equal(ch1.chapterRaw, '001');
  assert.equal(ch1.chapterGroup, 'foo');
  assert.deepEqual(ch1.pages.map((p) => p.num), [1, 2]);

  const ch2 = comics.find((c) => c.name === 'foo~ch002');
  assert.ok(ch2);
  assert.equal(ch2.chapter, 2);
  assert.equal(ch2.chapterRaw, '002');
});

test('V1.5.6 scanner : chaîne de chapitres base puis chapitres croissants', () => {
  const comics = STORE.series.s1.comics;
  const base = comics.find((c) => c.name === 'foo');
  const ch1 = comics.find((c) => c.name === 'foo~ch001');
  const ch2 = comics.find((c) => c.name === 'foo~ch002');

  assert.equal(base.chapterPosition, 1);
  assert.equal(base.chapterTotal, 3);
  assert.equal(base.hasPrevious, false);
  assert.equal(base.hasNext, true);
  assert.equal(base.next, 'foo~ch001');
  assert.equal(base.firstChapter, 'foo');
  assert.equal(base.hasChapterSeries, true);

  assert.equal(ch1.chapterPosition, 2);
  assert.equal(ch1.hasPrevious, true);
  assert.equal(ch1.previous, 'foo');
  assert.equal(ch1.hasNext, true);
  assert.equal(ch1.next, 'foo~ch002');
  assert.equal(ch1.firstChapter, 'foo');

  assert.equal(ch2.chapterPosition, 3);
  assert.equal(ch2.hasPrevious, true);
  assert.equal(ch2.previous, 'foo~ch001');
  assert.equal(ch2.hasNext, false);
  assert.equal(ch2.next, null);
});

test('V1.5.6 scanner : chaîne sans comics de base → premier chapitre = premier', () => {
  const comics = STORE.series.s1.comics;
  const c5 = comics.find((c) => c.name === 'solo~ch005');
  const c9 = comics.find((c) => c.name === 'solo~ch009');
  assert.ok(c5 && c9);
  assert.equal(c5.chapterPosition, 1);
  assert.equal(c5.hasPrevious, false);
  assert.equal(c9.chapterPosition, 2);
  assert.equal(c9.previous, 'solo~ch005');
  assert.equal(c9.firstChapter, 'solo~ch005');
});

test('V1.5.6 scanner : chapitre sans id <nom>-<page>-<chapitre> fusionne avec le format id9', () => {
  const comics = STORE.series.s1.comics;
  const ch5 = comics.find((c) => c.name === 'su-rm-salmon~ch005');
  assert.ok(ch5);
  assert.equal(ch5.displayName, 'su-rm-salmon');
  assert.equal(ch5.chapterGroup, 'su-rm-salmon');
  assert.equal(ch5.isChapter, true);
  assert.equal(ch5.chapter, 5);
  assert.equal(ch5.chapterRaw, '005');
  assert.deepEqual(ch5.pages.map((p) => p.num), [134, 135, 136]);

  const ch6 = comics.find((c) => c.name === 'su-rm-salmon~ch006');
  assert.ok(ch6);
  assert.equal(ch6.chapter, 6);
  assert.deepEqual(ch6.pages.map((p) => p.num), [1]);
  assert.equal(ch5.chapterPosition, 1);
  assert.equal(ch5.next, 'su-rm-salmon~ch006');
  assert.equal(ch6.previous, 'su-rm-salmon~ch005');
  assert.equal(ch5.hasChapterSeries, true);
});

test('V1.5.6 scanner : comic isolé → pas de série de chapitres', () => {
  const comics = STORE.series.s1.comics;
  const single = comics.find((c) => c.name === 'single');
  assert.ok(single);
  assert.equal(single.hasPrevious, false);
  assert.equal(single.hasNext, false);
  assert.equal(single.hasChapterSeries, false);
});

test('V1.5.6 scanner : scanFolder direct warnings=0 sur fixtures valides', () => {
  const dir = path.join(FIXTURES_ROOT, 's1', 'comics');
  const warnings = [];
  const comics = scanFolder(dir, 's1/comics', FOLDER_COMICS, warnings);
  assert.ok(comics.length > 0);
  assert.equal(warnings.length, 0);
});

// ---------------------------------------------------------------------------
// Store — getSerie / getComics / getChapterSeries
// ---------------------------------------------------------------------------

test('V1.5.6 store : getSerie expose displayName + métadonnées chapitres', () => {
  const s = STORE.getSerie('s1', 'reader');
  const base = s.comics.find((c) => c.name === 'foo');
  const ch1 = s.comics.find((c) => c.name === 'foo~ch001');
  assert.equal(base.displayName, 'foo');
  assert.equal(base.hasChapterSeries, true);
  assert.equal(base.next, 'foo~ch001');
  assert.equal(ch1.displayName, 'foo');
  assert.equal(ch1.chapterRaw, '001');
  assert.equal(ch1.chapterPosition, 2);
  assert.equal(ch1.chapterTotal, 3);
  assert.equal(ch1.hasPrevious, true);
  assert.equal(ch1.firstChapter, 'foo');
  // Dossier admin exclu pour reader
  assert.ok(!s.comics.some((c) => c.folder === 'comics_admin'));
});

test('V1.5.6 store : getComics(base) expose nextComic + chapterSeriesUrl', () => {
  const c = STORE.getComics('s1', 'comics', 'foo', 'reader');
  assert.ok(c);
  assert.equal(c.displayName, 'foo');
  assert.equal(c.hasPrevious, false);
  assert.equal(c.hasNext, true);
  assert.equal(c.next, 'foo~ch001');
  assert.equal(c.firstChapter, 'foo');
  assert.equal(c.hasChapterSeries, true);
  assert.equal(c.chapterSeriesUrl, '/chapters/s1/comics/foo');
  assert.equal(c.previousComic, null);
  assert.ok(c.nextComic);
  assert.equal(c.nextComic.name, 'foo~ch001');
  assert.equal(c.nextComic.displayName, 'foo');
  assert.equal(c.nextComic.chapterRaw, '001');
  assert.equal(c.nextComic.cover, '111111111_foo-001-0001.png');
  assert.equal(c.firstChapterComic.name, 'foo');
  assert.equal(c.pages.length, 2);
});

test('V1.5.6 store : getComics(chapitre) expose previousComic / nextComic', () => {
  const c = STORE.getComics('s1', 'comics', 'foo~ch001', 'reader');
  assert.ok(c);
  assert.equal(c.displayName, 'foo');
  assert.equal(c.isChapter, true);
  assert.equal(c.chapter, 1);
  assert.equal(c.chapterRaw, '001');
  assert.equal(c.hasPrevious, true);
  assert.equal(c.previous, 'foo');
  assert.equal(c.previousComic.name, 'foo');
  assert.equal(c.hasPrevious, true);
  assert.equal(c.next, 'foo~ch002');
  assert.equal(c.nextComic.name, 'foo~ch002');
  assert.deepEqual(c.pages.map((p) => p.num), [1, 2]);
});

test('V1.5.6 store : getComics(dernier chapitre) → nextComic null', () => {
  const c = STORE.getComics('s1', 'comics', 'foo~ch002', 'reader');
  assert.ok(c);
  assert.equal(c.hasNext, false);
  assert.equal(c.nextComic, null);
  assert.equal(c.hasPrevious, true);
  assert.equal(c.previousComic.name, 'foo~ch001');
});

test('V1.5.6 store : getChapterSeries(tri + positions + covers)', () => {
  const data = STORE.getChapterSeries('s1', 'comics', 'foo', 'reader');
  assert.ok(data);
  assert.equal(data.serie, 's1');
  assert.equal(data.folder, 'comics');
  assert.equal(data.name, 'foo');
  assert.equal(data.hasChapterSeries, true);
  assert.equal(data.chapters.length, 3);
  assert.deepEqual(
    data.chapters.map((c) => c.name),
    ['foo', 'foo~ch001', 'foo~ch002']
  );
  assert.deepEqual(data.chapters.map((c) => c.position), [1, 2, 3]);
  assert.deepEqual(data.chapters.map((c) => c.displayName), ['foo', 'foo', 'foo']);
  assert.equal(data.chapters[0].chapterRaw, null);
  assert.equal(data.chapters[1].chapterRaw, '001');
  assert.equal(data.chapters[1].cover, '111111111_foo-001-0001.png');
  assert.equal(data.chapters[2].cover, '222222222_foo-002-0001.png');
});

test('V1.5.6 store : getChapterSeries(null) si comics isolé / groupe inconnu', () => {
  assert.equal(STORE.getChapterSeries('s1', 'comics', 'single', 'reader'), null);
  assert.equal(STORE.getChapterSeries('s1', 'comics', 'inconnu', 'reader'), null);
  assert.equal(STORE.getChapterSeries('s2', 'comics', 'other', 'reader'), null);
});

test('V1.5.6 store : getChapterSeries admin-only filtré par rôle', () => {
  assert.equal(
    STORE.getChapterSeries('s1', 'comics_admin', 'secret', 'reader'),
    null
  );
  const admin = STORE.getChapterSeries('s1', 'comics_admin', 'secret', 'admin');
  assert.ok(admin);
  assert.equal(admin.chapters.length, 2);
  assert.equal(admin.chapters[0].adminOnly, true);
});

test('V1.5.6 store : All Comics agrégé expose les métadonnées chapitres', () => {
  const agg = STORE.getAggregated('reader');
  assert.ok(agg);
  const ch1 = agg.comics.find((c) => c.serie === 's1' && c.name === 'foo~ch001');
  assert.ok(ch1);
  assert.equal(ch1.displayName, 'foo');
  assert.equal(ch1.hasPrevious, true);
  assert.equal(ch1.firstChapter, 'foo');
});

test('V1.5.6 store : cache round-trip conserve les champs chapitres', () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-v156-cache2-'));
  const warnDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpv2-v156-warn2-'));
  tempDirs.push(cacheDir, warnDir);
  const cacheFile = path.join(cacheDir, 'scan.json');
  const warnFile = path.join(warnDir, 'warn.log');

  const s1 = new Store({ rootDir: FIXTURES_ROOT, cacheFile, warningsFile: warnFile });
  s1.rescan();
  const s2 = new Store({ rootDir: FIXTURES_ROOT, cacheFile, warningsFile: warnFile });
  assert.equal(s2.loadFromCache(), true);
  const ch1 = s2.getComics('s1', 'comics', 'foo~ch001', 'reader');
  assert.ok(ch1);
  assert.equal(ch1.chapterRaw, '001');
  const chapters = s2.getChapterSeries('s1', 'comics', 'foo', 'reader');
  assert.ok(chapters);
  assert.equal(chapters.chapters.length, 3);
});

// ---------------------------------------------------------------------------
// Suggestions — propagation métadonnées chapitres
// ---------------------------------------------------------------------------

test('V1.5.6 suggest : suggestions exposent displayName + infos chapitres', () => {
  const r = suggestForComics({
    series: STORE.series,
    serieName: 's1',
    folder: 'comics',
    currentName: 's1_unused_current',
    role: 'reader',
    count: 20,
  });
  const ch1 = r.find((s) => s.name === 'foo~ch001');
  assert.ok(ch1);
  assert.equal(ch1.displayName, 'foo');
  assert.equal(ch1.chapterRaw, '001');
  assert.equal(ch1.hasPrevious, true);
  assert.equal(ch1.firstChapter, 'foo');
  const base = r.find((s) => s.name === 'foo');
  assert.ok(base);
  assert.equal(base.hasNext, true);
  // Aucun comics admin pour un reader
  assert.ok(!r.some((s) => s.adminOnly === true));
});
