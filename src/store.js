'use strict';

const path = require('node:path');
const {
  scanRoot,
  writeWarningsLog,
  isAdminFolder,
} = require('./scanner');
const {
  buildCachePayload,
  writeCache,
  readCache,
  peekCacheVersion,
  CACHE_VERSION,
} = require('./cache');

/**
 * Store : encapsule la structure de données du site.
 *
 * V1.2 : filtrer selon le rôle (reader vs admin).
 * V1.5.3 : exposer `cover` de série.
 * V1.5.5 : exposer `getAggregated(role)` (série virtuelle All Comics)
 *          + helper `buildCoverUrl` exporté (utilisé par api.js).
 */

/**
 * V1.5.5 — Construit l'URL média d'une cover.
 * @param {{ serie: string, folder: string, file: string }} c
 * @returns {string}
 */
function buildCoverUrl(c) {
  return (
    '/media/' +
    encodeURIComponent(c.serie) +
    '/' +
    encodeURIComponent(c.folder) +
    '/' +
    encodeURIComponent(c.file)
  );
}

/**
 * V1.5.5 — Constante partagée avec l'API pour identifier la série virtuelle.
 */
const ALL_COMICS_SLUG = 'all-comics';

class Store {
  /**
   * @param {object} opts
   * @param {string} opts.rootDir
   * @param {string} opts.cacheFile
   * @param {string} opts.warningsFile
   * @param {object} [opts.logger]
   */
  constructor({ rootDir, cacheFile, warningsFile, logger }) {
    this.rootDir = path.resolve(rootDir);
    this.cacheFile = cacheFile;
    this.warningsFile = warningsFile;
    this.logger = logger || null;

    /**
     * @type {object}
     * V1.5.3 : chaque série porte `cover` = { file, realFile, ext } | null
     */
    this.series = {};

    /** @type {string|null} */
    this.error = null;

    /** @type {string|null} */
    this.generatedAt = null;

    /** @type {number} */
    this.lastWarningsCount = 0;
  }

  loadFromCache() {
    const cache = readCache(this.cacheFile);

    if (!cache) {
      const found = peekCacheVersion(this.cacheFile);
      if (found !== null && found !== CACHE_VERSION && this.logger) {
        this.logger.info('cache_version_mismatch', {
          found,
          expected: CACHE_VERSION,
        });
      }
      return false;
    }

    if (cache.rootDir !== this.rootDir) {
      if (this.logger) {
        this.logger.info('cache_rootdir_mismatch', {
          cache: cache.rootDir,
          current: this.rootDir,
        });
      }
      return false;
    }

    this.series = cache.series || {};
    this.generatedAt = cache.generatedAt || null;
    this.error = null;
    return true;
  }

  rescan() {
    const startedAt = Date.now();

    if (this.logger) this.logger.info('scan_start', { rootDir: this.rootDir });

    const result = scanRoot({ rootDir: this.rootDir });
    const durationMs = Date.now() - startedAt;

    if (result.error) {
      this.series = {};
      this.error = result.error;
      if (this.logger) {
        this.logger.error('root_dir_error', { message: 'unavailable' });
      }
      return {
        seriesCount: 0,
        comicsCount: 0,
        warningsCount: 0,
        durationMs,
        error: result.error,
      };
    }

    this.series = result.series;
    this.error = null;
    this.generatedAt = new Date().toISOString();

    try {
      writeCache(
        this.cacheFile,
        buildCachePayload({
          rootDir: this.rootDir,
          series: this.series,
          now: new Date(),
        })
      );
    } catch (err) {
      if (this.logger) {
        this.logger.error('cache_write_failed', { message: err.message });
      }
    }

    try {
      writeWarningsLog(this.warningsFile, result.warnings);
      this.lastWarningsCount = result.warnings.length;
    } catch (err) {
      if (this.logger) {
        this.logger.error('warnings_write_failed', { message: err.message });
      }
    }

    if (this.logger) {
      this.logger.info('scan_end', {
        seriesCount: result.stats.seriesCount,
        comicsCount: result.stats.comicsCount,
        warnings: result.warnings.length,
        durationMs,
      });
    }

    return {
      seriesCount: result.stats.seriesCount,
      comicsCount: result.stats.comicsCount,
      warningsCount: result.warnings.length,
      durationMs,
    };
  }

  init() {
    if (this.loadFromCache()) {
      if (this.logger) {
        this.logger.info('cache_loaded', { path: this.cacheFile });
      }
      return { source: 'cache' };
    }
    const res = this.rescan();
    return { source: 'scan', ...res };
  }

  // -------------------------------------------------------------------------
  // V1.2 — Helpers role-aware
  // -------------------------------------------------------------------------

  static isVisible(comics, role) {
    if (!comics) return false;
    if (!comics.adminOnly) return true;
    return role === 'admin';
  }

  /**
   * V1.5.5 — Vérifie si une série donnée est considérée comme
   * « admin-only » pour le rôle courant (invisible au reader).
   */
  static isSerieVisible(serie, role) {
    if (!serie) return false;
    if (role === 'admin') return true;
    return !serie.adminOnly;
  }

