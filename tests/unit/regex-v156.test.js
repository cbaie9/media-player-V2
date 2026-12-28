'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseFilename,
  chapterComicName,
  chapterGroupFromName,
  PAGED_FILENAME_REGEX,
  CHAPTER_FILENAME_REGEX,
  CHAPTER_PAGE_FILENAME_REGEX,
  CHAPTER_NAME_SEP,
} = require('../../src/utils/parseFilename');

// ---------------------------------------------------------------------------
// V1.5.6 — Format PAGE_ID : <id9>_p<page>-<nom>.<ext>
// ---------------------------------------------------------------------------

test('V1.5.6 : PAGE_ID page 1 (id 9 chiffres ignoré)', () => {
  const r = parseFilename('123456789_p1-my_comics.png');
  assert.deepEqual(r, {
    name: 'my_comics',
    page: 1,
    pageRaw: '1',
    ext: 'png',
  });
});

test('V1.5.6 : PAGE_ID page 15', () => {
  const r = parseFilename('987654321_p15-series.png');
  assert.equal(r.name, 'series');
  assert.equal(r.page, 15);
  assert.equal(r.pageRaw, '15');
});

test('V1.5.6 : PAGE_ID page 498', () => {
  const r = parseFilename('000000001_p498-my-manga-2.webp');
  assert.equal(r.name, 'my-manga-2');
  assert.equal(r.page, 498);
  assert.equal(r.pageRaw, '498');
});

test('V1.5.6 : PAGE_ID normalise lowercase nom + extension', () => {
  const r = parseFilename('123456789_P12-Comic_A.PNG');
  assert.equal(r.name, 'comic_a');
  assert.equal(r.page, 12);
  assert.equal(r.ext, 'png');
});

test('V1.5.6 : PAGE_ID rejette id ≠ 9 chiffres', () => {
  assert.equal(parseFilename('12345678_p1-foo.png'), null);
  assert.equal(parseFilename('1234567890_p1-foo.png'), null);
});

test('V1.5.6 : PAGE_ID accepte page 0', () => {
  const r = parseFilename('123456789_p0-foo.png');
  assert.deepEqual(r, {
    name: 'foo',
    page: 0,
    pageRaw: '0',
    ext: 'png',
  });
});

test('V1.5.6 : PAGE_ID rejette zéro de tête sur la page', () => {
  assert.equal(parseFilename('123456789_p01-foo.png'), null);
  assert.equal(parseFilename('123456789_p001-foo.png'), null);
});

test('V1.5.6 : PAGE_ID rejette _p manquant / nom vide / ext invalide', () => {
  assert.equal(parseFilename('123456789_1-foo.png'), null);
  assert.equal(parseFilename('123456789_p1-.png'), null);
  assert.equal(parseFilename('123456789_p1-foo.tiff'), null);
});

test('V1.5.6 : PAGE_ID export regex', () => {
  assert.ok(PAGED_FILENAME_REGEX instanceof RegExp);
  assert.ok(PAGED_FILENAME_REGEX.test('123456789_p15-foo.png'));
});

// ---------------------------------------------------------------------------
// V1.5.6 — Format CHAPITRE : <id9>_<nom>-<chapitre3>-<page4-6>.<ext>
// ---------------------------------------------------------------------------

test('V1.5.6 : CHAPITRE valide (chapitre 009, page 0001)', () => {
  const r = parseFilename('123456789_onepiece-009-0001.png');
  assert.deepEqual(r, {
    name: 'onepiece' + CHAPTER_NAME_SEP + '009',
    displayName: 'onepiece',
    chapterGroup: 'onepiece',
    chapter: 9,
    chapterRaw: '009',
    page: 1,
    pageRaw: '0001',
    ext: 'png',
  });
});

test('V1.5.6 : CHAPITRE nom avec tirets + chapitre 234 + page 5 chiffres', () => {
  const r = parseFilename('987654321_my-long-name-234-12345.webp');
  assert.equal(r.name, chapterComicName('my-long-name', '234'));
  assert.equal(r.displayName, 'my-long-name');
  assert.equal(r.chapterGroup, 'my-long-name');
  assert.equal(r.chapter, 234);
  assert.equal(r.chapterRaw, '234');
  assert.equal(r.page, 12345);
  assert.equal(r.ext, 'webp');
});

test('V1.5.6 : CHAPITRE page 6 chiffres + lowercase', () => {
  const r = parseFilename('111111111_Serie_X-001-000123.PNG');
  assert.equal(r.displayName, 'serie_x');
  assert.equal(r.chapter, 1);
  assert.equal(r.chapterRaw, '001');
  assert.equal(r.page, 123);
  assert.equal(r.ext, 'png');
});

