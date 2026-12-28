'use strict';

const {
  EXT_ALTERNATION,
  VALID_EXTENSIONS,
  TYPE_BY_EXT,
} = require('./extensions');

/**
 * Regex A1 — parsing des noms de fichiers comics.
 * Format standard : %nom%-%page%.%ext%  (page sur 4, 5 ou 6 chiffres)
 *
 * V1.5.3 — l'alternation d'extensions est dérivée de `extensions.js`.
 * L'ordre des alternatives est alpha strict (images puis vidéos).
 *
 * V1.5.6 — formats acceptés (ordre de priorité strict) :
 *   1. CHAPITRE      : <id9>_<nom>-<chapitre3>-<page4-6>.<ext>
 *   2. PAGE_ID       : <id9>_p<page>-<nom>.<ext>   (page entière sans zéro de tête, 0 accepté)
 *   3. CHAPITRE_PAGE : <nom>-<page4-6>-<chapitre1-3>.<ext>
 *   4. STANDARD      : <nom>-<page4-6>.<ext>
 *
 * Le préfixe `<id9>_` est RÉSERVÉ aux deux nouveaux formats : si un nom
 * commence par 9 chiffres + `_` et ne matche ni CHAPITRE ni PAGE_ID,
 * il est rejeté (pas de fallback STANDARD ambigu).
 */
const FILENAME_REGEX = new RegExp(
  `^(?<name>.+)-(?<page>\\d{4,6})\\.(?<ext>${EXT_ALTERNATION})$`
);

const PAGED_FILENAME_REGEX = new RegExp(
  `^(?<id>\\d{9})_p(?<page>0|[1-9]\\d*)-(?<name>.+)\\.(?<ext>${EXT_ALTERNATION})$`
);

const CHAPTER_FILENAME_REGEX = new RegExp(
  `^(?<id>\\d{9})_(?<name>.+)-(?<chapter>\\d{3})-(?<page>\\d{4,6})\\.(?<ext>${EXT_ALTERNATION})$`
);

// Chapitre sans préfixe id9 : <nom>-<page4-6>-<chapitre1-3>.<ext>
// Le numéro de chapitre (1 à 3 chiffres) est normalisé sur 3 chiffres.
const CHAPTER_PAGE_FILENAME_REGEX = new RegExp(
  `^(?<name>.+)-(?<page>\\d{4,6})-(?<chapter>\\d{1,3})\\.(?<ext>${EXT_ALTERNATION})$`
);

const ID_PREFIX_RE = /^\d{9}_/;

// Séparateur interne entre le nom logique et le numéro de chapitre.
// `~` n'est pas encodé par encodeURIComponent et ne casse pas les URLs.
const CHAPTER_NAME_SEP = '~ch';

/**
 * Construit le nom interne (identifiant URL/API) d'un comics chapitre.
 * Le nom affiché à l'utilisateur reste `displayName` (= <nom>).
 *
 * @param {string} group       - Partie <nom> du fichier (lowercase)
 * @param {string} chapterRaw  - Numéro de chapitre sur 3 chiffres
 * @returns {string}
 */
function chapterComicName(group, chapterRaw) {
  return `${group}${CHAPTER_NAME_SEP}${chapterRaw}`;
}

/**
 * Extrait le groupe/nom logique d'un nom interne de chapitre.
 * Retourne le nom tel quel s'il ne contient pas le séparateur.
 *
 * @param {string} name
 * @returns {string}
 */
function chapterGroupFromName(name) {
  const idx = String(name).lastIndexOf(CHAPTER_NAME_SEP);
  if (idx <= 0) return String(name);
  return String(name).slice(0, idx);
}

/**
 * Tente de parser un nom de fichier.
 *
 * Retourne null si le nom est non conforme.
 *
 * Formes de retour :
 *   STANDARD / PAGE_ID :
 *     { name, page, pageRaw, ext }
 *   CHAPITRE :
 *     {
 *       name,          // identifiant interne unique : <nom>~ch<NNN>
 *       displayName,   // <nom> affiché à l'utilisateur
 *       chapterGroup,  // <nom>
 *       chapter,       // entier
 *       chapterRaw,    // 3 chiffres
 *       page, pageRaw, ext
 *     }
 *
 * @param {string} filename - Nom de fichier brut (avec extension)
 * @returns {object|null}
 */
function parseFilename(filename) {
  if (typeof filename !== 'string' || filename.length === 0) return null;

  // A4 : normalisation lowercase sur nom ET extension
  const lower = filename.toLowerCase();

  // Note §5 : fichiers cachés (préfixe '.') ignorés
  if (lower.startsWith('.')) return null;

  // 1. CHAPITRE — priorité maximale
  const chapterMatch = CHAPTER_FILENAME_REGEX.exec(lower);
  if (chapterMatch) {
    const { name, chapter, page, ext } = chapterMatch.groups;
    if (!name || name.length === 0) return null;
    return {
      name: chapterComicName(name, chapter),
      displayName: name,
      chapterGroup: name,
      chapter: parseInt(chapter, 10),
      chapterRaw: chapter,
      page: parseInt(page, 10),
      pageRaw: page,
      ext,
    };
  }

  // 2. PAGE_ID — <id9>_p<page>-<nom>.<ext>
  const pagedMatch = PAGED_FILENAME_REGEX.exec(lower);
  if (pagedMatch) {
    const { name, page, ext } = pagedMatch.groups;
    if (!name || name.length === 0) return null;
    return {
      name,
      page: parseInt(page, 10),
      pageRaw: page,
      ext,
    };
  }

  // Le namespace <id9>_ est réservé : pas de fallback STANDARD ambigu.
  if (ID_PREFIX_RE.test(lower)) return null;

  // 3. CHAPITRE_PAGE — <nom>-<page>-<chapitre>.<ext>
  const chapterPageMatch = CHAPTER_PAGE_FILENAME_REGEX.exec(lower);
  if (chapterPageMatch) {
    const { name, page, chapter, ext } = chapterPageMatch.groups;
    if (!name || name.length === 0) return null;
    const chapterRaw = chapter.padStart(3, '0');
    return {
      name: chapterComicName(name, chapterRaw),
      displayName: name,
      chapterGroup: name,
      chapter: parseInt(chapter, 10),
      chapterRaw,
      page: parseInt(page, 10),
      pageRaw: page,
      ext,
    };
  }

  // 4. STANDARD — <nom>-<page>.<ext>
  const match = FILENAME_REGEX.exec(lower);
  if (!match) return null;

  const { name, page, ext } = match.groups;

  // Sécurité : le nom ne doit pas être vide
  if (!name || name.length === 0) return null;

  return {
    name,
    page: parseInt(page, 10),
    pageRaw: page,
    ext,
  };
}

/**
 * Détermine le type de média à partir de l'extension.
 * Dérivé de `TYPE_BY_EXT` (extensions.js).
 *
 * @param {string} ext
 * @returns {'image' | 'video' | null}
 */
function typeFromExt(ext) {
  if (!ext || typeof ext !== 'string') return null;
  return TYPE_BY_EXT[ext.toLowerCase()] || null;
}

module.exports = {
  parseFilename,
  typeFromExt,
  chapterComicName,
  chapterGroupFromName,
  FILENAME_REGEX,
  PAGED_FILENAME_REGEX,
  CHAPTER_FILENAME_REGEX,
  CHAPTER_PAGE_FILENAME_REGEX,
  CHAPTER_NAME_SEP,
  VALID_EXTENSIONS, // ré-export pour compat
};
