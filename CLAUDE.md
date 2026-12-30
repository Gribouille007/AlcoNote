# CLAUDE.md — Notes pour les contributeurs (humains et IA)

Ce fichier est le briefing rapide pour développer sur AlcoNote : **comment**
coder — architecture, règles transverses, conventions vérifiées par les
tests. Il est chargé à chaque session et reste donc court : le détail de
chaque domaine vit dans un doc dédié, **à lire AVANT de toucher la zone
concernée** (chaque information n'existe qu'à un seul endroit).

| Avant de toucher à… | Lire |
|---|---|
| Tout écran, composant, couleur, typo, animation | `DESIGN.md` (valeurs et intention visuelles) |
| Formulaires, navigation entre onglets, ajout de boisson, sheets/overlays, clavier, Retour système, perf des onglets (Historique) | `docs/ui.md` |
| Familles, prix, recherche, catégories (création, renommage, icônes, couleurs), géolocalisation, caméra | `docs/donnees.md` |
| Charts, BAC (modèle, prévision), sessions, sections de l'onglet Stats, calendrier, carte, Wrapped | `docs/stats.md` (+ `DESIGN.md` § 11 pour la DA du Wrapped) |
| Partage entre amis : moteur, pull/push, même courbe chez tous, proximité, groupes, invitations, comptes et sauvegarde en ligne, Comparer, Classement, pastille favori | `docs/partage.md` (+ `docs/PARTAGE-SETUP.md` pour le backend Supabase) |
| `js/database.js` : schéma Dexie, migrations, import/export, backups ; réglage relu puis réécrit | `docs/base-de-donnees.md` |
| Zoom, barre d'état iOS, orientation portrait | `docs/plateforme.md` |
| Refonte des Stats en quatre vues (pourquoi, choix, calculs corrigés) | `docs/stats-quatre-vues.md` |
| Refonte de l'Historique : Sessions, Journal, page d'une session (pourquoi, choix) | `docs/historique-refonte.md` |
| Fiches de travail validées (backlog) et leurs prompts | `docs/AlcoNote-prompts.md` |
| Évolutions v4 (alcoolémie, calibration, sauvegarde, anglais, compagnons) et règles qu'elles lèvent | `docs/cahier-des-charges-v4.md` |
| Avant de pousser | `docs/tests-manuels.md` (parcours de la zone touchée) |

`README.md` donne la vue produit.

**Documentation à jour.** Tout changement (comportement, écran,
texte, calcul, donnée, helper ou fichier cité, règle, test) met à jour dans le
même commit chaque document qui en parle : le doc de la zone (tableau
ci-dessus), `docs/tests-manuels.md` si un parcours change, `README.md` si
l'utilisateur le voit, ce fichier si une règle ou un nom cité change, et une
ligne au journal de `docs/AlcoNote-prompts.md`. Avant de pousser : `grep` des
noms supprimés ou renommés dans `*.md`. Un changement sans sa doc n'est pas fini.

Source de vérité unique de la DA : le code (`proto/shared.jsx` `THEMES`/
`MOTION`/`CAT_DEFAULT`, `proto/stats-charts.jsx` `CHART`). `DESIGN.md` en est
une copie commentée, verrouillée par `unit-design-doc.test.js` : changer un
token ⇒ mettre `DESIGN.md` à jour dans le même commit (sinon le test casse).

## En 30 secondes

- PWA monolithique servie statiquement (Netlify), pas de bundler.
- UI : React 18 (UMD) + JSX précompilé via Babel, exposé sur `window`.
- Données : IndexedDB via Dexie 3, helper `window.dbManager`.
- Source UI : `proto/*.jsx` → build → `proto/dist/*.js` chargé par
  `index.html`.

### Carte des fichiers