test('V1.5.6 : CHAPITRE rejette chapitre ≠ 3 chiffres', () => {
  assert.equal(parseFilename('123456789_foo-01-0001.png'), null);
  assert.equal(parseFilename('123456789_foo-0001-0001.png'), null);
});

test('V1.5.6 : CHAPITRE rejette id ≠ 9 chiffres / page invalide', () => {
  assert.equal(parseFilename('12345678_foo-001.png'), null);
  assert.equal(parseFilename('1234567890_foo-001.png'), null);
  assert.equal(parseFilename('123456789_foo-001-001.png'), null);
  assert.equal(parseFilename('123456789_foo-001-0000001.png'), null);
});

test('V1.5.6 : CHAPITRE rejette nom vide / ext invalide', () => {
  assert.equal(parseFilename('123456789_-001-0001.png'), null);
  assert.equal(parseFilename('123456789_foo-001-0001.tiff'), null);
});

test('V1.5.6 : CHAPITRE export regex', () => {
  assert.ok(CHAPTER_FILENAME_REGEX instanceof RegExp);
  assert.ok(CHAPTER_FILENAME_REGEX.test('123456789_foo-001-0001.png'));
});

// ---------------------------------------------------------------------------
// V1.5.6 — Format CHAPITRE_PAGE : <nom>-<page4-6>-<chapitre1-3>.<ext>
// ---------------------------------------------------------------------------

test('V1.5.6 : CHAPITRE_PAGE (sans id) page 000134 + chapitre 005', () => {
  const r = parseFilename('su-rm-salmon-000134-005.jxl');
  assert.deepEqual(r, {
    name: 'su-rm-salmon' + CHAPTER_NAME_SEP + '005',
    displayName: 'su-rm-salmon',
    chapterGroup: 'su-rm-salmon',
    chapter: 5,
    chapterRaw: '005',
    page: 134,
    pageRaw: '000134',
    ext: 'jxl',
  });
});

test('V1.5.6 : CHAPITRE_PAGE normalise le chapitre sur 3 chiffres', () => {
  const r1 = parseFilename('foo-0001-5.png');
  assert.equal(r1.chapter, 5);
  assert.equal(r1.chapterRaw, '005');
  assert.equal(r1.name, chapterComicName('foo', '005'));

  const r2 = parseFilename('foo-0001-07.png');
  assert.equal(r2.chapter, 7);
  assert.equal(r2.chapterRaw, '007');
});

test('V1.5.6 : CHAPITRE_PAGE normalise lowercase nom + extension', () => {
  const r = parseFilename('Su-Rm-Salmon-000134-005.JXL');
  assert.equal(r.displayName, 'su-rm-salmon');
  assert.equal(r.ext, 'jxl');
});

test('V1.5.6 : CHAPITRE_PAGE rejette page ou chapitre invalide', () => {
  assert.equal(parseFilename('foo-001-005.png'), null);
  assert.equal(parseFilename('foo-0000001-005.png'), null);
  assert.equal(parseFilename('foo-000134-.png'), null);
  assert.equal(parseFilename('foo-000134-005.tiff'), null);
});

test('V1.5.6 : CHAPITRE_PAGE export regex', () => {
  assert.ok(CHAPTER_PAGE_FILENAME_REGEX instanceof RegExp);
  assert.ok(CHAPTER_PAGE_FILENAME_REGEX.test('su-rm-salmon-000134-005.jxl'));
});

// ---------------------------------------------------------------------------
// Priorité / namespace <id9>_ réservé
// ---------------------------------------------------------------------------

test('V1.5.6 : préfixe <id9>_ non conforme → rejeté (pas de fallback standard)', () => {
  assert.equal(parseFilename('123456789_foo-0001.png'), null);
  assert.equal(parseFilename('123456789_p01-foo.png'), null);
  assert.equal(parseFilename('123456789_foo-01-0001.png'), null);
});

test('V1.5.6 : priorité CHAPITRE > PAGE_ID en cas de collision', () => {
  // <id>_p1-foo-001-0001.png : CHAPITRE (nom "p1-foo") prioritaire
  const r = parseFilename('123456789_p1-foo-001-0001.png');
  assert.equal(r.chapterRaw, '001');
  assert.equal(r.chapterGroup, 'p1-foo');
  assert.equal(r.page, 1);
});

test('V1.5.6 : ancien format STANDARD inchangé (pas de champs chapitre)', () => {
  const r = parseFilename('comics_a-0001.png');
  assert.deepEqual(r, {
    name: 'comics_a',
    page: 1,
    pageRaw: '0001',
    ext: 'png',
  });
});

test('V1.5.6 : helpers chapterComicName / chapterGroupFromName', () => {
  assert.equal(chapterComicName('foo', '007'), 'foo~ch007');
  assert.equal(chapterGroupFromName('foo~ch007'), 'foo');
  assert.equal(chapterGroupFromName('foo'), 'foo');
});
