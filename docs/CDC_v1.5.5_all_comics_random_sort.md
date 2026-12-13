================================================================================
CONCEPTION DÉTAILLÉE — V1.5.5
Tri aléatoire + Série virtuelle « All Comics »
================================================================================
Version  : 1.5.5
Statut   : Conception détaillée — implémentée et validée
Prérequis: CDC V2 (v2.0) + implémentations V1.5.4
Public   : Développeur / mainteneur
Tests    : 154 tests verts (unit + integration + e2e)
================================================================================


--------------------------------------------------------------------------------
§1 DÉCISIONS FIGÉES
--------------------------------------------------------------------------------

BLOC A — TRI ALÉATOIRE
  A1. Shuffle appliqué AU CHARGEMENT de la page (stable pendant la session
      de lecture). Nouveau shuffle à chaque F5.
  A2. Shuffle INDÉPENDANT par onglet (`comics` et `img` ont chacun leur
      permutation).
  A3. Pas de bouton « Re-mélanger » (hors scope v1.5.5).
  A4. Tri aléatoire applicable AUSSI à la page All Comics.

BLOC B — SÉRIE VIRTUELLE ALL COMICS
  B1.  Slug URL = `all-comics`.
  B2.  Slug RÉSERVÉ : un dossier disque nommé `all-comics` (ou
       `All-Comics`, insensible à la casse) est ignoré au scan + warning
       `slug_reserve` dans `logs/scan-warnings.log`.
  B3.  Onglets Comics / Images présents, mêmes règles de masquage quand
       vides (V1.2).
  B4.  Pour un admin : inclusion de `comics_admin` + `img_admin` avec
       badge 🔒 (V1.2).
  B5.  Condition d'affichage : `séries_réelles_accessibles(role) >= 2`
       ET `total_comics_accessibles(role) + total_img_accessibles(role) > 0`.
       Sinon All Comics n'apparaît pas dans `/api/series` et
       `/serie/all-comics` renvoie 404.
  B6.  Depuis All Comics, les suggestions de fin de comics sont CROSS-SÉRIE
       (pool global filtré par rôle). Depuis une série réelle, comportement
       inchangé (même série, même base comics/img).
  B7.  Cover All Comics = première cover disponible en ordre alphabétique
       (série puis comics). Sinon placeholder SVG.
  B8.  Reader ouvert depuis All Comics (`?from=all-comics`) → bouton
       retour vers `/serie/all-comics`. Reader ouvert depuis une série
       réelle → comportement actuel inchangé.
  B9.  All Comics n'est JAMAIS suggérée par une série réelle (elle n'est
       pas dans le store disque). Inversement, depuis All Comics, les
       suggestions sont cross-série (voir B6).
  B10. Recherche + filtres + tri fonctionnent sur All Comics comme sur
       une série normale.
  B11. Carte All Comics porte un badge `Tous` (classe `.badge-virtual`)
       pour la distinguer d'une série réelle. Idem sur le H1 de la page.
  B12. Titre affiché : `All Comics`. Slug URL : `all-comics`.
  B13. All Comics toujours en PREMIÈRE position dans la liste des séries
       (après tri alphabétique des autres).
  B14. All Comics n'apparaît PAS si aucune série n'a de média accessible
       (évite une page vide redondante). Précisé en B5.

BLOC C — TESTS
  C1. Étendre les specs existants + créer `all-comics.spec.js` et
      `random-sort.spec.js` dédiés.
  C2. Tests unitaires shuffle dans `tests/unit/shuffle.test.js`.

BLOC D — DÉCISIONS IMPLICITES
  D1. Helper shuffle = Fisher-Yates, exposé via `public/js/shuffle.js`
      (window.shuffleArray).
  D2. Shuffle stocké en mémoire côté client (shuffleCache[tab]), pas
      côté serveur. Aucun impact sur le cache scan.
  D3. Flag `from=all-comics` propagé sur : liens des cartes (page All
      Comics), bouton retour reader, appels suggestions, liens de
      l'overlay de fin.
  D4. Aucune modification de `cache/scan.json` (version 4 inchangée).
      La série virtuelle est calculée à la volée.
  D5. `filterLib.comparator('random')` retourne une fonction constante
      (retourne 0) — utilisé comme no-op pour préserver l'ordre d'entrée
      (tri stable V8). Le mélange effectif est fait par shuffle.js.


--------------------------------------------------------------------------------
§2 CONTRAT D'API
--------------------------------------------------------------------------------

