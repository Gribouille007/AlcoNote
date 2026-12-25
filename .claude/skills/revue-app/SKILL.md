---
name: revue-app
description: Revue complète d'AlcoNote — stabilité, bugs, données, animations, performances, DA — en un seul passage, avec rapport priorisé puis corrections. À lancer uniquement quand l'utilisateur tape /revue-app.
argument-hint: "[audit|corrige] [zone optionnelle : ui|donnees|stats|partage|db|plateforme|sw]"
disable-model-invocation: true
---

# /revue-app — revue complète d'AlcoNote

Arguments reçus : `$ARGUMENTS`

- Premier mot `audit` ou absent → **mode AUDIT** : ne modifie AUCUN fichier
  de l'app ; produit uniquement le rapport.
- Premier mot `corrige` → **mode CORRIGE** : exécute l'audit s'il n'existe
  pas de rapport du jour dans `docs/revue/`, puis corrige les points
  « Bloquant » et « Important » du rapport, un par un.
- Second mot (optionnel) = une seule zone ; sinon toutes les zones, dans
  l'ordre du tableau de la phase 3.

`CLAUDE.md` est la loi du projet : en cas de conflit entre une skill
(superpowers, ponytail, apple-design…) et `CLAUDE.md` / `DESIGN.md`, le
projet gagne. Un check statique qui casse = corriger le code, jamais le
check.

## Phase 0 — Lire avant de juger

1. Lire `DESIGN.md` et, pour chaque zone revue, son doc dédié (table en tête
   de `CLAUDE.md`) ainsi que `docs/tests-manuels.md`.
