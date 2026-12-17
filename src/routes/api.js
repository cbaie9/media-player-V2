'use strict';

const express = require('express');
const { requireAuth, requireAdmin } = require('../auth');
const { suggestForComics } = require('../suggest');
const { buildCoverUrl, ALL_COMICS_SLUG } = require('../store');

/**
 * Routeur API.
 *
 * V1.2 :
 *   - Rôle passé aux helpers du store et au moteur de suggestions.
 *   - `folder` accepte 4 valeurs.
 *   - Un reader qui demande une ressource admin-only reçoit un 404.
 *   - Les suggestions passent de 3 à 6.
 *
 * V1.5.5 :
 *   - GET /api/series/:serie branche `all-comics` (série virtuelle).
 *   - GET /api/series/:serie/:folder/:name/suggestions accepte
 *     `?from=all-comics` → pool global cross-série.
 *   - Événements app.jsonl : `all_comics_served`, `suggestions_global_served`.
 *
 * @param {object} params
 * @param {import('../store').Store} params.store
 * @param {object} params.logger
 * @returns {import('express').Router}
 */
function buildApiRouter({ store, logger }) {
  const router = express.Router();

  router.use(requireAuth());

  const VALID_FOLDERS = new Set([
    'comics',
    'comics_admin',
    'img',
    'img_admin',
  ]);

  const SERIE_RE = /^[a-z0-9_-]+$/;

  /**
   * @param {import('express').Request} req
   * @returns {'reader'|'admin'}
   */
  function roleOf(req) {
    const user = (req.session && req.session.user) || null;
    if (user && user.role === 'admin') return 'admin';
    return 'reader';
  }

  // ---------------------------------------------------------------------
  // GET /api/me
  // ---------------------------------------------------------------------
  router.get('/me', (req, res) => {
    const user = (req.session && req.session.user) || null;
    if (!user) {
      return res.status(401).json({ error: 'unauthorized' });
    }

    const username = user.username;
    const role = user.role || username;

    if (logger) {
      logger.info('me_served', { username, role });
    }

    return res.json({ username, role });
  });

  // ---------------------------------------------------------------------
  // GET /api/series
  // ---------------------------------------------------------------------
  router.get('/series', (req, res) => {
    if (store.error === 'root_dir_unavailable') {
      return res.status(500).json({
        error: 'root_dir_unavailable',
        message: 'ROOT_DIR inaccessible',
      });
    }
    const role = roleOf(req);
    return res.json({ series: store.listSeries(role) });
  });

  // ---------------------------------------------------------------------
  // GET /api/series/:serie
  // V1.5.5 : branche `all-comics` traitée AVANT la validation regex
  //          (le slug `all-comics` matche la regex, mais on renvoie
  //          une structure agrégée, pas une série disque).
  // ---------------------------------------------------------------------
  router.get('/series/:serie', (req, res) => {
    const { serie } = req.params;

    // V1.5.5 — Série virtuelle All Comics
    if (serie === ALL_COMICS_SLUG) {
      const role = roleOf(req);
      const agg = store.getAggregated(role);
      if (!agg) {
        return res.status(404).json({ error: 'serie_not_found' });
      }
      if (logger) {
        logger.info('all_comics_served', {
          role,
          comicsCount: agg.count.comics,
          imgCount: agg.count.img,
        });
      }
      return res.json({
        name: ALL_COMICS_SLUG,
        virtual: true,
        adminOnly: false,
        coverUrl: agg.cover ? buildCoverUrl(agg.cover) : null,
        comics: agg.comics,
        img: agg.img,
      });
    }

    if (!SERIE_RE.test(serie)) {
      return res.status(404).json({ error: 'serie_not_found' });
    }
    const role = roleOf(req);
    const data = store.getSerie(serie, role);
    if (!data) return res.status(404).json({ error: 'serie_not_found' });
    return res.json(data);
  });

  // ---------------------------------------------------------------------
  // V1.5.6 — GET /api/series/:serie/:folder/:name/chapters
  // Page « série de chapitres » : liste ordonnée des chapitres du groupe
  // logique `<nom>` dans un dossier donné.
  // ---------------------------------------------------------------------
  router.get('/series/:serie/:folder/:name/chapters', (req, res) => {
    const { serie, folder, name } = req.params;
    if (!SERIE_RE.test(serie)) {
      return res.status(404).json({ error: 'serie_not_found' });
    }
    if (!VALID_FOLDERS.has(folder)) {
      return res.status(404).json({ error: 'chapters_not_found' });
    }

    const role = roleOf(req);
    const data = store.getChapterSeries(serie, folder, name, role);
    if (!data) {
      return res.status(404).json({ error: 'chapters_not_found' });
    }
    if (logger) {
      logger.info('chapter_series_served', {
        serie,
        folder,
        name,
        role,
        chaptersCount: data.chapters.length,
      });
    }
    return res.json(data);
  });

  // ---------------------------------------------------------------------
  // GET /api/series/:serie/:folder/:name
  // ---------------------------------------------------------------------
  router.get('/series/:serie/:folder/:name', (req, res) => {
    const { serie, folder, name } = req.params;
    if (!SERIE_RE.test(serie)) {
      return res.status(404).json({ error: 'serie_not_found' });
    }
    if (!VALID_FOLDERS.has(folder)) {
      return res.status(404).json({ error: 'comics_not_found' });
    }

    const role = roleOf(req);
    const data = store.getComics(serie, folder, name, role);
    if (!data) return res.status(404).json({ error: 'comics_not_found' });
    return res.json(data);
  });

  // ---------------------------------------------------------------------
  // GET /api/series/:serie/:folder/:name/suggestions
  // V1.5.5 : accepte `?from=all-comics` → pool global cross-série.
  // ---------------------------------------------------------------------
  router.get('/series/:serie/:folder/:name/suggestions', (req, res) => {
    const { serie, folder, name } = req.params;
    if (!SERIE_RE.test(serie)) {
      return res.status(404).json({ error: 'serie_not_found' });
    }
    if (!VALID_FOLDERS.has(folder)) {
      return res.status(404).json({ error: 'comics_not_found' });
    }

    const role = roleOf(req);
    // Valide d'abord que le comics existe (mêmes règles d'accès)
    const comics = store.getComics(serie, folder, name, role);
    if (!comics) return res.status(404).json({ error: 'comics_not_found' });

    const fromParam = req.query.from;
    const isGlobal = fromParam === ALL_COMICS_SLUG;

    const suggestions = suggestForComics({
      series: store.series,
      serieName: serie,
      folder,
      currentName: name,
      role,
      count: 6,
      global: isGlobal,
    });

    if (isGlobal && logger) {
      logger.info('suggestions_global_served', {
        from: ALL_COMICS_SLUG,
        role,
        currentSerie: serie,
        currentFolder: folder,
        currentName: name,
        returned: suggestions.length,
      });
    }

    return res.json({ suggestions });
  });

  // ---------------------------------------------------------------------
  // POST /api/rescan (admin)
  // ---------------------------------------------------------------------
  router.post('/rescan', requireAdmin(), (req, res) => {
    const r = store.rescan();
    if (logger) {
      logger.info('rescan_requested', { by: req.session.user.username });
    }
    return res.json({
      ok: !r.error,
      seriesCount: r.seriesCount,
      comicsCount: r.comicsCount,
      warnings: r.warningsCount,
      error: r.error || null,
    });
  });

  return router;
}

module.exports = { buildApiRouter };