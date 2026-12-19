# AlcoNote — Suivi de consommation d'alcool (PWA)

AlcoNote est une Progressive Web App (PWA) pour suivre sa consommation
d'alcool : ajout manuel ou par scan de code-barres, statistiques
détaillées, taux d'alcoolémie et carte des lieux. L’historique personnel
est stocké dans IndexedDB. Les services en ligne et le partage facultatif
sont décrits dans la section Confidentialité.

## Fonctionnalités

### Interface
- Design éditorial sombre/clair, typographies Geist + Instrument Serif.
- 3 onglets — Catégories, Historique, Statistiques — avec FAB central.
- Tiroir paramètres (côté gauche) : thème, profil, export/import,
  effacement.

### Boissons
- Ajout manuel ou via scan de code-barres (Quagga + OpenFoodFacts).
- Unités cL / L / EcoCup (25 cL).
- Géolocalisation optionnelle à l'enregistrement.
- Notes (étoiles 1–5) par nom de boisson.
- Modification d'une entrée seule, ou de toute la "famille"
  (nom + quantité + unité + degré).
- Glisser vers la gauche pour supprimer (historique, records BAC).
- **Favoris** : épingle une boisson (étoile de sa fiche) pour l'ajouter en
  un tap depuis l'onglet Catégories ; tout ajout en un tap est annulable.
- **Ajout intelligent** : autocomplétion des boissons connues, catégorie
  imposée quand on ajoute depuis une catégorie, sinon la dernière utilisée.
- Re-taper l'onglet actif revient à sa racine (et en haut de la liste).
- **Tes catégories, pas les nôtres** : aucune catégorie n'est imposée au
  premier lancement ; crée-les depuis la grille ou directement en ajoutant
  une boisson (« + Nouvelle »).

### Sessions
- Une session = de la première boisson qui fait monter l'alcoolémie au
  retour à 0 (même modèle Widmark que les stats).
- Historique en deux modes : **Par jour** ou **Par session** (une carte par
  session : nom ou date, heures, consos, pic).
- Chaque session se **nomme** d'un tap (crayon) ; le nom suit ses boissons
  et se retrouve dans la recherche.
- Taper une session (Historique ou Stats › Sessions) ouvre **sa page de
  statistiques** : résumé comparé à la session moyenne, courbe
  d'alcoolémie de la soirée, boissons bues, rythme heure par heure,
  catégories, top, dépenses, carte.

### Statistiques
Huit sections, toutes pliables, avec navigation par période
(Jour · Semaine · Mois · Année · A. scol. · Tout) :
- **Général** — boissons, sessions, volume, alcool pur, jours sobres
  (calculés du début de la période jusqu'à aujourd'hui), avec un
  badge Δ% par rapport à la période précédente.
- **Temporel** — heure de pointe, jour de pointe, durée moyenne de
  session, graphe d'heure (interactif) et radar par jour de la
  semaine.
- **Catégorie** — volume, ABV moyen, boisson favorite par catégorie.
- **Top 10** — boissons les plus consommées avec note.
- **Alcoolémie (BAC)** — jauge instantanée, projection scrubbable
  façon Revolut (glissez le doigt pour voir le taux à un moment
  précis), durées avant sobriété/conduite, records (limités au top 3).
  Calcul : Widmark, élimination linéaire 150 mg/L/h, absorption en
  30 min.
- **Carte** — Leaflet + tuiles OpenStreetMap (sans clé d'API, thème
  sombre par filtre CSS), un marker par consommation géolocalisée (chargé
  à la demande).
- **Évolution mensuelle** — courbe verres / grammes sur 6 mois.
- **Avancées** — moyennes mobiles 7/30 j, horloge polaire 24 h,
  distribution des sessions.

Tous les graphes sont interactifs (tap/glisser pour révéler valeur et
contexte). **Personnaliser** (au-dessus de la barre d'onglets) permet de
réordonner les sections et d'en **masquer** autant qu'on veut (œil) ; ces
choix sont conservés et suivent l'export/import.

### En-tête
- Pilule mg/L permanente affichant le BAC courant (rafraîchi chaque
  minute).

## Architecture

```
AlcoNote/
├── index.html              # Shell HTML
├── manifest.json           # Manifest PWA
├── sw.js                   # Service worker (cache versionnée)
├── proto/                  # Source UI (React + JSX)
│   ├── shared.jsx          # Tokens, icônes, primitives
│   ├── data.jsx            # Hooks IndexedDB + adapter
│   ├── stats-charts.jsx    # SVG charts (interactifs)
│   ├── categories.jsx      # Onglet Catégories
│   ├── history.jsx         # Onglet Historique
│   ├── stats.jsx           # Onglet Statistiques
│   ├── sessions.jsx        # Sessions : historique par session, page d'une session
│   ├── modals.jsx          # Sheets : ajout, détail, édition, settings
│   ├── app.jsx             # Shell, navigation, header, FAB
│   └── dist/               # Sortie Babel (chargée par index.html)
├── js/                     # Backend hérité (DB, scanner, lookups)
│   ├── database.js         # Wrapper Dexie (version 5 du schéma)
│   └── scanner/
│       ├── camera-scanner.js
│       └── product-lookup.js
├── tools/build.js          # Précompile proto/*.jsx → proto/dist/*.js
└── package.json
```

### Build

```bash
npm ci             # Node 20, dépendances verrouillées
npm run build      # compile proto/*.jsx → proto/dist/*.js
npm run watch      # rebuild en continu
```

Chaque `.jsx` se compile en un fichier global qui exporte ses
composants via `Object.assign(window, …)` — il n'y a pas de bundler.
Le build copie React, ReactDOM et Dexie dans `assets/vendor` avec leurs
licences, puis inscrit une empreinte des ressources locales dans `sw.js`.
Conserver les fichiers générés avec les sources à chaque publication.
Pour tester, servir la racine avec `python3 -m http.server 8000`, puis
ouvrir l’application sur localhost. Attendre la fin de la première
installation du service worker avant de couper le réseau.

### Données

IndexedDB via Dexie 3, schéma v5 (`AlcoNoteDB`) :
- `categories` (id, name, drinkCount)
- `drinks` (id, name, category, quantity, unit, alcoholContent,
  date, time, location, barcode)
- `settings` (key, value)
- `drinkRatings` (drinkName, rating)

Les overrides d'icônes de catégorie sont stockés comme settings de
clé `cat.icon.<nom>`.

## Compatibilité

- Chrome/Edge 80+, Firefox 75+, Safari 13+
- Scanner : caméra (HTTPS requis)
- Géolocalisation : permission requise
- Carte Leaflet : chargée depuis unpkg + tuiles OSM (réseau requis
  pour les tuiles non disponibles dans le cache HTTP)

## Confidentialité

- Le scan interroge OpenFoodFacts puis UPCitemdb avec le code-barres.
  Le géocodage transmet les coordonnées à Nominatim, y compris au retour
  du réseau. La carte demande les tuiles à OpenStreetMap.
- Les polices et certains modules facultatifs utilisent Google Fonts,
  jsDelivr et unpkg. Le partage entre amis utilise Supabase
  (voir [les données partagées](docs/partage.md)).
- L’export JSON est en clair et peut inclure les lieux et la clé de
  récupération du groupe. Conserver ce fichier en lieu sûr. « Tout effacer »
  conserve les sauvegardes locales de sécurité. L’effacement des données du
  site par le navigateur supprime aussi ces sauvegardes.

## Licence

Projet fourni à des fins éducatives et de démonstration.
