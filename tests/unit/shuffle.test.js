'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { shuffleArray } = require('../../public/js/shuffle.js');

// ---------------------------------------------------------------------------
// Propriétés invariantes
// ---------------------------------------------------------------------------

test('shuffleArray préserve les éléments (permutation)', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const out = shuffleArray(input);
  assert.equal(out.length, input.length);
  assert.deepEqual([...out].sort((a, b) => a - b), [...input].sort((a, b) => a - b));
});

test('shuffleArray ne mute PAS le tableau d\'entrée', () => {
  const input = [1, 2, 3, 4, 5];
  const snapshot = [...input];
  shuffleArray(input);
  assert.deepEqual(input, snapshot);
});

test('shuffleArray retourne un NOUVEAU tableau (pas la même référence)', () => {
  const input = [1, 2, 3];
  const out = shuffleArray(input);
  assert.notEqual(out, input);
});

test('shuffleArray([]) → []', () => {
  assert.deepEqual(shuffleArray([]), []);
});

test('shuffleArray([x]) → [x]', () => {
  assert.deepEqual(shuffleArray([42]), [42]);
});

test('shuffleArray(non-array) → []', () => {
  assert.deepEqual(shuffleArray(null), []);
  assert.deepEqual(shuffleArray(undefined), []);
  assert.deepEqual(shuffleArray('abc'), []);
});

// ---------------------------------------------------------------------------
// Déterminisme avec random injecté
// ---------------------------------------------------------------------------

test('shuffleArray déterministe avec random constant', () => {
  const a = shuffleArray([1, 2, 3, 4, 5], () => 0.5);
  const b = shuffleArray([1, 2, 3, 4, 5], () => 0.5);
  assert.deepEqual(a, b);
});

test('shuffleArray avec random=0 → permutation connue', () => {
  // j = floor(0 * (i+1)) = 0 → échange a[i] avec a[0] à chaque itération
  // [1,2,3] → [2,3,1] attendu (voir trace : i=2 → swap idx2/0 → [3,2,1],
  //             i=1 → swap idx1/0 → [2,3,1])
  const out = shuffleArray([1, 2, 3], () => 0);
  assert.deepEqual(out, [2, 3, 1]);
});

// ---------------------------------------------------------------------------
// Distribution (test statistique léger — non-biais)
// ---------------------------------------------------------------------------

test('shuffleArray : distribution non-biaisée (test léger)', () => {
  const N = 2000;
  const counts = [0, 0, 0]; // pour 3 éléments
  const arr = [0, 1, 2];

  for (let i = 0; i < N; i++) {
    const out = shuffleArray(arr);
    counts[out[0]]++;
  }

  // Avec un shuffle correct, chaque élément apparaît en position 0
  // environ N/3 fois. Tolérance large (25%..42%) → détecter un biais grossier.
  for (const c of counts) {
    const ratio = c / N;
    assert.ok(
      ratio >= 0.25 && ratio <= 0.42,
      `ratio hors borne: ${ratio.toFixed(3)} (counts=${counts.join(',')})`
    );
  }
});

test('shuffleArray : toutes les permutations apparaissent (N=3, N=1000)', () => {
  const N = 1000;
  const seen = new Set();
  for (let i = 0; i < N; i++) {
    seen.add(shuffleArray([1, 2, 3]).join(','));
  }
  // Avec 1000 tirages, on doit observer les 6 permutations
  assert.equal(seen.size, 6);
});