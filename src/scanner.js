'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  parseFilename,
  typeFromExt,
  chapterComicName,
} = require('./utils/parseFilename');
const { safeResolve } = require('./security');
const {
  EXT_PRIORITY,
  SUPPORTED_EXT_RE,
  IMAGE_EXTENSIONS,
} = require('./utils/extensions');

/**
 * V1.5.3 — EXT_PRIORITY et SUPPORTED_EXT_RE sont désormais dérivés
 * de `utils/extensions.js` (source de vérité unique).
 *
 * EXT_PRIORITY : ordre alpha strict images puis vidéos (A3) :
 *     avif < gif < jpeg < jpg < jxl < png < webp  (images)
 *     mp4 < webm                                   (vidéos)
 *
 * SUPPORTED_EXT_RE : pré-filtre rapide avant parseFilename.
 *     /\.(?:avif|gif|jpeg|jpg|jxl|png|webp|mp4|webm)$/i
 *
 * V1.5.3 — cover de série :
 *     à la racine de chaque série, un fichier `cover.<ext>` (ext dans
 *     IMAGE_EXTENSIONS) est détecté. Si plusieurs variantes existent,
 *     la priorité suit IMAGE_EXTENSIONS. Résultat exposé sous la forme
 *     `{ file, realFile, ext }` sur l'objet série (ou null).
 *
 * V1.5.5 — slug réservé :
 *     un dossier disque nommé `all-comics` à la racine est ignoré +
 *     warning `slug_reserve` (la série virtuelle All Comics est calculée
 *     dynamiquement, pas depuis le disque).
 */

const EXT_PRIORITY_INDEX = Object.fromEntries(
  EXT_PRIORITY.map((e, i) => [e, i])
);

// ─── Constantes folders (inchangées) ──────────────────────────────────
const FOLDER_COMICS = 'comics';
const FOLDER_COMICS_ADMIN = 'comics_admin';
const FOLDER_IMG = 'img';
const FOLDER_IMG_ADMIN = 'img_admin';

const ALL_FOLDERS = Object.freeze([
  FOLDER_COMICS,
  FOLDER_COMICS_ADMIN,
  FOLDER_IMG,
  FOLDER_IMG_ADMIN,
]);

// ─── V1.5.3 — cover ──────────────────────────────────────────────────
const COVER_BASENAME = 'cover';
const COVER_PREFIX = COVER_BASENAME + '.';
const IMAGE_EXT_SET = new Set(IMAGE_EXTENSIONS);

// ─── V1.5.5 — slugs réservés ─────────────────────────────────────────
const RESERVED_SERIE_SLUGS = Object.freeze(new Set(['all-comics']));

function isAdminFolder(folder) {
  return folder === FOLDER_COMICS_ADMIN || folder === FOLDER_IMG_ADMIN;
}

function baseFolder(folder) {
  return folder === FOLDER_COMICS || folder === FOLDER_COMICS_ADMIN
    ? FOLDER_COMICS
    : FOLDER_IMG;
}

const REASONS = Object.freeze({
  NOM_NON_CONFORME: 'nom_non_conforme',
  EXTENSION_NON_SUPPORTE: 'extension_non_supporte',
  NUMERO_INVALIDE: 'numero_invalide',
  FICHIER_ILLISIBLE: 'fichier_illisible',
  DOSSIER_IGNORE: 'dossier_ignore',
  // V1.5.5
  SLUG_RESERVE: 'slug_reserve',
});

function extPriority(ext) {
  return EXT_PRIORITY_INDEX[ext] ?? Infinity;
}

function pushWarning(warnings, relPath, reason, note) {
  warnings.push({ relPath, reason, note });
}

/**
 * Scanne un dossier `comics/`, `comics_admin/`, `img/` ou `img_admin/`
 * d'une série.
 */
