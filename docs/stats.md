# Stats, charts, BAC et sessions

Moteur d'alcoolémie, figures et onglet Stats. Les constantes de calcul sont
gelées : cf. `CLAUDE.md` § « Formules gelées ».

## Charts — construire une figure parfaite

`proto/stats-charts.jsx` expose des SVG primitives :
`SvgBarChart`, `SvgDonut`, `SvgLineChart`, `SvgBACProjection`,
`SvgSessionCurve` / `SvgSessionSpark` (une session, à l'encre),
`SvgHistogram`, `SvgCalendarHeatmap` (calendrier —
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
La grille s'affiche dès qu'une boisson existe, même à 0 % (jours sobres visibles).

**Le spec `CHART`** (stats-charts.jsx, `Object.freeze`) est la SOURCE
UNIQUE de toute géométrie/typo/trait de la famille : tailles de police
(`font.tick/ref/tooltip/center*`), paddings (`pad.cartesian/bar`), grille (`grid`), pointillés sémantiques (`dash.future/
threshold/reference/marker/now/forecast/hair/secondary`), traits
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
  dimension (seuils BAC) — allocation par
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

## BAC

**Moteur unique : `proto/bac-engine.jsx`** (chargé avant `stats`). Il porte
les constantes du modèle et une seule simulation, `simulateBac(intakes, opts)`
(pas de 1 min, chaque point remis à `onSample(ts, bac)`).
`computeBACSessions`, `computeBacOverTime` et `computeBacForecast` n'en sont
que des adaptateurs : aucune autre fonction ne recalcule un taux. Toute
évolution du modèle se fait dans ce fichier.

**Horloge.** `BacProvider` et `StatsTab` partent chacun de `useMinuteTick(true)`
(sessions.jsx) : tick minute ET retour au premier plan, car un téléphone
suspend les minuteurs en veille (bug historique : 890 mg/L affichés au lieu de
715 après 2 h). Jamais de `setInterval` seul pour un chiffre en direct.

`computeBacOverTime(drinks, weight, gender, { ...bacOpts, nowMs })` retourne :
- `nowMs` : l'instant du calcul, c'est-à-dire le t = 0 de `points`. TOUTE
  heure affichée à côté de cette courbe en part (heure de sobriété, pic,
  « il y a … », prévision) : un `Date.now()` relu au rendu donnerait des
  minutes incohérentes entre deux lignes de la même carte.
- `points: { t (heures relatives à nowMs), bac (mg/L) }[]` —
  la courbe affichée démarre au **dernier épisode** (dernier passage
  0 → >0), pas à la première boisson de la fenêtre, et s'arrête
  `LIVE_TAIL_H` (30 min) après le retour à 0 (sans s'étirer jusqu'à
  « maintenant »). Vide si cet épisode date de plus de `LIVE_DISPLAY_H`
  (48 h) : il n'y a plus rien à montrer en direct.
- `current: number` (mg/L arrondi)
- `drinks` : boissons prises en compte. La simulation remonte à
  `LIVE_LOOKBACK_H` (7 jours) : une session qui ne repasse jamais sous
  50 mg/L pendant trois jours de festival garde ses premières boissons,
  là où une fenêtre de 48 h coupait sa montée (taux sous-estimé de
  plusieurs g/L).
- **Pic de la session** : `bacCurvePeak(points, nowMs)` (pur) → le maximum de la
courbe affichée (qui démarre au dernier épisode), atteint ou ENCORE À VENIR
(absorption en cours). Affiché par `BacPeakBadge` en tête de la section
« Projection d'alcoolémie » (chiffre serif + « prévu à / atteint à HH:MM »,
hors du graphe) + un anneau pointillé discret au pic sur la courbe (prop
`peakT` de `SvgBACProjection`, sans texte).
- `soberInH` / `legalInH` : heures avant le retour **final** sous
  `BAC_SOBER` (50 mg/L) / `BAC_LEGAL_LIMIT` (500 mg/L). Calculées sur la courbe exacte —
  elles intègrent l'absorption en cours (le taux peut encore monter).
  Les cellules « Sobriété » (sous 50 mg/L) et « Conduite (<500) » affichent le délai puis
  l’heure locale estimée. La jauge reprend les cinq messages historiques
  de `BAC_LEVELS` (clés `bacLevel.1`…`5` de `i18n.jsx` ; version anglaise
  gelée elle aussi, D7). Les valeurs par défaut du profil apparaissent dans
  Paramètres › Profil tant que le poids ou le sexe manque.

Modèle (cahier v4, lots 2-4 — `proto/bac-engine.jsx`, moteur UNIQUE) :
- **Volume de distribution** : Watson si le profil a date de naissance ET
  taille (`watsonTBW` ; sexe non renseigné → équation féminine, prudente),
  `r = TBW / (0,8·m)` borné à [0,3 ; 1,2], âge à la date de CHAQUE boisson
  (`ageAt`). Sinon Widmark `widmarkR` 0,68 / 0,55. `bacUsesWatson(profile)`.
- **Estomac du 1er ordre** : `k_a` = 7 h⁻¹ à jeun, 4 pendant 1 h 30 après un
  grignotage, 2 pendant 3 h après un repas (`BAC_KA_*`, `SNACK_EFFECT_H`,
  `MEAL_EFFECT_H`) ; effets superposés → le plus lent gagne (`kaAt`).
- **Élimination** : β prudent `BAC_BETA0` = 100 mg/L/h, queue
  Michaelis-Menten `Vmax·C/(Km+C)` avec `Km` = 100, `Vmax = β(Km+500)/500`,
  plafonnée à β (`bacElimRate`) : jamais plus vite que β, plus lent sous
  ~500 mg/L. Sobre = sous `BAC_SOBER` (50 mg/L).
- **Durée de consommation** : `endedAt` absent = ancienne saisie (bolus),
  `null` = en cours, ISO = finie ; ingestion uniforme du début à la fin.
  Une boisson en cours est simulée DEUX fois (a : bolus au début ; b :
  uniforme jusqu'à maintenant, borné à début + `DRINK_MAX_OPEN_H` = 4 h) et
  l'app affiche le **max des deux** (enveloppe pessimiste, jamais de
  fourchette).
- **Intégration** (`simulateBac`) : pas de 1 min (`BAC_STEP_MS`), estomac
  décroissant exactement, sang par Euler avec l'élimination au point
  milieu, clamp à 0 ; les périodes quiescentes (C < 1, estomac vide) sont
  sautées. Une session s'ouvre à la 1re ingestion et se clôt quand plus rien
  n'est ingéré, ≥ `SESSION_MIN_TAIL_H` (30 min) après la fin de la dernière
  ingestion, estomac vide et C < 50 ; `light` = pic < 50.
- **Vomi** : aucun effet sur le taux (décision D4 du cahier) — compté dans
  l'Historique et les Stats seulement.
- Profil passé par `bacOptsFromSettings(settings, events)` / `useBacOpts()`
  (data.jsx) à `computeBACSessions`, `computeBacOverTime`,
  `computeBacForecast`. **Comparer / Classement / vue ami** : les mêmes
  options, reçues de l'ami (`memberBac`, cf. `docs/partage.md` § Tout le monde
  voit la même courbe).
