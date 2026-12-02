# CLAUDE.md — Notes pour les contributeurs (humains et IA)

Ce fichier est le briefing rapide pour développer sur AlcoNote : **comment**
coder (architecture, conventions, règles vérifiées par les tests). Lire
aussi :
- `README.md` — la vue produit ;
- `DESIGN.md` — **à quoi ça ressemble** : valeurs des tokens, échelles typo/
  rayons/espacements, rôles des couleurs, intention visuelle. **À lire avant
  tout travail d'UI.** Ce fichier-ci n'en recopie AUCUNE valeur.
- `docs/PARTAGE-SETUP.md` — configuration Supabase du partage.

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
| `proto/shared.jsx` | Tokens (`THEMES`/`T`, `MOTION`, `CAT`), `Ic`/`SvgIcon`, primitives de formulaire, `SheetOverlay` + gestes, `Confirm`/`Toast`, formatteurs, garde-fous (zoom, orientation, Retour) |
| `proto/data.jsx` | Providers/hooks de données, mutations, familles, recherche tolérante, favoris, prix, géolocalisation |
| `proto/stats-charts.jsx` | `CHART` + primitives SVG + helpers anti-collision |
| `proto/stats.jsx` | Moteur BAC/sessions, agrégats, registre `STATS_SECTIONS`, `StatsTab`, `Card`/`MiniStat`/`StatSection`… |
| `proto/categories.jsx` | Onglet Catégories (grille, drill-down, favoris, `EditCategorySheet`) |
| `proto/history.jsx` | Onglet Historique (jours, balayage, rendu au défilement) |
| `proto/sessions.jsx` | Historique « Par session », noms, page d'une session |
| `proto/modals.jsx` | `AddDrinkSheet`, `ScannerSheet`, `DrinkDetailSheet`, `EditEntrySheet`, `EditFamilySheet`… |
| `proto/share.jsx` | Moteur de partage (`shareEngine`, transports, `sharedPool`) |
| `proto/friends.jsx` / `compare.jsx` / `leaderboard.jsx` | Onglet Amis, Comparer, Classement |
| `proto/app.jsx` | `AppShell` (onglets, en-tête, FAB, tiroir Paramètres), boot |
| `js/database.js` | Dexie : schéma, migrations, import/export, backups |
| `js/scanner/` | Scan code-barres (Quagga injecté à la demande) + lookup produit (OpenFoodFacts) |
| `js/share-config.js` | Choix du transport de partage (mock / Supabase) |
| `supabase/schema.sql` | Tables, RLS et RPC du partage (idempotent) |
| `sw.js` | Service worker (cache versionné) |

**Ordre de chargement** (`index.html`, scripts `defer` exécutés dans
l'ordre) : React/ReactDOM/Dexie → `js/*` → `shared` → `data` →
`stats-charts` → `categories` → `history` → `stats` → `sessions` → `share` →
`friends` → `compare` → `leaderboard` → `modals` → `app`. Un fichier ne peut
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

## Direction artistique (DA) — règle absolue

**Tout ce qui est implémenté DOIT respecter la DA existante** (valeurs et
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
  repaint quand l'utilisateur change une teinte — bug historique) ;
  vérifié par static-checks.
- **Bascule de thème** : `T` est un objet **muté en place** par `setTheme()`
  — invisible pour React, exactement comme le registre `CAT`. **Tout
  composant `React.memo` qui lit un token `T.*` appelle `useTheme()`**
  (sinon ses props n'ayant pas bougé, il garde les couleurs de l'ancien
  thème : le bug « le mode sombre laisse des éléments clairs ») ; vérifié
  par static-checks. Les surfaces HORS React (fond `<html>`, widgets
  natifs via `color-scheme`, `<meta name="theme-color">`) passent toutes
  par `syncThemeToDocument()` — source unique.
- **Surfaces, typo, rayons, espacements** : appliquer les échelles de
  `DESIGN.md` (§ 3 typo, § 5 layout, § 6 profondeur) — pas de valeur hors
  échelle (`padding: 13`, rayon inventé). Polices via `fontSans` (défaut),
  `fontSerif` *italic* (chiffres clés, titres expressifs), `fontNum` (tout
  nombre tabulaire) ; `fontFamily: 'inherit'` sur `<button>` et `<input>`.
- **Composition** : réutiliser `Card`, `MiniStat`, `StatSection`,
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
- **Formulaires** : primitives partagées uniquement (cf. § Formulaires) :
  `FieldGroup`, `inputBaseStyle()` / `inputS()`, `NumberField`,
  `CategoryChips`, `UnitToggle`, `RatingField`, `TimeField`.
- **Champs numériques** : TOUT champ attendant un nombre passe par
  `<NumberField>` — jamais un `<input type="number">` (qui rejette la
  virgule sur de nombreux claviers ; static-checks). `NumberField` force le
  pavé numérique mobile (`inputMode="decimal"`) et accepte le point **ou**
  la virgule. Son state reste une *string* ; convertir avec
  `parseDecimal(str)` (virgule→point, `NaN` si vide/invalide) au submit.
- **Animations** : uniquement les keyframes déjà injectées dans `shared.jsx`
  (`fade`, `slideRight`, `slideLeft`, `scaleIn`/`dialogOut`, `pulse`,
  `alcoRise`, les trajets de sheet `sheetInUp`/`sheetInLeft`/`sheetInRight`
  et `sheetOutDown`/`sheetOutLeft`/`sheetOutRight`, le voile `scrimOut`,
  les pages `pageIn`/`pageOut`, `toastIn`/`toastOut`), et durées/courbes
  **uniquement via `MOTION`** (`fast` = toute SORTIE, `base` =
  micro-entrées, `page`/`sheet` = trajets longs ; `easeOut` pour ce qui
  ARRIVE, `easeIn` pour ce qui PART) — jamais une durée en dur. Jamais de
  rebond. Seuls `transform` et `opacity` s'animent (compositeur) — pas de
  `left`/`width`/`height` pour un mouvement. Entrée de liste en cascade via
  `staggerStyle(index)` — n'anime que les 12 premiers items (cf. § Onglets
  persistants). Toute fermeture de sheet/vue passe par `useSheetClose`
  (cf. § Sheets) — jamais de démontage sec d'un overlay. Vue « page » :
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
  `SvgBACForecast`, `SvgHistogram`, `SvgCalendarHeatmap`). Géométrie/typo/
  dash exclusivement via le spec **`CHART`** ; labels d'axe via
  `thinnedAxisLabels`, annotations via `resolveLaneLabels` (deux textes
  ne se chevauchent JAMAIS) ; toujours `useChartScrubber` +
  `<ChartTooltip>` pour la scrub/tooltip — jamais d'overlay HTML.
  Recette complète : § « Charts — construire une figure parfaite ».
- **Confirmations** : `Confirm.ask({...})`, jamais `window.confirm`
  (static-checks).
- **Toasts** : `Toast.show(msg, { undo })`, jamais `alert` ni d'alerte
  custom.
