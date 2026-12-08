'use strict';

/**
 * shuffle.js — helper Fisher-Yates (V1.5.5).
 *
 * Deux modes d'exposition :
 *   - module.exports.shuffleArray  (Node, pour les tests)
 *   - window.shuffleLib            (navigateur)
 *   - window.shuffleArray          (raccourci navigateur)
 *
 * Contrat : ne MUTE PAS le tableau d'entrée — renvoie toujours une copie
 * mélangée. Tableau vide ou non-array → renvoie [].
 *
 * Utilisé par serie.js pour le tri aléatoire (mode 'random').
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api; // Node
  } else {
    root.shuffleLib = api;       // Navigateur : objet
    root.shuffleArray = api.shuffleArray; // Navigateur : raccourci
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * Fisher-Yates sur une copie du tableau.
   * @template T
   * @param {T[]} arr
   * @param {() => number} [random=Math.random] - injectable pour les tests
   * @returns {T[]} nouvelle liste mélangée
   */
  function shuffleArray(arr, random) {
    const r = typeof random === 'function' ? random : Math.random;
    const a = Array.isArray(arr) ? arr.slice() : [];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  return { shuffleArray };
});