- La courbe en direct est faite des **minutes exactes** de la simulation
  (`t` non arrondi) : l'heure du pic ne dépend pas de la seconde du calcul. À
  heure égale, `timedDrinks` départage par `uid` ; poids et taille hors de
  ]0 ; 1000] sont ramenés aux bornes du serveur.

**Calibration de β par éthylotest** (cahier v4 § 5, lot 5) : événements
`breath` (`value` dans l'unité de l'appareil `bac.breathUnit`, convertie par
`breathToBlood` : air × 2000, g/L × 1000, ‰ × 1055, % × 10 000).
`breathSeries(events, drinks)` classe chaque mesure (`ok`, `reason` de
`BREATH_REASONS`) : rejetée à moins de 45 min de la fin de la dernière
boisson (1 h 30 si repas dans les 3 h ; boisson en cours = on buvait
encore) ou sous 200 mg/L ; les retenues forment des séries coupées par
toute boisson commencée entre deux mesures (ou 6 h d'écart) ; une série de
moins de 3 mesures / 1 h, ou de pente hors [50, 300], est écartée.
`calibrateBeta(series)` : pente commune, ordonnée par série (ANCOVA),
β = β̂ − t₀,₉₅;ν·SE, ν = N − S − 1 (`studentT95`), bornée à [80, 250].
`CalibrationProvider` (data.jsx, sous `EventsProvider`) calcule tout une
fois ; `useBacOpts()` passe `beta` au moteur, `bacModelLine` l'affiche
(« Élimination retenue : 128 mg/L/h · 4 soirées, 15 mesures »). Mesures en
points sur la courbe de session (plein = retenue), carte « Éthylotest »
de la section Sessions (`breathStats` : record mesuré, écart moyen app −
mesure ; mesures des jours de la période et de ses sessions, même après minuit ;
toutes sur « Tout »). Vue ami : `CALIB_EMPTY`.

**Prévision de session** (`computeBacForecast(currentBac, allSessions,
weight, gender, nowMs, opts)`) : re-simule les boissons de la session en
cours (y compris en cours de consommation) + une ingestion virtuelle
uniforme au rythme courant jusqu'à `estStopMs`, en partant de `startBac`.
Même simulation et mêmes bornes que la courbe en direct : sans verre
supplémentaire supposé, les deux courbes se superposent exactement — la
prévision n'a donc PAS besoin qu'on lui repasse la courbe réalisée pour
rester au-dessus d'elle.

- **Rythme** : n verres occupent n intervalles, pas n − 1 (chaque verre tient
  jusqu'au suivant) ; au premier verre, l'écart habituel entre deux verres
  des sessions passées. Le temps occupé a un plancher de
  `FORECAST_MIN_ELAPSED_H` = 1 h : une tournée notée d'un coup n'est pas un
  rythme (2 bières à la même minute donnaient 59 g/h et un pic prévu de
  3 700 mg/L).
- **Arrêt** : durée moyenne des sessions passées **au moins aussi longues**
  que celle-ci. Quand la soirée les dépasse toutes, plus aucun verre n'est
  supposé (`estStopMs = nowMs`) et la note le dit ; de même tant qu'aucune
  session passée n'existe, avec sa propre note.

Dessinée en pointillé PAR-DESSUS la courbe de la section Projection (prop
`forecast` de `SvgBACProjection`), qu'elle domine partout ; les deux taux se
lisent dans la même infobulle. Au-delà de la fin de la courbe sans nouvelle
boisson, le doigt suit la prévision et ne lit qu'elle. Les dégradés de couleur
sont en `userSpaceOnUse` : le rouge commence sur la ligne des 500 mg/L, quelle
que soit la hauteur du trait. La bascule Affichée / Masquée ne change que
l'affichage.

**Événements (repas / vomis)** : table Dexie `events`, contexte
`EventsContext` / `useEvents()`. Stats : tuile **Vomis** (Général, avec Δ%,
seulement s'il y en a), carte **Vomis** de la section Sessions
(`vomitSessionStats` : sessions concernées, taux moyen au vomi via
`curveBacAt`, délai depuis la dernière boisson), **Durée de consommation**
par catégorie dans Temporel (`drinkDurationByCategory`, boissons finies
seulement, min et cL/min), marqueurs verticaux sur la courbe d'une session
(prop `markers` de `SvgSessionCurve`, `sessionEventMarkers`).

**Unité d'affichage : mg/L partout** (repère graphique 500 mg/L = 0,5 g/L).
Formateur de durée unique pour le BAC : `fmtDurationHM(h)` (« 2h16 »,
« — » si ≤ 0) — distinct de `fmtH` (TemporalSection) et `fmtBourreTime`
(jours).

## Sessions (Historique + page d'une session)

`proto/sessions.jsx` ; pourquoi : `docs/historique-refonte.md`. Une **session** = un épisode d'alcoolémie, de la sortie
de 0 au retour à 0 — c'est `computeBACSessions` (moteur UNIQUE, cf. § BAC),
lu via le cache partagé **`cachedBACSessions(drinks, weight, gender)`**
(compare.jsx, WeakMap clé = tableau de boissons) : Stats, l'Historique et la
page d'une session lisent les MÊMES objets. Ne jamais recalculer les sessions
sur un sous-ensemble de boissons.
- **Moteur** : une boisson sans alcool (ou trop faible pour dépasser
  l'élimination) bue à jeun ouvre une session **« légère »** (`light: true`,
  `peakBac` 0) qui couvre la fenêtre d'absorption de ses boissons
  (au moins 30 min après la fin de la dernière, `SESSION_MIN_TAIL_H`) puis se clôt ; `light` = pic < 50 mg/L. Elle COMPTE comme
  session (liste, Historique, nombre de sessions, libellé
  « sans alcoolémie », page de session avec une phrase au lieu
  d'une courbe plate) mais JAMAIS dans le temps/% bourré, la session moyenne
  (`sessionBaseline`) ni la prévision (`computeBacForecast`). Bugs historiques :
  (1) elle restait ouverte et avalait la session suivante, même des jours
  plus tard ; (2) elle était écartée (« Hors session ») — signalé comme bug
  par l'utilisateur. Seules les boissons décochées dans leur fiche en sortent
  (`docs/donnees.md` § Boissons à 0 %). Chaque session porte `curve` : la courbe simulée
  `{ ts, bac }` décimée (un point toutes les 5 min, chaque minute dans les
  pliures, le pic et le dernier point) : la carte et la page d'une session la
  dessinent sans second moteur.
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
  octobre », + année hors année courante) ; `sessionTimeRange` = toujours les
  deux jours (« sam. 12 20:00 → dim. 13 19:39 », une session passe souvent
  minuit), « → en cours » si elle n'est pas revenue à 0 (`isSessionOngoing` ;
  rafraîchi pile à la fin projetée par `useSessionEndTick`).
- **Historique** : vue « Sessions » (mémorisée en localStorage
  `alconote.hist.mode`), une `SessionCard` par session : la carte ouvre sa page,
  le crayon et les personnes ouvrent `EditSessionSheet` (nom + `CompanionPicker`,
  écrits seulement s'ils ont changé). `SvgSessionSpark` : chaque courbe à
  sa propre échelle, pic en haut de la carte ; la ligne des 500 mg/L n'est
  tracée que si la session l'atteint (les hauteurs ne se comparent donc pas
  d'une carte à l'autre : lire le pic). La recherche trouve aussi le NOM de la
  session et les personnes présentes (`filterHistoryEntries(…, { extraWords })`) ;
  la carte garde les chiffres de la session ENTIÈRE. Calendrier
  (`HistoryCalendar`) : `sessionsByDay` relie les jours de la 1re à la dernière
  boisson, `historyMonthSums(drinks, sessions)` fait les totaux du mois (purs).
- **Stats › Sessions** : TOUTES les sessions de la période (4 puis « Voir
  tout »), chacune par son nom (`SessionListRow`), tap ⇒ page de la session
  (state `openSessionId` de `StatsTab`, donc aussi dans la fiche d'un ami).
- **Stats › Sessions › Records** : `topSessionsByPeak` (les 3 pics les plus
  hauts ≥ `BAC_RECORD_MIN`), mêmes lignes `SessionListRow`.
- **Page d'une session** (`SessionStatsView`, montée en PORTAIL sur `<body>`
  via `SessionStatsPortal`, zIndex 61 > fiche ami 60 ; transition
  `pageIn`/`pageOut` + `useBackButton`) : registre
  **`SESSION_PAGE_SECTIONS`**, trois vues (`SESSION_TABS`, barre
  `StatsTabBar`). **Général** : `SessionSummarySection` (tuiles, Δ% vs **la
  session moyenne** = moyenne des AUTRES sessions terminées,
  `sessionBaseline` ; la tuile choisie commande la figure : courbe, ou barres
  heure par heure `sessionHourlyBuckets(s, of)` ; en cours, son titre dit
  « prévu » pour ce qui compte la descente à venir ; session en cours : ligne
  « Dernière boisson alcoolisée » = heure + temps écoulé, `lastAlcoholTs`
  ignore les 0 % et les saisies futures, recalculée au tick minute ET au retour
  au premier plan par `useMinuteTick` — formulation neutre, jamais d’invitation
  à boire ; ligne « Prix » : `priceCoverageLabel(priceCoverage(drinks))`,
  boissons sans prix (exclues des totaux, `isPricedDrink`) distinguées des
  gratuites à 0 €, le même nombre que sous les totaux de Dépenses), Carte.
  **Alcoolémie** : `SessionBacSection` (`SvgSessionCurve` ; en cours : plein
  jusqu'à maintenant, pointillé ensuite ; « Ajouter une mesure » sur mes
  sessions seulement), `SessionVersusSection`
  (`PairedMeters`, comme le Bilan), `SessionPeaksSection` (12 sessions autour,
  `sessionNeighbours`). **Boissons** : `SessionDrinksSection` (tap =
  `EditEntrySheet`, « + » = ajout immédiat, mes sessions seulement), puis
  Catégories, Top et Dépenses. Les sections de Stats sont RÉUTILISÉES telles
  quelles avec un bag `sp` scopé (`period: 'session'`, `drinks` = ses
  boissons), dans l'ordre perso de Stats ; Dépenses y perd ses barres
  temporelles, la Carte sa bascule « Tout ». **Toute section de
  `STATS_SECTIONS` doit être déclarée dans
  `SESSION_PAGE_SECTIONS` OU `SESSION_EXCLUDED_SECTIONS`** (testé).
- **Résumé du lendemain** (`LastSessionRecap`, sous l’en-tête d’`AppShell`) :
  `pendingRecapSession` (pur) propose la dernière session TERMINÉE de moins
  de 48 h (ni légère, ni pendant une session en cours) : horaires, consos,
  alcool pur, dépense. Toucher = page de la session ; toucher ou × la marque
  vue dans le setting `session.recapSeen` (uid de ses boissons, pas l’id de
  session) : une correction ultérieure ne la fait pas revenir, mais les
  chiffres affichés suivent les corrections tant qu’elle est visible.
- Tests : `unit-sessions.test.js` (nom qui suit les boissons, libellés,
  courbe, moyenne, calendrier, recherche, registre),
  `app-history-sessions.test.js` (cartes, modification, recherche, calendrier, page depuis
  l'Historique et Stats, session en cours), `app-friends.test.js` (sessions
  d'un ami en lecture seule).

## Wrapped (bilan en cartes)

`proto/wrapped.jsx`. Bouton « Wrapped » sous la navigation de période de MON
onglet Stats, sur Mois et Année (`WRAPPED_PERIODS`) ; jamais dans la vue
d'un ami. Vue plein écran en portail (`WrappedPortal`, zIndex 62).
- **Binôme** (`buildDuoCard`, compagnons) : la personne la plus présente sur
  les sessions de la période (`companionDuo` = 1ʳᵉ ligne de
  `companionStats`), sessions communes, alcool pur moyen, lieu favori
  ensemble. Carte **privée** (`sensitive: 'people'`, `wrappedIsPrivate`) :
  hors export par défaut et hors récap, comme les lieux.
- **Trois couches** : `WRAPPED_STYLE` (toute la DA, cf. `DESIGN.md` § 11) ;
  constructeurs PURS `buildWrapped` → `build*Card` qui rendent un modèle
  neutre `{ id, kicker, title, figure, unit, lines, rows, bars, note,
  sensitive }` (null = carte masquée) ; deux rendus du même modèle
  (`WrappedCard` à l'écran, `layoutWrappedPoster` → `renderWrappedPoster`
  pour l'image). Une nouvelle carte = un constructeur + une ligne dans
  `buildWrapped`, aucun style.
- **Fenêtre observée** (`wrappedRange`) : du début de période (ou du premier
  jour du journal) à la fin de période (ou aujourd'hui). La carte
  d'ouverture le dit (« Période en cours… », « Journal commencé le… »).
  Période vide = la seule carte d'ouverture.
- **Cartes** : ouverture (agrégats de Stats) ; boisson favorite = n° 1 de
  `topDrinksByName` (le même helper que Top boissons, ex æquo listés,
  variantes = familles, favoris épinglés exclus et signalés) ; découvertes
  (première saisie connue de tout le journal par date + heure, clé
  `discoveryKey` = casse/accents repliés ; masquée sans découverte) ;
  évolution (année : par mois, mois : par semaine ; départ/arrivée = premier
  et dernier seau COMPLET, pas de % si départ à 0) ; jours sans alcool
  (`alcoholDates`, fenêtre observée, plus longues suites) ; budget
  (`computeSpendingSummary`/`priceCoverage`, comme Dépenses) ; lieux
  (`placeZoneLabel` : ville tirée de l'adresse déjà géocodée, positions sans
  libellé rattachées à une zone à moins de 3 km, jamais d'adresse ni de
  coordonnées ; aucune position demandée).
- **Navigation** : segments de progression écrits en rAF (pas de setState
  par frame), tap tiers gauche/droite, appui long = pause, boutons
  Précédente/Suivante, pause, ← → Espace Échap, Retour système. Réduction des
  animations : pas de défilement automatique ni de glissement.
- **Export** (`WrappedExportSheet`) : cartes au choix (lieux décochés par
  défaut), « Masquer le montant » (`maskWrappedCard`), aperçu, téléchargement
  et partage système (`navigator.share` avec fichier) sur action explicite.
  Une image 1080 × 1920 px par thème, puis un récap à partir de deux
  thèmes sélectionnés. La lecture se termine aussi par un récap sans lieux.
  PNG numérotés et archive ZIP locale. Le menu système permet de choisir
  Instagram si disponible, sans cibler l’application ni publier automatiquement.
  Dessin sur `<canvas>` sans dépendance, libellés
  d'axe via `thinnedAxisLabels`. Tests : `unit-wrapped.test.js` (cartes,
  mise en page, masquage, absence d'identifiant/coordonnées),
  `app-wrapped.test.js` (entrée, navigation, export, Retour).

## Sections statistiques

Les jours avec alcool, les séries et les jours sobres sont fondés sur
`alcoholDates`. Seuls les degrés strictement positifs comptent. Les boissons
à 0 % restent dans les volumes, les dépenses et le journal, sauf celles
décochées dans leur fiche (`docs/donnees.md` § Boissons à 0 %). Un jour sobre
signifie ici qu’aucune consommation alcoolisée n’a été enregistrée.
Un jour va de **minuit à minuit**, à la date saisie (décision utilisateur :
pas de coupure au petit matin). `StatsTab` déduit le jour en cours (`dayMs`) de
son tick minute : page ouverte à minuit, la période en cours ET la période
comparée gagnent un jour ensemble. Calendrier et Tendances reçoivent ce `dayMs`
(prop de `sp`) au lieu de lire la date eux-mêmes. « Tout » finit toujours à ce jour ;
« Jour », « Semaine »… restent sur la période choisie, avec « Revenir à
aujourd'hui ».

**Degré moyen** d'une catégorie (`categoryTotals`) : pondéré par le volume,
boissons à 0 % comprises, comme dans Comparer (25 cL à 5 % + 25 cL à 0 % = 2,5 %).

**Calories** : `ethanolKcal(drinks)` (shared.jsx) = Σ grammes d’éthanol ×
`ETHANOL_KCAL_PER_G` (7, gelé), sans arrondi intermédiaire ; seul
l’affichage arrondit. Éthanol seul : sucres et autres ingrédients exclus
(note sous le graphique quand la tuile « kcal éthanol » est choisie), détail par boisson dans Top boissons.

**Compagnons** (section `companions`, cahier v4 § 8.2 point 1 ; masquée
dans la vue d'un ami — `hideCompanions` — et sur la page d'une session, qui a
sa ligne « Avec : … · modifier » en tête) : `companionStats(sessions, people)`
(pur, companions.jsx) — par personne, sessions communes (une session compte
pour chaque compagnon présent sur au moins une de ses boissons ; sessions
légères exclues), alcool pur moyen par session, dépense des seules sessions
tarifées, ville la plus fréquente (`placeZoneLabel`, comme le Wrapped) ;
plus la moyenne des sessions **sans** compagnon. Rappel affiché : c'est une
corrélation. **Souvenir** (bandeau sous l'en-tête, `MemoryBanner`) :
`companionMemory` — session avec compagnons commencée le même jour du
calendrier il y a N ans (la plus récente) ; fermé = vu pour la journée
(`companions.memorySeen`), désactivable (`companions.memories`, Paramètres ›
Compagnons).

**Bilan** (section `recap`, absente sur « Tout » et la page d’une session) :
`buildPeriodRecap` (pur) → une ligne par mesure, en barres Actuelle /
Précédente : alcool pur, dépenses des seules entrées tarifées (ligne omise si
`hidePrice` ou sans aucun prix des deux côtés ; nombre de boissons sans prix
rappelé dessous), jours sobres. Comparé à `prevRange` (plage « à date » des
Δ%) ; pas de % quand la précédente vaut 0. Aucune interprétation.

**Quatre vues** (`STATS_TABS`, pourquoi : `docs/stats-quatre-vues.md`) :
Général, Alcoolémie, Boissons, Tendances. Vue mémorisée en localStorage
(`alconote.stats.view`, par ami) ; une vue sans section disponible n'a pas
d'onglet ; un `focusRequest` ouvre la vue de la section demandée.

**Barres d'une période** : `periodBuckets(period, range)` découpe la période
entière (heures, jours, mois ou années), `bucketDrinks(…, valueOf)` y empile
une mesure par catégorie. `measureBuckets` sert les six tuiles de Statistiques
générales : la somme des barres égale la tuile (testé). Une session commencée
avant la période compte dans la première barre.

Chaque section reçoit le bag `sp` depuis `StatsTab` :
```js
{ collapsed, toggleSection, period, drinks, allDrinks,
  prevDrinks, prevRange, prevFullDrinks, prevFullRange,
  settings, range, anchor, onPickPeriod, hasPeriodData,
  agg, prevAgg, sessions, prevSessions, allSessions, … }
```
- `drinks` est filtré sur la période courante (`range`).
- `prevDrinks`/`prevRange` = plage de comparaison **« à date »** des
  badges Δ% (`comparisonRange(range, prevFullRange, dayMs)`) : période en cours → période précédente
  TRONQUÉE au même nombre de jours écoulés (10 premiers jours d'août vs
  10 premiers de septembre) ; période passée → précédente complète.
  `null` sur `'all'`. `prevFullDrinks`/`prevFullRange` = précédente
  COMPLÈTE (courbe « Cumul » de Tendances uniquement).
- Moyennes « /jour », « /sem. » : diviser par `elapsedDays(range)` (jours
  écoulés, jamais la durée totale d'une période entamée).
- **Sessions** : `allSessions` est calculé UNE fois sur tout l'historique,
  puis `sessions = sessionsForRange(allSessions, range)` (sessions
  complètes ayant ≥ 1 boisson dans la période). Ne jamais recalculer
  `computeBACSessions` sur les seules boissons d'une période : une soirée
  à cheval sur minuit était coupée (pic/durée faux). Temps bourré =
  `computeBourreTime(allSessions, range, nowMs)` (clampé aux bornes et à
  maintenant). Les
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
   « Personnaliser »), vue `tab` (id de `STATS_TABS`), `Comp`, éventuel `hide(flags)` pour la vue ami,
   et sa **pertinence par période** (`periods`/`keepWhenEmpty`,
   cf. ci-dessous) — puis l'`Object.assign` global. **Ne pas insérer
   de JSX en dur dans `StatsTab`** : le rendu suit le registry.

**Pertinence par période** : l'onglet est période-scopé, chaque section
déclare dans le registry où elle a du sens.
- `periods: [...]` (absent = toutes) : périodes où la section se rend.
  Les charts globaux (`trends`) excluent `'today'` — un
  chart « 12 derniers mois » sous le libellé « Vendredi 3 juillet » est
  contre-intuitif.
- `keepWhenEmpty: [...]` : périodes où la section reste rendue MÊME
  quand la période est vide — **seul le BAC en direct** (`bac`, `projection`) le déclare (ni
  la carte ni les charts globaux : une période vide n'affiche QUE
  l'Alcoolémie).
- À l'INTÉRIEUR d'une section, un choix sans données est désactivé dans son
  `Segmented` (Cumul sur « Tout », Dépenses sans prix) ; les lectures
  multi-jours de Temporel disparaissent sur un seul jour.
- Toute card dont le contenu IGNORE la période sélectionnée porte un
  `<ScopeChip label="…"/>` qui le dit (« En direct », « 12 derniers
  mois », « 30 derniers jours », mois du calendrier sur « Jour ») — jamais de
  contenu hors-période non étiqueté.
- La matrice est exportée (`STATS_PERIOD_MATRIX`) et testée
  (unit-stats) : toute nouvelle section doit y déclarer ses périodes
  en conscience.

**Ordre personnalisé** : l'utilisateur réordonne les sections DANS leur vue
(« Personnaliser », en bas de page ; `reorderWithin` garde les autres en place → drag par poignée ou flèches clavier). Persisté en
setting Dexie **`stats.sectionOrder`** (JSON array — suit l'export/
import, contrairement au collapse en localStorage), lu par
`useSectionOrder()` (hook DB direct + dataBus, PAS `useSettings()` car
FriendStatsView surcharge SettingsContext). `normalizeSectionOrder`
réconcilie un ordre sauvegardé avec le registry : ids inconnus ignorés,
une nouvelle section se place juste après sa voisine de l'ordre par défaut.
La vue ami suit l'ordre perso sans pouvoir l'éditer. Ordre et sections masquées :
une relecture ratée garde la liste affichée, et tant qu'aucune lecture n'a réussi
l'enregistrement est refusé avec un message (il partirait des défauts).

**Sections masquées** : le même mode porte un œil par ligne. Setting Dexie
**`stats.hiddenSections`** (JSON array, suit l'export/import) lu par
`useHiddenSections()` ; helpers purs `normalizeHiddenSections`,
`toggleHiddenSection`, `visibleStatsSections(sections, hidden, forcedId)`.
Une section masquée n'est plus rendue (vue ami et sections réutilisées de la
page d'une session comprises — jamais les têtes fixes de celle-ci), SAUF
la section demandée par un `focusRequest` (tap sur la pastille BAC). Les
lignes masquées restent dans la liste (barrées, « Masquée ») ; en bas de
l'onglet, `CustomizeButton` rappelle « N sections masquées » de la vue (simple
mention chez un ami) — une section ne disparaît jamais sans le dire.

**États vides** : aucune boisson au global → `StatsEmptyState` seul
(pas de sélecteur de période) ; période vide → sélecteur + navigation
conservés, seules les sections `keepWhenEmpty` (le BAC en direct) sont
rendues, puis le message « Pas de données disponibles » EN BAS de page.
Une nouvelle section n'a plus besoin de gérer
le cas « période vide » globale (mais garde ses états partiels
internes, ex. « Aucun prix saisi »).

**Carte — gestes** : la carte Leaflet se déplace à UN doigt (`dragging:
true`, demande utilisateur — l'ancien mode « deux doigts » est retiré),
pinch pour zoomer, `scrollWheelZoom: false` partout. Garde-fou : sa hauteur
reste ≤ `min(45vh, 320px)` — il reste toujours de la page à toucher pour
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
