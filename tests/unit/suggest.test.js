'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  shuffle,
  pickSuggestions,
  suggestForComics,
  baseFolderOf,
} = require('../../src/suggest');

// ---------------------------------------------------------------------------
// shuffle
// ---------------------------------------------------------------------------

test('shuffle préserve les éléments', () => {
  const arr = [1, 2, 3, 4, 5];
  const copy = [...arr];
  shuffle(arr, () => 0.5);
  assert.deepEqual([...arr].sort(), [...copy].sort());
});

test('shuffle avec random injecté est déterministe', () => {
  const a = [1, 2, 3, 4, 5];
  const b = [1, 2, 3, 4, 5];
  const seq = [0.1, 0.5, 0.9, 0.3];
  let i = 0;
  const rnd = () => seq[i++ % seq.length];
  shuffle(a, rnd);
  i = 0;
  shuffle(b, rnd);
  assert.deepEqual(a, b);
});

// ---------------------------------------------------------------------------
// pickSuggestions
// ---------------------------------------------------------------------------

test('pickSuggestions retourne count max (défaut 6)', () => {
  const arr = Array.from({ length: 10 }, (_, i) => ({ name: `c${i}` }));
  const r = pickSuggestions(arr, () => false);
  assert.equal(r.length, 6);
});

test('pickSuggestions exclut le courant', () => {
  const arr = [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }];
  const r = pickSuggestions(arr, (x) => x.name === 'a', 6, () => 0.5);
  assert.equal(r.length, 3);
  assert.ok(!r.some((x) => x.name === 'a'));
});

test('pickSuggestions retourne < count si peu de candidats', () => {
  const arr = [{ name: 'a' }, { name: 'b' }];
  const r = pickSuggestions(arr, (x) => x.name === 'a');
  assert.equal(r.length, 1);
  assert.equal(r[0].name, 'b');
});

test('pickSuggestions retourne [] si seul le courant', () => {
  const arr = [{ name: 'a' }];
  assert.deepEqual(pickSuggestions(arr, (x) => x.name === 'a'), []);
});

test('pickSuggestions retourne [] si tableau vide', () => {
  assert.deepEqual(pickSuggestions([], () => false), []);
  assert.deepEqual(pickSuggestions(null, () => false), []);
});

// ---------------------------------------------------------------------------
// baseFolderOf (V1.2)
// ---------------------------------------------------------------------------

test('baseFolderOf', () => {
  assert.equal(baseFolderOf('comics'), 'comics');
  assert.equal(baseFolderOf('comics_admin'), 'comics');
  assert.equal(baseFolderOf('img'), 'img');
  assert.equal(baseFolderOf('img_admin'), 'img');
});

// ---------------------------------------------------------------------------
// Fixture partagée
// ---------------------------------------------------------------------------

function makeSeries() {
  const C = (name, folder, adminOnly, pages) => ({
    name,
    folder,
    adminOnly,
    hasVideo: false,
    pages: pages.map((n, i) => ({
      num: i + 1,
      file: `${name}-000${i + 1}.png`,
      ext: 'png',
      type: 'image',
      hasVideo: false,
    })),
  });

  return {
    onepiece: {
      adminOnly: false,
      comics: [
        C('comics_a', 'comics', false, [1, 2, 3]),
        C('comics_b', 'comics', false, [1]),
        C('comics_c', 'comics', false, [1]),
        C('admin_x', 'comics_admin', true, [1, 2]),
        C('admin_y', 'comics_admin', true, [1]),
      ],
      img: [
        C('cover_a', 'img', false, [1]),
        C('secret_x', 'img_admin', true, [1]),
      ],
    },
    naruto: {
      adminOnly: true,
      comics: [C('chap01', 'comics_admin', true, [1])],
      img: [],
    },
    // V1.5.5 — 2e série publique pour tests mode global
    manga_x: {
      adminOnly: false,
      comics: [
        C('m_a', 'comics', false, [1, 2]),
        C('m_b', 'comics', false, [1]),
      ],
      img: [C('m_img', 'img', false, [1])],
    },
  };
}

// ---------------------------------------------------------------------------
// suggestForComics — V1.2 (mode normal)
// ---------------------------------------------------------------------------

test('V1.2 : reader ne reçoit QUE des suggestions non-admin', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
  });
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.adminOnly === false));
});

test('V1.2 : admin reçoit TOUTES les suggestions (normal + admin)', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'admin',
  });
  assert.equal(r.length, 4);
  assert.ok(r.some((x) => x.adminOnly === true));
  assert.ok(r.some((x) => x.adminOnly === false));
});