- **Accessibilité** : tout contrôle reste clavier-accessible (`role`,
  `aria-label` en français, `tabIndex` au besoin) ; cibles tactiles ≥ 40 px.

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
  (conversions d'unités, settings, migrations v4→v5, import/export).
- **Intégration** (`app-*.test.js`) : la vraie app compilée bootée sous
  jsdom + fake-indexeddb + transport de partage mock
  (`helpers/boot-app.js`). Toujours appeler `cleanup()` dans `after()`
  (ferme la fenêtre jsdom → purge les intervalles 60 s BAC/share).
  L'app ne crée aucune catégorie : `bootApp()` crée Bière/Vin/Spiritueux/
  Cocktail/Autre AVANT le montage (option `categories`, `[]` = vrai
  premier lancement, cf. `app-first-run.test.js`).
- **Checks statiques** (`static-checks.test.js`) : opérationnalisent les
  règles de ce fichier — lint DA (couleurs en dur, `<input type="number">`,
  `<svg>` inline, `window.confirm`/`alert`, `useTheme()`/`useCatPalette()`
  dans les `React.memo`, aucune taille/dash en dur dans les charts,
  `DeltaBadge` dans le flux), conventions (`Object.assign(window`, un
  `dist` par `.jsx`, chaque bundle chargé par `index.html`), `sw.js`
  (triple version identique, `STATIC_FILES` ⊇ scripts locaux et bundles,
  shell en cache), plateforme (portrait, zoom, barre d'état iOS, tuiles sans
  clé), partage (invitations sans expiration, RPC définies et grantées,
  horodatage serveur), gel textuel des formules, onglets mémoïsés.
- **DA documentée** (`unit-design-doc.test.js`) : `DESIGN.md` documente
  chaque token de `THEMES` et ses valeurs complètes, `MOTION`, les polices
  et `CAT_DEFAULT` sont identiques au code.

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
- `React`, `ReactDOM` et tous les helpers exposés sont en globaux.
- Aucune dépendance externe nouvelle : les seules sont React/ReactDOM/Dexie
  (unpkg), les polices Google (Geist, Geist Mono, Instrument Serif — dans
  `index.html`), Leaflet chargé à la demande depuis `MapSection`, Quagga
  injecté à la demande par `js/scanner/camera-scanner.js`, le SDK Supabase
  (partage). Pas de framework CSS : styles inline + tokens.

### Formulaires (primitives partagées)

Définies dans `shared.jsx` (chargé en premier, donc disponibles partout) :

- `NumberField({ value, onChange, placeholder='—', step, allowDecimal=true,
  style, ariaLabel, suffix, onBlur })` : input numérique
  (`type="text"` + `inputMode`) acceptant `,` ou `.`. State = string ;
  `onChange` reçoit la string sanitisée. `suffix` (ex. `'%'`) rend le
  conteneur bordé avec unité. Parser avec `parseDecimal` au submit.
- `parseDecimal(str)` : `→ Number | NaN` (trim, virgule→point).
- `CategoryChips({ categories, value, onChange, allowCreate })` —
  `allowCreate` (formulaire d'ajout) : chip « + Nouvelle » + champ en ligne
  (ouvert d'emblée sans aucune catégorie, validé aussi au blur) ; le nom
  devient la valeur (chip « · nouvelle ») et n'est écrit en base qu'à
  l'enregistrement de la boisson via `ensureCategory(name)` (data.jsx :
  rend l'existante si même nom à la casse/NFC/espaces près).
  `UnitToggle({ value, onChange, units })`,
  `RatingField({ value, onChange, size })`, `FieldGroup({ label, children })`.
- `TimeField({ value, onChange, ariaLabel })` : champ « Heure » (state
  `'HH:MM'`) = **`<input type="time">` natif**, donc le sélecteur d'heure
  **du système** (roue iOS, horloge Material sur Android, spinner desktop) —
  celui que l'utilisateur connaît, qui suit ses réglages (12 h/24 h, langue)
  et son accessibilité. **Ne jamais le remplacer par un picker maison** (une
  roue custom a été retirée pour cette raison). La **date** est de même un
  `<input type="date">` natif. Les deux peuvent remonter `''` quand on vide
  le champ : les submits retombent sur l'instant courant (ajout) ou la valeur
  d'origine (édition), jamais sur une date/heure fantôme.

Les sheets d'add/édition (`AddDrinkSheet`, `EditEntrySheet`,
`EditFamilySheet`) et le poids (Paramètres › `ProfileRow numeric`)
composent uniquement avec ces primitives. Les sheets montées dans
`app.jsx` / `history.jsx` portent un `key={…id}` pour un remount propre
quand la cible change (évite des champs figés sur l'ancienne cible).

### Style

- Thèmes dans `proto/shared.jsx` (`THEMES.dark` / `THEMES.light`, valeurs
  et rôles dans `DESIGN.md` § 2), lus via le proxy mutable `T`.
- `useTheme()` force-re-render quand le thème change (cf. § DA, bascule de
  thème).

### Données

`proto/data.jsx` expose les données via des contexts (cf. § Données
partagées via Contexts) :
- Lecture : `useCategories()`, `useDrinks()`, `useRatings()`,
  `useSettings()`, `useFamilies()` ; icônes/couleurs de catégorie via
  `CategoryIconsContext` / `CategoryColorsContext` (`<CategoryGlyph>`,
  `useCatPalette()`). Abonnement fin à un canal : `useDataVersion([...])`.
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
  les drinks de la même famille.
- **Déplacer une famille** : `updateFamily(family, { category })` réassigne
  toutes ses entrées. Exposé via l'action « Déplacer vers… » de
  `DrinkDetailSheet` et via le sélecteur de catégorie d'`EditFamilySheet`.
- **Prix** : le prix d'UNE entrée vit sur le drink (`drink.price`,
  `priceIsCustom`) ; le prix de **référence** d'une famille vit en setting
  `price.ref.<clé famille>` (repris par le « + » / « Ajouter à nouveau »).
  **Prix intelligent** : `suggestPriceForVolume(families, name, volCl,
  abv)` dérive un €/L des familles homonymes tarifées (priorité :
  contenant exact > même degré > première famille tarifée) et suggère le
  prix au prorata, arrondi au centime. `AddDrinkSheet` préremplit le champ
  Prix avec cette suggestion tant que l'utilisateur n'a pas tapé dedans
  (`priceAuto`) — changer la quantité re-calcule ; une saisie manuelle
  n'est JAMAIS écrasée. Après une saisie manuelle, la suggestion reste
  visible sous le champ comme bouton « Suggestion : X € — appliquer »
  (aria-label « Appliquer le prix suggéré … ») qui ré-active `priceAuto`
  d'un tap — jamais d'écrasement sans ce geste explicite. Toute
  évolution du prix passe par cet helper, pas par un calcul local.

### Recherche (Catégories + Historique)

Source UNIQUE : § « Recherche tolérante » de `data.jsx` — jamais de
`.toLowerCase().includes()` local dans un onglet.
- `foldSearchText` (casse, accents NFKD, ligatures œ/æ/ß, `5,2` = `5.2`) →
  `searchTokens` (mots repliés) → `createSearcher(query)` compile la requête.
- **Multi-mots** : CHAQUE mot tapé doit correspondre à un mot de la fiche,
  dans n'importe quel ordre (« 50 jup »). Mots « texte » (nom, catégorie,
  lieu) : exact (0) > début (1) > contenu dès 2 lettres (2) > faute (3 + n).
  Mots « caractéristiques » (contenance, unité, « 50cl », degré, cf.
  `familySearchWords`) : exact ou début dès 2 caractères/chiffre, jamais
  contenu ni approché (sinon le « c » de « Histo C » trouve tous les cL).
  Un nombre ne matche qu'exactement ou en début (« 5 » → 5.2 / 50, jamais 25).
- **Fautes** (tolérance « modérée », choix produit) : 1 dès 4 lettres, 2 dès
  8, distance OSA bornée (`boundedEditDistance`) sur le mot entier OU son
  début (« jupli » → Jupiler). Jamais sous 4 lettres (Vin ≠ Gin).
- **Présentation** : racine Catégories = résultats exacts triés par
  pertinence (puis le plus bu), puis section « Résultats approchants » ;
  drill-down catégorie et Historique (liste chronologique) = politique
  « exact d'abord » : les approchés ne s'affichent QUE s'il n'y a aucun
  exact, avec la mention « Aucune correspondance exacte — résultats
  approchants ». L'Historique cherche AUSSI le lieu (`filterHistoryEntries`)
  et, en mode « Par session », le NOM de la session (option `extraWords`).
- Saisie via `React.useDeferredValue` : le champ suit la frappe, le filtrage
  de la liste passe en priorité basse.
- Tests : `unit-search.test.js` (règles, bornes, faux positifs, perf).

### Navigation & ajout — comportements attendus

Revue UX (comparée à DrinkControl, Less, Untappd et aux guidelines iOS/
Material). Ces règles sont couvertes par `app-ux-flows.test.js` :

- **Re-tap sur l'onglet actif** = retour à la racine de l'onglet
  (`onTabPress`, app.jsx) : Catégories referme le drill-down ET vide la
  recherche, puis chaque zone `data-tab-scroll` de l'onglet remonte en haut
  (`scrollTabToTop`). Tap sur un AUTRE onglet : bascule simple, l'état de
  chaque onglet est conservé. Toute nouvelle zone défilante d'un onglet
  porte `data-tab-scroll`.
- **Retour depuis une catégorie** vide aussi la recherche (sinon « Rechercher
  dans Bière » devient une recherche globale fantôme à la racine).
- **« + » contextuel** : pressé DANS une catégorie, `AddDrinkSheet` reçoit
  `lockedCategory` — le sélecteur est remplacé par une étiquette, la boisson
  y va d'office (le scan ne la change pas) et l'autocomplétion est
  restreinte à cette catégorie. Ailleurs, catégorie par défaut =
  **dernière utilisée** (`lastUsedCategory` : catégorie du drink au plus
  grand id, repli sur la première). Une catégorie vide propose ce même
  ajout imposé (« Ajouter une boisson »).
- **Autocomplétion du nom** : `suggestFamiliesForName(families, q,
  { category })` (accents/casse ignorés, préfixe avant « contient », puis la
  plus bue). Un tap remplit nom/catégorie/contenance/degré/note et remet le
  prix en auto (prix habituel exact). Masquée après le choix, ré-affichée à
  la frappe suivante.
- **Tout ajout en UN tap est réversible** : `directAdd` (AppShell) — « + »
  des listes, favoris, bouton « Ajouter » de la fiche — affiche un toast avec
  « Annuler » (supprime le drink créé). Ne jamais ajouter un chemin
  d'ajout instantané qui n'y passe pas.
- **Fiche détail** : « Ajouter » = ajout direct (la fiche reste ouverte, la
  timeline se met à jour) ; « Personnaliser l'ajout » = formulaire
  prérempli (`onAddAgain`). Taper une ligne de l'historique de la fiche ouvre
  `EditEntrySheet` pour CETTE entrée (portail vers `<body>`, empilé). La
  cellule « cL » n'apparaît que si l'unité n'est pas déjà le cL.
- **Favoris** : une VARIANTE (nom+qté+unité+degré) s'épingle via l'étoile de
  la fiche ; setting Dexie `fav.families` (JSON array de `familyKey`, suit
  l'export/import) ; helpers `parseFavorites` / `resolveFavorites` /
  `toggleFavoriteFamily` / `renameFavoriteFamily` (data.jsx). Bandeau
  `FavoritesStrip` en tête de la grille (tap = ajout). Déplacer une famille
  garde l'épingle (catégorie hors clé) ; `EditFamilySheet` la migre au
  renommage. Une épingle orpheline est ignorée, pas effacée.
- **Pastilles BAC de l'en-tête tapables** : la mienne → onglet Stats,
  période Jour, section Alcoolémie dépliée et amenée à l'écran (prop
  `focusRequest` de `StatsTab`, sections repérées par `data-stats-section`) ;
  celle du favori → sa fiche ami.
- **Périodes Stats** : jamais de navigation vers le futur
  (`canShiftForward`) ; hors période courante (`isCurrentPeriod`), lien
  « Revenir à aujourd'hui ».
- **Échap** ne ferme que l'overlay du DESSUS (pile `_overlayStack` de
  `SheetOverlay`).
- Onglet Amis hors partage : bouton « Activer le partage » direct (même
  confirmation que le switch des Paramètres).

### Charts — construire une figure parfaite

`proto/stats-charts.jsx` expose des SVG primitives :
`SvgBarChart`, `SvgDonut`, `SvgLineChart`, `SvgBACProjection`,
`SvgBACForecast`, `SvgHistogram`, `SvgCalendarHeatmap` (calendrier —
bandes d'intensité via `heatmapBand` + `withAlpha(T.accent, …)`, légende
`HeatmapLegend`). Le radar et l'horloge polaire ont été RETIRÉS (lecture
difficile / doublon du bar chart horaire) : une distribution par
catégorie ordonnée (jours, heures) = `SvgBarChart`.

**Calendrier** : `buildCalendarModel(drinks, period, range, anchor)`
(stats.jsx, pur) choisit une disposition PLEINE LARGEUR par période —
`month` (Jour/Mois : vrai calendrier 7 colonnes, n° du jour, jour affiché
`selected` sur « Jour » + ScopeChip du mois), `week` (une ligne de 7),
`months` (Année/A. scol. : 12 GRANDES cases mois en 4 × 3, nom + nombre de
boissons dedans), `years` (Tout : par année DEUX lignes de 6 mois,
`groupSize: 2`, nom du mois dans la case). **Cible tactile** : aucune case
sous ~40 px sur téléphone (testé) — l'ancienne grille 12 × 31 jours (cases
de 9 px) et la ligne de 12 mois (24 px) étaient intapables ; le détail par
jour est à un tap (2e tap = ouvrir le mois). `calendarGeometry(model,
width)` garantit que la dernière colonne touche le bord droit et expose
`rowY`/`rowAt` (écart `groupGap` entre années) — testé. Interaction : 1er tap =
case active (infobulle collante + lien « Voir … ») ; 2e tap sur la même
case (ou le lien) = `onPickPeriod` → ouvre ce jour (ou ce mois). Jamais
de pick sur une case future ; un geste annulé (défilement) ne choisit rien.

**Le spec `CHART`** (stats-charts.jsx, `Object.freeze`) est la SOURCE
UNIQUE de toute géométrie/typo/trait de la famille : tailles de police
(`font.tick/ref/tooltip/center*`), paddings (`pad.cartesian/bar`), grille (`grid`), pointillés sémantiques (`dash.future/
threshold/reference/marker/now/truncation/hair/secondary`), traits
(`stroke`), géométrie de barres (`bar`), boule de scrub (`focus`),
métriques de tooltip (`tooltip`), heatmap (`heatmap`), tailles donut/
jauge, `anim`, `touchAction`. **Aucun littéral `fontSize={9}` ni
`strokeDasharray="2 3"` dans une primitive** — static-checks échoue.
Les COULEURS ne vivent pas dans `CHART` : toujours `T.*` lues au render
(le proxy suit le thème). Zones BAC : `T.bacWarn`/`T.bacDanger` via
`bacZoneColor(bac)` ; seuils nommés `BAC_ZONE_LIGHT`/`BAC_ZONE_LEGAL` ;
pleine échelle de la JAUGE `BAC_CHART_CAP`. **Les charts BAC ne sont
JAMAIS plafonnés** : `bacChartRange` cadre sur le pic réel, arrondi fin par
`bacNiceMax` (crans ≤ +25 %). Bug historique : au-delà de 1500 mg/L la
courbe devenait un plateau collé au bord haut (et le pas 1-2-5 de
`chartNiceMax` triplait parfois le cadre, écrasant la courbe en bas).

**Anti-collision — deux textes ne se chevauchent JAMAIS.** Aucun
`<text>` de chart ne se positionne « à la main » ; trois helpers purs
(testés, invariants property-testés dans unit-charts) couvrent tous les
cas :
- `thinnedAxisLabels(labels, xs, { lo, hi })` : SEULE voie pour des
  labels d'axe X — sélectionne les indices à rendre (espacement ≥
  `CHART.label.minGapX`, ancres rabattues aux bords, dernier label
  toujours rendu). `''` dans `labels` = jamais rendu.
- `resolveLaneLabels(items, { minGap, lo, hi })` : annotations sur une
  dimension (seuils BAC, ETA, « … » de troncature) — allocation par
  priorité, décalage minimal, ABANDON si pas de place (un label absent
  vaut mieux que deux illisibles).
- `fitLabel(text, maxPx)` : troncature « … » de tout texte libre dans
  un espace borné (centre du donut…).

**Recette pour une nouvelle figure** :
1. Données via un **helper pur exporté** (`Object.assign(window,…)`),
   testable sous stub-globals — jamais de calcul enfoui dans le JSX.
2. Monture : `<ChartAutoWidth minHeight={…}>{(w) => …}` (pleine
   largeur, pixels réels) ; `maxWidth` pour les charts carrés. Seule
   exception : le donut, glyphe carré à taille fixe posé à côté de sa
   légende.
