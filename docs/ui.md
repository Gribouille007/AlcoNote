# UI — formulaires, navigation, sheets, onglets

Comportements d'interface détaillés. Les règles transverses (DA, tokens,
animations, gestes) sont dans `CLAUDE.md` § « Direction artistique » ; les
valeurs visuelles dans `DESIGN.md`.

## Formulaires (primitives partagées)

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
  `Segmented({ options: [{ id, label, disabled? }], value, onChange,
  ariaLabel })` : choix exclusif (radiogroup) ; `UnitToggle` en est la version dense.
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
`EditFamilySheet`), le poids et la taille (Paramètres › `ProfileRow numeric`)
composent uniquement avec ces primitives. `ProfileRow` enregistre à la perte de
focus (`SettingsDrawer` la provoque à la fermeture : Retour, Échap) et refuse une valeur hors `min` / `max` (30–200 kg, 50–250 cm) : toast, et
l'ancienne valeur revient. Les sheets montées dans
`app.jsx` / `history.jsx` portent un `key={…id}` pour un remount propre
quand la cible change (évite des champs figés sur l'ancienne cible).

## Navigation & ajout — comportements attendus

Revue UX (comparée à DrinkControl, Less, Untappd et aux guidelines iOS/
Material). Ces règles sont couvertes par `app-ux-flows.test.js` :

- **Re-tap sur l'onglet actif** = retour à la racine de l'onglet
  (`onTabPress`, app.jsx) : Catégories revient à « Toutes » ET vide la
  recherche, puis chaque zone `data-tab-scroll` de l'onglet remonte en haut
  (`scrollTabToTop`). Tap sur un AUTRE onglet : bascule simple, l'état de
  chaque onglet est conservé. Toute nouvelle zone défilante d'un onglet
  porte `data-tab-scroll`.
- **Onglet Catégories** : le rail (`CategoryRail`) reste affiché et **filtre**
  la liste du dessous, sans page intermédiaire ; le Retour système ramène à
  « Toutes ». Changer de catégorie vide la recherche (sinon « Rechercher dans
  Bière » devient une recherche fantôme ailleurs). Une ligne par **boisson**
  (`groupFamilies`, data.jsx : nom + catégorie), une pastille d'ajout par
  variante (`variantLabel` ; le degré n'y figure que s'il distingue deux
  variantes). Taper le nom ouvre la fiche de la variante épinglée, sinon de la
  plus bue ; la fiche passe de l'une à l'autre (pastilles « Contenances »), et
  d'elle-même quand la dernière entrée de l'une est supprimée (plus aucune
  contenance ⇒ elle se ferme). « Toutes » montre les
  favoris puis les `ALL_DRINKS_INITIAL` boissons les plus bues, le reste
  derrière « Voir tout » (budget DOM, cf. § Onglets persistants).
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
  « Annuler » (supprime le drink créé). Le toast attend `undo` et affiche
  l'échec lui-même. Ne jamais ajouter un chemin
  d'ajout instantané qui n'y passe pas. La boisson y naît **en cours**
  (`endedAt: null`, comme « Je commence ») : le bandeau « En cours » propose
  « Fini ».
- **« Terminer mes boissons moi-même »** (Paramètres › Boissons, réglage
  `MANUAL_END_KEY` = `drinks.manualEnd`, `false` = coupé) : coupé, toute
  boisson ajoutée est finie à son début (`directAdd` et formulaire), sans « Je
  commence », « Déjà finie ? » ni bandeau. Les boissons déjà en cours gardent
  leur bandeau. La fin se règle toujours dans « Modifier l'entrée ».
- **Fiche détail** : « Ajouter » = ajout direct (la fiche reste ouverte, la
  timeline se met à jour) ; « Personnaliser l'ajout » = formulaire
  prérempli (`onAddAgain`). Taper une ligne de l'historique de la fiche ouvre
  `EditEntrySheet` pour CETTE entrée (portail vers `<body>`, empilé). La
  cellule « cL » n'apparaît que si l'unité n'est pas déjà le cL. Sous 360 px,
  les cellules qui ne tiennent pas (la Note) passent à la ligne (`.alco-facts`,
  CSS injecté de `shared.jsx`) ; à partir de 360 px, une seule ligne. À 0 %,
  un `ToggleRow` au-dessus de l'historique : « Compter dans les stats et les
  sessions » (`docs/donnees.md` § Boissons à 0 %).
- **Favoris** : une VARIANTE (nom+qté+unité+degré) s'épingle via l'étoile de
  la fiche ; setting Dexie `fav.families` (JSON array de `familyKey`, suit
  l'export/import) ; helpers `parseFavorites` / `resolveFavorites` /
  `toggleFavoriteFamily` / `renameFavoriteFamily` (data.jsx). Section
  « Favoris » en tête de « Toutes », dans l'ordre d'épinglage : la boisson y
  figure avec toutes ses contenances, et n'est pas répétée plus bas. Déplacer une
  boisson garde l'épingle (catégorie hors clé) ; `EditFamilySheet` la migre au
  renommage, pour chaque contenance renommée. Une épingle orpheline est ignorée, pas effacée.
- **Pastilles BAC de l'en-tête tapables** : la mienne → onglet Stats,
  période Jour, section Alcoolémie dépliée et amenée à l'écran (prop
  `focusRequest` de `StatsTab`, sections repérées par `data-stats-section`) ;
  celle du favori → sa fiche ami.
- **Périodes Stats** : jamais de navigation vers le futur
  (`canShiftForward`) ; hors période courante (`isCurrentPeriod`), lien
  « Revenir à aujourd'hui ».
- **« + » de la barre** (cahier v4 § 3.2) : au milieu de la barre d'onglets
  (`BottomNav`, hors du `tablist`), jamais flottant au-dessus du contenu. Il
  (`aria-label` « Ajouter » / « Fermer », `aria-haspopup="menu"`) ouvre
  `AddMenu` : Boisson (« Boisson dans Vin » depuis une catégorie) · Repas ·
  Vomi · Éthylotest. Referment le panneau : le « × », le voile, Échap, Retour,
  un onglet. Au clavier, le focus entre sur « Boisson » et revient au « + »
  (sauf fermeture par un onglet : il y reste). Un
  toast encore affiché monte au-dessus du panneau : « Annuler » reste possible
  (décalage calé sur la hauteur du panneau, `AppShell`). Les zones défilantes
  n'ont donc plus de marge réservée en bas. Les tests passent par `ctx.openAddDrink()`.
- **Début / fin d'une boisson** : le bouton principal d'`AddDrinkSheet` est
  « Je commence » (`endedAt: null`) ; « Déjà finie ? » ouvre Début / Fin
  (`drinkEndedAtFor`, fin avant début ⇒ lendemain ; début > 4 h ⇒ bolus ; fin pas
  touchée ⇒ elle suit le début : `suggestDrinkEnd`, durée moyenne de la catégorie
  ou 30 min, jamais après maintenant — choix du propriétaire) et
  le bouton redevient « Enregistrer ». `EditEntrySheet` montre la fin
  (« Fin (en cours) ») ; tant qu'on n'y touche pas, elle suit le début
  (`shiftedEndedAt`, même durée).
- **Bandeau « En cours »** (`InProgressBanner`, app.jsx) : une ligne par
  boisson en cours (« depuis HH:MM · durée ») avec « Fini » ; après 1 h 30,
  « Tu as fini ta X ? » [Oui, à HH:MM (`suggestDrinkEnd`)] [Encore en cours]
  [Choisir l'heure] ; à début + 4 h, clôture automatique avec toast
  « Annuler ». « Tout fini » dès 2 boissons. Pas de repas / vomi /
  éthylotest ici (retirés à la demande du propriétaire) : le « + » les ouvre.
  Rafraîchi toutes les 30 s et au retour au premier plan ; pastille d'icône via la Badging API quand elle existe.
- **Sélecteurs natifs date / heure** : vides, WebKit (iOS) les écrase à la
  hauteur du padding. Tout `<input type="date|time">` porte `minHeight:
  PICKER_MIN_H` (40, formulaires ; `TimeField` l'inclut) ou
  `PICKER_MIN_H_COMPACT` (30, lignes du profil) — `shared.jsx`.
- **Repas / vomi** : `EventSheet` (modals.jsx, ouverte par
  `EventEditor.open(ev?)`) : type, date + heure seulement (pas de
  raccourcis « Il y a 15 min », retirés à la demande du propriétaire) ; ajout annulable, édition, suppression. Un vomi
  affiche `VomitSafetyCard` (PLS, 15 / 112). Le Journal (Historique, sans
  recherche) intercale les événements entre les boissons
  (`mergeTimeline`, `EventRow` : tap = modifier, balayage = supprimer ; un
  jour qui n'a que des événements a aussi sa place).
- **Éthylotest** : même `EventSheet` (type `breath`), ouverte depuis le menu
  du « + » (« Noter une mesure d’éthylotest ») et la
  page de session (« Ajouter une mesure d’éthylotest ») : valeur obligatoire
  (`NumberField`), 2ᵉ souffle facultatif (moyenne), unité de l'appareil
  figée sur la mesure, conditions de mesure (`breathTips()`). Le Journal
  affiche la valeur et « retenue pour la calibration » ou le motif du rejet
  (`breathRowNote`). Unité : Paramètres › Profil (`BreathUnitPicker`).
- **Anniversaire** : `BirthdayBanner`, une fois par an
  (`profile.birthdayShownYear`), refermable.
- **Échap** ne ferme que l'overlay du DESSUS (pile `_overlayStack` de
  `SheetOverlay`).
- Onglet Amis hors partage : bouton « Activer le partage » direct (même
  confirmation que le switch des Paramètres).

### Compagnons (« Avec… »)

- **`CompanionPicker`** (companions.jsx), au formulaire d'ajout (« Avec… »,
  entre Note et Lieu) et dans « Modifier la session » : ronds à initiale des
  `COMPANIONS_SHOWN` (4) personnes les plus souvent présentes, en jours
  (`companionChoices`, pur), plus celles déjà choisies. « Autre » ouvre une
  recherche (4 résultats au plus) qui ajoute aussi un nom nouveau ; les amis du
  groupe pas encore liés y sont. La valeur est une liste de CLÉS (uid,
  `friend:<id>`, `new:<nom>`) : aucune personne n'est créée avant
  l'enregistrement. Le parent attend `commitRef.current()`, qui crée et
  renvoie les uid, nom encore dans le champ compris ; un nom qui ressemble à
  une personne (« Max », et Maxime existe) lève une erreur affichée au lieu de
  deviner. L'attendre AVANT toute autre écriture. Prérempli par la reprise
  de la session ouverte (`companionsCarryOver`).
- MES sessions : ligne `CompanionPills` (« Avec qui ? » en pointillé s'il n'y a
  personne) sur la carte et en haut de la page ; un tap ouvre
  `EditSessionSheet`, qui applique la liste à toutes les boissons. Sur la page,
  dessous, les suggestions « Tu étais avec Paul ? [Oui] [Non] »
  (cf. `docs/partage.md`).
- Bandeau **Souvenir** sous « Dernière session » ; Paramètres › Compagnons :
  interrupteur Souvenirs + liste des personnes (suppression confirmée).

## Sheets / overlays

- `SheetOverlay` accepte `side: 'bottom' | 'left' | 'right'` et porte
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
  `placeholder` d'exemple dans un champ de nom (confondu avec une valeur) ;
  le nom d'une session montre son titre actuel, la date.
- **Champ prêt à écrire** : un bouton qui ouvre un champ (Rechercher de
  l'Historique, « Autre » de `CompanionPicker`) le monte sous
  `ReactDOM.flushSync` avec `autoFocus` : iOS n'ouvre le clavier que si le
  champ prend le focus PENDANT le geste.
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

## Onglets persistants

Les 4 onglets (Catégories / Historique / Stats / Amis) ne sont **pas**
démontés au switch : ils restent dans le DOM avec
`display: none`. Seul le premier tab actif au lancement est monté
(le tab persisté en localStorage). Chaque tab visité ensuite reste
monté pour la session. Cela évite le coût de re-mount du StatsTab
(quatre vues, plusieurs SVG charts) lors des allers-retours.

**Revers : chaque retour sur un onglet (display:none → flex) re-layoute TOUT
son DOM et relance TOUTES ses animations CSS.** La taille du DOM d'un onglet
est donc un budget — bug historique : l'Historique pré-monté finissait par
rendre tous les jours (40 000 nœuds pour 1 500 boissons → ~9 s pour ouvrir
l'onglet à CPU ×6). Règles :
- **Historique = rendu au défilement** : `HIST_INITIAL_DAYS` jours (ou
  sessions) au montage,
  puis `HIST_PAGE_DAYS` de plus quand la sentinelle de fin de liste entre
  dans la marge `HIST_PREFETCH_PX` (IntersectionObserver recréé à chaque
  extension ; extension en `startTransition` → rendu découpé, défilement
  fluide). Recherche ou vue changée → retour au début, en haut.
  Un jour choisi dans le calendrier monte la liste jusqu'à lui, puis recale
  le défilement (hauteurs estimées des voisins).
  Chaque `JournalDay` / `SessionCard` porte `content-visibility: auto` (+ `contain-intrinsic-
  size: auto …`) : les jours hors écran ne sont ni layoutés ni peints.
  Ne JAMAIS revenir à « tout monter en idle ».
- **Références stables** : `stabilizeEntries` / `stabilizeDayGroups` (data.jsx)
  réutilisent les objets d'entrée / de jour ÉGAUX EN VALEUR d'un rendu à
  l'autre → après un ajout, seules les lignes changées se re-rendent (les
  `JournalDay`/`EntryRow`/`SessionCard` sont `React.memo`). L'égalité (`sameHistoryEntry`)
  couvre tout ce que la ligne affiche et transmet (famille, prix de réf.,
  note, drink brut entier) : une entrée réutilisée n'est jamais périmée.
- `staggerStyle` n'anime QUE les items d’index 0 à `max` (12), soit 13 : au-delà, aucune
  animation (hors écran de toute façon, et relancée à chaque bascule).
- Mesures de référence (Chromium, CPU ×6, 1 500 boissons ; script de bench
  Playwright hors dépôt) : ouvrir l'Historique 9,4 s → ~0,1 s ; revenir aux
  Catégories 0,64 s → ~0,04 s ; boot jusqu'à la grille 0,98 s → 0,46 s ;
  ajout avec l'Historique affiché 1,37 s → ~0,55 s. Identique à 5 000
  boissons (DOM initial constant ≈ 1 360 nœuds).

### Banc de performance (`npm run perf`)

`tools/perf/bench.js` (Playwright, hors PWA : le journal synthétique est
généré dans le navigateur de test, jamais livré) mesure démarrage,
Historique, recherche, sessions, ouverture des Stats et changement de
période, en médiane sur plusieurs passes, et imprime une **empreinte des
chiffres affichés** : une optimisation se compare avant/après sur les mêmes
données, empreinte identique. `--profile` liste les fonctions au plus fort
temps propre pendant Historique → Stats « Tout ».

```bash
npm run perf -- 1000 10000 50000 --runs=3 --profile
```

Mesures de décembre 2026 (v3.50.1, Chromium 158 headless, conteneur cloud
4 vCPU Xeon 2,3 GHz, CPU ×4, 3 passes, médiane en ms) :

| Entrées | Démarrage | Historique | Recherche | Sessions | Stats | Période Année | Période Tout |
|---|---|---|---|---|---|---|---|
| 1 000 | 590 | 97 | 61 | 95 | 353 | 315 | 152 |
| 10 000 | 895 | 79 | 135 | 119 | 322 | 300 | 332 |
| 50 000 | 4 001 | 102 | 145 | 243 | 939 | 562 | 1 442 |

Lecture : jusqu'à 10 000 entrées (≈ 16 ans au rythme synthétique de
~1,7 boisson/jour) tout reste sous la seconde ; aucune optimisation n'a été
faite. À 50 000 (≈ 80 ans, cas limite), le démarrage et « Tout » dépassent la
seconde ; le profil désigne des parcours linéaires sur toutes les boissons
ou tous les jours de l'historique : `computeRollingDaily` (série jour par
jour depuis la première boisson pour n'en garder que 30 jours),
`alcoholDates`/`soberDaysInRange`, `aggregateGeneral`, `computeMonthlyTrends`,
`buildCalendarModel`, `isPricedDrink`. Premières pistes si un vrai journal
s'en approche : borner `computeRollingDaily` aux 60 derniers jours, partager
un seul `alcoholDates` entre sections. Limites : machine de CI, pas un
téléphone (un milieu de gamme est plus lent qu'un CPU ×4 sur desktop) ;
journal régulier (pas de photos, de partage, ni de catégories nombreuses) ;
variance d'une passe à l'autre de ±30 %.

## Langue (fr / en)

Cahier v4 § 7, livré en 3.56.0. Réglage **Paramètres › Apparence** :
Automatique · Français · English (`settings.lang` = `auto` | `fr` | `en`,
suit l'export/import ; recopié dans `localStorage['alconote.lang']` pour le
premier rendu, avant le chargement des réglages). « Automatique » prend la
première langue du navigateur qu'on sait afficher, sinon l'anglais.
Au premier lancement de la 3.56 (`initLangSetting`, une seule fois : tant
que `settings.lang` est absent), un journal déjà rempli reçoit `fr` (l'app
n'existait qu'en français : pas de bascule surprise sur un téléphone en
néerlandais) ; un nouvel utilisateur reçoit `auto`. « Réinitialiser le journal »
garde `lang`, seul réglage perso conservé : effacé, il faisait prendre le journal
repris pour un journal d'avant la 3.56, donc français au lancement suivant.

- **Dictionnaires** : `proto/i18n.jsx` (chargé avant `shared.jsx`),
  `STRINGS.fr` / `STRINGS.en`, une clé par texte, **mêmes clés et mêmes
  paramètres `{x}`** (`unit-i18n.test.js`). Clé absente en anglais → repli
  français, puis la clé elle-même. Pluriels : `tn('clé', n, params)` lit
  `clé.one` / `clé.other` selon `Intl.PluralRules` (en français 0 est
  singulier, en anglais pluriel). Tout compte affiché passe par `tn` (« 0
  drinks ») : jamais un suffixe `n > 1 ? 's' : ''` (static-checks) ; un
  gabarit à plusieurs comptes reçoit des fragments déjà accordés
  (`{ nights: tn('nSoirees', n), points: tn('nMesures', p) }`). Ordinaux : `fmtOrdinal(n)` (« 1er » /
  « 1st »).
- **Bascule à chaud** : `setLang(pref)` mute `I18N.lang`, met à jour
  `<html lang>` et notifie les abonnés de `useLang()`. `AppShell` re-monte
  l'en-tête, les bandeaux et les onglets (clé = langue) ; le tiroir
  Paramètres ouvert reste et se re-rend. Tout `React.memo` qui affiche du
  texte appelle `useLang()` (static-checks), comme `useTheme()`.
- **Constantes de chargement** (onglets, périodes, `STATS_SECTIONS`,
  `BAC_LEVELS`, types d'événement, motifs de calibration…) : getters
  `get label() { return t('…'); }` ; jours et mois via `langList('daysLong')`
  (Proxy résolu à chaque accès) derrière les anciens `FR_DAYS_*` /
  `FR_MONTHS_*`.
- **Nombres et dates** : `fmtDecimal(v, max, min)` (virgule / point, sans
  séparateur de milliers), `fmtPrice`, locale Intl via `langLocale()`
  (`fr-FR` / `en-GB` : horloge 24 h). `parseDecimal` accepte les deux.
- **Hors React** : le service worker répond en bilingue (il ignore le
  réglage) ; `manifest.json` est statique (description bilingue,
  raccourcis en français : limite connue) ; le scanner passe `lc` à
  OpenFoodFacts et préfère `product_name_<langue>`.
- **Messages de la jauge** (`BAC_LEVELS`, décision propriétaire) : version
  anglaise rédigée (D7, à valider par le propriétaire) et gelée comme la
  française (`unit-formulas.test.js` + gel textuel de `i18n.jsx`).
- **Vérification statique** « aucune prose française hors dictionnaire »
  (`static-checks.test.js`) : sur l'AST de `proto/*.jsx`, `js/database.js`,
  `js/pwa.js`, un littéral est signalé s'il contient un mot présent
  uniquement dans `STRINGS.fr`, « il y a » ou un accent français et
  ressemble à une phrase. Exemptés : clé de `t()`, clés d'objet,
  `console.*`, polices, noms canoniques des catégories ; marqueur
  `// i18n-ignore` (ligne, ou gabarit entier) et blocs
  `// i18n-ignore-start` … `// i18n-ignore-end` pour les DONNÉES (seed
  du mock, alias de catégories, CSS commenté). Jamais pour un texte
  affiché.
- **Ajouter un texte** : choisir une clé (camelCase du sens, ou
  `domaine.sens`), l'ajouter aux deux blocs de `STRINGS`, appeler `t()` —
  les noms créés par l'utilisateur (catégories, boissons, sessions,
  personnes) ne sont jamais traduits : ils vont en PARAMÈTRE de `t()`,
  jamais en clé (`app-english.test.js` : « Bière », « Historique » restent
  tels quels en anglais).