test('V1.2 : count par défaut = 6', () => {
  const series = {
    s: {
      adminOnly: false,
      comics: Array.from({ length: 10 }, (_, i) => ({
        name: `c${i}`,
        folder: 'comics',
        adminOnly: false,
        hasVideo: false,
        pages: [{ num: 1, file: `c${i}-0001.png`, ext: 'png', type: 'image' }],
      })),
      img: [],
    },
  };
  const r = suggestForComics({
    series,
    serieName: 's',
    folder: 'comics',
    currentName: 'c0',
    role: 'reader',
  });
  assert.equal(r.length, 6);
});

test('V1.2 : exclusion du courant par identité (folder, name)', () => {
  const series = {
    s: {
      adminOnly: false,
      comics: [
        { name: 'a', folder: 'comics', adminOnly: false, pages: [{ num: 1, file: 'a-0001.png' }] },
        { name: 'a', folder: 'comics_admin', adminOnly: true, pages: [{ num: 1, file: 'a-0001.png' }] },
        { name: 'b', folder: 'comics', adminOnly: false, pages: [{ num: 1, file: 'b-0001.png' }] },
      ],
      img: [],
    },
  };

  const r = suggestForComics({
    series,
    serieName: 's',
    folder: 'comics',
    currentName: 'a',
    role: 'admin',
  });
  assert.equal(r.length, 2);
  const folders = r.map((x) => x.folder).sort();
  assert.deepEqual(folders, ['comics', 'comics_admin']);
});

test('V1.2 : ne traverse JAMAIS comics ↔ img', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'admin',
  });
  assert.ok(!r.some((x) => x.name.startsWith('cover_')));
  assert.ok(!r.some((x) => x.name.startsWith('secret_')));
});

test('V1.2 : ne traverse JAMAIS entre séries (mode normal)', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'naruto',
    folder: 'comics_admin',
    currentName: 'chap01',
    role: 'admin',
  });
  assert.deepEqual(r, []);
});

test('V1.2 : suggestForComics ne filtre PAS le pool par folder courant', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics_admin',
    currentName: 'admin_x',
    role: 'reader',
  });
  assert.equal(r.length, 3);
  assert.ok(r.every((x) => x.adminOnly === false));
  assert.ok(r.every((x) => x.folder === 'comics'));
  assert.ok(!r.some((x) => x.name === 'admin_x'));
});

test('V1.2 : chaque suggestion expose folder + adminOnly + hasVideo', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'admin',
  });
  for (const s of r) {
    assert.ok('folder' in s);
    assert.ok('adminOnly' in s);
    assert.ok('hasVideo' in s);
    assert.equal(typeof s.pageCount, 'number');
  }
});

test('suggestForComics inclut cover = premier fichier du comics', () => {
  const series = {
    s: {
      adminOnly: false,
      comics: [
        { name: 'a', folder: 'comics', adminOnly: false, pages: [{ num: 1, file: 'a-0001.png' }] },
        { name: 'b', folder: 'comics', adminOnly: false, pages: [{ num: 1, file: 'b-0001.png' }] },
        { name: 'c', folder: 'comics', adminOnly: false, pages: [{ num: 1, file: 'c-0001.mp4' }] },
      ],
      img: [],
    },
  };

  const r = suggestForComics({
    series,
    serieName: 's',
    folder: 'comics',
    currentName: 'a',
    role: 'reader',
    random: () => 0,
  });

  assert.equal(r.length, 2);
  const byName = Object.fromEntries(r.map((x) => [x.name, x]));
  if (byName.b) assert.equal(byName.b.cover, 'b-0001.png');
  if (byName.c) assert.equal(byName.c.cover, 'c-0001.mp4');
});

test('suggestForComics cover = null si pages vides', () => {
  const series = {
    s: {
      adminOnly: false,
      comics: [
        { name: 'a', folder: 'comics', adminOnly: false, pages: [{ num: 1, file: 'a-0001.png' }] },
        { name: 'empty', folder: 'comics', adminOnly: false, pages: [] },
      ],
      img: [],
    },
  };
  const r = suggestForComics({
    series,
    serieName: 's',
    folder: 'comics',
    currentName: 'a',
    role: 'reader',
    random: () => 0,
  });
  assert.equal(r.length, 1);
  assert.equal(r[0].name, 'empty');
  assert.equal(r[0].cover, null);
});

test('suggestForComics throw si série inconnue', () => {
  assert.throws(
    () =>
      suggestForComics({
        series: makeSeries(),
        serieName: 'inexistante',
        folder: 'comics',
        currentName: 'x',
        role: 'reader',
      }),
    /série inconnue/
  );
});

test('suggestForComics throw si folder invalide', () => {
  assert.throws(
    () =>
      suggestForComics({
        series: makeSeries(),
        serieName: 'onepiece',
        folder: 'video',
        currentName: 'x',
        role: 'reader',
      }),
    /folder invalide/
  );
});

