'use strict';

/**
 * Algorithme de suggestion de fin de comics (cf. §5 du CDC V1,
 * étendu V1.2 puis V1.5.5).
 *
 *  Entrée : comics courant C (folder F, name N), série S, rôle R
 *  Sortie : liste de 6 comics (ou moins)
 *
 *  Mode normal (défaut) :
 *    MÊME série S, MÊME base (comics/img) que C.
 *    - reader : pool = folder normal uniquement
 *    - admin  : pool = folder normal + folder admin (les 2 croisent)
 *
 *  Mode global (V1.5.5, `global: true`) :
 *    TOUTES les séries, TOUS les comics de la MÊME base (comics/img)
 *    que C, filtrés par rôle. Utilisé quand la lecture a été initiée
 *    depuis la série virtuelle « All Comics ».
 *    Chaque suggestion porte `serie` (série d'origine) pour que le
 *    client puisse construire le lien lecteur correct.
 *
 *  Contraintes communes :
 *    - Jamais de traversée entre comics et img
 *    - Jamais de suggestion du comics courant
 *    - Folder admin-only exclu pour un reader
 */

/**
 * Mélange un tableau en place (Fisher-Yates).
 * @template T
 * @param {T[]} arr
 * @param {() => number} [random=Math.random]
 * @returns {T[]} le tableau (mélangé en place)
 */