| Fichier | Contenu |
|---|---|
| `proto/i18n.jsx` | Langue : `STRINGS.fr`/`STRINGS.en` (tout texte affiché), `t`/`tn`, `useLang`, `setLang`, `langList`, `fmtDecimal` — chargé avant `shared` |
| `proto/shared.jsx` | Tokens (`THEMES`/`T`, `MOTION`, `CAT`), `Ic`/`SvgIcon`, primitives de formulaire, `SheetOverlay` + gestes, `Confirm`/`Toast`, formatteurs, garde-fous (zoom, orientation, Retour) |
| `proto/data.jsx` | Providers/hooks de données, mutations, familles, recherche tolérante, favoris, prix, géolocalisation |
| `proto/stats-charts.jsx` | `CHART` + primitives SVG + helpers anti-collision |
| `proto/stats.jsx` | Agrégats, sections BAC (jauge, projection), registres `STATS_TABS` / `STATS_SECTIONS`, `StatsTab`, `Card`/`StatCell`/`StatSection`… |
| `proto/bac-engine.jsx` | Moteur d'alcoolémie unique : constantes du modèle, `simulateBac`, `computeBACSessions` / `computeBacOverTime` / `computeBacForecast`, calibration de β par éthylotest — chargé avant `stats` |
| `proto/stats-map.jsx` | Section Carte (`MapSection`, Leaflet à la demande, tuiles OSM) — chargée avant `stats` |
| `proto/companions.jsx` | Compagnons de soirée : helpers purs (`companionStats`, `companionMemory`, `companionSuggestions`…), `CompanionPicker` (« Avec qui ? »), pastilles d'une session, section Stats, bandeau Souvenir, réglages — chargé avant `stats` |
| `proto/categories.jsx` | Onglet Catégories (rail de filtres, liste des boissons, favoris, `EditCategorySheet`) |
| `proto/history.jsx` | Onglet Historique : vues Sessions et Journal, recherche, calendrier, balayage, rendu au défilement |
| `proto/sessions.jsx` | Carte d'une session (Historique), « Modifier la session », page d'une session |
| `proto/modals.jsx` | `AddDrinkSheet`, `ScannerSheet`, `DrinkDetailSheet`, `EditEntrySheet`, `EditFamilySheet`… |
| `proto/wrapped.jsx` | Wrapped : `WRAPPED_STYLE` (toute sa DA), cartes pures `build*Card`, vue stories, export image canvas |
| `proto/share.jsx` | Moteur de partage (`shareEngine`, transports, `sharedPool`) |
| `proto/account.jsx` | Compte (`accountEngine` : connexion, liaison de l'ancienne identité anonyme, sauvegarde en ligne différentielle), `AccountPanel`, `AccountSettings` |
| `proto/friends.jsx` / `compare.jsx` / `leaderboard.jsx` | Onglet Amis, Comparer, Classement |
| `proto/app.jsx` | `AppShell` (en-tête, barre d'onglets et « + », tiroir Paramètres), boot |
| `js/database.js` | Dexie : schéma, migrations, import/export, backups |
| `js/scanner/` | Scan code-barres (`BarcodeDetector`, sinon décodeur EAN/UPC local) + lookup produit (OpenFoodFacts) |
| `js/share-config.js` | Choix du transport de partage (mock / Supabase) |
| `supabase/schema.sql` | Tables, RLS et RPC du partage (idempotent) |
| `sw.js` | Service worker (cache versionné) |

**Ordre de chargement** (`index.html`, scripts `defer` exécutés dans
l'ordre) : React/ReactDOM/Dexie → `js/*` → `i18n` → `shared` → `data` →
`stats-charts` → `categories` → `history` → `bac-engine` → `stats-map` → `companions` → `stats` → `sessions` → `share` →
`account` → `friends` → `compare` → `leaderboard` → `modals` → `wrapped` → `app`. Un fichier ne peut
utiliser AU CHARGEMENT (top-level) que les globaux des fichiers précédents ;
dans un composant (exécuté après le boot), tout est disponible.

**Ajouter un fichier `proto/x.jsx`** : `<script defer src="proto/dist/x.js">`
à sa place dans `index.html` (après les fichiers dont il utilise les
globaux au chargement) + entrée dans `STATIC_FILES` de `sw.js` + bump de
version du SW. Les deux premiers sont vérifiés par static-checks ; le bump,
non — ne pas l'oublier.

**Ajouter un domaine externe** (API, CDN) : l'autoriser dans la CSP
(`<meta http-equiv="Content-Security-Policy">` d'`index.html`, `connect-src`
/ `script-src`…) — sinon l'appel est bloqué en silence — et, s'il est appelé
en network-first par le SW, passer par `fetchWithTimeout` (cf. § Service
worker).

## Direction artistique (DA)

**Tout ce qui est implémenté respecte la DA existante** (valeurs et
intention : `DESIGN.md`). Aucun nouveau composant, écran, card ou bouton ne
doit s'en écarter. Si une teinte, un token ou une primitive manque, on
l'ajoute au système (`shared.jsx`, + sa ligne dans `DESIGN.md`) puis on
l'utilise — jamais de valeur en dur. Les règles d'implémentation :

- **Couleurs** : exclusivement via `T.*`. Aucun littéral `#hex`,
  `rgb()`, ni `oklch(...)` inline dans les composants (static-checks). Les
  exceptions sont centralisées et nommées : `THEMES`, `CAT_DEFAULT`,
  `BAC_LEVELS` (stats.jsx), `bacZoneColor` (stats-charts.jsx).
- **Couleurs de catégorie** : `catColor`/`catBg`/`defaultCatHue`
  canonicalisent le nom en interne (`canonicalCat`) — jamais de lookup
  `CAT[nom brut]`. La palette vit dans le registre module `CAT` (muté
  par `applyCatHueOverrides`), invisible pour React : **tout composant
  qui appelle `catColor()`/`catBg()` appelle AUSSI `useCatPalette()`**.
  OBLIGATOIRE pour un composant `React.memo` (sinon le memo bloque le
  repaint quand l'utilisateur change une teinte) ;
  vérifié par static-checks.
- **Bascule de thème** : `T` est un objet **muté en place** par `setTheme()`
  — invisible pour React, exactement comme le registre `CAT`. **Tout
  composant `React.memo` qui lit un token `T.*` appelle `useTheme()`**
  (sinon ses props n'ayant pas bougé, il garde les couleurs de l'ancien
  thème : le bug « le mode sombre laisse des éléments clairs ») ; vérifié
  par static-checks. Les surfaces HORS React (fond `<html>`, widgets
  natifs via `color-scheme`, `<meta name="theme-color">`) passent toutes
  par `syncThemeToDocument()` — source unique.
- **Langue (fr/en)** : AUCUN texte affiché (JSX, `aria-label`, toasts,
  confirmations, canvas du Wrapped) en dur — `t('clé', { x })` / `tn(clé, n)`
  et la clé dans les DEUX dictionnaires de `proto/i18n.jsx`, mêmes
  paramètres (test de parité). `I18N.lang` est muté en place comme `T` :
  **tout `React.memo` qui appelle `t()` appelle `useLang()`**. Une
  constante évaluée au chargement n'appelle jamais `t()` : getter
  (`get label() { return t('…'); }`) ou `langList(nom)`. Nombres via
  `fmtDecimal`, locale Intl via `langLocale()`. Vérifié par static-checks
  (prose française hors dictionnaire, marqueur `i18n-ignore` pour les
  données) ; détail : `docs/ui.md` § Langue.
- **Surfaces, typo, rayons, espacements** : appliquer les échelles de
  `DESIGN.md` (§ 3 typo, § 5 layout, § 6 profondeur) — pas de valeur hors
  échelle (`padding: 13`, rayon inventé). Polices via `fontSans` (défaut),
  `fontSerif` *italic* (chiffres clés, titres expressifs), `fontNum` (tout
  nombre tabulaire) ; `fontFamily: 'inherit'` sur `<button>` et `<input>`.
- **Composition** : réutiliser `Card`, `StatCell`, `StatSection`,
  `StatRow`, `DeltaBadge`, `Stars`, `Pill`, `BacPill`, `ScopeChip`,
  `SvgIcon` plutôt que recréer un conteneur. Besoin d'une variante (ex. stat
  card « iconifiée ») ⇒ ajouter une prop à la primitive, jamais un clone.
- **Icônes** : toujours via `<SvgIcon icon={Ic.xxx} size={N} />`. Ne
  jamais inliner un `<svg>` ad-hoc — l'ajouter à `Ic` dans
  `shared.jsx` (static-checks ; seuls `Ic`, les charts et la carte en
  contiennent).
- **Boutons** : `border: 'none'`, `fontFamily: 'inherit'`, `cursor:
  'pointer'`, `padding: 0` quand reset ; reset complet via le spread
  `...ghostButton` quand transparent.
- **Formulaires** : primitives partagées uniquement (signatures : `docs/ui.md`) :
  `FieldGroup`, `inputBaseStyle()` / `inputS()`, `NumberField`,
  `CategoryChips`, `UnitToggle`, `RatingField`, `TimeField` ; choix
  exclusif entre 2 à 4 options : `Segmented`.
- **Champs numériques** : TOUT champ attendant un nombre passe par
  `<NumberField>` — jamais un `<input type="number">` (qui rejette la
  virgule sur de nombreux claviers ; static-checks). `NumberField` force le
  pavé numérique mobile (`inputMode="decimal"`) et accepte le point **ou**
  la virgule. Son state reste une *string* ; convertir avec
  `parseDecimal(str)` (virgule→point, `NaN` si vide/invalide) au submit.
- **Animations** : uniquement les keyframes déjà injectées dans `shared.jsx`
  (`fade`/`fadeOut`, `alcoChartIn`, `slideRight`, `slideLeft`, `scaleIn`/`dialogOut`, `pulse`,
  `alcoRise`, les trajets de sheet `sheetInUp`/`sheetInLeft`/`sheetInRight`
  et `sheetOutDown`/`sheetOutLeft`/`sheetOutRight`, le voile `scrimOut`,
  les pages `pageIn`/`pageOut`, `toastIn`/`toastOut`), et durées/courbes
  **uniquement via `MOTION`** (`fast` = toute SORTIE, `base` =
  micro-entrées, `page`/`sheet` = trajets longs ; `easeOut` pour ce qui
  ARRIVE, `easeIn` pour ce qui PART) — jamais une durée en dur. Jamais de
  rebond. Seuls `transform` et `opacity` s'animent (compositeur) — pas de
  `left`/`width`/`height` pour un mouvement. Entrée de liste en cascade via
  `staggerStyle(index)` — n'anime que les 13 premiers items (cf. `docs/ui.md`
  § Onglets persistants). Toute fermeture de sheet/vue passe par `useSheetClose`
  (cf. `docs/ui.md` § Sheets) — jamais de démontage sec d'un overlay. Vue « page » :
  `pageAnimation(closing, reduced)`, jamais la chaîne recomposée à la main.
  `prefers-reduced-motion` respecté partout.
- **Retour tactile** : `usePressScale()` — spreader `{...press.handlers}`
  (pose `data-press` + les pointer handlers). Piloté par l'attribut
  `data-pressed` + CSS : AUCUN state React (un tap ne re-rend rien), et un
  tap sur un contrôle imbriqué n'enfonce pas son conteneur. Les `<button>`
  hors `usePressScale` ont un retour d'opacité global (`:active`). Ne
  jamais réintroduire un `useState(pressed)`.
- **Gestes** : tout geste suit le doigt en écrivant le `transform`
  directement dans le style (jamais un `setState` par `pointermove`),
  décide au LÂCHER sur la position ET l'élan (helpers purs testés :
  `shouldDismissSheet`, `swipeShouldCommit`, `projectMomentum`,
  `rubberBand`), et repart de la position courante (keyframes de sortie
  SANS `from`). `haptic()` uniquement aux moments qui comptent.
- **Charts** : tous via les primitives de `stats-charts.jsx`
  (`SvgBarChart`, `SvgDonut`, `SvgLineChart`, `SvgBACProjection`,
  `SvgSessionCurve`, `SvgSessionSpark`, `SvgHistogram`, `SvgCalendarHeatmap`). Géométrie/typo/
  dash exclusivement via le spec **`CHART`** ; labels d'axe via
  `thinnedAxisLabels`, annotations via `resolveLaneLabels` (deux textes
  ne se chevauchent JAMAIS) ; toujours `useChartScrubber` +
  `<ChartTooltip>` pour la scrub/tooltip — jamais d'overlay HTML.
  Recette complète : `docs/stats.md` § « Charts — construire une figure parfaite ».
- **Confirmations** : `Confirm.ask({...})`, jamais `window.confirm`
  (static-checks).
- **Toasts** : `Toast.show(msg, { undo })`, jamais `alert` ni d'alerte
  custom ; échec d'une action sans formulaire : `.catch(toastError)`.
- **Accessibilité** : tout contrôle reste clavier-accessible (`role`,
  `aria-label` via `t()`, en français et en anglais, `tabIndex` au besoin) ;
  cibles tactiles ≥ 40 px.

Avant de pousser un nouveau composant : relire la liste ci-dessus en
diagonale, vérifier les deux thèmes. Une couleur en dur ou un `<svg>`
inline est un bug DA.

## Workflow build

```bash
npm install        # première fois
npm run build      # compile tous les .jsx
npm run watch      # mode watch
```

`tools/build.js` itère sur `proto/*.jsx` et écrit `proto/dist/*.js`
avec un en-tête « AUTO-GENERATED ». **Ne jamais éditer** les fichiers
sous `proto/dist/` — ils sont régénérés à chaque build.

## Tests automatisés

```bash
npm test           # build (pretest) + toute la suite node --test
npm run test:unit  # unitaires purs + DB + checks statiques (rapide)
npm run test:app   # intégration jsdom (app complète)
```

La suite vit dans `tools/tests/*.test.js` (runner natif `node:test`,
Node ≥ 20, zéro framework) :

- **Unitaires purs** (`unit-*.test.js`) : helpers de `shared`/`data`/
  `stats` chargés depuis `proto/dist/` avec des stubs globaux minimaux
  (`helpers/stub-globals.js`). La recherche tolérante et les helpers de
  rendu de l'Historique vivent dans `unit-search.test.js`.
- **DB** (`db*.test.js`) : `js/database.js` sur `fake-indexeddb`
  (conversions d'unités, settings, migrations v4→…→v8, `events`,
  outbox de la sauvegarde différentielle, import/export, lectures ratées).
- **Intégration** (`app-*.test.js`) : la vraie app compilée bootée sous
  jsdom + fake-indexeddb + transport de partage mock
  (`helpers/boot-app.js`). Toujours appeler `cleanup()` dans `after()`
  (ferme la fenêtre jsdom → purge les intervalles 60 s BAC/share).
  L'app ne crée aucune catégorie : `bootApp()` crée Bière/Vin/Spiritueux/
  Cocktail/Autre AVANT le montage (option `categories`, `[]` = vrai
  premier lancement, cf. `app-first-run.test.js`). Tout test qui dépend de
  l'heure fixe l'horloge : `bootApp({ now })` puis `ctx.setClock(ms)`, ou
  `nowMs` pour un helper pur — jamais l'heure réelle (échecs aléatoires).
- **Checks statiques** (`static-checks.test.js`) : opérationnalisent les
  règles de ce fichier — lint DA (couleurs en dur, `<input type="number">`,
  `<svg>` inline, `window.confirm`/`alert`, `useTheme()`/`useCatPalette()`
  dans les `React.memo`, aucune taille/dash en dur dans les charts,
  `DeltaBadge` dans le flux), conventions (`Object.assign(window`, un
  `dist` par `.jsx`, chaque bundle chargé par `index.html`), `sw.js`
  (triple version identique, `STATIC_FILES` ⊇ scripts locaux et bundles,
  shell en cache), plateforme (portrait, zoom, barre d'état iOS, tuiles sans
  clé), partage (invitations sans expiration, RPC définies et grantées,
  horodatage serveur, RLS des UPDATE, bans, écritures bornées), gel textuel des formules
  et des messages de jauge (fr + en), onglets mémoïsés, langue (aucune
  prose française hors `i18n.jsx`, `useLang()` dans les `React.memo`,
  pluriels via `tn`).
- **Langue** (`unit-i18n.test.js`, `app-english.test.js`) : parité des
  dictionnaires, `t`/`tn`/`resolveLang`, app bootée en anglais
  (`bootApp({ languages: ['en-US'] })` ; défaut `fr-BE`) sans mot français.
- **Backend SQL** (`sql-scenarios.test.js` → `supabase/tests/run.sh`,
  aussi `npm run test:sql`) : rejoue `supabase/schema.sql` deux fois
  (idempotence) sur un PostgreSQL jetable puis `scenarios.sql` (expulser,
  bannir, RLS, bornage, proximité, sauvegarde différentielle et `backup_summary`). Ignoré si PostgreSQL n'est pas installé — à lancer
  avant tout changement de `schema.sql` appliqué en prod.
- **DA documentée** (`unit-design-doc.test.js`) : `DESIGN.md` documente
  chaque token de `THEMES` et ses valeurs complètes, `MOTION`, les polices
  et `CAT_DEFAULT` sont identiques au code.

**Navigateur réel** : `npm run test:e2e` (Playwright, `tools/e2e/`, hors
`npm test`) — six parcours × 320/430 px × deux thèmes, cf.
`docs/tests-manuels.md`. À lancer quand on touche à ces parcours.
Performance : `npm run perf` (banc hors PWA, mesures de référence et
limites dans `docs/ui.md` § Banc de performance).

Un check statique qui casse = une règle de ce fichier enfreinte : corriger
le code, ne jamais assouplir le check pour passer (sauf changement de règle
voulu, reporté ici dans le même commit).

Toute nouvelle feature doit arriver avec ses tests ; `npm test` doit
être vert avant de pousser.

## Conventions

### Composants

- Chaque `.jsx` se termine par
  ```js
  Object.assign(window, { ComponentA, helperB, ... });
  ```
  pour exposer ses symboles (les autres fichiers les consomment via
  `window` puisqu'il n'y a pas de modules).
- `React`, `ReactDOM` et tous les helpers exposés sont en globaux : un même
  nom déclaré dans deux fichiers écrase l'autre en silence (static-checks).
- Aucune dépendance externe nouvelle : les seules sont React/ReactDOM/Dexie
  et Leaflet (+ markercluster, leaflet.heat ; chargé à la demande par
  `MapSection`) hébergés dans `assets/vendor/`, les polices Geist, Geist Mono
  et Instrument Serif hébergées dans `assets/fonts/` (OFL),
  le SDK Supabase
  (partage). Pas de framework CSS : styles inline + tokens.


### Données

`proto/data.jsx` expose les données via des contexts (cf. § Données
partagées via Contexts) :
- Lecture : `useCategories()`, `useDrinks()`, `useRatings()`,
  `useSettings()`, `useFamilies()`, `useEvents()`, `usePeople()` ; icônes/couleurs de catégorie via
  `CategoryIconsContext` / `CategoryColorsContext` (`<CategoryGlyph>`,
  `useCatPalette()`). Abonnement fin à un canal : `useDataVersion([...])`.
  `useDrinks()` : `drinks` = ce qui compte (chiffres), `all` = tout le journal.
- Mutations : `addDrink`, `updateDrink`, `deleteDrink`,
  `deleteDrinkWithSnapshot`, `addCategory`, `ensureCategory`,
  `renameCategory`, `deleteCategory(id, { reassignTo })`, `updateFamily`,
  `deleteFamily`, `setCategoryIcon`, `setCategoryColor`. Toutes appellent
  `dataBus.bump(canal)` après écriture — une écriture qui ne bumpe pas
  n'est vue par personne.
- Une "famille" est un groupe de boissons partageant
  `(name, quantity, unit, alcoholContent)` — la **catégorie n'entre pas**
  dans la clé (cf. `buildFamilies`), donc l'`id` de famille est stable
  même quand on change sa catégorie. La modification d'une *entrée* (un
  drink unique) ne propage pas, alors que `updateFamily` cascade sur tous
  les drinks de la même famille — et, pour le nom et la catégorie, sur les
  autres contenances passées en `siblings` (`siblingFamilies`).