function scanFolder(dirAbs, dirRel, folderName, warnings) {
  if (!fs.existsSync(dirAbs)) return [];

  const adminOnly = isAdminFolder(folderName);

  let entries;
  try {
    entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  } catch {
    pushWarning(warnings, dirRel, REASONS.FICHIER_ILLISIBLE);
    return [];
  }

  /** @type {Map<string, Map<number, { file, realFile, ext, type, num, hasVideo }>>} */
  const byName = new Map();

  /**
   * V1.5.6 — Regroupement des chapitres par (nom logique, numéro de chapitre).
   * @type {Map<string, { group: string, chapterRaw: string, chapter: number, pages: Map<number, object> }>}
   */
  const byChapter = new Map();

  /**
   * Ajoute une page dans un bucket en résolvant les doublons par priorité
   * d'extension (A3), exactement comme avant V1.5.6.
   */
  function addPage(bucket, parsed, entry, lowerName, type, warnings, relPath) {
    const existing = bucket.get(parsed.page);
    if (existing) {
      const prevPri = extPriority(existing.ext);
      const currPri = extPriority(parsed.ext);

      if (currPri < prevPri) {
        bucket.set(parsed.page, {
          file: lowerName,
          realFile: entry.name,
          ext: parsed.ext,
          type,
          num: parsed.page,
          hasVideo: type === 'video',
        });
        pushWarning(
          warnings,
          relPath,
          REASONS.NUMERO_INVALIDE,
          `doublon résolu en faveur de .${parsed.ext}`
        );
      } else {
        pushWarning(
          warnings,
          relPath,
          REASONS.NUMERO_INVALIDE,
          `doublon résolu en faveur de .${existing.ext}`
        );
      }
      return;
    }

    bucket.set(parsed.page, {
      file: lowerName,
      realFile: entry.name,
      ext: parsed.ext,
      type,
      num: parsed.page,
      hasVideo: type === 'video',
    });
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;

    const lowerName = entry.name.toLowerCase();
    const relPath = `${dirRel}/${lowerName}`;

    if (entry.isDirectory()) {
      pushWarning(warnings, relPath, REASONS.DOSSIER_IGNORE);
      continue;
    }

    if (!entry.isFile()) continue;

    if (entry.name.startsWith('.')) {
      pushWarning(warnings, relPath, REASONS.NOM_NON_CONFORME);
      continue;
    }

    if (!SUPPORTED_EXT_RE.test(lowerName)) {
      pushWarning(warnings, relPath, REASONS.EXTENSION_NON_SUPPORTE);
      continue;
    }

    const parsed = parseFilename(lowerName);
    if (!parsed) {
      if (/-\d+\./.test(lowerName)) {
        pushWarning(warnings, relPath, REASONS.NUMERO_INVALIDE);
      } else {
        pushWarning(warnings, relPath, REASONS.NOM_NON_CONFORME);
      }
      continue;
    }

    const type = typeFromExt(parsed.ext);
    if (!type) {
      pushWarning(warnings, relPath, REASONS.EXTENSION_NON_SUPPORTE);
      continue;
    }

    // V1.5.6 — Format chapitre : <id9>_<nom>-<chapitre3>-<page>.<ext>
    if (parsed.chapterRaw !== undefined) {
      const key = `${parsed.chapterGroup}\u0000${parsed.chapterRaw}`;
      let chapterBucket = byChapter.get(key);
      if (!chapterBucket) {
        chapterBucket = {
          group: parsed.chapterGroup,
          chapterRaw: parsed.chapterRaw,
          chapter: parsed.chapter,
          pages: new Map(),
        };
        byChapter.set(key, chapterBucket);
      }
      addPage(
        chapterBucket.pages,
        parsed,
        entry,
        lowerName,
        type,
        warnings,
        relPath
      );
      continue;
    }

    // Formats STANDARD et PAGE_ID : regroupés par <nom>
    let bucket = byName.get(parsed.name);
    if (!bucket) {
      bucket = new Map();
      byName.set(parsed.name, bucket);
    }

    addPage(bucket, parsed, entry, lowerName, type, warnings, relPath);
  }

  const comics = [];

  // Comics standards / PAGE_ID
  for (const [name, pagesMap] of byName) {
    const pages = [...pagesMap.values()].sort((a, b) => a.num - b.num);
    const hasVideo = pages.some((p) => p.hasVideo === true);
    comics.push({
      name,
      displayName: name,
      folder: folderName,
      adminOnly,
      hasVideo,
      pages,
      // V1.5.6 — métadonnées chapitres (base = premier élément du groupe)
      isChapter: false,
      chapterGroup: name,
      chapter: null,
      chapterRaw: null,
    });
  }

  // V1.5.6 — Comics chapitres (identifiant interne unique <nom>~ch<NNN>)
  for (const chapterBucket of byChapter.values()) {
    const pages = [...chapterBucket.pages.values()].sort(
      (a, b) => a.num - b.num
    );
    const hasVideo = pages.some((p) => p.hasVideo === true);
    comics.push({
      name: chapterComicName(chapterBucket.group, chapterBucket.chapterRaw),
      displayName: chapterBucket.group,
      folder: folderName,
      adminOnly,
      hasVideo,
      pages,
      isChapter: true,
      chapterGroup: chapterBucket.group,
      chapter: chapterBucket.chapter,
      chapterRaw: chapterBucket.chapterRaw,
    });
  }

  // V1.5.6 — annote les chaînes de chapitres (base puis chapitres croissants)
  const groups = new Map();
  for (const c of comics) {
    const group = c.chapterGroup || c.name;
    let list = groups.get(group);
    if (!list) {
      list = [];
      groups.set(group, list);
    }
    list.push(c);
  }

  for (const list of groups.values()) {
    list.sort((a, b) => {
      if (a.isChapter !== b.isChapter) return a.isChapter ? 1 : -1;
      if (a.isChapter && b.isChapter) {
        const diff = (a.chapter ?? 0) - (b.chapter ?? 0);
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name);
    });
    const hasChapterSeries =
      list.length >= 2 || list.some((x) => x.isChapter === true);
    list.forEach((c, i) => {
      c.chapterPosition = i + 1;
      c.chapterTotal = list.length;
      c.hasPrevious = i > 0;
      c.hasNext = i < list.length - 1;
      c.previous = i > 0 ? list[i - 1].name : null;
      c.next = i < list.length - 1 ? list[i + 1].name : null;
      c.firstChapter = list[0].name;
      c.hasChapterSeries = hasChapterSeries;
    });
  }

  comics.sort((a, b) => a.name.localeCompare(b.name));
  return comics;
}