3. Échelle Y : `chartTicks(max, 2)` + labels des `values` EXACTES via
   `fmtTick` (jamais `Math.round(max × fraction)`). Labels X via
   `thinnedAxisLabels` ; annotations via `resolveLaneLabels` ; texte
   libre via `fitLabel`. **Un seul axe Y — jamais de double échelle**
   (deux mesures d'échelles différentes = deux charts, pas un).
4. Scrub : `useRef` sur le `<svg>` + `useChartScrubber(svgRef, _,
   onChange)` (projette le pointeur en coordonnées viewBox) ; tooltip
   via `<ChartTooltip>` avec TOUJOURS `width` ET `height` (clamp +
   flip aux quatre bords). Jamais d'overlay HTML.
5. Racine `<svg>` : `role="img"` + `aria-label` français +
   `className={CHART.anim.className}` (entrée fondu/montée, CSS pur,
   `prefers-reduced-motion` respecté — pas d'animation de tracé, elle
   brouillerait les pointillés sémantiques) + `style.touchAction =
   CHART.touchAction`.
6. Légende : `<ChartLegend items={[{ label, color, dashed?, dot? }]}/>`
   dès 2 séries — une série seule n'a PAS de légende (le titre de la
   card la nomme). Le texte d'une légende reste en encre (`T.ink2`),
   jamais teinté par la série. Pas de valeur posée sur chaque
   barre/point : les valeurs exactes vivent dans la tooltip.
7. États vides : gérés AVANT le rendu (retour `null` ou message stylé
   `T.muted` italique serif) — jamais un chart NaN ni un faux total.
8. Export : `React.memo` au boundary + `Object.assign(window, …)` ;
   tests unitaires du helper de données + des cas limites (0 point,
   1 point, tout-zéro, valeurs énormes).

### BAC

`computeBacOverTime(drinks, weight, gender)` retourne :
- `points: { t (heures relatives à maintenant), bac (mg/L) }[]` —
  la courbe affichée démarre au **dernier épisode** (dernier passage
  0 → >0), pas à la première boisson de la fenêtre, et s'arrête ~30 min
  après le retour à 0 (sans s'étirer jusqu'à « maintenant » si la
  sobriété date de plus d'une heure).
- `current: number` (mg/L arrondi)
- `drinks: drinks pris en compte (≤ 48 h)` — **fenêtre 48 h** (et non 24)
  pour qu'une session marathon à cheval sur plus d'une journée garde ses
  premières boissons (sinon taux/sobriété faux).
- **Pic de la session** : `bacCurvePeak(points)` (pur) → le maximum de la
courbe affichée (qui démarre au dernier épisode), atteint ou ENCORE À VENIR
(absorption en cours). Affiché par `BacPeakBadge` dans l'EN-TÊTE de la card
« Projection d'alcoolémie » (chiffre serif + « prévu à / atteint à HH:MM »,
hors du graphe) + un anneau pointillé discret au pic sur la courbe (prop
`peakT` de `SvgBACProjection`, sans texte).
- `soberInH` / `legalInH` : heures avant le retour **final** à 0 /
  sous `BAC_LEGAL_LIMIT` (500 mg/L). Calculées sur la courbe exacte —
  elles intègrent l'absorption en cours (le taux peut encore monter).
  C'est la SEULE source des cellules « Sobriété » / « Conduite » de
  `BACSection` ; ne jamais re-diviser `current / élimination`. Les cellules
  affichent la durée (`fmtDurationHM`) **et** l'heure d'horloge cible
  (« → 23:45 ») pour lever l'ambiguïté durée/heure.

Modèle : Widmark avec absorption linéaire sur `BAC_ABSORPTION_H`
(0,5 h), élimination constante `BAC_ELIM_RATE` (150 mg/L/h), intégré
par **marche exacte des points de rupture avec clamp à zéro** — le
MÊME schéma que `computeBACSessions`. L'élimination s'arrête quand le
taux touche 0 : ne jamais revenir à une forme fermée
`max(0, Σ absorbé − elim·Δt)`, qui accumule une « dette » virtuelle
pendant les creux à zéro et écrase l'épisode suivant (bug historique :
boire la veille + ce soir → taux du soir affiché 0).

**Prévision de session** (`computeBacForecast(currentBac, allSessions,
weight, gender, nowMs, futurePoints)`) : projette la courbe par la **même
marche exacte** en partant de `currentBac` à t=0, alimentée par (a)
l'absorption ENCORE en cours des verres déjà bus — la courbe monte donc
après un verre récent au lieu de plonger — et (b) une injection constante
au rythme courant jusqu'à `estStopMs` (durée moyenne des sessions
passées), puis élimination jusqu'à 0. Toute la courbe (jusqu'à 0) est
rendue ; `FORECAST_HORIZON_H` n'est qu'un garde-fou (`truncated`). Ne pas
re-tronquer le graphe avec `keepRiseFocus`.

**Unité d'affichage : mg/L partout** (seuil légal 500 mg/L = 0,5 g/L).
Formateur de durée unique pour le BAC : `fmtDurationHM(h)` (« 2h16 »,
« — » si ≤ 0) — distinct de `fmtH` (TemporalSection) et `fmtBourreTime`
(jours).

### Formules gelées

Les méthodes de calcul des stats sont **verrouillées par deux verrous**
et ne changent JAMAIS silencieusement :
1. `tools/tests/unit-formulas.test.js` — gel des constantes
   (`BAC_ELIM_RATE` 150, `BAC_ABSORPTION_H` 0.5, `widmarkR` 0.68/0.55,
   `BAC_LEGAL_LIMIT` 500, `BAC_RECORD_MIN` 200, `DEFAULT_WEIGHT_KG` 70,
   `ETHANOL_DENSITY_G_PER_ML` 0.789, `toCl` 4 unités) + **valeurs en
   or** sur scénarios fixes (grammes exacts, pic Widmark, session
   scriptée à 3 verres, prévision avec ETA, bornes et messages verbatim
   de `bacLevel`, résumé Dépenses…).
2. `static-checks.test.js` — gel TEXTUEL : les déclarations littérales
   (`const BAC_ELIM_RATE = 150;`…) doivent exister verbatim dans les
   sources.

Si un test de gel échoue : c'est soit un bug à corriger, soit un
changement de formule VOULU — auquel cas mettre à jour **les deux
verrous dans le même commit**, en expliquant le pourquoi dans le
message. Les calculs affichés par les sections vivent dans des helpers
purs exportés (`computeSpendingSummary`, `meanSessionBac`, `peakIndex`,
`sessionGapStats`, `soberDaysInRange`, `pctBourreAllTime`…) — ne jamais
ré-enfouir un calcul dans le JSX d'un composant (il deviendrait
intestable).

### Sessions (Historique « Par session » + page d'une session)

