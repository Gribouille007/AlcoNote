# AlcoNote — Suivi de consommation d'alcool (PWA)

AlcoNote est une Progressive Web App (PWA) pour suivre sa consommation
d'alcool : ajout manuel ou par scan de code-barres, statistiques
détaillées, taux d'alcoolémie et carte des lieux. Le journal est stocké sur l’appareil
(IndexedDB). Le partage entre amis est facultatif.

[Fiches de travail validées (pour tout agent de code)](docs/AlcoNote-prompts.md)

## Fonctionnalités

### Interface
- Design éditorial sombre/clair, typographies Geist + Instrument Serif.
- 4 onglets — Catégories, Historique, Statistiques, Amis — avec le « + » au milieu de la barre.
- Tiroir paramètres (côté gauche) : thème, profil, export/import,
  effacement.

### Boissons
- Ajout manuel ou via scan de code-barres (lecture locale + OpenFoodFacts).
- Unités cL / L / EcoCup (25 cL).
- Géolocalisation optionnelle à l'enregistrement.
- Notes (étoiles 1–5) par nom de boisson.
- Modification d'une entrée seule, ou de toute la boisson : catégorie pour
  toutes ses contenances, nom pour celles de même degré ; quantité, degré et
  prix contenance par contenance.
- Glisser vers la gauche pour supprimer (historique, records BAC).
- **Sans alcool** : dans la fiche d'une boisson à 0 %, choisis si elle compte
  dans les sessions et les stats. Sinon, elle reste seulement dans ton journal.
- **Favoris** : épingle une boisson (étoile de sa fiche) pour l'ajouter en
  un tap depuis l'onglet Catégories ; tout ajout en un tap est annulable.
- **Ajout intelligent** : autocomplétion des boissons connues, catégorie
  imposée quand on ajoute depuis une catégorie, sinon la dernière utilisée.
- Re-taper l'onglet actif revient à sa racine (et en haut de la liste).
- **Tes catégories, pas les nôtres** : aucune catégorie n'est imposée au
  premier lancement ; crée-les depuis l'onglet Catégories ou directement en ajoutant
  une boisson (« + Nouvelle »).
- **Début et fin** : « Je commence » ouvre la boisson ; un bandeau « En
  cours » en haut de l'app propose « Fini » (relance après 1 h 30, clôture
  automatique annulable à 4 h). « Déjà finie ? » saisit début et fin après
  coup. Paramètres › « Terminer mes boissons moi-même » se coupe : une boisson
  ajoutée est alors finie tout de suite.
- **Repas et vomis** : le bouton + ouvre Boisson · Repas · Vomi · Éthylotest. Un
  repas ralentit l'absorption ; un vomi n'agit pas sur le taux mais compte
  dans l'Historique et les Stats (avec les consignes de sécurité 15 / 112).
- **Éthylotest** : saisis tes mesures pendant la soirée ; celles prises en
  phase de descente (45 min après la dernière boisson, rien bu entre deux)
  règlent l'élimination retenue, soirée après soirée, toujours vers le bas
  (borne prudente).
- **Sauvegarde en ligne différentielle** : seules les modifications partent,
  par lots, avec reprise hors ligne.
