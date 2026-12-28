================================================================================
CONCEPTION DÉTAILLÉE — V1.5.6
Regex de nommage étendues + Système de chapitres
================================================================================
Version  : 1.5.6
Statut   : Conception détaillée — implémentée et validée
Prérequis: V1.5.5 (All Comics + tri aléatoire) + implémentations précédentes
Public   : Développeur / mainteneur
================================================================================


--------------------------------------------------------------------------------
§1 DÉCISIONS FIGÉES
--------------------------------------------------------------------------------

BLOC A — FORMATS DE NOM DE FICHIER (COMICS)
  A1. Quatre formats sont acceptés dans les dossiers comics/img :
        1) STANDARD      : <nom>-<page4-6>.<ext>
        2) PAGE_ID       : <id9>_p<page>-<nom>.<ext>
        3) CHAPITRE      : <id9>_<nom>-<chapitre3>-<page4-6>.<ext>
        4) CHAPITRE_PAGE : <nom>-<page4-6>-<chapitre1-3>.<ext>
  A2. <id9> = exactement 9 chiffres. Il n'est JAMAIS utilisé comme clé
      métier, comme identifiant de comics, ni affiché à l'utilisateur.
  A3. <page4-6> = exactement 4, 5 ou 6 chiffres (règle STANDARD inchangée).
  A4. <page> du format PAGE_ID = entier positif ou zéro, sans zéro de tête :
      0, 1, 15, 498, 1024… valides ; 01, 001 interdits.
  A5. <chapitre3> = exactement 3 chiffres : 000..999 (ex. 009, 234).
      Pour CHAPITRE_PAGE, <chapitre1-3> accepte 1 à 3 chiffres et est
      normalisé sur 3 chiffres (5 → 005, 05 → 005, 005 → 005). Le nom
      interne reste `<nom>~ch<chapitre3>` et fusionne avec le format
      CHAPITRE id9 du même groupe.
  A6. Le préfixe `<id9>_` est un NAMESPACE RÉSERVÉ : si un nom commence
      par 9 chiffres + `_` et ne matche ni CHAPITRE ni PAGE_ID, il est
      ignoré (warning dans scan-warnings.log), sans fallback STANDARD.
  A7. Priorité de parsing (en cas de collision) :
        CHAPITRE > PAGE_ID > CHAPITRE_PAGE > STANDARD
  A8. Normalisation lowercase du nom et de l'extension (inchangé).
  A9. Pour STANDARD et PAGE_ID, l'utilisateur voit uniquement <nom>.
  A10. Un nom interne unique est construit pour un chapitre :
        `<nom>~ch<chapitre3>` (séparateur `~ch`, conservé tel quel dans
        les URLs car `~` n'est pas encodé par encodeURIComponent).
        Le nom affiché reste `displayName = <nom>`.
  A11. Les pages multiples d'un même <nom> (STANDARD + PAGE_ID) forment
       un seul comics, triées par numéro de page croissant.
  A12. Les fichiers avec le même <nom> et le même <chapitre3> forment un
       seul comics chapitre (pages triées par page croissante).
  A13. Résolution des doublons de page : priorité d'extension A3
       inchangée (avif < gif < jpeg < jpg < jxl < png < webp < mp4 < webm).

BLOC B — SYSTÈME DE CHAPITRES
  B1. Une chaîne (« série de chapitres ») est identifiée par :
        (serie, folder, <nom>)
      Le groupe est calculé à l'intérieur d'un dossier donné : `comics`
      et `comics_admin` restent séparés (pas de mélange reader/admin).
  B2. Ordre de la chaîne :
        1. le comics de base (STANDARD/PAGE_ID, non-chapitre) s'il existe ;
        2. puis les chapitres par <chapitre3> numérique croissant ;
        3. tie-break alphabétique sur le nom interne.
  B3. Si aucun comics de base n'existe, le plus petit numéro de chapitre
      est le premier de la chaîne.
  B4. Chaque comics expose : isChapter, chapter (entier|null),
      chapterRaw (string|null), chapterGroup (<nom>), chapterPosition
      (1..N), chapterTotal (N), hasPrevious, hasNext, previous (nom
      interne|null), next (nom interne|null), firstChapter (nom interne),
      hasChapterSeries (bool).
  B5. hasChapterSeries = true si la chaîne contient ≥ 2 comics OU au
      moins un comics chapitre. Un comics isolé sans chapitre est false.
  B6. Un clic vers un comics avec hasPrevious=true affiche un
      avertissement AVANT redirection (modal accessible).
      - « Continuer quand même » → ouvre le comics cliqué.
      - « Lire le premier chapitre » → ouvre firstChapter.
      - « Annuler » / Échap / clic fond → ferme sans naviguer.
      Les clics modificateurs (Ctrl/Cmd/Shift/Alt) ne sont pas interceptés.
  B7. Un comics avec hasNext=true affiche à la fin de sa lecture un
      encadré « Continué avec la suite » EN PARALLÈLE des recommandations
      (overlay de fin de comics, partagé classic + manwa).
      Contenu : nom de la suite (displayName + n° chapitre éventuel) et
      image de sa première page. Lien vers le lecteur du comics suivant.
      L'encadré est un rectangle PAYSAGE : largeur > hauteur.
  B8. Une page « Série de chapitres » existe si hasChapterSeries=true :
        URL : /chapters/:serie/:folder/:nom
      Elle affiche les comics par ordre de chapitres avec :
        - leur nom (displayName = <nom>),
        - leur première image (cover = 1re page),
        - leur position dans la série (Position X / N),
        - leur numéro de chapitre (Chapitre 001 ou Chapitre original),
        - les badges admin-only 🔒 pour un admin.
      Chaque carte cliquable applique la règle B6 si hasPrevious.
  B9. Un lien « Série de chapitres » (#chapter-series-link) est visible
      dans le lecteur uniquement si hasChapterSeries=true.
  B10. Admin-only : le filtrage par rôle s'applique à la chaîne, à la
       page série de chapitres, aux API et aux médias (4 couches V1.2).

BLOC C — COMPATIBILITÉ
  C1. Aucun changement de comportement pour les fichiers STANDARD.
  C2. Cache scan : version 4 conservée (champs chapitres optionnels,
      rescan forcé au démarrage `npm start`). Un ancien cache v4 reste
      lisible ; les champs chapitres absents sont calculés par le Store.
  C3. Les routes API existantes conservent leurs champs ; seuls des
      champs supplémentaires sont ajoutés (rétro-compatible).
  C4. `CACHE_VERSION` reste 4 (test existant `CACHE_VERSION = 4`).


--------------------------------------------------------------------------------
§2 REGEX EXACTES
--------------------------------------------------------------------------------

EXT_ALTERNATION = avif|gif|jpeg|jpg|jxl|png|webp|mp4|webm  (source unique)

CHAPITRE (priorité 1) :
  ^(?<id>\d{9})_(?<name>.+)-(?<chapter>\d{3})-(?<page>\d{4,6})\.(?<ext>EXT)$

PAGE_ID (priorité 2) :
  ^(?<id>\d{9})_p(?<page>0|[1-9]\d*)-(?<name>.+)\.(?<ext>EXT)$

CHAPITRE_PAGE (priorité 3, sans préfixe id9) :
  ^(?<name>.+)-(?<page>\d{4,6})-(?<chapter>\d{1,3})\.(?<ext>EXT)$

STANDARD (priorité 4, inchangée) :
  ^(?<name>.+)-(?<page>\d{4,6})\.(?<ext>EXT)$

Garde namespace : /^\d{9}_/ → si aucun des deux nouveaux formats ne
matche, retour null.

Exemples valides :
  123456789_p1-my_comics.png       → name=my_comics, page=1
  123456789_p498-my-manga-2.webp   → name=my-manga-2, page=498
  123456789_onepiece-009-0001.png  → name=onepiece~ch009, displayName=onepiece,
                                     chapter=9, chapterRaw=009, page=1
  987654321_my-series-234-12345.png→ group=my-series, chapter=234, page=12345
  su-rm-salmon-000134-005.jxl      → group=su-rm-salmon, chapter=005, page=134
  mon-comics-2-0042.webp           → STANDARD inchangé

Exemples rejetés :
  12345678_p1-foo.png              → id 8 chiffres
  1234567890_p1-foo.png            → id 10 chiffres
  123456789_p01-foo.png            → zéro de tête page
  123456789_foo-01-0001.png        → chapitre 2 chiffres
  123456789_foo-001-001.png        → page 3 chiffres
  123456789_foo-0001.png           → namespace id9_ réservé (pas de fallback)


--------------------------------------------------------------------------------
§3 CONTRAT D'API
--------------------------------------------------------------------------------

3.1 GET /api/series/:serie — items comics/img enrichis
  Champs existants conservés + :
    displayName       string   (<nom> affiché)
    isChapter         boolean
    chapter           number|null
    chapterRaw        string|null
    chapterGroup      string
    chapterPosition   number   (1..N)
    chapterTotal      number
    hasPrevious       boolean
    hasNext           boolean
    previous          string|null (nom interne)
    next              string|null (nom interne)
    firstChapter      string   (nom interne)
    hasChapterSeries  boolean

3.2 GET /api/series/:serie/:folder/:name — détail comics
  Champs ci-dessus + :
    displayName, chapterSeriesUrl (/chapters/... | null)
    previousComic, nextComic, firstChapterComic :
      { name, displayName, folder, adminOnly, isChapter, chapter,
        chapterRaw, chapterGroup, pageCount, cover, hasVideo } | null
    pages : inchangé ({ file, type, num })

3.3 GET /api/series/:serie/:folder/:name/chapters — NOUVEAU
  200 :
  {
    "serie": "s1", "folder": "comics", "name": "foo",
    "adminOnly": false, "hasChapterSeries": true,
    "chapters": [
      {
        "name": "foo", "displayName": "foo", "folder": "comics",
        "adminOnly": false, "isChapter": false, "chapter": null,
        "chapterRaw": null, "chapterGroup": "foo",
        "chapterPosition": 1, "chapterTotal": 3, "position": 1,
        "pageCount": 2, "cover": "foo-0001.png", "hasVideo": false,
        "hasPrevious": false, "hasNext": true,
        "previous": null, "next": "foo~ch001",
        "firstChapter": "foo", "hasChapterSeries": true
      }
    ]
  }
  404 chapters_not_found si : groupe inconnu, comics isolé (pas de série
  de chapitres), dossier admin avec reader, série admin-only avec reader.

3.4 GET /api/series/:serie/:folder/:name/suggestions
  Chaque suggestion expose en plus displayName + champs chapitres
  (isChapter, chapter, chapterRaw, chapterGroup, hasPrevious, hasNext,
  firstChapter, hasChapterSeries). Le champ `serie` reste réservé au mode
  global ?from=all-comics (rétro-compat V1.5.5).

3.5 Routes média
  /media/:serie/:folder/:file accepte les 4 formats (parseFilename).
  La résolution realName/realFile passe par le nom interne du Store
  (ex. `foo~ch001`) et le numéro de page. Protection path traversal et
  contrôle admin-only inchangés.


--------------------------------------------------------------------------------
§4 PAGE « SÉRIE DE CHAPITRES »
--------------------------------------------------------------------------------

Route Express : GET /chapters/:serie/:folder/:name
Fichier       : public/chapters.html + public/js/chapters.js
API           : GET /api/series/:serie/:folder/:name/chapters

Sélecteurs stables :
  #back-to-serie      lien retour /serie/:serie
  #chapters-title     titre « Série de chapitres · <nom> »
  #chapters-list      grille des chapitres
  .chapter-card       carte chapitre (data-name, data-position, data-chapter)
  .chapter-position   « Position X / N »
  .chapter-number     « Chapitre 001 » ou « Chapitre original »
  img.thumb           première image du chapitre (URL /media/...)
  #chapters-empty     message si erreur / 404

Tri : ordre de chapitres (base puis chapitres croissants).
Chaque lien vers le lecteur porte data-has-previous/data-first-href si
le chapitre possède un précédent (voir §5).


--------------------------------------------------------------------------------
§5 AVERTISSEMENT « PAS LE PREMIER CHAPITRE »
--------------------------------------------------------------------------------

Fichier partagé : public/js/chapter-modal.js
Chargé sur : public/serie.html, public/chapters.html, public/reader.html

Déclencheur : clic sur <a data-has-previous="true" href="..."> non modifié.
data-first-href : URL du premier comics de la chaîne.

Overlay créé dynamiquement (aucun markup requis) :
  #chapter-warning            overlay [hidden] / visible
  #chapter-warning-title      « Ce comics n'est pas le premier chapitre »
  #chapter-warning-desc       explication
  #chapter-warning-continue   bouton « Continuer quand même »
  #chapter-warning-first      bouton « Lire le premier chapitre »
  #chapter-warning-cancel     bouton « Annuler »

Accessibilité : role=dialog, aria-modal=true, aria-labelledby/describedby,
focus initial sur « Lire le premier chapitre », piège Tab, Échap ferme.
Le parcours direct par URL /reader/... n'affiche pas d'avertissement
(l'avertissement concerne le clic depuis une liste).


--------------------------------------------------------------------------------
§6 ENCADRÉ « CONTINUÉ AVEC LA SUITE »
--------------------------------------------------------------------------------

Emplacement : overlay #end-overlay du lecteur (classic + manwa), dans
.end-columns à côté de .suggestions-panel.

Markup (public/reader.html) :
  #continuation-box      section .continuation-box [hidden si pas de suite]
  #continuation-title    « Continué avec la suite »
  #continuation-link     lien vers le comics suivant
  #continuation-cover    img première page du suivant
  #continuation-name     displayName + « — Chapitre 001 » éventuel

Style : .continuation-box { flex: 0 0 240px; max-width: 260px; }
        .continuation-cover { width: 100%; aspect-ratio: 16 / 9; }
→ la boîte est un rectangle paysage (largeur > hauteur), vérifié en E2E.
Si nextComic est null → #continuation-box reste hidden.
Le lien de continuation n'a pas data-has-previous (pas d'avertissement).


--------------------------------------------------------------------------------
§7 LOGS
--------------------------------------------------------------------------------

logs/app.jsonl — nouvel événement :
  chapter_series_served { serie, folder, name, role, chaptersCount }
Déclenché à chaque GET /api/series/:serie/:folder/:name/chapters réussi.

logs/scan-warnings.log — raisons existantes réutilisées :
  nom_non_conforme, numero_invalide (fichiers préfixés id9_ invalides).


--------------------------------------------------------------------------------
§8 FICHIERS IMPACTÉS
--------------------------------------------------------------------------------

CRÉÉS :
  public/chapters.html
  public/js/chapters.js
  public/js/chapter-modal.js
  docs/CDC_v1.5.6_regex_chapitres.md
  tests/unit/regex-v156.test.js
  tests/unit/chapters.test.js
  tests/integration/chapters.test.js
  tests/e2e/chapters.spec.js

MODIFIÉS :
  package.json / package-lock.json (version 1.5.6)
  src/utils/parseFilename.js   (3 regex + helpers chapitres)
  src/scanner.js               (regroupement chapitres + métadonnées)
  src/store.js                 (chaînes, getChapterSeries, enrichissement)
  src/suggest.js               (métadonnées chapitres suggestions)
  src/routes/api.js            (route /chapters)
  src/app.js                   (route HTML /chapters/:serie/:folder/:name)
  public/serie.html + public/js/serie.js (displayName, data-has-previous)
  public/reader.html + public/js/reader.js (encadré suite, lien série)
  public/js/filter.js          (recherche/tri sur displayName)
  public/css/style.css         (styles chapitres, encadré, modale)
  tests/e2e/server-fixture.js  (fixtures chapitres + route HTML)
  README.MD                    (doc + changelog)

INCHANGÉS (comportement) :
  src/routes/media.js, src/cache.js, src/security.js, src/auth.js,
  src/scrapper/*, public/index.html, public/series.html.


--------------------------------------------------------------------------------
§9 PLAN DE TESTS
--------------------------------------------------------------------------------

tests/unit/regex-v156.test.js
  ✓ PAGE_ID pages 1 / 15 / 498, nom à tirets, lowercase
  ✓ PAGE_ID rejette id ≠ 9 chiffres, zéro de tête, _p absent, ext invalide
  ✓ CHAPITRE valide 009/234, nom à tirets, pages 4-6 chiffres, lowercase
  ✓ CHAPITRE rejette chapitre ≠ 3 chiffres, id ≠ 9, page invalide
  ✓ Namespace id9_ réservé (pas de fallback STANDARD)
  ✓ Priorité CHAPITRE > PAGE_ID
  ✓ STANDARD strictement inchangé
  ✓ Helpers chapterComicName / chapterGroupFromName

tests/unit/chapters.test.js
  ✓ Scanner : PAGE_ID regroupe et trie les pages (1, 15)
  ✓ Scanner : chapitres regroupés par (nom, chapitre)
  ✓ Scanner : chaîne base → chapitres croissants + relations
  ✓ Scanner : chaîne sans base → plus petit chapitre = premier
  ✓ Scanner : comics isolé → hasChapterSeries=false
  ✓ Store : getSerie expose displayName + métadonnées
  ✓ Store : getComics base/chapitre/dernier → previousComic/nextComic
  ✓ Store : getChapterSeries ordre, positions, covers
  ✓ Store : getChapterSeries null si isolé/inconnu
  ✓ Store : filtrage rôle admin-only
  ✓ Store : All Comics agrégé expose les métadonnées
  ✓ Store : cache round-trip conserve les champs
  ✓ Suggest : suggestions exposent displayName + champs chapitres

tests/integration/chapters.test.js
  ✓ GET /api/series/:serie expose chapitres + displayName
  ✓ GET comics chapitre → previousComic/nextComic/chapterSeriesUrl
  ✓ GET dernier chapitre → nextComic null
  ✓ GET PAGE_ID → pages [1, 15]
  ✓ GET /chapters → ordre, positions, covers
  ✓ GET /chapters → 404 comics isolé / inconnu
  ✓ GET /chapters admin → 404 reader / 200 admin
  ✓ Suggestions propagent les champs chapitres
  ✓ Média PAGE_ID 200
  ✓ Média chapitre 200
  ✓ Média chapitre admin 404 reader / 200 admin
  ✓ Média nom malformé id9_ → 404

tests/e2e/chapters.spec.js
  ✓ PAGE_ID affiche <nom> seul et lit 2 pages
  ✓ Nom affiché = <nom> seul pour les chapitres
  ✓ Clic comics de base (sans précédent) → lecteur direct
  ✓ Clic chapitre avec précédent → avertissement avant redirection
  ✓ « Continuer quand même » ouvre le chapitre cliqué
  ✓ « Lire le premier chapitre » ouvre le premier comics
  ✓ « Annuler » reste sur la page série
  ✓ Fin de comics avec suite → encadré visible, nom, 1re image, paysage
  ✓ Clic encadré suite → chapitre suivant
  ✓ Dernier chapitre → encadré masqué, recommandations toujours là
  ✓ Lien « Série de chapitres » dans le lecteur
  ✓ Page série : ordre, positions 1..3, numérotation, covers
  ✓ Page série : clic chapitre avec précédent → avertissement
  ✓ Page série inexistante → message

Non-régression : tous les tests existants (unit + integration + e2e)
restent verts, notamment CACHE_VERSION=4, formats modernes, admin-only,
All Comics, tri aléatoire, manwa, scrapper, auth/sécurité.


--------------------------------------------------------------------------------
§10 MATRICE DE TRAÇABILITÉ
--------------------------------------------------------------------------------

  +------+------------------------------------------------+---------------------------+
  | Exig | Description                                    | Implémentation / Test     |
  +------+------------------------------------------------+---------------------------+
  | R1   | Regex <id>_p<num>-<nom>.<ext>                  | parseFilename             |
  | R2   | <id> 9 chiffres, <num> sans zéro de tête       | PAGED_FILENAME_REGEX      |
  | R3   | Affichage <nom> seul (STANDARD + PAGE_ID)      | displayName + serie.js    |
  | R4   | Regex chapitre <id>_<nom>-<chap3>-<page>.<ext> | CHAPTER_FILENAME_REGEX    |
  | R5   | Chaîne de chapitres par (serie, folder, nom)   | scanner + store           |
  | R6   | Encadré « Continué avec la suite » paysage     | reader.html/js/css        |
  | R7   | Nom de la suite + image 1re page               | nextComic + continuation  |
  | R8   | Avertissement si précédent + 2 boutons         | chapter-modal.js          |
  | R9   | « Lire le premier chapitre » → firstChapter    | firstChapter + data attr  |
  | R10  | Page série de chapitres ordonnée/numérotée     | chapters.html/js + API    |
  | R11  | Non-régression complète                        | npm test                  |
  +------+------------------------------------------------+---------------------------+


--------------------------------------------------------------------------------
§11 CHECKLIST DE RECETTE
--------------------------------------------------------------------------------

FORMATS
  [ ] Un fichier `123456789_p1-moncomics.png` s'affiche comme « moncomics »
  [ ] Plusieurs pages `_p1-`, `_p15-` sont triées 1 puis 15
  [ ] Un id à 8/10 chiffres n'est pas accepté comme PAGE_ID/CHAPITRE
  [ ] Les anciens fichiers `<nom>-0001.png` fonctionnent comme avant

CHAPITRES
  [ ] `<nom>-0001.png` + `<id>_<nom>-001-0001.png` forment une chaîne
  [ ] Le chapitre 001 a un précédent (la base) ; la base n'en a pas
  [ ] Clic chapitre 001 → avertissement (pas de redirection immédiate)
  [ ] « Continuer quand même » ouvre le chapitre cliqué
  [ ] « Lire le premier chapitre » ouvre le premier comics de la chaîne
  [ ] Fin de la base → encadré « Continué avec la suite » + image + lien
  [ ] L'encadré est plus large que haut
  [ ] Dernier chapitre → pas d'encadré de suite, recommandations intactes
  [ ] Lien « Série de chapitres » visible seulement si la page existe
  [ ] Page /chapters/... : chapitres ordonnés, position 1..N, covers
  [ ] Reader : chapitres admin invisibles, médias admin 404
  [ ] Ancien cache v4 / fixtures existantes : aucun crash

NON-RÉGRESSION
  [ ] npm test passe intégralement (unit + integration + e2e)


================================================================================
FIN DU DOCUMENT V1.5.6
================================================================================