Déplacer une famille, prix intelligent, recherche tolérante, catégories,
géolocalisation : `docs/donnees.md`.

### Données partagées via Contexts

Pour éviter que chaque tab refasse son propre `db.getAll*()` à
chaque `dataBus.bump()`, les hooks de données sont **hoistés** à
la racine de `<App/>`, un provider par canal (`DrinksProvider`,
`RatingsProvider`, `CategoriesProvider`, `SettingsProvider`,
`EventsProvider`, `PeopleProvider`… dans `data.jsx`). Les hooks
(`useDrinks()`, `useEvents()`…) ne font que `React.useContext(...)`.
Un nouveau composant qui consomme ces données ne
déclenche **pas** de fetch IndexedDB : même référence partout.

`<FamiliesContext>` complète le dispositif : `buildFamilies(drinks,
ratings)` n'est calculé **qu'une seule fois** dans `AppShell` puis
exposé via le context. `CategoriesTab`, `HistoryTab` et
`DrinkDetailSheet` consomment via `useFamilies()` au lieu de
rebuilder la map à chaque bump.


### Formules gelées

Les méthodes de calcul des stats sont **verrouillées par deux verrous**
et ne changent JAMAIS silencieusement :
1. `tools/tests/unit-formulas.test.js` — gel des constantes
   (moteur v4 : `BAC_BETA0` 100, `BAC_KA_*` 7/4/2, `BAC_KM` 100,
   `BAC_SOBER` 50, `DRINK_MAX_OPEN_H` 4, `FORECAST_MIN_ELAPSED_H` 1 h,
   `LIVE_*` (traîne 30 min, 48 h affichées, 7 j simulés), `CURVE_BEND` 0,5, équations de Watson, calibration
   `CALIB_*` 45 min / 1 h 30 / 200 mg/L / 3 mesures / 1 h / pente 50–300,
   `BETA_CALIB_*` 80–250, facteurs `BREATH_UNITS` 2000/1000/1055/10000,
   `widmarkR` 0.68/0.55, `BAC_LEGAL_LIMIT` 500, `BAC_RECORD_MIN` 200, `DEFAULT_WEIGHT_KG` 70,
   `ETHANOL_DENSITY_G_PER_ML` 0.789, `toCl` 4 unités) + **valeurs en
   or** sur scénarios fixes (grammes exacts, bolus analytique, session
   scriptée à 3 verres, prévision avec ETA, calibration d'une série,
   bornes et messages verbatim
   de `bacLevel`, résumé Dépenses…).