2. `git log --oneline -30` : repérer les zones récemment touchées (les
   régressions s'y concentrent) et les correctifs répétés sur un même
   fichier (signe d'une cause racine non traitée).

## Phase 1 — Ligne de base automatisée

1. `npm install` si `node_modules/` est absent, puis `npm test`.
2. Noter chaque test rouge tel quel (nom, message, fichier). Un test rouge
   au départ est un constat « Bloquant », pas une raison de s'arrêter.
3. Ne jamais désactiver, sauter ou assouplir un test pour passer au vert.

## Phase 2 — L'app réelle dans un navigateur

1. Servir le dépôt : `python3 -m http.server 8080` (en arrière-plan).
2. Avec Playwright (Chromium préinstallé), viewport iPhone (`devices['iPhone 13']`) :
   - premier lancement (stockage vide) puis lancement avec un jeu de
     données réaliste ET un gros jeu (~2000 boissons sur 2 ans, plusieurs
     catégories, lieux, prix) injecté via `window.dbManager` ;
   - parcourir chaque onglet, ouvrir chaque sheet (ajout, détail, édition,
     catégorie, paramètres), défiler l'Historique jusqu'en bas, scrubber un
     chart Stats ;
   - refaire le parcours en **thème sombre** et avec
     `reducedMotion: 'reduce'` ;
   - capturer toute erreur/avertissement de la console et toute requête en
     échec (CSP, réseau) ;
   - mesurer le temps d'ouverture de chaque onglet avec le gros jeu.
3. Captures dans le scratchpad (jamais dans le dépôt), à `deviceScaleFactor: 1`.

## Phase 3 — Revue par zone

Pour chaque zone : lire le code, croiser avec son doc, et chercher des
scénarios qui cassent (données vides, valeurs limites, double tap, réseau
coupé, fuseau horaire / minuit, appli en arrière-plan, quota IndexedDB).
Lancer la skill `code-review` au niveau `high` sur les fichiers de la zone.

| Zone | Fichiers | Doc | À vérifier en priorité |
|---|---|---|---|
| db | `js/database.js` | `docs/base-de-donnees.md` | migrations (aucune perte), import/export aller-retour, snapshot `backups` avant tout drop, erreurs IndexedDB gérées |
| donnees | `proto/data.jsx`, `proto/modals.jsx`, `js/scanner/` | `docs/donnees.md` | chaque mutation `dataBus.bump`, familles (clé sans catégorie), recherche tolérante, prix, géoloc refusée |
| stats | `proto/bac-engine.jsx`, `proto/stats.jsx`, `proto/stats-charts.jsx`, `proto/stats-map.jsx`, `proto/companions.jsx`, `proto/sessions.jsx`, `proto/wrapped.jsx` | `docs/stats.md` | formules gelées intactes, BAC multi-épisodes, minuit/fuseau, charts : pas de texte qui se chevauche, `CHART` seul |
| ui | `proto/shared.jsx`, `proto/i18n.jsx`, `proto/app.jsx`, `proto/history.jsx`, `proto/categories.jsx` | `docs/ui.md` + `DESIGN.md` | règles DA de `CLAUDE.md`, `useTheme`/`useCatPalette` dans les `React.memo`, clavier + sheets, Retour système, re-rendus inutiles |
| animations | toutes les vues | `DESIGN.md` § motion | appliquer la skill `apple-design` : `MOTION` seul, `transform`/`opacity` seuls, sorties via `useSheetClose`, gestes qui suivent le doigt sans `setState` par `pointermove`, pas de rebond, reduced-motion |
| partage | `proto/share.jsx`, `account.jsx`, `friends.jsx`, `compare.jsx`, `leaderboard.jsx`, `supabase/schema.sql` | `docs/partage.md` | n'écrit QUE dans `sharedPool`/`shareOutbox`, hors-ligne, outbox bloquée, RLS ; lancer aussi la skill `security-review` |
| plateforme | `index.html`, `proto/shared.jsx` (garde-fous) | `docs/plateforme.md` | zoom, barre d'état iOS, portrait, CSP complète |
| sw | `sw.js` | `CLAUDE.md` § Service worker | triple version cohérente, `STATIC_FILES` complet, aucun `fetch()` nu en network-first |

## Phase 4 — Rapport

Écrire `docs/revue/AAAA-MM-JJ.md` (date du jour) :

1. Résumé : état de `npm test`, nombre de constats par priorité, les 3
   risques principaux en une phrase chacun.
2. Constats, triés **Bloquant** (perte/corruption de données, crash, app
   inutilisable) → **Important** (bug visible, régression, violation DA,
   saccade notable) → **Confort** (nettoyage, micro-perf).
3. Chaque constat : `fichier:ligne`, scénario concret qui casse (étapes →
   résultat obtenu vs attendu), cause, correctif proposé, et comment le
   vérifier (test automatisé à écrire ou parcours manuel). Marquer
   **Confirmé** (reproduit) ou **Plausible** (lu dans le code, non reproduit).
4. Ce qui n'a PAS été vérifié (ex. vrai iPhone, Supabase réel).

En mode AUDIT : committer uniquement ce rapport, s'arrêter, et résumer à
l'utilisateur les points Bloquants.

## Phase 5 — Corrections (mode CORRIGE uniquement)

Pour chaque constat Bloquant puis Important, dans l'ordre :

1. Écrire d'abord un test qui échoue et reproduit le constat
   (`tools/tests/`, unitaire ou `app-*.test.js`) ; le voir échouer.
2. Corriger la cause racine, au plus petit changement complet.
3. `npm test` entièrement vert.
4. Respecter les obligations transverses : jamais éditer `proto/dist/` ;
   bump de la triple version de `sw.js` si un fichier statique change ;
   `DESIGN.md` mis à jour avec tout token modifié ; les deux verrous de
   formules dans le même commit si une formule change.
5. Un commit par constat, message en français expliquant le pourquoi.
6. Cocher le constat dans le rapport.

S'arrêter et demander à l'utilisateur avant : de changer une formule gelée,
une migration Dexie, le schéma Supabase, ou un comportement produit visible
qui relève d'un choix (pas d'un bug). Les points Confort ne sont corrigés
que sur demande.

Fin du mode CORRIGE : relancer la phase 2 sur les zones touchées pour
vérifier les corrections dans l'app réelle, puis lister à l'utilisateur les
parcours de `docs/tests-manuels.md` à refaire sur téléphone réel.
