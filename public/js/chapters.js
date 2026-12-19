'use strict';

/**
 * chapters.js — page « Série de chapitres » (V1.5.6).
 *
 * URL : /chapters/:serie/:folder/:name
 *   - :name = groupe logique `<nom>` (partie <nom> des fichiers chapitres)
 *
 * Affiche les comics de la chaîne de chapitres triés par ordre de chapitre :
 *   - nom affiché (displayName = <nom>)
 *   - première image (cover = première page du comics chapitre)
 *   - position dans la série de chapitres (1..N) + numéro de chapitre
 */
document.addEventListener('DOMContentLoaded', async () => {
  const parts = window.location.pathname.split('/').filter(Boolean);
  const serie = decodeURIComponent(parts[1] || '');
  const folder = decodeURIComponent(parts[2] || '');
  const group = decodeURIComponent(parts[3] || '');

  const listEl = document.getElementById('chapters-list');
  const emptyEl = document.getElementById('chapters-empty');
  const titleEl = document.getElementById('chapters-title');
  const backEl = document.getElementById('back-to-serie');

  if (backEl) {
    backEl.setAttribute('href', '/serie/' + encodeURIComponent(serie));
    backEl.textContent = '← ' + serie;
  }

  if (!serie || !folder || !group) {
    emptyEl.textContent = 'Série de chapitres introuvable.';
    emptyEl.hidden = false;
    return;
  }

  if (window.__meReady) {
    try {
      await window.__meReady;
    } catch {
      return;
    }
  }

  let data;
  try {
    data = await api.getJSON(
      '/api/series/' +
        encodeURIComponent(serie) +
        '/' +
        encodeURIComponent(folder) +
        '/' +
        encodeURIComponent(group) +
        '/chapters'
    );
  } catch (e) {
    if (e && e.status === 404) {
      emptyEl.textContent = 'Cette série de chapitres est introuvable.';
    } else {
      emptyEl.textContent = 'Erreur : ' + e.message;
    }
    emptyEl.hidden = false;
    return;
  }

  const displayName = data.name || group;
  if (titleEl) {
    titleEl.textContent = 'Série de chapitres · ' + displayName;
  }
  document.title = displayName + ' · Série de chapitres · Media Player V2';

  const chapters = Array.isArray(data.chapters) ? data.chapters : [];
  if (chapters.length === 0) {
    emptyEl.textContent = 'Aucun chapitre dans cette série.';
    emptyEl.hidden = false;
    return;
  }

  const total = chapters.length;
  const placeholder = api.placeholder();

  const items = chapters.map((c, index) => {
    const position = c.position || index + 1;
    const name = c.displayName || c.name;
    const link =
      '/reader/' +
      encodeURIComponent(serie) +
      '/' +
      encodeURIComponent(c.folder || folder) +
      '/' +
      encodeURIComponent(c.name);

    const li = document.createElement('li');
    li.className = 'card chapter-card';
    li.dataset.name = c.name;
    li.dataset.position = String(position);
    if (c.chapterRaw) li.dataset.chapter = c.chapterRaw;

    const a = document.createElement('a');
    a.href = link;
    if (c.hasPrevious === true) {
      a.dataset.hasPrevious = 'true';
      const firstHref =
        '/reader/' +
        encodeURIComponent(serie) +
        '/' +
        encodeURIComponent(c.folder || folder) +
        '/' +
        encodeURIComponent(c.firstChapter || c.name);
      a.dataset.firstHref = firstHref;
    }

    const img = document.createElement('img');
    img.className = 'thumb';
    img.alt = '';
    img.loading = 'lazy';
    if (c.cover) {
      img.src = api.mediaUrl(serie, c.folder || folder, c.cover);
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

    const h3 = document.createElement('h3');
    h3.innerHTML = api.escapeHtml(name) + api.lockBadge(c.adminOnly === true);

    const chapterP = document.createElement('p');
    chapterP.className = 'chapter-number';
    chapterP.textContent = c.chapterRaw
      ? 'Chapitre ' + c.chapterRaw
      : 'Chapitre original';

    const positionP = document.createElement('p');
    positionP.className = 'chapter-position';
    positionP.textContent = 'Position ' + position + ' / ' + total;

    const pagesP = document.createElement('p');
    pagesP.className = 'chapter-pages';
    pagesP.textContent =
      c.pageCount + (c.pageCount > 1 ? ' pages' : ' page');

    metaDiv.appendChild(h3);
    metaDiv.appendChild(chapterP);
    metaDiv.appendChild(positionP);
    metaDiv.appendChild(pagesP);

    a.appendChild(img);
    a.appendChild(metaDiv);
    li.appendChild(a);
    return li;
  });

  listEl.replaceChildren(...items);
});