`proto/sessions.jsx`. Une **session** = un épisode d'alcoolémie, de la sortie
de 0 au retour à 0 — c'est `computeBACSessions` (moteur UNIQUE, cf. § BAC),
lu via le cache partagé **`cachedBACSessions(drinks, weight, gender)`**
(compare.jsx, WeakMap clé = tableau de boissons) : Stats, l'Historique et la
page d'une session lisent les MÊMES objets. Ne jamais recalculer les sessions
sur un sous-ensemble de boissons.
- **Moteur** : une boisson sans alcool (ou trop faible pour dépasser
  l'élimination) bue à jeun ouvre une session **« légère »** (`light: true`,
  `peakBac` 0) qui couvre la fenêtre d'absorption de ses boissons
  (`absorbEndTs`, 30 min après la dernière) puis se clôt. Elle COMPTE comme
  session (liste, Historique « Par session », nombre de sessions, libellé
  « N consos · sans alcoolémie », page de session avec une phrase au lieu
  d'une courbe plate) mais JAMAIS dans le temps/% bourré, la session moyenne
  (`sessionBaseline`) ni la prévision (`computeBacForecast`) ;
  `bacSessionsOnly()` filtre les sessions à taux > 0. Bugs historiques :
  (1) elle restait ouverte et avalait la session suivante, même des jours
  plus tard ; (2) elle était écartée (« Hors session ») — signalé comme bug
  par l'utilisateur. Chaque session porte `curve` : les sommets EXACTS
  `{ ts, bac }` de sa courbe affine par morceaux (début à 0, pic, retour à 0)
  — la page d'une session la rejoue sans second moteur.
- **Nom** : accroché aux BOISSONS, jamais à l'id (`sess::<startTs>` bouge
  quand une boisson s'insère avant). Setting Dexie **`session.names`** = JSON
  `{ uid de boisson → nom }` (suit l'export/import, purement local, jamais
  publié). Renommer écrit le nom sur TOUTES les boissons de la session
  (`applySessionName`, pur) ; `resolveSessionName` prend celui de la boisson
  la plus ANCIENNE qui en porte un ⇒ boisson ajoutée = hérite, fusion = le
  nom de la plus ancienne gagne, scission = les deux morceaux le gardent.
  `''` retire le nom ; plus aucun nom ⇒ setting supprimé. `useSessionNames()`
  lit `useSettings()` : dans la vue d'un ami (SettingsContext surchargé),
  ses sessions s'affichent par leur date et ne sont pas renommables.
- **Libellés** : `sessionTitle` = le nom, sinon la date (« Samedi 12
  octobre », + année hors année courante) ; sous-titre sur DEUX lignes
  explicites (`[date courte ·] 21:30 → 03:10` puis `N consos · pic X mg/L`)
  — une ligne unique se tronquait au milieu des chiffres. « → en cours »
  pour une session non revenue à 0 (`isSessionOngoing` ; badge rafraîchi
  pile à la fin projetée par `useSessionEndTick`, pas de tick périodique).
- **Historique** : bascule « Par jour / Par session » (tablist, mode
  mémorisé en localStorage `alconote.hist.mode`). `groupEntriesBySession`
  (pur) → une carte `SessionGroup` (React.memo) par session : toute la ligne
  ouvre la page de la session, le crayon (bouton FRÈRE) ouvre
  `RenameSessionSheet`. Les boissons hors session forment des groupes
  consécutifs « Hors session ». Mêmes règles de perf que le mode jour
  (rendu au défilement, `content-visibility`, références stables via
  `stabilizeSessionGroups`). La recherche y trouve aussi le NOM de la
  session (`filterHistoryEntries(…, { extraWords })` ajoute les mots du nom
  aux mots de chaque boisson) ; l'en-tête garde les chiffres de la session
  ENTIÈRE même filtrée.
- **Stats › Sessions** : TOUTES les sessions de la période (8 puis « Voir
  tout »), chacune par son nom (`SessionListRow`), tap ⇒ page de la session
  (state `openSessionId` de `StatsTab`, donc aussi dans la fiche d'un ami).
- **Stats › Alcoolémie › Records** : chaque record (`BACRecordRow`) est un
  bouton ⇒ page de SA session (même `onOpenSession` du bag `sp`).
- **Page d'une session** (`SessionStatsView`, montée en PORTAIL sur `<body>`
  via `SessionStatsPortal`, zIndex 61 > fiche ami 60 ; transition
  `pageIn`/`pageOut` + `useBackButton`) : registre
  **`SESSION_PAGE_SECTIONS`** — têtes fixes `SessionSummarySection`
  (résumé, Δ% vs **la session moyenne** = moyenne des AUTRES sessions
  terminées, `sessionBaseline`), `SessionBacSection` (courbe de la session
  via `SvgBACProjection showNow={false}` en rejeu, ou en direct si en
  cours), `SessionDrinksSection` (boissons ; tap = `EditEntrySheet` pour mes
  sessions) ; puis les sections de Stats RÉUTILISÉES telles quelles avec un
  bag `sp` scopé (`period: 'session'`, `session`, `drinks` = ses boissons),
  dans l'ordre perso de Stats. Les sections réutilisées gèrent
  `period === 'session'` (TemporalSection : heures chronologiques de la
  session ; Dépenses : pas de barres temporelles ; Carte : pas de bascule
  « Tout »). **Toute section de `STATS_SECTIONS` doit être déclarée dans
  `SESSION_PAGE_SECTIONS` OU `SESSION_EXCLUDED_SECTIONS`** (testé).
- Tests : `unit-sessions.test.js` (nom qui suit les boissons, libellés,
  courbe, moyenne, regroupement, recherche, registre),
  `app-history-sessions.test.js` (bascule, renommage, recherche, page depuis
  l'Historique et Stats, session en cours), `app-friends.test.js` (sessions
  d'un ami en lecture seule).

### Sections statistiques

Chaque section reçoit le bag `sp` depuis `StatsTab` :
```js
{ collapsed, toggleSection, period, drinks, allDrinks,
  prevDrinks, prevRange, prevFullDrinks, prevFullRange,
  settings, range, anchor, onPickPeriod, hasPeriodData,
  agg, prevAgg, sessions, prevSessions, allSessions, … }
```
- `drinks` est filtré sur la période courante (`range`).
- `prevDrinks`/`prevRange` = plage de comparaison **« à date »** des
  badges Δ% (`comparisonRange`) : période en cours → période précédente
  TRONQUÉE au même nombre de jours écoulés (10 premiers jours d'août vs
  10 premiers de septembre) ; période passée → précédente complète.
  `null` sur `'all'`. `prevFullDrinks`/`prevFullRange` = précédente
  COMPLÈTE (courbe « Cumul vs période précédente » uniquement).
- Moyennes « /jour », « /sem. » : diviser par `elapsedDays(range)` (jours
  écoulés, jamais la durée totale d'une période entamée).
- **Sessions** : `allSessions` est calculé UNE fois sur tout l'historique,
  puis `sessions = sessionsForRange(allSessions, range)` (sessions
  complètes ayant ≥ 1 boisson dans la période). Ne jamais recalculer
  `computeBACSessions` sur les seules boissons d'une période : une soirée
  à cheval sur minuit était coupée (pic/durée faux). Temps bourré =
  `computeBourreTime(allSessions, range)` (clampé aux bornes). Les
  records d'alcoolémie sont ceux de la PÉRIODE (« Tout » = absolus).
- `allDrinks` pour les sections qui veulent toute la chronologie
  (Tendances, BAC, Calendrier en mode « Jour »).
- `onPickPeriod(period, date)` : ouvre une période (tap du Calendrier).
- Badges Δ% (`DeltaBadge`) : TOUJOURS dans le flux (sous le libellé),
  jamais en position absolue — ils recouvraient la valeur.

Pour ajouter une section :
1. Écrire un composant `MaSection({ drinks, ..., collapsed,
   toggleSection })`.
2. Appeler `<StatSection id="ma-section" title=... collapsed={...}
   toggleSection={...}>` autour du contenu.
3. L'ajouter au **registry `STATS_SECTIONS`** (stats.jsx) — id stable
   (= clé du collapse, ne jamais renommer), titre (affiché en mode
   « Réorganiser »), `Comp`, éventuel `hide(flags)` pour la vue ami,
   et sa **pertinence par période** (`periods`/`keepWhenEmpty`,
   cf. ci-dessous) — puis l'`Object.assign` global. **Ne pas insérer
   de JSX en dur dans `StatsTab`** : le rendu suit le registry.

**Pertinence par période** : l'onglet est période-scopé, chaque section
déclare dans le registry où elle a du sens.
- `periods: [...]` (absent = toutes) : périodes où la section se rend.
  Les charts globaux (`trends`) excluent `'today'` — un
  chart « 6 derniers mois » sous le libellé « Vendredi 3 juillet » est
  contre-intuitif.
- `keepWhenEmpty: [...]` : périodes où la section reste rendue MÊME
  quand la période est vide — **seul le BAC en direct** le déclare (ni
  la carte ni les charts globaux : une période vide n'affiche QUE
  l'Alcoolémie).
- Gating par card à l'INTÉRIEUR d'une section : `inPeriods(period,
  [...])` (ex. cumul masqué sur `'today'`, moyenne mobile réservée à
  `GLOBAL_CHART_PERIODS`, barres hebdo/« Jour de pointe »/« Entre
  sessions » masqués sur un seul jour).
- Toute card dont le contenu IGNORE la période sélectionnée porte un
  `<ScopeChip label="…"/>` qui le dit (« En direct », « 6 derniers
  mois », « 30 derniers jours », mois du calendrier sur « Jour ») — jamais de
  contenu hors-période non étiqueté.
- La matrice est exportée (`STATS_PERIOD_MATRIX`) et testée
  (unit-stats) : toute nouvelle section doit y déclarer ses périodes
  en conscience.

**Ordre personnalisé** : l'utilisateur réordonne les sections (bouton
« Réorganiser » → drag par poignée ou flèches clavier). Persisté en
setting Dexie **`stats.sectionOrder`** (JSON array — suit l'export/
import, contrairement au collapse en localStorage), lu par
`useSectionOrder()` (hook DB direct + dataBus, PAS `useSettings()` car
FriendStatsView surcharge SettingsContext). `normalizeSectionOrder`
réconcilie un ordre sauvegardé avec le registry : ids inconnus ignorés,
nouvelles sections appendées en fin — une nouvelle section apparaît donc
automatiquement, en dernier, chez un utilisateur qui a déjà réordonné.
La vue ami suit l'ordre perso sans pouvoir l'éditer.

**Sections masquées** : le même mode (bouton « Personnaliser » au-dessus de
la barre d'onglets) porte un œil par ligne. Setting Dexie
**`stats.hiddenSections`** (JSON array, suit l'export/import) lu par
`useHiddenSections()` ; helpers purs `normalizeHiddenSections`,
`toggleHiddenSection`, `visibleStatsSections(sections, hidden, forcedId)`.
Une section masquée n'est plus rendue (vue ami et sections réutilisées de la
page d'une session comprises — jamais les têtes fixes de celle-ci), SAUF
la section demandée par un `focusRequest` (tap sur la pastille BAC). Les
lignes masquées restent dans la liste (barrées, « Masquée ») ; en bas de
l'onglet, `HiddenSectionsNote` rappelle « N sections masquées » (lien vers
Personnaliser sur ma vue) — une section ne disparaît jamais sans le dire.

**États vides** : aucune boisson au global → `StatsEmptyState` seul
(pas de sélecteur de période) ; période vide → sélecteur + navigation
conservés, seules les sections `keepWhenEmpty` (le BAC en direct) sont
rendues, puis le message « Pas de données disponibles » EN BAS de page.
Une nouvelle section n'a plus besoin de gérer
le cas « période vide » globale (mais garde ses états partiels
internes, ex. « Aucun prix saisi »).

**Zoom** : le zoom de page est définitivement désactivé (meta viewport +
`touch-action: pan-x pan-y` sur html/body + guards `gesture*` /
double-tap / Ctrl+molette dans `installZoomGuards()`, shared.jsx). Ne
jamais réintroduire un mécanisme qui en dépend ; le zoom interne de la
carte Leaflet reste fonctionnel.

**Carte — gestes** : la carte Leaflet se déplace à UN doigt (`dragging:
true`, demande utilisateur — l'ancien mode « deux doigts » est retiré),
pinch pour zoomer, `scrollWheelZoom: false` partout. Garde-fou : sa hauteur
reste ≤ `min(60vh, 440px)` — il reste toujours de la page à toucher pour
défiler (ne jamais la passer en plein écran). La carte est la DERNIÈRE
section par défaut. La liste d'un rond (`MapDrinksSheet`) défile : sa zone
interne porte `flex: 1` + `minHeight: 0` (sans eux elle débordait sous
l'`overflow: hidden` de la sheet et le verrou de défilement avalait le
glisser — bug « impossible de faire défiler la liste »).

**Carte — tuiles sans clé** : `tile.openstreetmap.org` (`MAP_TILE_URL`),
attribution OSM visible. JAMAIS les fonds CARTO (`basemaps.cartocdn.com`) :
sans clé d'API chaque tuile arrive filigranée « API KEY REQUIRED » (vérifié
par static-checks). OSM n'a qu'un style clair : le thème sombre est un
filtre CSS (`.alco-tiles-dark`, shared.jsx) posé sur la SEULE couche de
tuiles par `applyTileTheme` — marqueurs et contrôles gardent leurs couleurs,
bascule de thème sans reconstruire la carte.

**Barre d'état iOS** : `apple-mobile-web-app-status-bar-style` = `default`,
JAMAIS `black-translucent`. En translucide la page passe sous la barre
d'état et, depuis iOS 26, le système y superpose un flou « Liquid Glass »
qui déborde de ~35–40 pt et floutait l'en-tête (titre, pastille BAC, menu) —
aucun CSS ne le désactive. En `default`, la vue web démarre sous une barre
opaque teintée par `theme-color` (syncThemeToDocument) et
`env(safe-area-inset-top)` vaut 0. iOS lit ce meta à l'installation : une
PWA déjà installée doit être ré-ajoutée à l'écran d'accueil. Vérifié par
static-checks.

**Portrait** : l'app n'est JAMAIS utilisable en paysage. Trois ceintures,
aucune ne couvrant seule tous les contextes :
1. `"orientation": "portrait-primary"` dans `manifest.json` (PWA installée) ;
2. `installOrientationLock()` (shared.jsx) : `screen.orientation.lock(
   'portrait')`, retenté au boot, à chaque rotation et au retour au premier
   plan — le verrou n'est accordé qu'en standalone/fullscreen, et jamais sur
   iOS ; un refus est un cas NORMAL, absorbé en silence ;
3. le voile `#alco-rotate` (index.html) : repli CSS pur, affiché par la media
   query `(orientation: landscape) and (max-height: 560px) and (pointer:
   coarse)` — donc téléphone couché uniquement, jamais tablette ni desktop
   (dont le cadre « téléphone » centré en écran large reste légitime).
Ne jamais concevoir un écran « qui a besoin de la largeur » : elle n'existe
pas.

### Sheets / overlays

- `SheetOverlay` accepte `side: 'bottom' | 'left' | 'right' | 'top'` et porte
  lui-même l'animation d'ENTRÉE (`sheetInUp`/`sheetInLeft`/`sheetInRight` :
  la surface parcourt TOUTE sa dimension, comme une feuille native) sur le
  wrapper du dialog — **ne plus poser d'`animation:` sur la racine d'une
  sheet**. Le voile est une couche SÉPARÉE (frère du dialog) qui fond
  pendant que la sheet glisse.
- **Glisser pour fermer** (`useSheetDrag`, intégré à `SheetOverlay` — toute
  sheet en profite sans code) : tirer une sheet vers le bas / repousser le
  tiroir vers son bord la referme. Le geste ne démarre PAS depuis un champ
  de saisie, une carte, une figure, une zone défilante qui n'est pas en
  haut, ni clavier ouvert ; marquer `data-sheet-nodrag` tout sous-arbre qui
  doit garder ses gestes (ex. le scanner). Relâché sous le seuil : retour
  en place ; au-delà (position ou élan) : `onClose`, dont la sortie repart
  de la position du doigt. Événements TOUCH natifs non passifs (seul un
  `preventDefault` sur `touchmove` empêche le navigateur de réclamer le
  pan) — ne pas migrer vers les pointer events.
- **Fermeture animée** : chaque sheet fait
  `const [closing, close] = useSheetClose(onClose)` (passer `open` en
  2ᵉ argument pour les sheets montées en continu : AddDrinkSheet,
  SettingsDrawer), passe `onClose={close} closing={closing}` à
  `SheetOverlay` et appelle `close()` partout en interne (X, Annuler,
  succès de submit…). `close()` joue la sortie (`MOTION.fast`) puis
  appelle le vrai `onClose` ; idempotent ; immédiat en
  prefers-reduced-motion. Exception : remplacer une sheet par une autre
  (ex. `onAddAgain`) reste un swap instantané via le parent.
- **`side="top"` = dialogue de saisie courte** (un seul champ texte :
  `RenameSessionSheet`) : carte compacte posée dans le HAUT de l'écran
  (`SHEET_TOP_OFFSET`, en `vh`), entrée `scaleIn` / sortie `dialogOut`. Elle
  est déjà au-dessus du clavier, donc **rien ne bouge** quand il s'ouvre,
  change de hauteur ou se ferme. Bug historique : en sheet ancrée en bas, tout
  le bloc sautait à chaque mouvement du clavier. Tout nouveau « prompt » à un
  champ prend cette variante — jamais une sheet du bas avec `autoFocus`.
- **Voile fixe + verrou de défilement** : le scrim reste `inset: 0` ; le
  clavier ne fait que repousser le contenu par `padding`
  (`keyboardInsets`, pur, glissement `MOTION.fast`). Un glisser qui ne peut
  rien faire défiler DANS l'overlay est avalé (`touchCanScrollWithin`, pur ;
  listener `touchmove` non passif) : clavier ouvert, iOS laissait le doigt
  promener toute la page sous la sheet. Exemptés : `input`/`textarea`/
  `select`, `.leaflet-container`, et toute zone marquée `data-allow-touch`
  (à poser sur un futur geste tactile custom dans une sheet).
- **Clavier virtuel** : sur mobile le clavier ne rétrécit que le
  `visualViewport` (iOS, Chrome `resizes-visual`) — une sheet ancrée en bas
  restait SOUS le clavier (bug : nom de session tapé à l'aveugle).
  `SheetOverlay` lit `useKeyboardViewport()` (`keyboardViewportBox`, pur) et
  s'épingle alors au viewport VISIBLE ; le dialog est plafonné
  (`maxHeight: 100%`), sa racine peut rétrécir (`.alco-sheet-dialog > *
  { min-height: 0 }`) et le champ actif est ramené à l'écran
  (`scrollIntoView`). Toute sheet en profite sans code : garder une zone
  interne `overflow: auto` + `flex: 1` entre en-tête et pied. Pas de
  `placeholder` d'exemple dans un champ de nom (confondu avec une valeur).
- `FriendStatsView` suit le même hook avec les keyframes `pageIn`/
  `pageOut` (transition de page, pousse depuis la droite) et possède
  son `useBackButton(true, close)` — comme une sheet, montée = piège
  Retour posé.
- **Back système** : les pièges d'historique portent le state
  `__alcoBack` ; au boot, `shared.jsx` consomme un piège resté courant
  (app tuée avec un overlay ouvert) sinon le premier geste retour
  recharge la page puis devient inopérant. Au niveau du shell, Retour
  depuis un onglet secondaire ramène à l'onglet Catégories (un seul
  piège « onglet » à la fois, cf. AppShell).
- Tous les boutons doivent rester clavier-accessibles
  (`role`, `aria-label`, `tabIndex` au besoin).
- Préférer `Confirm.ask({ title, message, confirmText, danger })` au
  `window.confirm` natif.

### Icônes

`Ic` dans `shared.jsx`. Ajouter une nouvelle icône = entrer un JSX
SVG dedans, la consommer via `<SvgIcon icon={Ic.xxx} size={N} />`.

### Catégories

**Aucune catégorie créée d'office** : au premier lancement la grille est
vide (« Nouvelle catégorie », ou création à la volée depuis l'ajout d'une
boisson — `CategoryChips allowCreate` + `ensureCategory`). L'ancien seed des
5 catégories (setting `cat._initialized`) est supprimé ; « Tout effacer »
ne recrée rien non plus. Ne jamais réintroduire de seed.

`CAT_DEFAULT` dans `shared.jsx` mappe les 5 noms usuels
(Bière, Vin, Spiritueux, Cocktail, Autre) à leur teinte. Les noms
inconnus reçoivent une teinte hashée déterministe. Comparer les noms
de catégorie via `canonicalCat()` (trim + NFC), jamais par `===` brut.

**Canonicalisation de bout en bout** (« plus jamais le bug rename/
couleur ») : la même forme canonique existe côté DB (`canonicalName`,
js/database.js — DOIT rester identique à `canonicalCat`). Toutes les
opérations DB matchent canoniquement : `getCategoryByName` (exact
indexé puis repli canonique, `undefined` si absente),
`getDrinksByCategory`, `updateCategoryDrinkCount`, la cascade de
`renameCategory` (qui accepte un renommage de casse/normalisation de
la MÊME ligne et ne bloque que sur un VRAI doublon — une autre ligne),
le comptage de `deleteCategory`. **Ne jamais réintroduire un
`where('category').equals(...)`** pour matcher des boissons par
catégorie : une chaîne héritée en NFD ou avec espace parasite serait
ratée (boissons orphelines après rename → la catégorie « réapparaît »).
En complément, `db.normalizeCategoryData()` (one-time, gatée par le
setting `cat._namesNormalized.v1` via `normalizeCategoryNamesOnce()`
de data.jsx, appelée au boot et par `CategoriesProvider`) réécrit les
noms hérités en NFC+trim, fusionne les lignes doublons et migre leurs
surcharges icône/couleur id-keyées — snapshot `backups` AVANT toute
écriture, transaction, idempotent.

**Créer / modifier / supprimer** : `EditCategorySheet` gère les deux
modes — `mode="create"` (titre « Nouvelle catégorie », nom + icône, pas
de bouton Supprimer ; `addCategory` + `setCategoryIcon`) et le mode édition
par défaut (renommer / changer l'icône / supprimer, avec pré-validation
du doublon). Le bouton « + Nouvelle catégorie » vit dans `CategoryGrid`.

Les **icônes personnalisées** sont stockées dans `settings` par **id**
sous la clé `cat.icon.id.<id>` (les anciennes clés `cat.icon.<nom>` sont
migrées une fois par `migrateCategoryIconsToId`). `loadCategoryIcons()`
charge la map `id→glyph`, que `CategoryIconsProvider` rejoint avec
`id→nom` et expose via `CategoryIconsContext` ; `<CategoryGlyph>` la lit.

Les **couleurs personnalisées** (teinte choisie au slider d'`EditCategorySheet`)
suivent EXACTEMENT le même schéma id-keyé : setting `cat.color.id.<id>`
(entier 0-359 ; `null` SUPPRIME = « Auto »), `setCategoryColor(id, hue|null)` /
`loadCategoryColors()`, seed boot `window.__alcoCatColorsInitial`, canal
`dataBus.bump('cat-colors')`. `CategoryIconsProvider` charge AUSSI les
couleurs, expose `id→hue`→`nom→hue` via `CategoryColorsContext` (lu par le
sheet pour préremplir le slider) et **applique** les teintes au registre
module `CAT` via `applyCatHueOverrides(byName)` dans un `useMemo` (avant le
premier paint → pas de flash). `applyCatHueOverrides` ne touche QUE la
teinte (`hue`) — chroma/clarté du défaut conservés (DA) — et **clone**
chaque palette `CAT_DEFAULT` (le spread initial partage les refs : muter en
place corromprait les défauts). Rename-safe (id-keyé, comme les icônes).
`catColor`/`catBg` relisent `CAT` à chaque appel ; le REPAINT, lui,
passe par l'abonnement `useCatPalette()` de chaque composant peintre
(cf. règle DA « Couleurs de catégorie » — la mutation de `CAT` seule ne
re-rend RIEN, et `React.memo` bloquerait même un re-render parent).

### Géolocalisation & permissions

Tout vit dans `data.jsx` (§ Géolocalisation) — à réutiliser, jamais
re-demander une permission ailleurs :
- **Une seule demande** : le consentement APP est mémorisé en
  localStorage (`alconote.geoConsent`, via `ensureGeoConsent()` —
  dialogue `Confirm.ask` posé une seule fois). L'invite NAVIGATEUR est
  du ressort du navigateur ; on ne la déclenche qu'à l'acquisition, et
  `geoPermissionState()` (Permissions API, sans invite) court-circuite :
  refus navigateur ⇒ consentement app 'denied' (plus aucune tentative),
  accord navigateur ⇒ pas de double dialogue app.
- **Hors-ligne** : le GPS matériel marche sans réseau — on garde
  TOUJOURS les coordonnées et on laisse `address: null` ; le libellé est
  rattrapé par `backfillMissingAddresses` (au boot en idle ET au retour
  du réseau via l'event 'online'). Ne jamais bloquer un ajout sur le
  reverse-geocode.
- **Cache de position** : `getPosition()` passe `maximumAge: 300000`
  (5 min) — plusieurs ajouts au même endroit réutilisent le fix sans
  nouvelle acquisition ; la dernière position est persistée
  (`alconote.lastPos`) et sert de repli 15 min sur timeout GPS.
- **Caméra** : la SEULE demande de permission part de `Quagga.init()`
  quand l'utilisateur ouvre le scanner. `checkCameraPermission()`
  n'utilise QUE la Permissions API (jamais un `getUserMedia` « pour
  vérifier » — c'est une invite + un flash de caméra).

## Service worker

`sw.js`. À chaque modif de fichier statique, **bumper** la triple
constante `CACHE_NAME / STATIC_CACHE / DYNAMIC_CACHE` et la liste
`STATIC_FILES` si on ajoute un script.

**Réseau lent ≠ hors-ligne** : sur un wifi mourant, `fetch()` peut
pendre 30-60 s. Le **lancement** (navigation vers `/` ou `/index.html`)
est servi depuis le shell en CACHE (`shellFirst`) : le shell est versionné
avec le SW, donc cohérent avec les scripts en cache, et la mise à jour
passe par le cycle du SW — plus jamais d'attente réseau au démarrage
(avant : network-first, jusqu'à 3,5 s perdues à chaque lancement en wifi
faible). Polices Google en cache-first. Toute stratégie network-first
restante passe par `fetchWithTimeout` — navigations hors shell (ou 1re
visite sans cache) bornées à `NAVIGATION_TIMEOUT_MS` (3,5 s),
APIs tierces (OpenFoodFacts / Nominatim) à `API_TIMEOUT_MS` (8 s →
repli cache puis fallback JSON). Ne jamais ajouter un `fetch()` nu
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

## Données partagées via Contexts

Pour éviter que chaque tab refasse son propre `db.getAll*()` à
chaque `dataBus.bump()`, les hooks de données sont **hoistés** au
niveau racine de `<App/>` via 4 providers (`DrinksProvider`,
`RatingsProvider`, `CategoriesProvider`, `SettingsProvider` dans
`data.jsx`). Les hooks `useDrinks() / useRatings() / useCategories()
/ useSettings()` sont devenus de simples `React.useContext(...)`.
Conséquence : un nouveau composant qui consomme ces données ne
déclenche **pas** de fetch IndexedDB supplémentaire — il lit la même
référence que le reste de l'arbre.

`<FamiliesContext>` complète le dispositif : `buildFamilies(drinks,
ratings)` n'est calculé **qu'une seule fois** dans `AppShell` puis
exposé via le context. `CategoriesTab`, `HistoryTab` et
`DrinkDetailSheet` consomment via `useFamilies()` au lieu de
rebuilder la map à chaque bump.

## Partage entre amis (architecture)

Le partage est **local-first** : la PWA reste la source de vérité
locale (Dexie intact). `proto/share.jsx` :
- **publie** un sous-ensemble minimisé de mes boissons (sans GPS) vers
  un backend de groupe, et
- **recopie** les boissons partagées des autres dans la table Dexie
  `sharedPool` (**LECTURE SEULE**). Le moteur de partage n'écrit JAMAIS
  dans `drinks/categories/ratings/settings` — uniquement `sharedPool` et
  `shareOutbox` (file d'envoi).

**Fiche d'un ami = son app en lecture seule** : onglets « Statistiques » /
« Historique » (`FRIEND_VIEWS`, un onglet visité reste monté). L'historique
est le MÊME `HistoryTab` que le mien (`readOnly`, `storageScope`
`friend:<id>` pour ses jours repliés/son mode, `allowSessions` = l'ami
partage son BAC) sous ses contextes : `FamiliesContext` =
`buildFamilies(ses boissons, ses notes)`, `CategoriesContext` =
`friendCategoriesFromDrinks` (dérivées de ses boissons). Mêmes vues (jour /
session), recherche, filtres, pages de session ; ni balayage, ni édition, ni
« + », ni renommage (`EntryRow` sans `onDelete`/`onOpenEntry`/`onDirectAdd`).

Les stats / le BAC d'un ami sont **recalculés en local** depuis ce pool
en **réutilisant le `StatsTab` existant** : `FriendStatsView` surcharge
`DrinksContext` / `SettingsContext` / `RatingsContext` (boissons + profil
de l'ami) puis monte `<StatsTab>`. **Aucune fonction de calcul n'est
dupliquée** — un ami passe par les mêmes `aggregateGeneral`,
`computeBACSessions`, `computeBacOverTime`, etc.

- Bus dédié `shareBus` (distinct de `dataBus`). Hooks : `useShare`,
  `useGroupMembers`, `useFavoriteFriend`, `useSharedDrinks`,
  `useSharedRatings`, `useFriendsBac`.
- Pas de socket : pull à l'ouverture + auto au premier plan (10 min au
  repos, **2 min en soirée** — une boisson, la mienne ou d'un ami, de moins
  de 12 h : `pullIntervalMs`) + bouton « Rafraîchir ». Passage en
  arrière-plan ⇒ `reconcile()` immédiat (le verre qu'on vient de noter part
  avant que le système ne suspende la page). Le « live » du BAC est un recalcul local
  (`useFriendsBac`, tick 60 s). **Sobriété données** : le pull est
  incrémental (cursor `share.cursor.<groupId>` sur `updated_at`) et la
  méta (profils + membres + `groups.created_by`) n'est demandée que sur
  la **première page** du drainage (`pullSince(cursor, { withMeta })`).
- **Aucune boisson d'ami perdue** (bug « mon ami ne voit pas le même taux
  que moi ») : (1) pagination **keyset** sur `(updated_at, uid)`
  (`pullSince(since, { afterUid })`) — un `gt(updated_at)` seul sautait les
  lignes de même horodatage au-delà de 1000 (republication du catalogue) ;
  (2) chaque pull relit `PULL_OVERLAP_MS` (10 min) AVANT le curseur
  (horloge d'un téléphone en retard, envoi lent commité après un pull plus
  récent), et le curseur n'est jamais dans le futur ; (3) côté serveur le
  trigger `shared_drinks_stamp` (schema.sql) pose `updated_at` à l'horloge
  du SERVEUR ; (4) `localizeSharedDrink` ré-exprime date/heure depuis
  `tsUtc` si l'ami est dans un autre fuseau ; (5) mon profil vu par le
  groupe (poids/sexe = paramètres de MON taux chez eux) est comparé au mien
  à chaque pull et republié s'il diffère (`profileNeedsRepublish`) — une
  publication échouée hors-ligne n'était jamais retentée. Le SDK Supabase
  passe par `_timedFetch` (20 s).
- **Delta d'envoi = empreinte du CONTENU** : `reconcile()` republie une
  boisson quand `sharedFingerprint(d)` (tous les champs publiés) diffère de
  celle mémorisée dans `share.pubindex` (`{ u, h, r }`, `sharedNeedsPublish`)
  — pas sur `updatedAt` seul. Bug historique : le hook Dexie `updating` ne
  posait jamais `updatedAt` (cf. § Base de données), une correction (« 20
  EcoCup » → « 20 cL ») n'était jamais republiée et les amis gardaient le
  taux énorme. Une entrée sans `h` (ancien format) est republiée une fois :
  auto-réparateur.
- **Watermark d'envoi** : `localDrinkToShared` publie TOUJOURS
  `updatedAt = Date.now()` (jamais le `updatedAt` du drink) — sinon une
  republication au re-join reste sous le cursor des autres membres et
  devient invisible à leur pull pour toujours. Même convention que les
  tombstones. La détection de delta locale reste `drink.updatedAt`
  (`share.pubindex`).
- **Codes d'invitation — « rejoindre doit marcher, toujours »** :
  - Un code a une forme **canonique** (`normalizeInviteCode` : majuscules,
    sans séparateur) et une forme **transmissible** (`formatInviteCode` :
    `XXXX-XXXX`). Un code circule à l'oral / par SMS / en copier-coller :
    casse, tiret et espaces ne doivent JAMAIS le faire refuser. La MÊME
    normalisation existe côté serveur (`public.normalize_invite_code`) et
    `join_group` compare des codes normalisés. Le client envoie la forme
    transmissible (celle stockée dans `invites.token`), pour rester
    compatible avec un backend pas encore migré.
  - Une invitation **ne périme jamais** et ne s'épuise pas (`expires_at`
    NULL, `max_uses` immense). L'ancien couple 30 jours / 50 usages, sans
    aucun moyen de régénérer un code, fermait le groupe DÉFINITIVEMENT —
    c'était le bug « rejoindre ne fonctionne plus du tout ». Ne jamais
    réintroduire d'expiration sans exposer d'abord une régénération.
  - `ensure_invite(group)` (RPC) rend le code courant du groupe, et en crée
    un si aucun n'est valide. Côté client `shareEngine.ensureInviteCode()`
    l'appelle au boot quand le code local manque (réinstallation, adhésion
    depuis un autre appareil) et à la copie depuis Paramètres. Le code local
    n'est qu'un CACHE, jamais la source de vérité.
  - `ensureIdentityNow()` **vérifie** l'identité à chaque appel au lieu de
    croire le cache `share.userId` : une session perdue faisait partir les
    RPC sans jeton (`auth.uid()` NULL) et « rejoindre » échouait pour
    toujours. Hors-ligne on ne forge JAMAIS une identité anonyme de
    remplacement (elle sortirait l'utilisateur de son groupe) — on retombe
    sur l'identité connue.
- **Cycle de vie du groupe** :
  - *Quitter* : `leave_group` (RPC) supprime MES lignes serveur ;
    `_resetGroupLocal()` purge l'état local (sharedPool, cursor, clés
    `share.*` de groupe, pubindex) sans toucher aux tables perso.
  - *Revenir* : `joinGroup` remet `share.pubindex` à zéro → `reconcile()`
    republie TOUT le catalogue local — « ses données le suivent ».
  - *Changer de groupe* : `joinGroup` sur un AUTRE groupe quitte d'abord
    l'ancien côté serveur puis `_resetGroupLocal()` (sinon le pool garde les
    boissons des anciens amis) et remet `creatorId` à null — le pull le
    reconfirmera. Deux entrées UI vers `JoinGroupForm` (friends.jsx) :
    l'écran d'amorçage hors groupe, et « Rejoindre un autre groupe » au pied
    de l'onglet quand on est déjà dans un groupe.
  - *Retirer quelqu'un* : RPC `remove_member(group, user)` — autorisé au
    **créateur** (`groups.created_by`), ou à **tout membre** si
    `created_by` est NULL ; le serveur purge drinks + profil +
    membership du retiré. UI : bouton sur la fiche ami (visible selon
    `shareState.creatorId`, le serveur re-vérifie), `Confirm.ask` danger.
  - *Administration visuelle* : `GroupAdminPanel` (friends.jsx, sous la
    liste des amis) — panneau « Administration du groupe » listant les
    profils avec un bouton « Retirer » chacun. Rendu UNIQUEMENT quand
    `creatorId === userId` (créateur strict, pas le cas `created_by`
    NULL). La SÉCURITÉ ne repose jamais sur cet affichage : la RPC
    `remove_member` re-vérifie les droits côté serveur (RLS) quoi que
    fasse l'UI — masquer/afficher n'est qu'un reflet des droits.
  - *Chez les autres* : après chaque pull à liste de membres saine, le
    moteur **prune** du `sharedPool` les boissons d'auteurs absents de la
    liste (les DELETE serveur sont invisibles au pull incrémental).
  - *Être retiré* : un exclu reçoit 0 ligne SANS erreur (RLS) ; le moteur
    le détecte (`authUserId` confirmé + absent de `members`) → reset
    local + toast. `members: null` (requête échouée) ne déclenche RIEN —
    une erreur réseau n'est pas une exclusion.
  - Toute modification des droits/RPC passe par `supabase/schema.sql`
    (idempotent, à ré-exécuter intégralement dans SQL Editor).
- **Pull sérialisé** : un seul `pull()` en vol (`_pullPromise`) ; un appel
  concurrent demande une passe de plus et attend la MÊME promesse (jamais de
  retour à vide ni de pulls parallèles). `pullFullHistory` attend le pull en
  vol AVANT de remettre le curseur à 0 (sinon il le réécrivait). Chaque pull
  capture le `groupId` au départ et abandonne toute écriture si le groupe a
  changé entre-temps (quitter pendant un pull ré-injectait les anciens amis).
- **File d'envoi et changement de groupe** : `_resetGroupLocal()` purge aussi
  `shareOutbox` (ses enregistrements visent l'ANCIEN groupe, refusés par RLS,
  ils bloquaient la file) ; `flushOutbox` abandonne tout upsert d'un autre
  groupe. Rien n'est perdu : la file est dérivée des boissons locales.
- **Cache du pool** : ne JAMAIS relire `sharedPool` directement dans un hook.
  `loadPoolByAuthor()` / `peekPoolByAuthor()` lisent une Map auteur → boissons
  mise en cache par `_poolVersion` ; toute écriture du pool (pull, retrait,
  reset) appelle `_touchPool()`. Les tableaux par auteur restent la MÊME
  référence tant que leur contenu (uid + updatedAt) ne change pas → un bump
  anodin du `shareBus` ne coûte rien. Hooks : `useSharedPool(id)` →
  `{ drinks, loading }` (la fiche ami ne flashe plus « vide »),
  `useSharedDrinks`, `useFriendsBac` (recalcul au tick 60 s, à la version du
  pool ou au profil des membres ; init synchrone depuis le cache).
- **Liste d'amis** : ordre stable `sortGroupMembers` (favori, puis
  alphabétique fr). La fiche ami lit le profil VIVANT du membre (pseudo,
  partage BAC republiés) et se referme si l'ami n'est plus dans le groupe.
- **Mode « Comparer »** (`proto/compare.jsx`, `CompareView`) : deux
  personnes côte à côte — par défaut MOI (gauche, ambre `T.accent`) face à un
  ami (droite, vert `T.good`, = couleurs des pastilles BAC). Entrées : carte
  « Comparer » en tête de l'onglet Amis (ami favori, sinon premier de la
  liste) et bouton de la fiche ami. Les deux côtés sont modifiables
  (`ComparePersonSheet`, choisir la personne d'en face = inverser) et
  inversables. Même sélecteur de période que Stats (« Tout » démarre à la 1re
  boisson DE CHACUN, avec avertissement si les historiques diffèrent).
  **Écart = relatif au PLUS PETIT**, affiché côté du plus grand
  (`compareDiff`) ; plus petit = 0 → écart ABSOLU (pas de division par zéro) ;
  grandeurs déjà en % ou bornées (degré, part de catégorie, note /5) → écart
  en POINTS. Lignes « duel » lisibles (grands chiffres serif + badge + barre
  de parts pleine largeur), pas de petits graphes. Alcoolémie comparée
  seulement si les DEUX partagent leur BAC. Tous les calculs passent par les
  helpers de stats (`buildCompareProfile` n'en réimplémente aucun) ; helpers
  purs testés dans `unit-compare.test.js`.
  **Répartition par catégorie** : seules les catégories COMMUNES aux deux
  sont comparées (une catégorie qu'une seule personne a n'apparaît pas), et
  les noms proches sont rapprochés — `categoriesMatch` (clé
  `categoryMatchKey` : casse, accents, ponctuation et pluriel s/x ignorés,
  plus UNE faute de frappe tolérée si les deux clés font ≥ 4 lettres :
  Vin=Vins, Bière=Bières=Bier, mais Vin≠Gin). Regroupement transitif
  (union-find) dans `buildCategoryDuel` ; les parts restent celles du TOTAL
  de chacun (mêmes chiffres que Stats) ; le nom d'en face s'affiche « ≈ … »
  sous le nom quand il diffère.
- **Classement** (`proto/leaderboard.jsx`, `LeaderboardView`) : tout le
  groupe, MOI compris (ligne ambre), classé sur une stat du registre
  `LEADERBOARD_STATS` (familles Volume / Fréquence / Alcoolémie ; `multiDay`,
  `periods`, `total`, `bac`). Entrée : carte « Classement » sous « Comparer »
  (`FriendsEntryCard`, même gabarit). Même sélecteur de période que Comparer
  (« Tout » = depuis la 1re boisson de chacun, note sur les cumuls). Podium
  2·1·3 (tokens `T.medalGold/Silver/Bronze` + `*Soft`) puis liste avec barre
  ∝ valeur. Rang « compétition » sur la valeur AFFICHÉE (`rankLeaderboard`).
  Stat d'alcoolémie + BAC non partagé ⇒ NON classé, en bas, « BAC non
  partagé » (jamais un taux inventé) ; aucune session ⇒ « Aucune session ».
  Chaque personne est évaluée par `cachedCompareProfile` : un chiffre du
  classement est celui de Comparer. Monté SOUS la fiche ami (zIndex 59 <
  60) : taper un ami ouvre sa fiche par-dessus, Retour revient au
  classement. Tests : `unit-leaderboard`, `app-friends-leaderboard`.
- **Latence Comparer / Classement** (mesurée, CPU ×6) : le coût au tap était
  (1) le re-rendu de TOUS les onglets montés par l'`AppShell` — corrigé par
  les éléments d'onglet mémoïsés (`categoriesEl`/`historyEl`/`statsEl`/
  `friendsEl`, verrou static-checks) — et (2) la construction du DOM de la
  vue. Règles : calculs via le cache module (`cachedCompareProfile`,
  `cachedBACSessions`, `cachedLiveBac`, `cachedSharedRatings` — WeakMap clé
  = TABLEAU de boissons, invalidé naturellement par toute écriture) ;
  préchauffage en idle depuis l'onglet Amis (`useFriendsPrewarm`, une
  personne par tranche) ; rendu PROGRESSIF (`useProgressiveStages` : page
  seule à la 1re image, puis contenu par morceaux pendant l'animation
  d'entrée). Ne jamais recalculer `computeBACSessions` directement dans ces
  vues ni rendre tout leur contenu dans le commit du tap.
- Transport derrière l'interface `ShareTransport` : `MockShareTransport`
  (amis fictifs Léa/Tom pour développer hors-ligne) ou
  `SupabaseShareTransport`. Choix dans **`js/share-config.js`** (édité à
  la main). La clé `anon`/`publishable` est publique (protégée par RLS) :
  OK à committer ; **jamais** la clé `service_role`.
- **Pastille favori** : un seul ami (qui partage son BAC) peut être mis
  en « favori » (étoile dans la liste / la fiche). Stocké en setting
  `share.favoriteId` ; `shareEngine.toggleFavorite(userId)` est une
  préférence **purement locale** (rien n'est publié au groupe).
  `HeaderBacStack` (friends.jsx, monté à droite du titre dans `AppHeader`)
  empile ma pastille (ambre) et celle du favori (`BacPill tone="good"`,
  verte) dans un **slot à hauteur fixe de 38 px** (= bouton menu) : la
  hauteur du header ne change JAMAIS. Seule, ma pastille garde sa taille
  normale ; à deux, les deux passent en variante `compact` de `BacPill`
  et `alignItems: stretch` aligne leurs largeurs. Les abonnements (tick
  BAC 60 s + shareBus) restent confinés à `HeaderBacStack`. **Résolution
  paresseuse** : si l'ami quitte le groupe la pastille disparaît sans
  effacer le choix ; seul `leaveGroup` purge `favoriteId`. Réutiliser
  `BacPill` (props `tone`/`compact`) pour toute nouvelle pastille —
  jamais de couleur en dur.

## Base de données & zéro perte de données

`js/database.js` (Dexie). **Règle d'or : ne JAMAIS perdre de données
utilisateur.**

- **Versions monotones & additives.** Ne jamais réutiliser ni baisser un
  numéro `version(n)`. Une migration **ajoute** (table / index) — elle ne
  drop / rename / réécrit jamais une table contenant des données. Un drop
  n'est toléré que sur une table **vide/orpheline** (cf. v4 qui supprime
  `bacRecords`, jamais écrite).
- **Snapshot avant toute étape destructive.** La migration v5 écrit
  d'abord un export complet v4 dans la table `backups`, **puis** seulement
  rétro-remplit les `uid`. Si l'`upgrade` jette, Dexie **annule** le bump
  (pas d'état à moitié migré). Reproduire ce schéma pour toute future
  migration qui touche des données. Même règle hors migration :
  `importData` (écrase tout) et `clearAllData` (« Tout effacer ») passent
  par `_snapshotPersonalTables('pre-import' | 'pre-clear')` AVANT d'agir,
  et `normalizeCategoryData` snapshotte avant de fusionner des lignes.
- **Stockage persistant.** `ensurePersistentStorage()` (appelé au boot
  par le constructeur de `DatabaseManager`) demande
  `navigator.storage.persist()` : sans ce flag, IndexedDB est du
  stockage « best-effort » que le navigateur peut évincer sous pression
  disque (perte totale silencieuse). Best-effort, re-tenté à chaque boot
  tant que non accordé.
- **Snapshot automatique quotidien.** `maybeAutoBackup()` (appelé en
  idle au boot, cf. AppShell) écrit au plus un export complet par 24 h
  dans `backups` (label `'auto'`, garde-fou `backup.lastAutoAt`).
  Rétention : les 5 snapshots `'auto'` les plus récents ; les snapshots
  de migration (`pre-v5`, `pre-normalize-categories`, `pre-import`,
  `pre-clear`…) ne sont JAMAIS purgés par cette rotation.
- **Lectures rapides** : lire une table par clé primaire (`toArray()` →
  getAll natif) puis trier/filtrer en JS — JAMAIS un parcours curseur
  (`orderBy(index).reverse().toArray()`, `.filter().count()`) sur `drinks`,
  qui paie un aller-retour IndexedDB PAR enregistrement (~3,5× plus lent,
  mesuré). `getAllDrinks` = `sortDrinksByDateDesc(toArray())` (même ordre
  exact que l'ancien index inversé : date décroissante puis id, boissons sans
  date valide exclues — testé dans `db.test.js`) ; comptages/filtres de
  catégorie via `_drinksInCanonicalCategory`. Ces lectures tournent au boot
  et après CHAQUE écriture.
- **Hooks Dexie `updating`** : RENVOYER les modifications additionnelles
  (`return { updatedAt: new Date() }`) — Dexie 3 IGNORE toute mutation de
  l'argument `modifications` (bug historique : `updatedAt` jamais avancé →
  corrections jamais republiées au groupe). Testé dans `db.test.js`.
- **`uid` stable par boisson** (`genUid`, rétro-rempli en v5) : identité
  globale pour le partage, indépendante de l'`++id` local.
- **`setSetting(key, null)` SUPPRIME la clé** (pas de valeur `null`
  fantôme). Les préférences partagées (`share.*`, dont `share.favoriteId`)
  suivent cette convention.
- `importData` / `clearAllData` ne touchent **que** les tables perso
  (`categories`, `drinks`, `settings`, `drinkRatings`) et sont
  **transactionnels** (rollback complet si échec). `sharedPool` /
  `shareOutbox` / `backups` ne sont pas wipés par là — `sharedPool` est
  dérivé/jetable (rechargé au pull, purgé au `leaveGroup`).
- **Ne pas casser le cache SW** : à chaque modif statique, bumper le triple
  `CACHE_NAME / STATIC_CACHE / DYNAMIC_CACHE` (+ `STATIC_FILES` si nouveau
  script), sinon les clients restent sur l'ancien build.

## Onglets persistants

Les 4 onglets (Catégories / Historique / Stats / Amis) ne sont **pas**
démontés au switch : ils restent dans le DOM avec
`display: none`. Seul le premier tab actif au lancement est monté
(le tab persisté en localStorage). Chaque tab visité ensuite reste
monté pour la session. Cela évite le coût de re-mount du StatsTab
(10 sections, plusieurs SVG charts) lors des allers-retours.

**Revers : chaque retour sur un onglet (display:none → flex) re-layoute TOUT
son DOM et relance TOUTES ses animations CSS.** La taille du DOM d'un onglet
est donc un budget — bug historique : l'Historique pré-monté finissait par
rendre tous les jours (40 000 nœuds pour 1 500 boissons → ~9 s pour ouvrir
l'onglet à CPU ×6). Règles :
- **Historique = rendu au défilement** : `HIST_INITIAL_DAYS` jours au montage,
  puis `HIST_PAGE_DAYS` de plus quand la sentinelle de fin de liste entre
  dans la marge `HIST_PREFETCH_PX` (IntersectionObserver recréé à chaque
  extension ; extension en `startTransition` → rendu découpé, défilement
  fluide). Recherche/filtre changé → retour aux premiers jours, en haut.
  Chaque `DayGroup` porte `content-visibility: auto` (+ `contain-intrinsic-
  size: auto …`) : les jours hors écran ne sont ni layoutés ni peints.
  Ne JAMAIS revenir à « tout monter en idle ».
- **Références stables** : `stabilizeEntries` / `stabilizeDayGroups` (data.jsx)
  réutilisent les objets d'entrée / de jour ÉGAUX EN VALEUR d'un rendu à
  l'autre → après un ajout, seules les lignes changées se re-rendent (les
  `DayGroup`/`EntryRow` sont `React.memo`). L'égalité (`sameHistoryEntry`)
  couvre tout ce que la ligne affiche et transmet (famille, prix de réf.,
  note, drink brut entier) : une entrée réutilisée n'est jamais périmée.
- `staggerStyle` n'anime QUE les `max` premiers items (12) : au-delà, aucune
  animation (hors écran de toute façon, et relancée à chaque bascule).
- Mesures de référence (Chromium, CPU ×6, 1 500 boissons ; script de bench
  Playwright hors dépôt) : ouvrir l'Historique 9,4 s → ~0,1 s ; revenir aux
  Catégories 0,64 s → ~0,04 s ; boot jusqu'à la grille 0,98 s → 0,46 s ;
  ajout avec l'Historique affiché 1,37 s → ~0,55 s. Identique à 5 000
  boissons (DOM initial constant ≈ 1 360 nœuds).

## Tests manuels avant push

- Add drink avec / sans prefill, chaque unité, chaque catégorie.
- **Recherche Catégories** : taper le « + » sur un résultat de recherche
  ajoute bien la boisson (régression historique).
- **Recherche tolérante** : « BIERE », « biere » et « Bière » donnent la même
  chose ; « chardonay » trouve Chardonnay (section « Résultats approchants »
  à la racine, mention « Aucune correspondance exacte » dans l'Historique et
  dans une catégorie) ; « jup 50 » trouve la Jupiler 50 cL ; le nom d'un bar
  retrouve les entrées bues là-bas (Historique) ; « vin » ne propose pas le Gin.
- **Historique rapide** : avec un gros historique, l'onglet s'ouvre sans
  délai ; en défilant, les jours suivants arrivent avant d'atteindre le bas ;
  une recherche ramène en haut de liste.
- **Champs numériques** : qty, degré et poids ouvrent le pavé numérique ;
  la virgule **et** le point sont acceptés ; vider le champ ne laisse pas
  un « 0 » fantôme.
- **Créer une catégorie** (nom + icône) ; renommer ; doublon (casse /
  accent) refusé avec message avant mutation.
- **Premier lancement** (données effacées / nouvel appareil) : aucune
  catégorie n'apparaît ; « + » propose de nommer la première catégorie,
  créée à l'enregistrement de la boisson.
- **Renommer une session** (iPhone ET Android) : dialogue en haut de l'écran,
  qui ne bouge PAS quand le clavier s'ouvre/se ferme ; glisser le doigt sur le
  dialogue ou le voile ne déplace rien ; sans texte d'exemple dans le champ.
- **Sheets + clavier** (ajout, édition de catégorie) : la sheet remonte
  au-dessus du clavier en glissant ; la page derrière ne défile jamais.
- **Stats › Personnaliser** : l'œil masque une section (barrée dans la
  liste), « N sections masquées » en bas de l'onglet ; ré-afficher la remet.
