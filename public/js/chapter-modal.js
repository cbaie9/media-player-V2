'use strict';

/**
 * chapter-modal.js — V1.5.6
 *
 * Intercepte les clics sur les liens vers un comics qui possède un comics
 * précédent (`data-has-previous="true"`) et affiche un avertissement avant
 * redirection :
 *   - « Continuer quand même » → ouvre le comics cliqué
 *   - « Lire le premier chapitre » → ouvre le premier comics de la chaîne
 *     (`data-first-href`)
 *
 * Le script est partagé par les pages série, série de chapitres et lecteur.
 * Il crée son propre overlay (aucun markup HTML requis dans les pages).
 */
(function () {
  let overlay = null;
  let dialog = null;
  let titleEl = null;
  let descEl = null;
  let continueBtn = null;
  let firstBtn = null;
  let cancelBtn = null;
  let lastFocus = null;
  let pendingHref = null;
  let pendingFirstHref = null;

  function ensureModal() {
    if (overlay) return;

    overlay = document.createElement('div');
    overlay.id = 'chapter-warning';
    overlay.className = 'overlay chapter-warning-overlay';
    overlay.hidden = true;

    dialog = document.createElement('div');
    dialog.className = 'overlay-card chapter-warning-card';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'chapter-warning-title');
    dialog.setAttribute('aria-describedby', 'chapter-warning-desc');

    titleEl = document.createElement('h2');
    titleEl.id = 'chapter-warning-title';
    titleEl.textContent = "Ce comics n'est pas le premier chapitre";

    descEl = document.createElement('p');
    descEl.id = 'chapter-warning-desc';
    descEl.textContent =
      'Ce comics possède un chapitre précédent. Voulez-vous vraiment ' +
      'continuer, ou lire le premier chapitre de la série ?';

    const actions = document.createElement('div');
    actions.className = 'overlay-actions';

    continueBtn = document.createElement('button');
    continueBtn.id = 'chapter-warning-continue';
    continueBtn.type = 'button';
    continueBtn.className = 'btn-primary';
    continueBtn.textContent = 'Continuer quand même';

    firstBtn = document.createElement('button');
    firstBtn.id = 'chapter-warning-first';
    firstBtn.type = 'button';
    firstBtn.textContent = 'Lire le premier chapitre';

    cancelBtn = document.createElement('button');
    cancelBtn.id = 'chapter-warning-cancel';
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Annuler';

    actions.appendChild(firstBtn);
    actions.appendChild(continueBtn);
    actions.appendChild(cancelBtn);

    dialog.appendChild(titleEl);
    dialog.appendChild(descEl);
    dialog.appendChild(actions);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    continueBtn.addEventListener('click', function () {
      if (pendingHref) window.location.href = pendingHref;
    });

    firstBtn.addEventListener('click', function () {
      if (pendingFirstHref) window.location.href = pendingFirstHref;
    });

    cancelBtn.addEventListener('click', closeModal);

    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) closeModal();
    });
  }

  function openModal(href, firstHref) {
    ensureModal();
    lastFocus = document.activeElement;
    pendingHref = href;
    pendingFirstHref = firstHref || href;
    overlay.hidden = false;
    // Focus sur « Lire le premier chapitre » (action sûre par défaut)
    if (firstBtn) {
      try { firstBtn.focus(); } catch { /* ignore */ }
    }
  }

  function closeModal() {
    if (!overlay) return;
    overlay.hidden = true;
    pendingHref = null;
    pendingFirstHref = null;
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus(); } catch { /* ignore */ }
    }
    lastFocus = null;
  }

  function isModalOpen() {
    return !!overlay && !overlay.hidden;
  }

  document.addEventListener('click', function (ev) {
    if (ev.defaultPrevented) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;

    const target = ev.target;
    if (!target || typeof target.closest !== 'function') return;

    const link = target.closest('a[data-has-previous="true"]');
    if (!link) return;
    if (link.dataset.skipWarning === 'true') return;

    const href = link.getAttribute('href');
    if (!href) return;

    ev.preventDefault();
    const firstHref = link.dataset.firstHref || href;
    openModal(href, firstHref);
  });

  document.addEventListener('keydown', function (ev) {
    if (!isModalOpen()) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeModal();
      return;
    }
    if (ev.key === 'Tab') {
      // Piège de focus simple dans la modale
      const focusables = [firstBtn, continueBtn, cancelBtn].filter(Boolean);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    }
  });

  window.chapterModal = {
    open: openModal,
    close: closeModal,
    isOpen: isModalOpen,
  };
})();