  /**
   * V1.5.5 — Agrège tous les comics/img accessibles au rôle,
   * toutes séries confondues. Utilisé par la série virtuelle All Comics.
   *
   * Retourne `null` si la condition d'affichage n'est PAS remplie :
   *   - moins de 2 séries réelles accessibles au rôle, OU
   *   - aucun média accessible (comics + img = 0).
   *
   * Sinon retourne :
   *   {
   *     comics: [{ ...comics, serie }],
   *     img:    [{ ...img,    serie }],
   *     count:  { comics, img },
   *     cover:  { serie, folder, file } | null
   *   }
   *
   * @param {'reader'|'admin'} [role='reader']
   * @returns {object|null}
   */
  getAggregated(role = 'reader') {
    const serieNames = Object.keys(this.series).sort();

    // Condition B15 : au moins 2 séries réelles accessibles au rôle
    const accessibleSerieNames = serieNames.filter((n) =>
      Store.isSerieVisible(this.series[n], role)
    );
    if (accessibleSerieNames.length < 2) return null;

    const allComics = [];
    const allImg = [];

    for (const sName of accessibleSerieNames) {
      const s = this.series[sName];
      for (const c of (s.comics || [])) {
        if (!Store.isVisible(c, role)) continue;
        allComics.push({
          name: c.name,
          serie: sName,
          folder: c.folder,
          adminOnly: c.adminOnly === true,
          pageCount: c.pages.length,
          cover: c.pages.length > 0 ? c.pages[0].file : null,
          hasVideo: c.hasVideo === true,
        });
      }
      for (const c of (s.img || [])) {
        if (!Store.isVisible(c, role)) continue;
        allImg.push({
          name: c.name,
          serie: sName,
          folder: c.folder,
          adminOnly: c.adminOnly === true,
          pageCount: c.pages.length,
          cover: c.pages.length > 0 ? c.pages[0].file : null,
          hasVideo: c.hasVideo === true,
        });
      }
    }

    if (allComics.length + allImg.length === 0) return null;

    // Cover : 1er comics avec cover, sinon 1re img avec cover
    let coverCandidate = null;
    const firstComicsCover = allComics.find((c) => c.cover);
    if (firstComicsCover) {
      coverCandidate = {
        serie: firstComicsCover.serie,
        folder: firstComicsCover.folder,
        file: firstComicsCover.cover,
      };
    } else {
      const firstImgCover = allImg.find((c) => c.cover);
      if (firstImgCover) {
        coverCandidate = {
          serie: firstImgCover.serie,
          folder: firstImgCover.folder,
          file: firstImgCover.cover,
        };
      }
    }

    return {
      comics: allComics,
      img: allImg,
      count: { comics: allComics.length, img: allImg.length },
      cover: coverCandidate,
    };
  }

  /**
   * Liste des séries au format /api/series, filtrée par rôle.
   *
   * V1.5.5 : ajoute l'entrée virtuelle `all-comics` en PREMIÈRE position
   *          si `getAggregated(role)` est non-null.
   *
   * @param {'reader'|'admin'} [role='reader']
   * @returns {Array<object>}
   */
  listSeries(role = 'reader') {
    const items = Object.entries(this.series)
      .filter(([, s]) => {
        if (role === 'admin') return true;
        return !s.adminOnly;
      })
      .map(([name, s]) => {
        const visible = (list) =>
          (list || []).filter((c) => Store.isVisible(c, role));
        return {
          name,
          comicsCount: visible(s.comics).length,
          imgCount: visible(s.img).length,
          adminOnly: s.adminOnly === true,
          cover: s.cover ? s.cover.file : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    // V1.5.5 — Série virtuelle All Comics (première position)
    const agg = this.getAggregated(role);
    if (agg) {
      items.unshift({
        name: ALL_COMICS_SLUG,
        virtual: true,
        comicsCount: agg.count.comics,
        imgCount: agg.count.img,
        adminOnly: false,
        cover: null,
        coverUrl: agg.cover ? buildCoverUrl(agg.cover) : null,
      });
    }

    return items;
  }

  getSerie(serieName, role = 'reader') {
    const s = this.series[serieName];
    if (!s) return null;

    if (role !== 'admin' && s.adminOnly) return null;

    const mapList = (list) =>
      (list || [])
        .filter((c) => Store.isVisible(c, role))
        .map((c) => ({
          name: c.name,
          folder: c.folder,
          adminOnly: c.adminOnly === true,
          pageCount: c.pages.length,
          cover: c.pages.length > 0 ? c.pages[0].file : null,
          hasVideo: c.hasVideo === true,
        }));

    return {
      name: serieName,
      adminOnly: s.adminOnly === true,
      cover: s.cover ? s.cover.file : null,
      comics: mapList(s.comics),
      img: mapList(s.img),
    };
  }

  getComics(serieName, folder, name, role = 'reader') {
    if (isAdminFolder(folder) && role !== 'admin') return null;

    const s = this.series[serieName];
    if (!s) return null;

    const base = (folder === 'comics' || folder === 'comics_admin')
      ? 'comics'
      : 'img';

    const c = (s[base] || []).find(
      (x) => x.name === name && x.folder === folder
    );
    if (!c) return null;

    if (!Store.isVisible(c, role)) return null;

    return {
      serie: serieName,
      folder,
      name: c.name,
      adminOnly: c.adminOnly === true,
      hasVideo: c.hasVideo === true,
      pages: c.pages.map((p) => ({
        file: p.file,
        type: p.type,
        num: p.num,
      })),
    };
  }

  getComicsListForRole(serieName, base, role) {
    const s = this.series[serieName];
    if (!s) return [];
    return (s[base] || []).filter((c) => Store.isVisible(c, role));
  }
}

module.exports = { Store, buildCoverUrl, ALL_COMICS_SLUG };