- **Profil** : poids, sexe, taille et date de naissance (message
  d'anniversaire le jour J) ; partagés avec le groupe seulement avec
  « Partager mon alcoolémie ».

### Sessions
- Une session = de la première boisson qui fait monter l'alcoolémie au
  retour sous 50 mg/L (même modèle que les stats).
- Historique en deux vues : **Sessions** (une carte par session : nom ou date,
  courbe, verres, pic, avec qui) ou **Journal** (chaque boisson, avec un « + »
  pour la reprendre). Recherche et calendrier en un tap.
- Le crayon ouvre **Modifier la session** : son nom et avec qui tu étais ; tout
  suit ses boissons et se retrouve dans la recherche.
- Taper une session (Historique ou Stats › Sessions) ouvre **sa page de
  statistiques** en trois vues : chiffres comparés à la session moyenne et
  carte ; courbe d'alcoolémie et pics ; boissons, catégories, top, dépenses.
- **Compagnons** : champ « Avec… » à l'ajout (contacts ou amis du groupe),
  repris pour toute la soirée ; modifiables sur chaque session, suggestion « Tu étais avec Paul ? » quand un ami qui partage
  son historique buvait au même moment ; section Stats « Compagnons »,
  souvenir « Il y a un an : soirée avec… », carte Wrapped « Ton binôme ».
- **Français ou anglais** : Paramètres › Apparence › Automatique (langue du
  téléphone) · Français · English, bascule immédiate ; dates, nombres et
  ordinaux suivent la langue. Les noms que tu saisis ne sont jamais
  traduits ; une catégorie « Beer » garde l'icône de la bière.

### Statistiques
Quatre vues, avec navigation par période
(Jour · Semaine · Mois · Année · A. scol. · Tout) :
- **Général** — boissons, alcool pur et ses calories estimées (éthanol
  seul, ≈ 7 kcal/g), volume, sessions, temps bourré, avec un badge Δ% face à
  la période précédente ; la tuile touchée pilote le graphique. Bilan
  actuelle / précédente et calendrier avec les jours sobres.
- **Alcoolémie** — jauge en direct, délais estimés de sobriété et de passage
  sous 500 mg/L, courbe avec prévision de session (masquable), sessions,
  records et distribution.
  Calcul prudent (surestime, ne sous-estime jamais) : Watson si date de
  naissance et taille sont renseignées (sinon Widmark), absorption
  gastrique du 1er ordre ralentie par un repas, élimination 100 mg/L/h avec
  ralentissement Michaelis-Menten sous ~500 mg/L, boissons bues
  uniformément du début à la fin.
- **Boissons** — répartition par catégorie, Top 10, dépenses.
- **Tendances** — alcool pur par mois sur 12 mois, moyennes mobiles 7/30 j,
  cumul, heures et jours de pointe, compagnons, carte Leaflet + tuiles
  OpenStreetMap (sans clé d'API, chargée à la demande).

Tous les graphes sont interactifs (tap/glisser pour révéler valeur et
contexte). **Personnaliser** (en bas de chaque vue) permet de
réordonner les sections et d'en **masquer** autant qu'on veut (œil) ; ces
choix sont conservés et suivent l'export/import.

### En-tête
- Pilule mg/L permanente affichant le BAC courant (rafraîchi chaque
  minute et au retour dans l'app).

## Architecture

```
AlcoNote/
├── index.html              # Shell HTML
├── manifest.json           # Manifest PWA
├── sw.js                   # Service worker (cache versionnée)
├── proto/                  # Source UI (React + JSX)
│   ├── i18n.jsx            # Langue : dictionnaires fr/en, t(), useLang()
│   ├── shared.jsx          # Tokens, icônes, primitives
│   ├── data.jsx            # Hooks IndexedDB + adapter
│   ├── stats-charts.jsx    # SVG charts (interactifs)
│   ├── categories.jsx      # Onglet Catégories
│   ├── history.jsx         # Onglet Historique
│   ├── bac-engine.jsx      # Moteur d'alcoolémie unique (sessions, taux, prévision)
│   ├── stats.jsx           # Onglet Statistiques
│   ├── stats-map.jsx       # Section Carte des Stats
│   ├── companions.jsx      # Compagnons de soirée (« Avec… », section Stats, Souvenir)
│   ├── sessions.jsx        # Sessions : carte, modification, page d'une session
│   ├── share.jsx           # Moteur de partage entre amis
│   ├── account.jsx         # Compte et sauvegarde en ligne
│   ├── friends.jsx         # Onglet Amis
│   ├── compare.jsx         # Comparer
│   ├── leaderboard.jsx     # Classement
│   ├── wrapped.jsx         # Wrapped
│   ├── modals.jsx          # Sheets : ajout, détail, édition, settings
│   ├── app.jsx             # Shell, navigation, header, barre d'onglets et « + »
│   └── dist/               # Sortie Babel (chargée par index.html)
├── js/                     # Backend hérité (DB, scanner, lookups)
│   ├── database.js         # Wrapper Dexie (schéma v8)
│   └── scanner/
│       ├── camera-scanner.js
│       └── product-lookup.js
├── tools/build.js          # Précompile proto/*.jsx → proto/dist/*.js
└── package.json
```

### Build

```bash
npm install        # une fois
npm run build      # compile proto/*.jsx → proto/dist/*.js
npm run watch      # rebuild en continu
```

Chaque `.jsx` se compile en un fichier global qui exporte ses
composants via `Object.assign(window, …)` — il n'y a pas de bundler.
L'ordre de chargement des scripts est celui d'`index.html`, expliqué dans
`CLAUDE.md` § Carte des fichiers.

### Données

IndexedDB via Dexie 3, schéma v8 (`AlcoNoteDB`, détail dans
`docs/base-de-donnees.md`) :
- `categories` (id, name, drinkCount)
- `drinks` (id, name, category, quantity, unit, alcoholContent,
  date, time, endedAt, location, barcode)
- `events` (id, uid, type `snack`/`meal`/`vomit`/`breath`, at, value, unit)
- `people` (compagnons de soirée : uid, name, friendAuthorId)
- `backupOutbox`, `backupSent` (sauvegarde différentielle, propres à
  l'appareil)
- `settings` (key, value)
- `drinkRatings` (drinkName, rating)

Les overrides d'icônes de catégorie sont stockés comme settings de
clé `cat.icon.<nom>`.

## Compatibilité

- Chrome/Edge 80+, Firefox 75+, Safari 13+
- Scanner : caméra (HTTPS requis)
- Géolocalisation : permission requise
- Carte : Leaflet hébergé avec l'app ; seules les tuiles OSM demandent
  Internet (« Hors ligne » affiché sous la carte sinon)

## Confidentialité

- Le partage facultatif envoie au groupe les boissons sans localisation et
  les notes. Les compagnons de soirée ne sont jamais publiés. Le partage de
  l’alcoolémie ajoute le profil (poids, sexe, taille, date de naissance,
  élimination calibrée), l’heure de fin des boissons et les repas proches : tes
  amis voient exactement ta courbe. Jamais les vomis ni les mesures d’éthylotest.
- Option « Proposer les amis à moins d’1 km » (éteinte par défaut) : ta position
  arrondie à ~100 m est comparée sur le serveur à l’ajout d’une boisson, puis
  ignorée au bout d’une heure. Aucun ami ne la voit, ni la distance.
- APIs externes : OpenFoodFacts (scan), Nominatim (géocodage inverse),
  tiles.openstreetmap.org (carte). Aucun tracking.
- Paramètres › Données › Exporter télécharge un JSON en clair (profil et
  lieux inclus, réglages de partage exclus).
- Avec un compte (Google ou e-mail), le journal est sauvegardé en ligne
  automatiquement (Supabase, accessible au seul titulaire du compte et à
  l’administrateur du projet) et restauré à la connexion sur un nouveau
  téléphone. Sans compte, rien ne quitte l’appareil.
- La réinitialisation conserve les sauvegardes locales. L’effacement
  définitif supprime aussi ces copies. Les fichiers téléchargés et les
  données déjà transmises au groupe restent indépendants de cet effacement.

## Licence

Projet fourni à des fins éducatives et de démonstration.