- **Amis — taux identique** : mon taux sur mon appareil = celui que voit un
  ami (même après un verre noté juste avant de fermer l'app, ≤ 2 min en
  soirée) ; ré-exécuter `supabase/schema.sql` après mise à jour.
- **Déplacer une famille** via « Déplacer vers… » (fiche détail) et via
  « Modifier la boisson » : elle quitte l'ancienne catégorie et apparaît
  dans la nouvelle ; la fiche reste ouverte avec la nouvelle couleur.
- Edit d'une entrée : la famille doit rester (autres entrées
  intactes).
- Edit d'une famille : toutes les entrées migrées d'un coup.
- Suppression d'une entrée depuis le détail : si dernière, sheet se
  ferme ; sinon timeline mise à jour.
- Swipe gauche dans Historique → suppression.
- BAC : ajouter une bière maintenant et vérifier que la pilule
  d'en-tête monte, que la projection se courbe, que le scrubber suit
  le doigt.
- **BAC — deux épisodes** : une boisson la veille + une maintenant →
  le taux courant et la sobriété ne dépendent QUE de l'épisode en
  cours ; la projection démarre à l'épisode du soir. « Sobriété »
  juste après une boisson > `taux/150` (montée d'absorption comptée).
- **BAC — cellules** : sous « Sobriété » / « Conduite » l'heure cible
  « → HH:MM » s'affiche (et « — » quand déjà sobre/légal).
- **BAC — prévision de session** : juste après un verre, la courbe
  pointillée MONTE d'abord (absorption en vol) puis redescend ; toute la
  courbe (jusqu'à 0) rentre dans le graphe, sans fin coupée au bord droit.
- **Calendrier / Sessions** : le calendrier occupe toute la largeur sur
  chaque période (Semaine = 7 jours, Mois/Jour = mois en 7 colonnes,
  Année = 12 grandes cases mois, Tout = années × 2 lignes de 6 mois) ; 1er tap → infobulle + « Voir … »,
  2e tap → ouvre ce jour/mois ; la liste Sessions montre date, durée, pic ;
  une soirée qui passe minuit a le même pic sur les deux jours.
- **Badges Δ%** : jamais par-dessus la valeur ; sur une période en cours,
  la comparaison est « à date » (pas de fausse baisse en début de mois).
- **Période vide** : seule l'Alcoolémie s'affiche, puis « Pas de données
  disponibles » en bas ; les records d'alcoolémie suivent la période.
- **Heure (natif)** : le champ Heure ouvre le sélecteur DU SYSTÈME ; choisir
  une heure la pose ; vider le champ n'enregistre jamais d'heure vide.
- **Thème** : basculer Clair ↔ Sombre repeint TOUT du premier coup — cartes
  de catégories, lignes d'historique, figures, ET les widgets natifs
  (champs date/heure, barres de défilement) ; aucun élément ne reste sur
  l'ancien thème, dans les deux sens.
- **Paysage** : coucher le téléphone n'affiche jamais l'UI en horizontal
  (verrou d'orientation en PWA installée, voile « Tourne ton appareil »
  ailleurs) ; en portrait tout revient normalement.
- **Rejoindre un groupe** : saisir le code en minuscules, sans tiret ou avec
  des espaces fonctionne ; un mauvais code donne un message distinct d'une
  invitation expirée ; « Rejoindre un autre groupe » (pied de l'onglet Amis)
  bascule proprement de groupe (les amis de l'ancien disparaissent).
- **Couleur de catégorie** : « Modifier » → slider Teinte ; la pastille/
  l'icône se recolorent en direct ; « Auto » revient au défaut ; la
  couleur persiste au reload et survit à un renommage. **Changer
  UNIQUEMENT la couleur** (sans toucher au nom) : la carte de la grille,
  les lignes de familles ET les pilules de l'Historique se recolorent
  immédiatement, sans reload ni autre action.
- **Prix intelligent** : saisir un prix sur Jupiler 25 cL, rouvrir
  l'ajout avec Jupiler 50 cL → champ prérempli au double (hint €/L
  affiché) ; modifier la quantité re-calcule ; taper un prix manuel
  puis changer la quantité ne l'écrase plus ; après la saisie manuelle
  le bouton « Suggestion : X € — appliquer » ré-active l'auto d'un tap.
- **Hors-ligne / réseau lent** : couper le réseau → l'app boote depuis
  le cache (installée) ; ajouter une boisson avec géoloc consentie →
  les coordonnées sont enregistrées sans adresse, et l'adresse se
  complète toute seule au retour du réseau. En wifi très faible (PWA
  déjà visitée), le lancement est immédiat : le shell vient du cache, sans
  attendre le réseau.
- **Permissions** : le dialogue de consentement géoloc n'apparaît
  qu'UNE fois (puis plus jamais, quel que soit le choix) ; refuser la
  permission navigateur ne redéclenche plus aucune invite ; le scanner
  ne demande la caméra qu'à sa première ouverture.
- **Amis — admin** : le panneau « Administration du groupe » n'apparaît
  que pour le créateur du groupe ; « Retirer » passe par une Confirm
  danger, purge la liste et le pool ; un non-créateur ne voit PAS le
  panneau (et le serveur refuse de toute façon).
- **Sheets** : chaque fermeture (X, Annuler, succès, backdrop, Escape,
  Retour système) glisse vers sa sortie au lieu de disparaître sec ;
  aucune interaction possible pendant la sortie.
- **Sheets — glisser** (téléphone réel, iOS ET Android) : une sheet monte
  depuis le bas de l'écran sur toute sa hauteur ; la tirer par l'en-tête la
  fait suivre le doigt (le voile s'éclaircit) ; petit glisser relâché =
  retour en place, coup sec vers le bas = fermeture ; faire défiler un
  formulaire long ne ferme jamais la sheet ; le tiroir Paramètres se
  repousse vers la gauche.
- **Historique — balayage** : la ligne suit le doigt ; relâchée au-delà du
  seuil (ou d'un coup sec) elle sort par la gauche puis la liste se
  referme ; « Annuler » la restaure ; un petit balayage la remet en place.
- **Thème** : la bascule Clair ↔ Sombre est un fondu enchaîné (pas de
  flash), et tout est repeint à la fin du fondu.
- **Confirmation** : « Annuler » / « Confirmer » font sortir le dialogue
  en fondu-réduction, sans disparition sèche.
- **Re-tap onglet** : dans Bière avec une recherche, re-taper « Catégories »
  ramène à la grille, recherche vidée ; re-taper Historique/Stats remonte en
  haut.
- **« + » dans une catégorie** : pas de sélecteur, étiquette de la catégorie ;
  la boisson y est enregistrée. Depuis la racine : dernière catégorie utilisée
  pré-cochée. Taper « jup » propose les variantes connues ; un tap remplit.
- **Ajout en un tap** (« + », favori, « Ajouter » de la fiche) : toast
  « Annuler » qui retire bien la boisson.
- **Favoris** : étoile dans la fiche → carte dans « Favoris » en tête de
  Catégories ; tap = ajout ; renommer la boisson garde l'épingle.
- **Pastille BAC** : tap → Stats › Alcoolémie (période Jour).
- **Sessions — Historique** : « Par session » sépare l'historique en
  cartes (nom ou date, heures, consos, pic) ; le crayon nomme/renomme ; le
  nom tient après l'ajout d'une boisson (même avant la 1re) ; « anniv »
  dans la recherche retrouve toute la session « Anniv… » ; une bière sans
  alcool bue à jeun forme une session « sans alcoolémie » et ne fusionne rien.
- **Sessions — page** : taper une session (Historique ou Stats › Sessions)
  ouvre sa page : résumé avec écarts vs la session moyenne, courbe de la
  session (rejouable au doigt), boissons, rythme heure par heure,
  catégories, top, dépenses, carte ; Retour système la referme ; une
  session en cours affiche « Écoulé » et la descente prévue en pointillés.
- **Sessions — amis** : dans la fiche d'un ami qui partage son BAC, ses
  sessions s'ouvrent aussi (sans crayon, ni carte ni dépenses).
- Carte : un drink avec coordonnées doit apparaître ; sans coords,
  message vide. Aucune tuile filigranée « API KEY REQUIRED », en clair
  comme en sombre. Sur téléphone, UN doigt déplace la carte, pinch zoome ;
  la page défile en touchant hors de la carte. Taper un rond de plusieurs
  boissons : la liste défile au doigt jusqu'en bas.
- **Bière sans alcool / très peu alcoolisée** bue seule : une session
  « N conso · sans alcoolémie » apparaît (Historique « Par session », Stats ›
  Sessions) ; le temps bourré n'augmente pas.
- **Correction partagée** : corriger une boisson (ex. 20 EcoCup → 20 cL) ;
  après le prochain pull de l'ami, son appareil affiche le taux corrigé.
- **Graphe BAC** : avec un taux très élevé (> 1500 mg/L) la courbe garde sa
  forme (pas de plateau) ; en-tête « Pic de la session » avec la valeur et
  « prévu à / atteint à HH:MM ».
- **Records** : taper un record ouvre la page de sa session.
- **Calendrier** : Année = 12 grandes cases mois, Tout = 6 mois par ligne ;
  toutes se tapent facilement au doigt.
- **Historique d'un ami** : fiche ami › « Historique » : ses jours, ses
  sessions (si BAC partagé), recherche et filtres ; aucune action
  d'écriture ; mon propre mode « Par jour / Par session » n'est pas touché.
- Tiroir paramètres : ouvre depuis la gauche, slide animé.
- FAB : à environ ~14 px du bord droit, ne déborde pas.
- **Amis — favori** : l'étoile n'apparaît que sur un ami qui partage son
  BAC ; la mettre affiche une pastille **verte compacte** sous la mienne
  dans la pile à droite du titre, **sans changer la hauteur du header**
  (slot fixe 38 px) ; un seul favori à la fois ; persiste au reload ;
  disparaît au « Quitter le groupe ».
- **Amis — stats** : ouvrir un ami recalcule ses stats via le même
  `StatsTab` ; un ami qui ne partage pas son BAC masque Sessions / Temps
  bourré / % bourré (pas de poids → pas de chiffre inventé).
- **Amis — comparer** : carte « Comparer » → Toi (gauche) vs ami favori ou
  premier ami ; chaque ligne affiche les deux valeurs, le badge d'écart pointé
  vers le plus grand et la barre de parts ; inverser / changer une personne ;
  un ami sans BAC partagé masque l'Alcoolémie (message, aucun taux inventé) ;
  depuis la fiche ami, le bouton de comparaison met cet ami à droite et
  Retour revient à la fiche.
- **Amis — comparer (catégories)** : « Vin » chez l'un et « Vins » chez
  l'autre sont comparés sur une même ligne (« ≈ Vins » sous le nom) ; une
  catégorie que seule une personne a n'apparaît pas.
- **Amis — classement** : carte « Classement » → podium + liste, moi inclus ;
  famille Alcoolémie : un ami sans BAC partagé est en bas, « BAC non
  partagé », sans rang ; taper un ami ouvre sa fiche, Retour revient au
  classement ; « Fréquence » absente sur « Jour ».
- **Latence** : taper « Comparer » / « Classement » fait glisser la page
  immédiatement (le contenu arrive pendant l'animation), même avec l'onglet
  Stats déjà visité.
- **iPhone (PWA ré-installée)** : plus aucun flou sur le titre, la pastille
  BAC ni le bouton menu ; la barre d'état prend la couleur du thème.
- **Amis — retour** : la fiche ami pousse depuis la droite ; le geste
  retour système la referme (sortie vers la droite) ; un autre geste
  retour ramène à l'onglet Catégories ; répétable à volonté (jamais de
  rechargement de page ni de geste « mort »).

## Ce qu'il NE faut pas faire

- Ajouter de la logique business directement dans `proto/dist/*.js`
  (sera écrasé au prochain build).
- Bypass le service worker en cassant la liste de cache.
- Importer un nouveau bundler (ex. Vite, Webpack) sans en discuter —
  l'archi statique est volontaire pour Netlify.
- Pousser des secrets : pas de clés API, pas de tokens, jamais (la clé
  Supabase `anon` est l'exception publique ; **jamais** `service_role`).
- Faire écrire le moteur de partage dans les tables perso
  (`drinks/categories/ratings/settings`) : il n'écrit QUE dans
  `sharedPool` / `shareOutbox`.
- Baisser / réutiliser un numéro de version Dexie, ou drop une table
  pleine sans snapshot `backups` préalable (= risque de perte de données).