/**
 * V1.5.3 — Détecte le fichier `cover.<ext>` à la racine d'une série.
 */
function detectCover(serieRootAbs, serieRelName, warnings) {
  let entries;
  try {
    entries = fs.readdirSync(serieRootAbs, { withFileTypes: true });
  } catch {
    pushWarning(warnings, serieRelName, REASONS.FICHIER_ILLISIBLE);
    return null;
  }

  /** @type {Map<string, { file: string, realFile: string, ext: string }>} */
  const candidates = new Map();

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (!entry.isFile()) continue;
    if (entry.name.startsWith('.')) continue;

    const lowerName = entry.name.toLowerCase();
    if (!lowerName.startsWith(COVER_PREFIX)) continue;

    const ext = lowerName.slice(COVER_PREFIX.length);
    if (!IMAGE_EXT_SET.has(ext)) continue;

    if (!candidates.has(ext)) {
      candidates.set(ext, {
        file: lowerName,
        realFile: entry.name,
        ext,
      });
    }
  }

  if (candidates.size === 0) return null;

  let best = null;
  let bestPri = Infinity;
  for (const c of candidates.values()) {
    const pri = IMAGE_EXTENSIONS.indexOf(c.ext);
    if (pri !== -1 && pri < bestPri) {
      bestPri = pri;
      best = c;
    }
  }

  if (candidates.size > 1 && best) {
    pushWarning(
      warnings,
      `${serieRelName}/${best.file}`,
      REASONS.NOM_NON_CONFORME,
      `cover: ${candidates.size} fichiers trouvés, priorité .${best.ext}`
    );
  }

  return best;
}

