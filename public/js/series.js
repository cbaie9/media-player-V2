'use strict';

/**
 * series.js — page « Séries » (V1.2 → V1.5.5).
 *
 * V1.2 :
 *   - Attend window.__meReady (rôle connu) avant de rendre, pour pouvoir
 *     afficher le 🔒 sur les séries admin-only (admin uniquement).
 *   - Affiche le 🔒 sur la carte d'une série si adminOnly && isAdmin().
 *
 * V1.5.3 :
 *   - Utilise la cover de série exposée par l'API (`s.cover`) si
 *     présente, via `GET /media/:serie/cover`.
 *
 * V1.5.5 :
 *   - Gère la série virtuelle « All Comics » :
 *       * `s.virtual === true` → badge « Tous » (`.badge-virtual`)
 *       * `s.coverUrl` (URL média directe) → si présent, utilisé en
 *         priorité sur `s.cover`
 *       * Nom affiché « All Comics » (l'API renvoie `name: 'all-comics'`)
 *   - Fallback automatique sur `api.placeholder()` si l'image échoue.
 */
document.addEventListener('DOMContentLoaded', async () => {
  const list = document.getElementById('series-list');
  const empty = document.getElementById('series-empty');

  // V1.2 — Attendre la résolution du rôle (posée par header.js)
  if (window.__meReady) {
    try {
      await window.__meReady;
    } catch {
      // header.js gère déjà la redirection ; on s'arrête proprement.
      return;
    }
  }

  try {
    const data = await api.getJSON('/api/series');

    if (!data.series || data.series.length === 0) {
      empty.hidden = false;
      return;
    }

    const placeholder = api.placeholder();

    const items = data.series.map((s) => {
      const url = '/serie/' + encodeURIComponent(s.name);
      const name = api.escapeHtml(s.name);
      const lock = api.lockBadge(s.adminOnly === true);
      const meta = s.comicsCount + ' comics · ' + s.imgCount + ' images';

      // V1.5.5 — Série virtuelle All Comics
      const virtual = s.virtual === true;
      const badge = virtual ? '<span class="badge-virtual">Tous</span>' : '';
      const displayName = virtual ? 'All Comics' : name;

      const li = document.createElement('li');
      li.className = 'card';

      const a = document.createElement('a');
      a.href = url;

      const img = document.createElement('img');
      img.className = 'thumb';
      img.alt = '';
      img.loading = 'lazy';

      if (s.coverUrl) {
        // V1.5.5 — All Comics (URL média directe vers la 1re cover)
        img.src = s.coverUrl;
        img.addEventListener(
          'error',
          () => { img.src = placeholder; },
          { once: true }
        );
      } else if (s.cover) {
        // V1.5.3 — Série réelle : route /media/:serie/cover
        img.src = '/media/' + encodeURIComponent(s.name) + '/cover';
        img.addEventListener(
          'error',
          () => { img.src = placeholder; },
          { once: true }
        );
      } else {
        img.src = placeholder;
      }

      const metaDiv = document.createElement('div');
      metaDiv.className = 'meta';
      metaDiv.innerHTML =
        '<h2>' + displayName + badge + lock + '</h2>' +
        '<p>' + meta + '</p>';

      a.appendChild(img);
      a.appendChild(metaDiv);
      li.appendChild(a);
      return li;
    });

    list.replaceChildren(...items);
  } catch (e) {
    empty.textContent = 'Erreur : ' + e.message;
    empty.hidden = false;
  }
});