2. `static-checks.test.js` — gel TEXTUEL : les déclarations littérales
   (`const BAC_BETA0 = 100;`…) doivent exister verbatim dans les
   sources.

Si un test de gel échoue : c'est soit un bug à corriger, soit un
changement de formule VOULU — auquel cas mettre à jour **les deux
verrous dans le même commit**, en expliquant le pourquoi dans le
message. Les calculs affichés par les sections vivent dans des helpers
purs exportés (`computeSpendingSummary`, `meanSessionBac`, `peakIndex`,
`sessionGapStats`, `soberDaysInRange`, `pctBourreAllTime`…) — ne jamais
ré-enfouir un calcul dans le JSX d'un composant (il deviendrait
intestable).


## Service worker

`sw.js`. À chaque modif de fichier statique, **bumper** la triple
constante `CACHE_NAME / STATIC_CACHE / DYNAMIC_CACHE` et la liste
`STATIC_FILES` si on ajoute un script.

**Réseau lent ≠ hors-ligne** : sur un wifi mourant, `fetch()` peut
pendre 30-60 s. Le **lancement** (navigation vers `/` ou `/index.html`)
est servi depuis le shell en CACHE (`shellFirst`) : le shell est versionné
avec le SW, donc cohérent avec les scripts en cache, et la mise à jour
passe par le cycle du SW : aucune attente réseau au démarrage,
même en wifi faible. Polices et Leaflet sont locaux et précachés (`STATIC_FILES`). Toute stratégie network-first
restante passe par `fetchWithTimeout` — navigations hors shell (ou 1re
visite sans cache) bornées à `NAVIGATION_TIMEOUT_MS` (3,5 s),
API tierce (OpenFoodFacts seule, `productFirst`) à 4,5 s → repli cache puis
réponse 503 JSON ; géocodage, tuiles et Supabase restent hors du cache.
Ne jamais ajouter un `fetch()` nu
dans un chemin network-first.