test('suggestForComics accepte les 4 folders', () => {
  const series = makeSeries();
  for (const f of ['comics', 'comics_admin', 'img', 'img_admin']) {
    assert.doesNotThrow(() =>
      suggestForComics({
        series,
        serieName: 'onepiece',
        folder: f,
        currentName: 'inexistant',
        role: 'admin',
      })
    );
  }
});

// ---------------------------------------------------------------------------
// V1.5.5 — Mode global (from=all-comics)
// ---------------------------------------------------------------------------

test('V1.5.5 : global → pool cross-série (comics de manga_x inclus)', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
    global: true,
  });

  // 2 (comics_b, comics_c de onepiece) + 2 (m_a, m_b de manga_x) = 4
  assert.equal(r.length, 4);

  const seriesInResult = new Set(r.map((s) => s.serie));
  assert.ok(seriesInResult.has('onepiece'));
  assert.ok(seriesInResult.has('manga_x'));
});

test('V1.5.5 : global → exclut le comics courant (triplet serie+folder+name)', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
    global: true,
  });
  assert.ok(
    !r.some((s) => s.serie === 'onepiece' && s.folder === 'comics' && s.name === 'comics_a')
  );
});

test('V1.5.5 : global → chaque suggestion porte `serie`', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
    global: true,
  });
  for (const s of r) {
    assert.equal(typeof s.serie, 'string');
    assert.ok(s.serie.length > 0);
  }
});

test('V1.5.5 : global → reader n\'a PAS de suggestions admin-only', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
    global: true,
  });
  assert.ok(r.every((s) => s.adminOnly === false));
  assert.ok(r.every((s) => s.serie !== 'naruto')); // naruto est admin-only
});

test('V1.5.5 : global → admin reçoit aussi les suggestions admin-only', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'admin',
    global: true,
    count: 20, // pour tout avoir
  });
  assert.ok(r.some((s) => s.serie === 'naruto'));
  assert.ok(r.some((s) => s.adminOnly === true));
});

test('V1.5.5 : global → respecte la frontière comics ≠ img', () => {
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
    global: true,
    count: 20,
  });
  // Aucune suggestion ne doit venir de la base img
  assert.ok(!r.some((s) => s.folder === 'img' || s.folder === 'img_admin'));
});

test('V1.5.5 : global → count max 6 même avec beaucoup de candidats', () => {
  // Fixture avec 10 comics répartis sur 2 séries
  const series = {
    s1: {
      adminOnly: false,
      comics: Array.from({ length: 5 }, (_, i) => ({
        name: `a${i}`, folder: 'comics', adminOnly: false, pages: [{ num: 1, file: `a${i}-0001.png` }],
      })),
      img: [],
    },
    s2: {
      adminOnly: false,
      comics: Array.from({ length: 5 }, (_, i) => ({
        name: `b${i}`, folder: 'comics', adminOnly: false, pages: [{ num: 1, file: `b${i}-0001.png` }],
      })),
      img: [],
    },
  };
  const r = suggestForComics({
    series,
    serieName: 's1',
    folder: 'comics',
    currentName: 'a0',
    role: 'reader',
    global: true,
  });
  assert.equal(r.length, 6);
});

test('V1.5.5 : global → [] si aucun candidat disponible', () => {
  const series = {
    s: {
      adminOnly: false,
      comics: [{ name: 'only', folder: 'comics', adminOnly: false, pages: [{ num: 1, file: 'only-0001.png' }] }],
      img: [],
    },
  };
  const r = suggestForComics({
    series,
    serieName: 's',
    folder: 'comics',
    currentName: 'only',
    role: 'reader',
    global: true,
  });
  assert.deepEqual(r, []);
});

test('V1.5.5 : global → exclut les séries adminOnly pour un reader', () => {
  // naruto est adminOnly=true (aucun comics public) → exclu pour reader
  const r = suggestForComics({
    series: makeSeries(),
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
    global: true,
    count: 20,
  });
  assert.ok(!r.some((s) => s.serie === 'naruto'));
});

test('V1.5.5 : global: false est équivalent au comportement par défaut', () => {
  const series = makeSeries();
  const normal = suggestForComics({
    series,
    serieName: 'onepiece',
    folder: 'comics',
    currentName: 'comics_a',
    role: 'reader',
    global: false,
  });
  // Le mode normal ne doit PAS toucher à manga_x
  assert.ok(!normal.some((s) => s.serie === 'manga_x'));
  // Et `serie` n'est pas exposé en mode normal
  assert.ok(normal.every((s) => s.serie === undefined));
});