function shuffle(arr, random = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Sélectionne jusqu'à `count` éléments aléatoires de `arr`, en excluant
 * une valeur donnée via un prédicat.
 *
 * @template T
 * @param {T[]} arr         - Liste complète des candidats
 * @param {(item: T) => boolean} exclude - Prédicat d'exclusion (le courant)
 * @param {number} [count=6]
 * @param {() => number} [random=Math.random]
 * @returns {T[]}
 */
function pickSuggestions(arr, exclude, count = 6, random = Math.random) {
  if (!Array.isArray(arr) || arr.length === 0) return [];

  // 1. Filtrer (retirer le courant)
  const pool = arr.filter((item) => !exclude(item));

  // 2. Rien à suggérer
  if (pool.length === 0) return [];

  // 3. Mélanger
  shuffle(pool, random);

  // 4. Prendre count (ou tout)
  return pool.slice(0, Math.min(count, pool.length));
}

/**
 * V1.2 — Détermine la base d'un folder : 'comics' ou 'img'.
 * @param {string} folder
 * @returns {'comics'|'img'}
 */
function baseFolderOf(folder) {
  return folder === 'comics' || folder === 'comics_admin' ? 'comics' : 'img';
}

/**
 * V1.5.5 — Projette un comics interne vers le format de suggestion exposé.
 * @param {object} c
 * @param {string|null} [serieName] - ajouté si fourni
 */
function toSuggestion(c, serieName) {
  const out = {
    name: c.name,
    displayName: c.displayName || c.name,
    folder: c.folder,
    adminOnly: c.adminOnly === true,
    pageCount: c.pages.length,
    cover: c.pages.length > 0 ? c.pages[0].file : null,
    hasVideo: c.hasVideo === true,
    // V1.5.6 — métadonnées chapitres (si présentes sur le comics scanné)
    isChapter: c.isChapter === true,
    chapter: c.isChapter === true ? c.chapter : null,
    chapterRaw: c.isChapter === true ? c.chapterRaw : null,
    chapterGroup: c.chapterGroup || c.displayName || c.name,
    hasPrevious: c.hasPrevious === true,
    hasNext: c.hasNext === true,
    firstChapter: c.firstChapter || c.name,
    hasChapterSeries: c.hasChapterSeries === true,
  };
  if (serieName) out.serie = serieName;
  return out;
}

/**
 * V1.5.5 — Mode global : pool = tous les comics de la base demandée,
 * toutes séries confondues, filtrés par rôle, hors comics courant.
 *
 * @param {object} params
 * @param {object} params.series
 * @param {'comics'|'img'} params.base
 * @param {string} params.currentSerie
 * @param {'comics'|'comics_admin'|'img'|'img_admin'} params.currentFolder
 * @param {string} params.currentName
 * @param {'reader'|'admin'} params.role
 * @param {number} params.count
 * @param {() => number} params.random
 */
function suggestGlobal({
  series,
  base,
  currentSerie,
  currentFolder,
  currentName,
  role,
  count,
  random,
}) {
  const pool = [];
  const serieNames = Object.keys(series).sort();

  for (const sName of serieNames) {
    const s = series[sName];
    if (!s) continue;
    // Une série admin-only est invisible pour un reader
    if (role !== 'admin' && s.adminOnly) continue;

    const list = s[base] || [];
    for (const c of list) {
      if (c.adminOnly && role !== 'admin') continue;
      // Exclure le comics courant par triplet (serie, folder, name)
      if (
        sName === currentSerie &&
        c.folder === currentFolder &&
        c.name === currentName
      ) {
        continue;
      }
      pool.push({ comic: c, serie: sName });
    }
  }

  if (pool.length === 0) return [];

  // Mélange + take
  shuffle(pool, random);
  const picks = pool.slice(0, Math.min(count, pool.length));
  return picks.map((p) => toSuggestion(p.comic, p.serie));
}

/**
 * Suggestion de haut niveau.
 *
 * V1.2 :
 *   - `count` par défaut = 6
 *   - cross-dossier admin pour un admin (normal + admin croisent)
 *   - exclusion du courant par identité (folder, name)
 *
 * V1.5.5 :
 *   - `global: true` → pool cross-série (voir suggestGlobal)
 *   - en mode global, chaque suggestion porte `serie`
 *
 * @param {object} params
 * @param {object} params.series     - { serieName: { adminOnly, comics: [], img: [] } }
 * @param {string} params.serieName  - Nom de la série du comics courant
 * @param {'comics'|'comics_admin'|'img'|'img_admin'} params.folder
 * @param {string} params.currentName
 * @param {'reader'|'admin'} [params.role='reader']
 * @param {number} [params.count=6]
 * @param {() => number} [params.random]
 * @param {boolean} [params.global=false] - V1.5.5 : pool cross-série
 * @returns {Array<object>}
 *
 * @throws {Error} si serieName inconnu ou folder invalide
 */
function suggestForComics({
  series,
  serieName,
  folder,
  currentName,
  role = 'reader',
  count = 6,
  random = Math.random,
  global: isGlobal = false,
}) {
  if (!series || typeof series !== 'object') {
    throw new Error('suggestForComics: series est requis');
  }

  const VALID_FOLDERS = new Set([
    'comics',
    'comics_admin',
    'img',
    'img_admin',
  ]);
  if (!VALID_FOLDERS.has(folder)) {
    throw new Error(`suggestForComics: folder invalide "${folder}"`);
  }

  const serie = series[serieName];
  if (!serie) {
    throw new Error(`suggestForComics: série inconnue "${serieName}"`);
  }

  const base = baseFolderOf(folder); // 'comics' ou 'img'

  // V1.5.5 — Mode global : pool cross-série
  if (isGlobal) {
    return suggestGlobal({
      series,
      base,
      currentSerie: serieName,
      currentFolder: folder,
      currentName,
      role,
      count,
      random,
    });
  }

  // Mode normal : pool de la série courante
  const list = serie[base] || [];

  // V1.2 : filtre par rôle
  const visible = list.filter((c) => {
    if (!c.adminOnly) return true;
    return role === 'admin';
  });

  // Exclusion du courant par identité (folder, name)
  const picks = pickSuggestions(
    visible,
    (c) => c.folder === folder && c.name === currentName,
    count,
    random
  );

  // Normalisation de la sortie (pas de `serie` en mode normal)
  return picks.map((c) => toSuggestion(c));
}

module.exports = {
  shuffle,
  pickSuggestions,
  suggestForComics,
  baseFolderOf,
  toSuggestion,   // V1.5.5
};