Base URL : http://<host>:<PORT>
Toutes les routes /api/* exigent une session valide (inchangé).


--------------------------------------------------------------------------------
2.1 GET /api/series — ajout de l'entrée virtuelle
--------------------------------------------------------------------------------

La réponse peut contenir une entrée supplémentaire en PREMIÈRE position :

  {
    "series": [
      {
        "name": "all-comics",
        "virtual": true,
        "comicsCount": 20,
        "imgCount": 8,
        "adminOnly": false,
        "cover": null,
        "coverUrl": "/media/onepiece/comics/comics_a-0001.png"
      },
      { "name": "naruto", "comicsCount": 8, "imgCount": 3, "adminOnly": false, "cover": "cover-0001.png" },
      { "name": "onepiece", "comicsCount": 12, "imgCount": 5, "adminOnly": false, "cover": "cover-0001.png" }
    ]
  }

  - Champ `virtual: true` présent UNIQUEMENT sur All Comics.
  - Champ `coverUrl` (URL média complète) présent UNIQUEMENT sur All Comics.
  - Les autres séries n'ont AUCUN de ces deux champs (rétro-compatible).

  Règle : All Comics n'apparaît que si B5 est satisfait.


--------------------------------------------------------------------------------
2.2 GET /api/series/all-comics — nouvelle sémantique
--------------------------------------------------------------------------------

Retourne la structure agrégée, avec un champ `serie` par comics pour
désambiguïser les noms identiques entre séries :

  {
    "name": "all-comics",
    "virtual": true,
    "adminOnly": false,
    "coverUrl": "/media/onepiece/comics/comics_a-0001.png",
    "comics": [
      {
        "name": "comics_a",
        "serie": "naruto",
        "folder": "comics",
        "adminOnly": false,
        "pageCount": 4,
        "cover": "comics_a-0001.png",
        "hasVideo": false
      },
      {
        "name": "comics_a",
        "serie": "onepiece",
        "folder": "comics",
        "adminOnly": false,
        "pageCount": 12,
        "cover": "comics_a-0001.png",
        "hasVideo": false
      }
    ],
    "img": [ ... ]
  }

  - Chaque item porte un champ `serie` (absent sur les séries réelles →
    rétro-compatible).
  - Pour un admin : items `comics_admin` et `img_admin` inclus avec
    `adminOnly: true`.
  - Si All Comics inaccessible (B5 non satisfait) → 404 serie_not_found.


--------------------------------------------------------------------------------
2.3 GET /api/series/:serie/:folder/:name/suggestions?from=all-comics
--------------------------------------------------------------------------------

Le paramètre `from` est OPTIONNEL. Sa présence change le comportement :

  +-----------------------+-------------------------------------------------+
  | from                  | Pool de suggestions                             |
  +-----------------------+-------------------------------------------------+
  | absent ou ≠ all-comics| Comportement actuel (même série, même base,     |
  |                       | croisement _admin pour admin)                   |
  +-----------------------+-------------------------------------------------+
  | = all-comics          | Pool GLOBAL : tous les comics de la base        |
  |                       | (comics/img) accessibles au rôle, toutes        |
  |                       | séries confondues, hors comics courant. Inclut  |
  |                       | _admin pour un admin (badge 🔒 côté client).    |
  +-----------------------+-------------------------------------------------+

  Réponse inchangée : `{ suggestions: [...] }` — chaque suggestion porte
  `folder` et `adminOnly` (V1.2). En mode global, chaque suggestion porte
  EN PLUS `serie` (série d'origine du comics suggéré).

  En mode normal, `serie` n'est PAS exposé (rétro-compat stricte).


--------------------------------------------------------------------------------
2.4 Routes inchangées
--------------------------------------------------------------------------------

  - /media/*             inchangé
  - /api/rescan          inchangé
  - /api/me              inchangé


--------------------------------------------------------------------------------
§3 SCHÉMA DU CACHE
--------------------------------------------------------------------------------

AUCUNE modification de `cache/scan.json`. La version reste 4.

  - All Comics n'est PAS persisté.
  - Le warning `slug_reserve` est écrit dans `logs/scan-warnings.log`
    mais RIEN n'est écrit dans le cache pour `all-comics`.
  - Le cache v4 existant est compatible tel quel : aucune migration
    nécessaire.


--------------------------------------------------------------------------------
§4 LOGS — NOUVEAUX ÉVÉNEMENTS
--------------------------------------------------------------------------------

4.1 logs/scan-warnings.log (texte, écrasé à chaque scan)
--------------------------------------------------------------------------------

Nouveau code raison :
  - `slug_reserve` — un dossier disque s'appelle `all-comics` (ignoré).

Exemple :
  2026-12-08T12:00:00.000Z | all-comics | raison=slug_reserve


4.2 logs/app.jsonl (JSON Lines, append)
--------------------------------------------------------------------------------

Nouveaux événements émis :

  +----------------------------+--------------------------------------------+
  | Event                      | Champs                                     |
  +----------------------------+--------------------------------------------+
  | all_comics_served          | { role, comicsCount, imgCount }            |
  | suggestions_global_served  | { from, role, currentSerie, currentFolder, |
  |                            |   currentName, returned }                  |
  +----------------------------+--------------------------------------------+

  Déclencheurs :
  - `all_comics_served` : chaque GET /api/series/all-comics réussi.
  - `suggestions_global_served` : chaque appel
    /api/series/:serie/:folder/:name/suggestions?from=all-comics réussi.


--------------------------------------------------------------------------------
§5 COMPORTEMENT — TRI ALÉATOIRE
--------------------------------------------------------------------------------

5.1 Modèle de données client
--------------------------------------------------------------------------------

  // serie.js (module-local)
  const shuffleCache = { comics: null, img: null };
  // null = pas encore shufflé pour cet onglet dans cette session de page


5.2 Cycle de vie
--------------------------------------------------------------------------------

  +----------------------------------+---------------------------------------+
  | Événement                        | Effet sur shuffleCache                |
  +----------------------------------+---------------------------------------+
  | Chargement initial de la page    | { comics: null, img: null } (F5 reset)|
  | sort passe à 'random'            | Shuffle de l'onglet actif si null,    |
  |                                  | sinon réutilise                        |
  | Changement d'onglet              | Shuffle indépendant de l'onglet cible |
  | Changement de filtre pages/query | AUCUN (permutation conservée)         |
  | Changement sort ≠ random         | Ne touche pas le cache                |
  | Reset                            | sort = 'alpha', cache inchangé        |
  +----------------------------------+---------------------------------------+


5.3 Rendu
--------------------------------------------------------------------------------

  function getRenderSource(tab) {
    const raw = rawListFor(tab);
    if (sort !== 'random') return raw;
    const cached = shuffleCache[tab];
    if (!cached || cached.length !== raw.length) {
      shuffleCache[tab] = window.shuffleArray(raw);
      return shuffleCache[tab];
    }
    return cached;
  }

  Puis filterLib.apply(source, { query, min, max, sort: 'random', ... }) :
    - filterLib FILTRE (query + bornes pages) sans réordonner
    - comparator('random') retourne 0 partout → ordre préservé


5.4 Cas noResults
--------------------------------------------------------------------------------

  Si le filtre retire tout, fallback actuel : on repart de source filtrée
  sur pageCount > 0. En mode random, on utilise shuffleCache[tab] (déjà
  mélangé) et on réapplique le .filter(pageCount > 0) sans .sort().

  Note : `.sort(comparator('random'))` est équivalent à un no-op mais
  conserve l'API existante du module filterLib.apply().


5.5 UI
--------------------------------------------------------------------------------

  Ajout dans public/serie.html :
    <option value="random">Aléatoire</option>
  Position : après `pages_desc`.


--------------------------------------------------------------------------------
§6 COMPORTEMENT — SÉRIE « ALL COMICS »
--------------------------------------------------------------------------------

6.1 Détection d'accès
--------------------------------------------------------------------------------

  - /serie/all-comics : la page serie.html reçoit serie = 'all-comics'.
    Côté serveur, getAggregated('all-comics', role) vérifie B5. Si OK →
    agrège, sinon → 404.
  - /reader/:serie/:folder/:name?from=all-comics : le reader lit `from`
    et l'utilise pour :
      1. Le bouton retour (pointe vers /serie/all-comics)
      2. L'appel /suggestions?from=all-comics
      3. Les liens des suggestions dans l'overlay (chaque suggestion
         porte le flag ?from=all-comics)


6.2 Agrégation côté Store
--------------------------------------------------------------------------------

  Store.prototype.getAggregated(role) retourne :

    {
      comics: [ { ...comics, serie: serieName } ],
      img:    [ { ...img,    serie: serieName } ],
      count:  { comics: N, img: M },
      cover:  { serie, folder, file } | null
    }

  - Tri alphabétique de sortie : par `serie` puis par `name` (stable,
    déterministe).
  - Cover : premier item de comics puis img (ordre alpha) qui a une cover
    valide.
  - Retourne null si B5 non satisfait.


6.3 Pool de suggestions global
--------------------------------------------------------------------------------

  suggestForComics({..., global: true }). Implémentation :
    1. Construire pool = []
    2. Pour chaque série accessible au rôle : ajouter les comics de la
       base demandée
    3. Exclure le comics courant (triplet serie+folder+name)
    4. Shuffle Fisher-Yates
    5. Prendre les 6 premiers

  Sinon (mode normal) : comportement actuel inchangé.


6.4 Route /api/series/all-comics — branche virtuelle
--------------------------------------------------------------------------------

  if (serie === 'all-comics') {
    const agg = store.getAggregated(role);
    if (!agg) return res.status(404).json({ error: 'serie_not_found' });
    if (logger) logger.info('all_comics_served', {
      role, comicsCount: agg.count.comics, imgCount: agg.count.img,
    });
    return res.json({
      name: 'all-comics',
      virtual: true,
      adminOnly: false,
      coverUrl: agg.cover ? buildCoverUrl(agg.cover) : null,
      comics: agg.comics,
      img: agg.img,
    });
  }
  // … comportement normal pour les autres séries


6.5 Liens côté client
--------------------------------------------------------------------------------

  Dans serie.js, la construction des liens utilise c.serie || serie :

    const linkSerie = c.serie || serie;
    const linkSuffix = isAllComics ? '?from=all-comics' : '';
    const link = '/reader/' + encodeURIComponent(linkSerie) +
                 '/' + encodeURIComponent(c.folder) +
                 '/' + encodeURIComponent(c.name) + linkSuffix;


6.6 Page All Comics
--------------------------------------------------------------------------------

  - serie.js détecte serie === 'all-comics' (constante).
  - Badge visuel « Tous » à côté du titre H1 (.badge-virtual).
  - Onglets / filtres / recherche : comportement identique.
  - Mode random : shuffle des comics agrégés (par onglet).
  - Hint de série d'origine (.serie-hint) sous chaque comics.


6.7 Carte All Comics dans la liste des séries
--------------------------------------------------------------------------------

  series.js détecte s.virtual === true :
  - Badge « Tous » (.badge-virtual) à côté du nom.
  - Nom affiché : « All Comics » (l'API renvoie `name: 'all-comics'`).
  - Cover : s.coverUrl (URL directe) ou fallback placeholder.
  - Lien : /serie/all-comics.


--------------------------------------------------------------------------------
§7 DIAGRAMMES DE SÉQUENCE
--------------------------------------------------------------------------------

7.1 Chargement de la page All Comics
--------------------------------------------------------------------------------

  Client (serie.js)               Serveur
     │                              │
     │ GET /api/series/all-comics   │
     │─────────────────────────────>│
     │                              │ store.getAggregated(role)
     │                              │  ├── vérifie B5
     │                              │  ├── agrège comics + img
     │                              │  └── calcule cover
     │ 200 { virtual: true, ... }   │
     │<─────────────────────────────│
     │                              │
     │ render() avec c.serie        │


7.2 Reader ouvert depuis All Comics
--------------------------------------------------------------------------------

  Client (serie.js)   Reader (reader.js)      API suggestions
     │                      │                       │
     │ clic carte           │                       │
     │ /reader/onepiece/    │                       │
     │ comics/comics_a      │                       │
     │ ?from=all-comics     │                       │
     │─────────────────────>│                       │
     │                      │                       │
     │                      │ [fin de comics]       │
     │                      │ GET /api/series/      │
     │                      │   onepiece/comics/    │
     │                      │   comics_a/           │
     │                      │   suggestions         │
     │                      │   ?from=all-comics    │
     │                      │──────────────────────>│
     │                      │                       │ pool global
     │                      │                       │ filtré par rôle
     │                      │  { suggestions }      │
     │                      │<──────────────────────│


7.3 Tri aléatoire (onglet comics)
--------------------------------------------------------------------------------

  Utilisateur       serie.js               filter.js
     │                 │                      │
     │ change select   │                      │
     │ 'alpha'→'random'│                      │
     │────────────────>│                      │
     │                 │ shuffleCache['comics'] = null ?
     │                 │   oui → shuffle()    │
     │                 │   non → réutilise    │
     │                 │ apply(source,        │
     │                 │  { sort: 'random' }) │
     │                 │─────────────────────>│
     │                 │                      │ filtre (query+pages)
     │                 │                      │ pas de tri
     │                 │ filtré (ordre préservé)
     │                 │<─────────────────────│


--------------------------------------------------------------------------------
§8 WIREFRAMES
--------------------------------------------------------------------------------

8.1 Liste des séries — avec All Comics
--------------------------------------------------------------------------------

  +--------------------------------------------------+
  |  [Déconnexion]              MEDIA PLAYER V2      |
  +--------------------------------------------------+
  |                                                  |
  |  Séries disponibles                              |
  |                                                  |
  |  +--------------------------------------------+  |
  |  | [IMG] All Comics [Tous]                    |  |
  |  |       20 comics · 8 images                 |  |
  |  +--------------------------------------------+  |
  |  | [IMG] naruto       8 comics · 3 images     |  |
  |  +--------------------------------------------+  |
  |  | [IMG] onepiece    12 comics · 5 images     |  |
  |  +--------------------------------------------+  |
  |                                                  |
  +--------------------------------------------------+


8.2 Page All Comics
--------------------------------------------------------------------------------

  +--------------------------------------------------+
  |  [← Séries] [Déconnexion]   All Comics [Tous]    |
  +--------------------------------------------------+
  |                                                  |
  |  [ Comics ]  [ Images ]    [🔍 Rechercher…]      |
  |  ─────────                                       |
  |  Pages : [0] à [∞]  Tri : [Aléatoire ▼]  [Reset] |
  |                                                  |
  |  +----------+  +----------+  +----------+        |
  |  | [IMG]    |  | [IMG]    |  | [IMG]    |        |
  |  | comics_a |  | chap01   |  | comics_b |        |
  |  | 12 pages |  |  4 pages |  |  5 pages |        |
  |  | onepiece |  | naruto   |  | onepiece |        |
  |  +----------+  +----------+  +----------+        |
  |                                                  |
  +--------------------------------------------------+

  Note : onepiece / naruto affichés en petit sous le nom (hint de série).


8.3 Sélecteur de tri (mis à jour)
--------------------------------------------------------------------------------

  Tri : [ Alphabétique       ▼]
        [ Pages croissant      ]
        [ Pages décroissant    ]
        [ Aléatoire            ]  ← nouveau


--------------------------------------------------------------------------------
§9 ARBORESCENCE DES FICHIERS IMPACTÉS
--------------------------------------------------------------------------------

Fichiers CRÉÉS (5)
--------------------------------------------------------------------------------

  media-player-v2/
  ├── public/js/
  │   └── shuffle.js                                  [nouveau]
  ├── tests/unit/
  │   ├── shuffle.test.js                             [nouveau]
  │   └── all-comics.test.js                          [nouveau]
  └── tests/e2e/
      ├── all-comics.spec.js                          [nouveau]
      └── random-sort.spec.js                         [nouveau]


Fichiers MODIFIÉS (12)
--------------------------------------------------------------------------------

  media-player-v2/
  ├── package.json                                    version 1.5.4 → 1.5.5
  ├── README.md                                       changelog + docs
  ├── docs/CDC_v1.5.5_all_comics_random_sort.md       [ce fichier]
  ├── public/
  │   ├── serie.html                                  + option 'random'
  │   ├── css/style.css                               + .badge-virtual + .serie-hint
  │   └── js/
  │       ├── filter.js                               + 'random' dans SORTS, comparator no-op
  │       ├── series.js                               + détection virtual/coverUrl
  │       ├── serie.js                                + shuffle + all-comics + ?from propagation
  │       └── reader.js                               + lecture ?from + suggestions globales
  ├── src/
  │   ├── store.js                                    + getAggregated(role) + buildCoverUrl
  │   ├── suggest.js                                  + mode global
  │   ├── scanner.js                                  + warning slug_reserve + RESERVED_SERIE_SLUGS
  │   └── routes/
  │       └── api.js                                  + branche all-comics + ?from


Fichiers INCHANGÉS
--------------------------------------------------------------------------------

  src/media.js, src/auth.js, src/security.js, src/cache.js,
  src/config.js, public/series.html, public/index.html,
  public/reader.html


--------------------------------------------------------------------------------
§10 PLAN DE TESTS
--------------------------------------------------------------------------------

Commande unique : npm test
Fail fast global (inchangé).

Ordre : unit → integration → e2e


10.1 Tests unitaires (nouveaux)
--------------------------------------------------------------------------------

tests/unit/shuffle.test.js (nouveau)
  ✓ Fisher-Yates : permutation (éléments préservés, aucun doublon)
  ✓ Ne mute PAS le tableau d'entrée
  ✓ Retourne un NOUVEAU tableau (référence différente)
  ✓ shuffleArray([]) → []
  ✓ shuffleArray([x]) → [x]
  ✓ shuffleArray(non-array) → []
  ✓ Déterministe avec random constant
  ✓ random=0 → permutation connue ([1,2,3] → [2,3,1])
  ✓ Distribution non-biaisée (test statistique léger, N=2000)
  ✓ Toutes les permutations apparaissent (N=3, N=1000)

tests/unit/all-comics.test.js (nouveau)
  ✓ ALL_COMICS_SLUG exporté et vaut 'all-comics'
  ✓ buildCoverUrl encode correctement les segments
  ✓ getAggregated(reader) → OK avec 2 séries publiques
  ✓ getAggregated(reader) → null avec 1 seule série publique
  ✓ getAggregated(admin) → OK avec 2 séries visibles
  ✓ getAggregated → null si aucune série n'a de média
  ✓ getAggregated(reader) exclut les dossiers _admin
  ✓ getAggregated(admin) inclut les dossiers _admin
  ✓ Chaque item porte `serie`
  ✓ Chaque item porte les champs attendus (name, folder, adminOnly, ...)
  ✓ count reflète la longueur des listes
  ✓ Agrégation multi-séries (items de onepiece ET naruto)
  ✓ cover = premier comics avec cover
  ✓ cover = null si aucun comics/img n'a de cover
  ✓ listSeries(reader) inclut all-comics en première position
  ✓ listSeries(reader) sans all-comics si 1 seule série
  ✓ listSeries(admin) inclut all-comics
  ✓ L'entrée all-comics expose comicsCount + imgCount + coverUrl
  ✓ Les autres séries n'ont PAS le champ virtual


10.2 Tests unitaires (étendus)
--------------------------------------------------------------------------------

tests/unit/suggest.test.js (+ 11 tests)
  ✓ global → pool cross-série
  ✓ global → exclut le comics courant (triplet)
  ✓ global → chaque suggestion porte `serie`
  ✓ global → reader n'a PAS de suggestions admin-only
  ✓ global → admin reçoit aussi les suggestions admin-only
  ✓ global → respecte la frontière comics ≠ img
  ✓ global → count max 6 même avec beaucoup de candidats
  ✓ global → [] si aucun candidat disponible
  ✓ global → exclut les séries adminOnly pour un reader
  ✓ global: false équivalent au comportement par défaut
  ✓ (Fixtures existantes V1.2 inchangées)

tests/unit/filter.test.js (+ 7 tests)
  ✓ SORTS contient 'random'
  ✓ comparator('random') est un no-op (retourne 0)
  ✓ apply sort='random' préserve l'ordre d'entrée
  ✓ apply sort='random' filtre quand même (query + bornes)
  ✓ parseFromSearch reconnait 'random'
  ✓ buildSearch sérialise sort=random
  ✓ Round-trip sort=random

tests/unit/scanner.test.js (+ 5 tests)
  ✓ RESERVED_SERIE_SLUGS contient 'all-comics'
  ✓ REASONS.SLUG_RESERVE défini
  ✓ Dossier 'all-comics' sur disque → ignoré + warning
  ✓ Dossier 'All-Comics' (casse mixte) → warning aussi
  ✓ (Autres tests inchangés)

tests/unit/store.test.js (+ 8 tests)
  ✓ listSeries(admin) place all-comics en PREMIÈRE position
  ✓ listSeries(reader) sans all-comics si < 2 séries
  ✓ listSeries(reader) AVEC all-comics si 2 séries publiques
  ✓ Entrée all-comics expose comicsCount + imgCount + coverUrl
  ✓ getAggregated('reader') avec 1 série → null
  ✓ getAggregated('admin') avec 2 séries → OK
  ✓ getAggregated('admin') inclut les comics_admin
  ✓ getAggregated('reader') avec 2 séries publiques → OK
  ✓ getAggregated items portent `serie`
  ✓ getAggregated count cohérent


10.3 Tests d'intégration (étendus)
--------------------------------------------------------------------------------

tests/integration/api.test.js (+ ~15 tests)
  ✓ GET /api/series (reader) → séries publiques + all-comics
  ✓ GET /api/series (admin) → toutes + all-comics
  ✓ GET /api/series (reader) → all-comics en 1re position
  ✓ GET /api/series/all-comics (reader) → 200 virtual:true
  ✓ GET /api/series/all-comics (reader) → items multi-séries
  ✓ GET /api/series/all-comics (reader) → exclut admin-only
  ✓ GET /api/series/all-comics (admin) → inclut admin-only
  ✓ GET /api/series/all-comics (reader) → coverUrl présent
  ✓ GET /api/series/all-comics → 404 si < 2 séries
  ✓ suggestions ?from=all-comics (reader) → pool cross-série
  ✓ suggestions ?from=all-comics (reader) exclut admin-only
  ✓ suggestions ?from=all-comics (admin) inclut admin-only
  ✓ suggestions ?from=all-comics → chaque item porte `serie`
  ✓ suggestions SANS from → pas de `serie` (rétro-compat)
  ✓ suggestions ?from=all-comics sur comics inconnu → 404


10.4 Tests E2E (nouveaux)
--------------------------------------------------------------------------------

tests/e2e/all-comics.spec.js (nouveau, 14 tests)
  ✓ Carte All Comics visible avec badge Tous
  ✓ Carte All Comics en première position
  ✓ Carte All Comics affiche comicsCount et imgCount
  ✓ Clic carte → page All Comics
  ✓ H1 porte le badge Tous
  ✓ Liste contient des comics de plusieurs séries
  ✓ Onglets Comics / Images présents
  ✓ Clic onglet Images → imagesets agrégés (+ hint de série)
  ✓ Clic comics → reader avec ?from=all-comics
  ✓ Reader ouvert depuis all-comics → titre = "All Comics · name"
  ✓ Reader ouvert depuis all-comics → bouton retour /serie/all-comics
  ✓ Recherche fonctionne sur All Comics
  ✓ Tri alpha fonctionne sur All Comics
  ✓ Tri aléatoire fonctionne sur All Comics
  ✓ Admin : accès All Comics avec badges 🔒
  ✓ Reader : All Comics n'affiche PAS de comics admin

tests/e2e/random-sort.spec.js (nouveau, 10 tests)
  ✓ Option Aléatoire présente dans le sélecteur
  ✓ Option Aléatoire positionnée après les autres tris
  ✓ ?sort=random dans l'URL active le tri
  ✓ Sélectionner random réécrit l'URL
  ✓ Random préserve l'ensemble (pas de perte)
  ✓ Filtre pages conserve l'ordre random
  ✓ Recherche fonctionne en mode random
  ✓ Reset revient à alpha
  ✓ Changement d'onglet reset à alpha (C9)
  ✓ Random fonctionne sur All Comics


10.5 Tests E2E (étendus)
--------------------------------------------------------------------------------

tests/e2e/serie.spec.js (+ 7 tests)
  ✓ Option Aléatoire présente dans le select
  ✓ Sélectionner random ne casse pas la liste
  ✓ Random préserve l'ensemble des items
  ✓ Random conserve l'ordre après changement de filtre page
  ✓ Random persiste dans l'URL (?sort=random)
  ✓ ?sort=random dans l'URL → tri actif au chargement
  ✓ Random produit un ordre différent de alpha (probabiliste)
  ✓ Reset revient à alpha

tests/e2e/series.spec.js (+ 4 tests)
  ✓ Affiche All Comics + onepiece, naruto, manwa_fixtures, formats_v152
  ✓ All Comics en 1re position avec badge Tous
  ✓ Clic All Comics → page All Comics
  ✓ All Comics a une cover (coverUrl média directe)

tests/e2e/end-of-comics.spec.js (+ 5 tests)
  ✓ Depuis all-comics → suggestions cross-série (hints différents)
  ✓ Depuis all-comics → bouton retour /serie/all-comics
  ✓ Échap depuis ?from=all-comics → retour all-comics
  ✓ Suggestions depuis all-comics → overlay 6 slots
  ✓ Bouton retour overlay pointe vers /serie/all-comics


10.6 Non-régression
--------------------------------------------------------------------------------

  ✓ Tous les tests existants continuent de passer (aucune régression)
  ✓ npm test passe intégralement (154 tests verts)


--------------------------------------------------------------------------------
§11 MATRICE DE TRAÇABILITÉ
--------------------------------------------------------------------------------

  +------+------------------------------------------+---------------------------+
  | Exig | Description                              | Implémentation / Test     |
  +------+------------------------------------------+---------------------------+
  | RA1  | Tri aléatoire dans le select             | serie.html + filter.js    |
  | RA2  | Shuffle stable par session + onglet      | serie.js + shuffle.js     |
  | RA3  | Random sur All Comics                    | serie.js                  |
  | AC1  | Série virtuelle all-comics               | store.js + api.js         |
  | AC2  | Condition ≥ 2 séries + ≥ 1 média         | store.js                  |
  | AC3  | Agrégation comics/img (rôle-aware)       | store.js                  |
  | AC4  | Badge Tous (carte + H1)                  | series.js + serie.js + css|
  | AC5  | Retour reader → All Comics               | reader.js                 |
  | AC6  | Suggestions pool global depuis All Comics| suggest.js + api.js + rd  |
  | AC7  | All Comics jamais suggérée               | suggest.js                |
  | AC8  | Slug all-comics réservé                  | scanner.js                |
  | AC9  | Admin : agrégation inclut _admin         | store.js                  |
  | AC10 | Filtres/recherche/tri sur All Comics     | serie.js (partagé)        |
  | RA4  | Comparator('random') no-op               | filter.js                 |
  | AC11 | Champ `serie` sur les items agrégés      | store.js                  |
  | AC12 | ?from=all-comics sur suggestions         | api.js + reader.js        |
  +------+------------------------------------------+---------------------------+


--------------------------------------------------------------------------------
§12 CHECKLIST DE RECETTE
--------------------------------------------------------------------------------

TRI ALÉATOIRE
  [ ] Option « Aléatoire » visible dans le select
  [ ] Sélection → ordre change
  [ ] F5 → nouvel ordre
  [ ] Filtre pages → ordre conservé
  [ ] Onglet comics → img : ordre différent
  [ ] Retour comics : même ordre qu'avant
  [ ] Reset → ordre alpha
  [ ] Random sur All Comics → shuffle sur agrégé
  [ ] ?sort=random dans l'URL → actif au chargement

ALL COMICS
  [ ] Avec ≥ 2 séries + médias : carte « All Comics [Tous] » en 1re position
  [ ] Avec 1 seule série : carte absente
  [ ] Clic carte → page All Comics, H1 = « All Comics », badge « Tous »
  [ ] Tous les comics accessibles présents (cross-série)
  [ ] Chaque carte montre sa série d'origine en hint
  [ ] Admin : badges 🔒 sur comics admin
  [ ] Reader : comics _admin invisibles
  [ ] Clic comics → URL reader contient ?from=all-comics
  [ ] Bouton retour reader → /serie/all-comics
  [ ] Fin de comics → suggestions cross-série (≥ 2 séries représentées)
  [ ] Cliquer une suggestion → reste en mode All Comics (URL ?from=all-comics)
  [ ] /serie/all-comics avec 1 seule série → message d'erreur
  [ ] Dossier disque all-comics/ → warning slug_reserve dans logs

NON-RÉGRESSION
  [ ] Navigation classique de bout en bout inchangée
  [ ] Suggestions de fin de comics depuis série réelle inchangées
  [ ] Filtres / recherche / tri alpha + pages inchangés
  [ ] npm test passe intégralement


--------------------------------------------------------------------------------
§13 RISQUES ET POINTS D'ATTENTION
--------------------------------------------------------------------------------

  +----+-------------------------------------------+----------------------------+
  | #  | Risque                                    | Mitigation                 |
  +----+-------------------------------------------+----------------------------+
  | R1 | Noms de comics identiques entre séries    | Champ `serie` exposé en    |
  |    | dans All Comics → collision visuelle      | hint sous le nom           |
  | R2 | Confusion sort=random vs suggestions      | Deux implémentations       |
  |    | aléatoires                                | distinctes, aucun code     |
  |    |                                           | partagé                    |
  | R3 | shuffleCache non invalidé si la liste     | Le cache est invalidé si   |
  |    | change (rare : rescan pendant session)    | rawListFor(tab).length     |
  |    |                                           | diffère de cache.length    |
  | R4 | Dossier disque `all-comics` sur disque    | Warning + ignoré. Doc      |
  |    |                                           | dans README + USAGE        |
  | R5 | Ambiguïté `from=all-comics` vs slug       | Le flag `from` est         |
  |    | `all-comics`                              | indépendant du slug. Doc   |
  | R6 | Perte du flag `from` sur F5 dans reader   | Le flag est lu depuis      |
  |    |                                           | l'URL à chaque chargement  |
  |    |                                           | → persiste sur F5          |
  | R7 | Race entre `?from=all-comics` et All      | Le server répond 404 sur   |
  |    | Comics absente (1 seule série)            | /api/series/all-comics     |
  |    |                                           | → reader affiche erreur    |
  | R8 | suggest.js mode global + exclusion        | Test unitaire dédié sur    |
  |    | comics courant                            | le triplet (s,f,n)         |
  | R9 | Perte du hint de série après clic         | Le hint est ré-émis dans   |
  |    | suggestion (mode global)                  | reader.js (renderSuggestion|
  |    |                                           | + overlay)                 |
  +----+-------------------------------------------+----------------------------+


--------------------------------------------------------------------------------
§14 CHANGELOG V1.5.5
--------------------------------------------------------------------------------

### V1.5.5 (2026-12-09)
**Tri aléatoire + Série virtuelle « All Comics »**

Tri aléatoire
- Nouvelle option « Aléatoire » dans le sélecteur de tri (page série).
- Shuffle Fisher-Yates côté client, stable pendant la session, indépendant
  par onglet (comics / img). Nouveau shuffle à chaque F5.
- Compatible avec les filtres et la recherche (ordre conservé).
- Applicable aussi à la série virtuelle All Comics.
- Persistance dans l'URL via ?sort=random.

All Comics
- Série virtuelle `all-comics` agrège tous les comics/img accessibles
  au rôle.
- N'apparaît que si ≥ 2 séries réelles accessibles ET ≥ 1 média accessible.
- Badge « Tous » sur la carte et la page ; hint de série d'origine sous
  chaque comics.
- Admin : inclut `comics_admin` + `img_admin` avec badges 🔒.
- Reader : filtré, invisibilité totale des dossiers `_admin`.
- Reader ouvert via `?from=all-comics` : bouton retour vers
  `/serie/all-comics`, suggestions de fin de comics **cross-série**
  (pool global, filtré par rôle).
- Slug `all-comics` réservé : un dossier disque nommé `all-comics` est
  ignoré + warning `slug_reserve`.

Technique
- `Store.getAggregated(role)` : agrégation à la volée, pas de cache.
- `suggestForComics({..., global: true})` : pool global.
- `public/js/shuffle.js` : helper Fisher-Yates (window.shuffleArray).
- Nouveaux événements app.jsonl : `all_comics_served`,
  `suggestions_global_served`.
- Aucune modification de `cache/scan.json` (version 4 inchangée).

Tests
- Nouveaux : `shuffle.test.js`, `all-comics.test.js`, `all-comics.spec.js`,
  `random-sort.spec.js`.
- Étendus : `suggest.test.js`, `filter.test.js`, `scanner.test.js`,
  `store.test.js`, `api.test.js`, `end-of-comics.spec.js`,
  `serie.spec.js`, `series.spec.js`.
- 154 tests verts (unit + integration + e2e).


================================================================================
FIN DU DOCUMENT V1.5.5
================================================================================