function scanSerieFolders(serieRoot, serieName, warnings) {
  const comicsNormal = scanFolder(
    path.join(serieRoot, FOLDER_COMICS),
    `${serieName}/${FOLDER_COMICS}`,
    FOLDER_COMICS,
    warnings
  );
  const comicsAdmin = scanFolder(
    path.join(serieRoot, FOLDER_COMICS_ADMIN),
    `${serieName}/${FOLDER_COMICS_ADMIN}`,
    FOLDER_COMICS_ADMIN,
    warnings
  );
  const imgNormal = scanFolder(
    path.join(serieRoot, FOLDER_IMG),
    `${serieName}/${FOLDER_IMG}`,
    FOLDER_IMG,
    warnings
  );
  const imgAdmin = scanFolder(
    path.join(serieRoot, FOLDER_IMG_ADMIN),
    `${serieName}/${FOLDER_IMG_ADMIN}`,
    FOLDER_IMG_ADMIN,
    warnings
  );

  const comics = [...comicsNormal, ...comicsAdmin].sort(compareComics);
  const img = [...imgNormal, ...imgAdmin].sort(compareComics);

  return { comics, img };
}

function compareComics(a, b) {
  const byName = a.name.localeCompare(b.name);
  if (byName !== 0) return byName;
  return (a.adminOnly ? 1 : 0) - (b.adminOnly ? 1 : 0);
}

function scanRoot({ rootDir }) {
  const warnings = [];
  const series = {};

  const absRoot = path.resolve(rootDir);

  let realRoot;
  try {
    realRoot = safeResolve(absRoot, '.');
    if (!realRoot) throw new Error('invalid root');
  } catch {
    return {
      series: {},
      warnings,
      stats: { seriesCount: 0, comicsCount: 0 },
      error: 'root_dir_unavailable',
    };
  }

  let dirEntries;
  try {
    dirEntries = fs.readdirSync(realRoot, { withFileTypes: true });
  } catch {
    return {
      series: {},
      warnings,
      stats: { seriesCount: 0, comicsCount: 0 },
      error: 'root_dir_unavailable',
    };
  }

  let comicsCount = 0;

  for (const entry of dirEntries) {
    if (entry.isSymbolicLink()) continue;
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.')) continue;

    // V1.5.5 — slug réservé (série virtuelle « all-comics »)
    if (RESERVED_SERIE_SLUGS.has(entry.name.toLowerCase())) {
      pushWarning(warnings, entry.name, REASONS.SLUG_RESERVE);
      continue;
    }

    const serieName = entry.name.toLowerCase();
    const serieRoot = path.join(realRoot, entry.name);

    const { comics, img } = scanSerieFolders(serieRoot, serieName, warnings);

    // V1.5.3 — détection du cover de série (à la racine)
    const cover = detectCover(serieRoot, serieName, warnings);

    const hasReaderComics = comics.some((c) => !c.adminOnly);
    const hasReaderImg = img.some((c) => !c.adminOnly);
    const adminOnly = !hasReaderComics && !hasReaderImg;

    series[serieName] = {
      realName: entry.name,
      adminOnly,
      cover,   // { file, realFile, ext } | null
      comics,
      img,
    };
    comicsCount += comics.length + img.length;
  }

  return {
    series,
    warnings,
    stats: {
      seriesCount: Object.keys(series).length,
      comicsCount,
    },
  };
}

function writeWarningsLog(filePath, warnings, now = () => new Date()) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const lines = warnings.map((w) => {
    const ts = now().toISOString();
    const note = w.note ? ` | note=${w.note}` : '';
    return `${ts} | ${w.relPath} | raison=${w.reason}${note}`;
  });

  const content = lines.length ? lines.join('\n') + '\n' : '';
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

module.exports = {
  scanRoot,
  scanFolder,
  scanSerieFolders,
  detectCover,        // V1.5.3 — exporté pour tests
  writeWarningsLog,
  REASONS,
  EXT_PRIORITY,       // ré-export pour compat (tests existants)
  RESERVED_SERIE_SLUGS, // V1.5.5
  FOLDER_COMICS,
  FOLDER_COMICS_ADMIN,
  FOLDER_IMG,
  FOLDER_IMG_ADMIN,
  ALL_FOLDERS,
  isAdminFolder,
  baseFolder,
};