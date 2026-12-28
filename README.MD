# media-player-v2

Lecteur web auto-hébergé de comics/mangas (LAN ou VPN privé).

Conçu pour deux utilisateurs authentifiés (`reader`, `admin`), sans base de données, sans sauvegarde de progression, sans fonctionnalité sociale.

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Prérequis](#prérequis)
- [Installation](#installation)
- [Configuration](#configuration)
- [Structure des médias](#structure-des-médias)
- [Restriction d'accès (admin-only)](#restriction-daccès-admin-only)
- [Utilisation](#utilisation)
- [Scripts](#scripts)
- [Tests](#tests)
- [Sécurité](#sécurité)
- [Licence](#licence)

## Fonctionnalités

- 🔐 Authentification obligatoire (2 comptes prédéfinis, bcrypt, sessions cookie)
- 📚 Découverte automatique des séries et comics par scan de dossier
- 🖼️ Formats image supportés : `.png .jpg .jpeg .webp .gif .jxl .avif` (+ `.mp4 .webm` pour la vidéo)
- ⌨️ Navigation clavier (← → Espace Échap)
- 👆 Clic moitié gauche / droite sur les images
- 🎲 Fin de comics → jusqu'à **6** suggestions aléatoires de la même série
- 🎲 Tri **aléatoire** (mode « Aléatoire ») — V1.5.5
- 🗂️ **All Comics** : série virtuelle agrégeant tous les comics accessibles — V1.5.5
- 🧩 **Formats de nommage étendus** : `<nom>-<page>`, `<id>_p<page>-<nom>` et chapitres — V1.5.6
- 📖 **Système de chapitres** : suites, avertissement « pas le premier chapitre », encadré « Continué avec la suite », page série de chapitres — V1.5.6
- 💾 Cache de scan JSON + rescan à la demande
- 🔒 **Restriction d'accès** : certains comics/img ne sont visibles que par l'admin
- 📱 Responsive mobile et desktop
- ♿ HTML sémantique, WCAG AA, W3C + Wave compliant

## Prérequis

- **Node.js ≥ 20**
- Aucun SGBD (tout est fichiers)

## Installation

```bash
git clone https://github.com/cbaie9/media-player-V2.git
cd media-player-v2
npm install
npm run init          # génère .env + config/config.json
```

Génère ensuite les deux hash bcrypt :

```bash
node scripts/hash-password.js
```

Copie les hashs dans `config/users.json` (modèle : `config/users.example.json`). Édite `config/config.json` pour pointer `ROOT_DIR` vers ta médiathèque.

## Configuration

Fichiers concernés (gitignored) :

| Fichier | Rôle |
|---|---|
| `.env` | `SESSION_SECRET` (64 hex, généré par `npm run init`) |
| `config/config.json` | Configuration applicative |
| `config/users.json` | Hash bcrypt des 2 comptes |

### `config/config.json`

```json
{
  "ROOT_DIR": "/chemin/absolu/vers/racine",
  "USERS_FILE": "./config/users.json",
  "CACHE_FILE": "./cache/scan.json",
  "WARNINGS_FILE": "./logs/scan-warnings.log",
  "APP_LOG_FILE": "./logs/app.jsonl",
  "SESSION_MAX_AGE_HOURS": 24,
  "PORT": 3000,
  "HTTPS": false,
  "SCAN_ON_START": true,
  "LOGIN_RATE_LIMIT": { "windowMinutes": 15, "maxAttempts": 5 }
}
```

### `config/users.json`

```json
{
  "reader": { "password_hash": "$2b$12$..." },
  "admin":  { "password_hash": "$2b$12$..." }
}
```

## Structure des médias

```text
/racine/
  onepiece/                 ← une série = un dossier
    comics/                 ← comics publics (images + vidéos)
      comics_a-0001.png
      comics_a-0002.png
      comics_a-0003.mp4
      comics_b-0001.png
    comics_admin/           ← V1.2 : comics admin-only
      secret_a-0001.png
      secret_a-0002.png
    img/                    ← imagesets publics (images + vidéos)
      cover_a-0001.png
    img_admin/              ← V1.2 : imagesets admin-only
      secret_img-0001.png
  naruto/
    comics/
      chap01-0001.png
    comics_admin/           ← mélange possible : naruto reste non-admin
      secret_chap-0001.png
  admin_series/             ← V1.2 : série entièrement admin-only
    comics_admin/
      private_a-0001.png
      private_a-0002.png
    img_admin/
      private_img-0001.png
```
> ⚠️ **Noms de dossiers de série** : les noms de séries (dossiers sous `ROOT_DIR`)
> sont **normalisés en lowercase** au scan (`AFAV` → `afav`). Sur Linux
> (case-sensitive), un dossier sur disque nommé `AFAV/` sera référencé en
> interne par `afav`, et les URL `/serie/afav` et `/media/afav/...` fonctionneront.
> Pour éviter toute ambiguïté, nommer directement les dossiers de série
> **en lowercase** sur le disque (`afav/`, `onepiece/`, `naruto/`).
> ⚠️ **Nom réservé** : un dossier nommé `all-comics` à la racine de
> `ROOT_DIR` est **ignoré** (warning `slug_reserve`). Ce nom est réservé
> pour la série virtuelle « All Comics » (V1.5.5)
### Règles de nommage (V1.5.6)

Quatre formats acceptés (priorité : CHAPITRE > PAGE_ID > CHAPITRE_PAGE > STANDARD) :

| Format | Exemple | Règle |
|---|---|---|
| STANDARD | `comics_a-0001.png` | `%nom%-%page%.%ext%` — page sur 4, 5 ou 6 chiffres |
| PAGE_ID | `123456789_p1-comics_b.png` | `<id9>_p<page>-<nom>.<ext>` — id = 9 chiffres, page sans zéro de tête (`0`, `1`, `15`, `498`) |
| CHAPITRE | `123456789_comics_a-009-0001.png` | `<id9>_<nom>-<chapitre3>-<page4-6>.<ext>` — chapitre = 3 chiffres (`009`, `234`) |
| CHAPITRE_PAGE | `su-rm-salmon-000134-005.jxl` | `<nom>-<page4-6>-<chapitre1-3>.<ext>` — page puis chapitre (`005` = chapitre 5, normalisé `005`) |

- L'`<id>` (9 chiffres) est ignoré techniquement et n'est jamais affiché.
- Pour STANDARD et PAGE_ID, seul le `<nom>` est affiché à l'utilisateur.
- Le préfixe `<id9>_` est réservé : un nom qui commence par 9 chiffres + `_`
  sans matcher CHAPITRE ou PAGE_ID est ignoré (pas de fallback STANDARD).
- Extensions : `.png .jpg .jpeg .webp .gif .jxl .avif .mp4 .webm`
- Le `%nom%` peut contenir des tirets.
- Les fichiers non conformes sont ignorés et loggés dans `logs/scan-warnings.log`.

Tous les fichiers partageant le même `%nom%` dans un même dossier forment un
**seul comics**, trié par numéro de page.

### Chapitres (V1.5.6)

Un comics `<nom>` peut former une **chaîne de chapitres** avec les fichiers
`<id9>_<nom>-<chapitre3>-<page>.<ext>` du même dossier :

- La **base** (`<nom>`) est la position 1 si elle existe ; les chapitres suivent
  par numéro croissant. Sans base, le plus petit numéro est le premier.
- Un clic vers un comics qui possède un précédent ouvre un **avertissement**
  (Continuer quand même / Lire le premier chapitre).
- À la fin d'un comics qui possède une suite, un encadré **« Continué avec la
  suite »** (rectangle paysage, nom + 1re image) s'affiche en parallèle des
  recommandations.
- Une page **`/chapters/:serie/:folder/:nom`** liste les chapitres triés avec
  position (1..N), numéro de chapitre et première image.
- Un comics isolé sans chapitre n'a pas de page série de chapitres.

### Dossiers reconnus

Depuis V1.2, le scanner reconnaît **4 dossiers** par série :

| Dossier | Base | Visibilité |
|---|---|---|
| `comics/` | comics | reader + admin |
| `comics_admin/` | comics | **admin uniquement** |
| `img/` | img | reader + admin |
| `img_admin/` | img | **admin uniquement** |

**Règles associées :**

- Les dossiers `comics/` et `comics_admin/` sont **complémentaires** : pour un admin, ils forment un seul ensemble logique. Pour un reader, seuls les comics de `comics/` existent.
- Idem pour `img/` et `img_admin/`.
- Une **série** est dite *admin-only* si elle ne contient **aucun** comics/img accessible au reader (c.-à-d. uniquement des dossiers `_admin`). Elle est alors totalement invisible pour un reader.
- **Un même nom de comics peut exister à la fois dans `comics/` et dans `comics_admin/`** : ce sont alors **2 comics distincts** (mêmes nom et cover, mais contenu et accès différents).

## Restriction d'accès (admin-only)

### Fonctionnement

Pour un **reader** :

- Les dossiers `comics_admin/` et `img_admin/` sont **totalement invisibles** (comme s'ils n'existaient pas).
- Une série entièrement admin-only est **absente** de la liste des séries.
- L'accès direct par URL (`/reader/.../comics_admin/...`, `/media/.../comics_admin/...`) renvoie **404 Not Found** (pas de fuite d'existence).
- Les **suggestions de fin de comics** ne proposent **jamais** de comics admin.

Pour un **admin** :

- Tous les dossiers sont visibles.
- Les comics admin-only portent un badge 🔒 (à côté du nom) sur les pages Séries, Série, et dans les suggestions de fin de comics.
- Les **suggestions** croisent `comics/` ↔ `comics_admin/` (et `img/` ↔ `img_admin/`), donc un comics public peut recommander un comics admin et inversement.
- La frontière `comics*` ↔ `img*` reste **étanche** : un comics ne recommande jamais une image, et inversement.

### Marquer un comics comme admin-only

Il suffit de le **placer dans un dossier `_admin`** :

```text
onepiece/
  comics/         comics_a-0001.png      ← visible par tous
  comics_admin/   comics_a-0001.png      ← visible par admin uniquement
```

Aucune configuration n'est nécessaire. Le rescan au démarrage détecte automatiquement les dossiers `_admin`.

### Marquer une série entière comme admin-only

Il suffit que la série ne contienne **aucun** dossier non-admin :

```text
ma_serie/
  comics_admin/
    secret-0001.png
  img_admin/
    cover-0001.png
```

→ `ma_serie` est admin-only.

## Utilisation

```bash
npm start
```

Ouvre http://localhost:3000 → login → navigation.

### Navigation clavier

| Touche | Action |
|---|---|
| `←` | Page précédente |
| `→` ou `Espace` | Page suivante |
| `Échap` | Retour au menu (ou ferme l'overlay) |

### Navigation souris (images uniquement)

- Clic sur la **moitié gauche** → page précédente
- Clic sur la **moitié droite** → page suivante
- Clic sur la dernière page à droite → overlay de fin
### Tri aléatoire (V1.5.5)

Sur la page d'une série (ou d'All Comics), le sélecteur de tri propose une
option **« Aléatoire »** :

- Les comics sont mélangés (Fisher-Yates) au chargement de la page.
- L'ordre est **stable** pendant la session : il ne change pas quand tu
  filtres, cherches ou changes de page. Un nouveau shuffle n'a lieu qu'à
  chaque F5.
- Indépendant par onglet : l'onglet Comics et l'onglet Images ont chacun
  leur propre permutation.
- Compatible avec la recherche et le filtre [X,Y].
- Persistance dans l'URL (`?sort=random`).

### All Comics (V1.5.5)

Une **série virtuelle** `All Comics` apparaît en **première position** de
la liste des séries (badge `Tous`) **si et seulement si** :

- au moins **2 séries** accessibles à ton rôle existent, ET
- au moins **1 comics ou image** est accessible.

Elle agrège tous les comics/img de toutes les séries auxquelles tu as
accès :

- **Reader** : uniquement les comics/img publics (jamais `_admin`).
- **Admin** : inclut les comics/img admin-only, avec badge 🔒.

Chaque carte porte un **hint de série d'origine** pour lever l'ambiguïté
des noms identiques entre séries.

Quand tu ouvres un comics depuis All Comics, tu restes en contexte All
Comics : bouton retour vers `/serie/all-comics`, et suggestions de fin de
comics **cross-série** (au lieu de scopées à la série d'origine).

> ⚠️ Le slug `all-comics` est **réservé**. Un dossier disque nommé
> `all-comics` (ou `All-Comics`) est ignoré au scan, avec un warning
> `slug_reserve` dans `logs/scan-warnings.log`.

### Mode Manwa
Le mode Manwa est une lecture verticale continue (scroll natif) pensée pour les webtoons et les manwa. Il est disponible en complément du lecteur classic page-à-page.

### Bascule Classic ↔ Manwa
- Un bouton « Passer en mode Manwa » / « Passer en mode Classic » est présent dans la barre supérieure du lecteur (à côté du bouton Déconnexion).
- Le bouton porte aria-pressed (true = Manwa actif).
- Le mode choisi est mémorisé dans le cookie reader_mode (1 an, SameSite=Lax).
- Au prochain chargement d'un comics, le mode est appliqué avant le premier rendu (script inline anti-flash), sans clignotement.
- Si le comics ne contient aucune image (vidéos uniquement), le bouton est masqué et le mode Classic est forcé.

## Scripts

| Commande | Description |
|---|---|
| `npm start` | Démarre le serveur (rescan forcé au démarrage) |
| `npm run init` | Génère `.env` + `config/config.json` |
| `npm run rescan` | Relance un scan complet (sans HTTP) |
| `npm run hash-password` | Hash bcrypt interactif |
| `npm test` | Unit + intégration + E2E (fail fast) |
| `npm run test:unit` | Tests unitaires |
| `npm run test:integration` | Tests d'intégration (supertest) |
| `npm run test:e2e` | Tests Playwright |

### Endpoints

| Méthode | URL | Rôle requis |
|---|---|---|
| `POST` | `/login` | — |
| `POST` | `/logout` | authentifié |
| `GET` | `/api/me` | authentifié |
| `GET` | `/api/series` | authentifié (filtré par rôle) |
| `GET` | `/api/series/:serie` | authentifié (filtré par rôle) |
| `GET` | `/api/series/:serie` | authentifié (filtré par rôle ; `all-comics` → virtuel) |
| `GET` | `/api/series/:serie/:folder/:name` | authentifié (filtré par rôle) |
| `GET` | `/api/series/:serie/:folder/:name/chapters` | authentifié (page série de chapitres — V1.5.6) |
| `GET` | `/api/series/:serie/:folder/:name/suggestions` | authentifié (jusqu'à 6 ; `?from=all-comics` → pool global) |
| `POST` | `/api/rescan` | admin |
| `GET` | `/media/:serie/:folder/:file` | authentifié (filtré par rôle) |


**Paramètre `?from=all-comics`** sur `/suggestions` (V1.5.5) :

- **Sans** `from` : suggestions scopées à la série d'origine (comportement
  V1.2 inchangé).
- **Avec** `from=all-comics` : pool **cross-série** (tous les comics de la
  même base comics/img accessibles au rôle). Chaque suggestion expose un
  champ supplémentaire `serie` (série d'origine).
`folder` accepte 4 valeurs : `comics`, `comics_admin`, `img`, `img_admin`.

### Réponses API — filtrage par rôle

`GET /api/series` (reader) :

```json
{
  "series": [
    { "name": "onepiece", "comicsCount": 3, "imgCount": 1, "adminOnly": false }
  ]
}
```

`GET /api/series` (admin) :

```json
{
  "series": [
    { "name": "admin_series", "comicsCount": 2, "imgCount": 1, "adminOnly": true },
    { "name": "naruto", "comicsCount": 1, "imgCount": 0, "adminOnly": false },
    { "name": "onepiece", "comicsCount": 4, "imgCount": 2, "adminOnly": false }
  ]
}
```

`GET /api/series/onepiece` (admin) :

```json
{
  "name": "onepiece",
  "adminOnly": false,
  "comics": [
    { "name": "comics_a", "folder": "comics", "adminOnly": false, "pageCount": 3, "cover": "comics_a-0001.png", "hasVideo": false },
    { "name": "secret_a", "folder": "comics_admin", "adminOnly": true, "pageCount": 2, "cover": "secret_a-0001.png", "hasVideo": false }
  ],
  "img": [
    { "name": "cover_a", "folder": "img", "adminOnly": false, "pageCount": 1, "cover": "cover_a-0001.png", "hasVideo": false },
    { "name": "secret_img", "folder": "img_admin", "adminOnly": true, "pageCount": 1, "cover": "secret_img-0001.png", "hasVideo": false }
  ]
}
```

## Tests

```bash
npm test
```

Exécution dans l'ordre :

1. `tests/unit/` — parser, sécurité, cache, logger, scanner, store, suggest, filter, auth, config
2. `tests/integration/` — auth, api, media (via supertest)
3. `tests/e2e/` — Playwright (login, series, serie, reader, search, filter, end-of-comics, video-thumb, admin-lock)

Le serveur E2E utilise `tests/e2e/server-fixture.js` avec un `ROOT_DIR` isolé (`.tmp-root/`), il ne touche pas à ta config réelle.

## Sécurité

- Mots de passe **bcrypt** (coût ≥ 12)
- Sessions **cookie HttpOnly + SameSite=Strict** (+ `Secure` si HTTPS)
- **Rate limit** : 5 tentatives / 15 min / IP sur `/login`, reset au succès
- **Protection path traversal** : `fs.realpathSync` + vérification `startsWith(ROOT_DIR + sep)` sur **chaque** requête média (contre les symlinks sortants)
- **Timing-safe login** : `bcrypt.compare` appelé même si l'utilisateur n'existe pas
- **Filtrage admin-only** : les dossiers `_admin` sont filtrés à **4 niveaux** :
  1. Scan (le scanner ne « range » pas les admin avec les normaux)
  2. API (`store.listSeries(role)`, `store.getSerie(serie, role)`, `store.getComics(..., role)`)
  3. Media (`/media/...` rejette en 404 avant toute I/O disque)
  4. Suggestions (pool filtré par rôle)
- Le site n'est **pas destiné** à être exposé publiquement. Utilise-le via **LAN** ou **VPN privé**. HTTP est toléré, HTTPS recommandé.

## Licence

MIT — voir LICENSE.

---

## Changelog
### V1.5.6 (2026-12-18)
**Regex de nommage étendues + Système de chapitres**

**Formats de nommage**
- Nouveau format `<id9>_p<page>-<nom>.<ext>` (id 9 chiffres ignoré, page
  sans zéro de tête : `0`, `1`, `15`, `498`). Seul `<nom>` est affiché.
- Nouveau format chapitre `<id9>_<nom>-<chapitre3>-<page4-6>.<ext>`
  (chapitre sur 3 chiffres : `009`, `234`).
- Nouveau format chapitre sans id9 `<nom>-<page4-6>-<chapitre1-3>.<ext>`
  (ex. `su-rm-salmon-000134-005.jxl` : chapitre 005, page 134).
- Priorité de parsing : CHAPITRE > PAGE_ID > CHAPITRE_PAGE > STANDARD. Le
  namespace `<id9>_` est réservé (pas de fallback STANDARD ambigu).
- Formats STANDARD existants strictement inchangés.

**Chapitres**
- Chaîne de chapitres par `(serie, folder, <nom>)` : base puis chapitres
  par numéro croissant ; nom interne `~ch<NNN>`, nom affiché `<nom>`.
- API enrichie : `displayName`, `isChapter`, `chapter`, `chapterRaw`,
  `chapterGroup`, `chapterPosition`, `chapterTotal`, `hasPrevious`,
  `hasNext`, `previous`, `next`, `firstChapter`, `hasChapterSeries`,
  et sur le détail comics `previousComic`, `nextComic`,
  `firstChapterComic`, `chapterSeriesUrl`.
- Nouvel endpoint `GET /api/series/:serie/:folder/:name/chapters`.
- Avertissement modale avant d'ouvrir un comics avec précédent
  (Continuer quand même / Lire le premier chapitre / Annuler).
- Encadré « Continué avec la suite » (paysage, nom + 1re image, lien)
  dans l'overlay de fin, en parallèle des recommandations.
- Nouvelle page `/chapters/:serie/:folder/:nom` : chapitres ordonnés,
  position 1..N, numéro de chapitre, première image, filtrage par rôle.
- Lien « Série de chapitres » dans le lecteur quand elle existe.
- Suggestions : propagation des métadonnées chapitres (avertissement
  possible côté client). Cache v4 conservé (champs optionnels, rescan au
  démarrage).
- Documentation détaillée : `docs/CDC_v1.5.6_regex_chapitres.md`.
- Tests : `regex-v156.test.js`, `chapters.test.js`,
  `integration/chapters.test.js`, `e2e/chapters.spec.js`.

### V1.5.5 (2026-12-09)
**Tri aléatoire + Série virtuelle « All Comics »**

**Tri aléatoire**
- Nouvelle option « Aléatoire » dans le sélecteur de tri.
- Shuffle Fisher-Yates côté client, stable pendant la session, indépendant
  par onglet (comics / img). Nouveau shuffle à chaque F5.
- Compatible avec les filtres et la recherche (ordre conservé).
- Applicable aussi à la série virtuelle All Comics.
- Persistance dans l'URL via `?sort=random`.

**All Comics**
- Série virtuelle `all-comics` agrège tous les comics/img accessibles au rôle.
- N'apparaît que si ≥ 2 séries accessibles ET ≥ 1 média accessible.
- Badge « Tous » sur la carte et la page ; hint de série d'origine sous
  chaque comics.
- Admin : inclut `comics_admin` + `img_admin` avec badges 🔒.
- Reader : filtré, invisibilité totale des dossiers `_admin`.
- Reader ouvert via `?from=all-comics` : bouton retour vers
  `/serie/all-comics`, suggestions de fin de comics **cross-série**.
- Slug `all-comics` réservé : dossier disque ignoré + warning
  `slug_reserve`.

**Technique**
- `Store.getAggregated(role)` : agrégation à la volée.
- `suggestForComics({..., global: true})` : pool cross-série.
- `public/js/shuffle.js` : helper Fisher-Yates (`window.shuffleArray`).
- Nouveaux événements `app.jsonl` : `all_comics_served`,
  `suggestions_global_served`.
- Aucune modification de `cache/scan.json` (version 4 inchangée).

**Tests**
- Nouveaux : `shuffle.test.js`, `all-comics.test.js`, `all-comics.spec.js`,
  `random-sort.spec.js`.
- Étendus : `suggest.test.js`, `filter.test.js`, `scanner.test.js`,
  `store.test.js`, `api.test.js`, `end-of-comics.spec.js`, `serie.spec.js`,
  `series.spec.js`.
- 154 tests verts (unit + integration + e2e).

### V1.5.2 (2026-11-08)
**Support des formats image modernes `.jxl` et `.avif`**

- Ajout des extensions `.jxl` (JPEG XL) et `.avif` (AVIF) à la liste des formats supportés.
- Comportement strictement identique à `.png` : même nommage, même regroupement par `%nom%`, même tri par page, même pipeline de lecture (classic + manwa).
- Mappings MIME déclarés au démarrage (`image/jxl`, `image/avif`) via `mimeGroups()`.
- Regex `parseFilename` étendue — ordre alpha strict : `avif|gif|jpeg|jpg|jxl|png|webp|mp4|webm`.
- Priorité de dédoublonnage A3 étendue (images puis vidéos, alpha strict).
- Compatibilité navigateur : `.jxl` requiert Chrome 155+ / Firefox 158+ / Safari 17+ ; `.avif` requiert Chrome 85+ / Firefox 93+ / Safari 16.4+.
- Nouveaux tests unitaires (`parseFilename`), intégration (`media`) et E2E (`reader`, `manwa`) sur fixtures `.jxl` et `.avif`.
- Documentation : `docs/CDC_V1.5.2_formats_image.md`.

### V1.5.1 (2026-11-07)
**Module Scrapper — destination explicite + création de dossier**

- Le script Python reçoit désormais `argv[2]` = chemin absolu du dossier de destination (`{ROOT_DIR}/{série}/{folder}`).
- Nouveau champ `python_module.create_dest_if_missing` (défaut `true`) : création du dossier destination avant spawn, uniquement après validation complète (auth, rôle, série, folder, path traversal).
- Si `false` : destination manquante → `404 dest_missing`, aucune création.
- Helpers Python ajoutés dans `scripts/scrapper_protocol.py` : `get_destination_folder()`, `ensure_destination()`.
- Documentation : `docs/CDC_V1.5.1_scrapper_dest.md`.
### V1.5 (2026-11-06)
**Module Scrapper — exécution de script Python en temps réel**

- **Nouveau module src/scrapper/** (registry, runner, routes) qui **pilote l'exécution d'un script Python** externe via child_process.spawn().
- Nouvelle page protégée protected/scrapper.html + styles isolés public/css/scrapper.css (préfixe .scrapper-, palette Noir/Blanc/Vert #00FF00/Rouge #FF2A2A).
- Client SSE via fetch() + ReadableStream (non EventSource : abort propre + lecture du statut HTTP + pas de reconnexion intempestive).
- Protocole de balises strict côté Python : [PHASE:X, PROGRESS:Y], [PHASE:X, ERROR]. Helpers fournis dans scripts/scrapper_protocol.py, template dans scripts/process_task.py.
- Barre de progression 3 phases (Scrapping / Traduction / Copie), 100 % pilotée par le script Python.
- Kill immédiat à la déconnexion (res.on('close')), au timeout, ou au shutdown serveur (SIGINT/SIGTERM).
- Concurrence limitée (1 run/session + 3 runs globaux), rate limit (10 req / 5 min / IP), timeout configurable (600 s défaut).
- Configuration python_module dans config/config.json (script_path, python_executable, allowed_roles, timeout_seconds, rate_limit).
- Validation au démarrage : si python_module invalide → module désactivé sans crash serveur.
- Correctif -u : le flag n'est passé qu'aux exécutables « python-like » (un binaire Node plantait avec exit 9).
- Nouveaux événements app.jsonl : scrapper_run_start, scrapper_run_end, scrapper_run_error, scrapper_kill, scrapper_config_invalid.
- Nouveaux tests : tests/unit/scrapper.test.js, tests/integration/scrapper.test.js, tests/e2e/scrapper.spec.js, fixture tests/fixtures/fake_scrapper.js.

Documentation : docs/CDC_v1.5_scrapper.md (spécification consolidée + décisions verrouillées).
### V1.4 (2026-10-20)
**Mode Manwa — lecture verticale continue**

- Nouveau **lecteur manwa** en complément du lecteur classic page-à-page.
- Conteneur scrollable dédié (#manwa-reader), liste ul de pages (#manwa-list), chaque page est un li avec l'ID page-XXXXXX (index 0-based, 6 chiffres).
- Images et vidéos empilées verticalement, pleine largeur (max 800 px centré desktop, 100 % mobile).
- Lazy loading par IntersectionObserver (rootMargin: 100% 0 100% 0) : seules les médias proches du viewport sont chargés.
- Virtualisation native : content-visibility: auto + contain-intrinsic-size sur chaque page.
- Scrollspy de fin : une sentinelle en bas de la liste déclenche l'overlay de fin existant (réutilise showEndOverlay et le pool de suggestions).
- Échec de chargement : placeholder SVG avec une croix rouge (api.brokenPlaceholder(), data-URI inline).

### V1.2 (2026-10-14)

**Restriction d'accès admin-only**

- Nouveaux dossiers `comics_admin/` et `img_admin/`, en parallèle de `comics/` et `img/`.
- Une **série** est admin-only si elle n'a aucun comics/img accessible au reader.
- Un **reader** ne voit ni la série admin-only ni les comics/img admin-only (404 en cas d'accès direct).
- Un **admin** voit tout, avec un badge 🔒 visuel sur les éléments admin-only (cartes de série, cartes de comics, suggestions de fin).

**Suggestions**

- Passage de **3 à 6** suggestions en fin de comics.
- Pour un **admin**, les suggestions croisent `comics/` ↔ `comics_admin/` (et `img/` ↔ `img_admin/`).
- Pour un **reader**, seules les suggestions publiques sont proposées.
- La frontière `comics*` ↔ `img*` reste **étanche** dans tous les cas.
- Les slots vides comblent l'overlay jusqu'à 6 emplacements visuels.

**UI**

- **Onglets masqués** quand vides (un onglet sans item n'apparaît pas).
- **Redirection auto** vers l'onglet Images si l'onglet Comics est vide.
- Message **« Cette série est vide. »** si rien n'est accessible.
- Persistance de l'onglet actif dans l'URL (`?tab=img`).
- Badge 🔒 sur les items admin-only (visible admin uniquement).

**Technique**

- Cache de scan bumpé en **version 3** (ajout de `folder` et `adminOnly` par comics, `adminOnly` par série).
- **Rescan forcé au démarrage** (`npm start`) pour détecter immédiatement les nouveaux dossiers `_admin`.
- Whitelist des folders étendue à 4 valeurs.
- Nouveau middleware de filtrage par rôle dans `store.js` et `routes/media.js`.

**Tests**

- Nouveaux tests unitaires (`scanner`, `store`, `suggest`, `cache`).
- Nouveaux tests d'intégration (`api`, `media`) avec fixtures `_admin`.
- Nouveau spec E2E `admin-lock.spec.js` (15 tests).
- Mise à jour de `end-of-comics.spec.js` (6 suggestions + slots vides).

### V1.1 (2026-10-06)

- Suppression de toute référence à ffmpeg (aucune dépendance, aucune vérification par `npm run doctor`).
- Ajout d'une note sur les vignettes vidéo côté client et le cache Cache Storage (§8.3, §10).
- Ajout d'une note sur les fixtures E2E vidéo (`sample.mp4` dev-only, §10).
- Ajout d'une note sur recherche / filtres (§10).
- Mise à jour de `APP_LOG_FILE` → `./logs/app.jsonl` (§6.2).

### V1.0 (2026-09-26)

- Version initiale.