### Version affichée dans Paramètres

La ligne « AlcoNote · vX.Y.Z » du tiroir Paramètres est **lue
dynamiquement** depuis le SW en exécution via
`navigator.serviceWorker.controller.postMessage({type:'GET_VERSION'})`.
Le hook `useSWVersion()` (dans `shared.jsx`) en extrait le suffixe
`vX.Y.Z` du `CACHE_NAME`. **Source unique de vérité : `sw.js`.** Pas
besoin de toucher au footer côté React quand on bump une version —
il suivra automatiquement la nouvelle valeur dès activation du
nouveau SW. Sans SW (preview `file://`), le footer affiche `—`.


## Ce qu'il NE faut pas faire

- Ajouter de la logique business directement dans `proto/dist/*.js`
  (sera écrasé au prochain build).
- Bypass le service worker en cassant la liste de cache.
- Importer un nouveau bundler (ex. Vite, Webpack) sans en discuter —
  l'archi statique est volontaire pour Netlify.
- Pousser des secrets : pas de clés API, pas de tokens, jamais (la clé
  Supabase `anon` est l'exception publique ; **jamais** `service_role`).
- Faire écrire le moteur de partage dans les tables perso
  (`drinks/categories/ratings/settings/events/people`) : il n'écrit QUE dans
  `sharedPool` / `shareOutbox`. Il ne publie jamais `drinks.with` (compagnons),
  les vomis ni les mesures d'éthylotest.
- Calculer le taux d'un ami sans `memberBac` (`share.jsx`), ou ajouter un
  paramètre au modèle sans le publier : chacun verrait une autre courbe.
- Baisser / réutiliser un numéro de version Dexie, ou drop une table
  pleine sans snapshot `backups` préalable (= risque de perte de données).
