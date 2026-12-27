---
name: revue-app
description: Revue qualité d'AlcoNote - trouver, reproduire et classer les bugs de l'app, puis les corriger sur demande. À lancer uniquement quand l'utilisateur tape /revue-app.
argument-hint: "[audit|corrige] [db|donnees|stats|ui|animations|partage|plateforme|sw]"
disable-model-invocation: true
---

# /revue-app : trouver les bugs d'AlcoNote

Arguments reçus : `$ARGUMENTS`

- `audit` ou rien → **AUDIT** : rapport seulement, aucun fichier de l'app modifié.
- `corrige` → **CORRIGE** : part du rapport le plus récent de `docs/revue/` (fait
  l'audit s'il n'y en a pas), puis corrige « Bloquant » et « Important ».
- Une zone (tableau § 3) limite la revue ; sans zone, toutes, dans l'ordre.

**But : des bugs réels, reproduits, que l'utilisateur peut comprendre.** C'est
une revue de fonctionnement du propre code de l'utilisateur : l'app fait-elle ce
que ses docs promettent, sans perdre de données, sur un petit téléphone ? Dix
constats confirmés valent mieux que cinquante soupçons.

`CLAUDE.md` et `DESIGN.md` priment sur toute skill. Tout se fait en local, avec
des données fictives et le partage simulé : jamais le vrai Supabase.

## 1. Savoir ce qui est voulu

1. Lire `docs/AlcoNote-prompts.md` § « Décisions du propriétaire » et « Fiches
   abandonnées ». **Ce qui y figure n'est pas un bug.**
2. Lire le doc de chaque zone revue (§ 3) : un écart entre le doc et l'app est un
   constat ; il reste à dire lequel des deux a tort.
3. `git log --oneline -30` : les zones récemment touchées passent en premier. Un
   fichier corrigé plusieurs fois de suite cache souvent une cause non traitée.
4. Ancien rapport : `docs/revue/`, sinon `git log --all --oneline -- docs/revue`.
   Vérifier que ses constats sont bien corrigés, sans les recopier.

## 2. Ce que les outils trouvent

`npm install` si `node_modules/` manque. L'un **après** l'autre : lancés ensemble,
ils surchargent la machine et rendent des tests instables.

| Commande | Durée | Ce qu'elle dit |
|---|---|---|
| `npm test` | 2 min | Règles, calculs, base, écrans (jsdom), droits du partage si PostgreSQL est là |
| `npm run test:e2e` | 1 min | Parcours principaux dans Chromium |
| `node .claude/skills/revue-app/sonde.js` | 1 min | Actionne chaque contrôle de l'app (vide / valeurs limites, 320 / 430 px, deux thèmes, fr / en, autre fuseau) ; liste exceptions, `undefined`/`NaN` affichés, contrôles coupés ou sans nom |
| `npm run perf -- 2000 --runs=1` | 5 s | Ouverture de chaque onglet avec 2 000 boissons (références : `docs/ui.md`) |

- Un test rouge est un constat, pas une raison de s'arrêter. Un test qui échoue
  une fois sur deux aussi : la cause est souvent un vrai bug d'ordre.
- La sonde donne des **pistes**. « partiel » = des contrôles n'ont pas été
  essayés : relancer plus longtemps sur ce départ,
  `node .claude/skills/revue-app/sonde.js 120 Stats`. Elle ne voit ni une valeur
  fausse mais plausible, ni le glisser, ni un groupe d'amis rejoint : c'est le
  travail du § 3.

## 3. Ce que seule la lecture trouve

| Zone | Fichiers | Doc |
|---|---|---|
| db | `js/database.js` | `docs/base-de-donnees.md` |
| donnees | `proto/data.jsx`, `proto/modals.jsx`, `js/scanner/` | `docs/donnees.md` |
| stats | `proto/bac-engine.jsx`, `stats.jsx`, `stats-charts.jsx`, `stats-map.jsx`, `companions.jsx`, `sessions.jsx`, `wrapped.jsx` | `docs/stats.md` |
| ui | `proto/shared.jsx`, `i18n.jsx`, `app.jsx`, `history.jsx`, `categories.jsx` | `docs/ui.md`, `DESIGN.md` |
| animations | gestes et sheets de `shared.jsx`, `history.jsx`, `wrapped.jsx` | `DESIGN.md`, `CLAUDE.md` § DA |
| partage | `proto/share.jsx`, `account.jsx`, `friends.jsx`, `compare.jsx`, `leaderboard.jsx`, `js/share-config.js`, `supabase/schema.sql` | `docs/partage.md` |
| plateforme | `index.html`, `manifest.json`, `js/pwa.js` | `docs/plateforme.md` |
| sw | `sw.js` | `CLAUDE.md` § Service worker |

Pour chaque zone : lister les actions de l'utilisateur, suivre chacune du tap
jusqu'à l'écriture puis au réaffichage, et poser les questions ci-dessous. Ce
sont les familles de bugs que cette app a **réellement** eues.

| Famille | Question à poser au code |
|---|---|
| Échec avalé | Un `catch` renvoie `[]`, `null` ou `0` : qui le prend pour « il n'y a rien » et supprime, vide ou publie ensuite ? |
| Écriture en plusieurs fois | Une boucle d'`await` écrit hors transaction : que reste-t-il si l'app est fermée au milieu ? Combien de temps avec 2 000 boissons ? |
| Action irréversible | Remplacer, effacer, fusionner : y a-t-il confirmation, copie préalable et retour possible ? |
| Ordre des événements | Un effet ou une réponse tardive peut-il écraser un choix plus récent ? Double tap ? Deux envois en parallèle ? Un ajout pendant un envoi ? |
| File bloquée | Un élément refusé empêche-t-il les suivants de partir ? L'utilisateur le voit-il ? |
| Valeur figée | Un « maintenant », un thème ou une langue lus au montage suivent-ils l'horloge, la veille de 2 h, le changement de réglage ? |
| Temps | Minuit, changement d'heure, fuseau, date future, deux boissons à la même minute (division par zéro), session de plus de 48 h |
| Zéro ou absent | `\|\|` confond-il 0 % / gratuit avec inconnu ? Que valent une moyenne ou un Δ% sur une période vide ? |
| Deux calculs pour un chiffre | Le même nombre est-il calculé ailleurs (ami, session, Wrapped, Comparer) ? Les deux donnent-ils pareil ? |
| Saisie perdue | Un texte tapé mais pas validé est-il gardé à l'enregistrement ? Et si la sheet se ferme ? |
| Données anciennes | Un vieil export, ou un ami sur une vieille version, sans le champ récent : que se passe-t-il ? |
| Correctif partiel | Un bug corrigé ici : le même motif existe-t-il ailleurs (`grep`) ? |
| Petit écran | À 320 px, avec un nom long, un prix et un texte anglais, tout tient-il ? |

## 4. Reproduire avant d'affirmer

Pour chaque soupçon, dans l'ordre :

1. **Chercher à l'écarter** : un appelant valide-t-il déjà la valeur ? Le doc dit-il
   que c'est voulu ? Le cas est-il atteignable depuis l'app, et pas seulement en
   appelant la fonction à la main ?
2. **Le reproduire** par un petit script dans le scratchpad : `bootApp()`
   (`tools/tests/helpers/boot-app.js`, horloge réglable par `now`) pour la logique,
   `openApp()` + `seed()` (`tools/e2e/helpers.js`) pour l'affichage et les gestes.
   Une panne de lecture se simule en faisant échouer une fois `db.db.settings.get`.
3. **Réduire** : retirer une condition à la fois jusqu'au cas le plus banal qui
   casse encore. C'est ce cas qui va dans le rapport et qui fixe la priorité.

**Confirmé** = vu échouer. **Plausible** = chaîne lue de bout en bout, non
reproduite ; dire pourquoi. Le reste ne va pas dans le rapport.

## 5. Rapport : `docs/revue/AAAA-MM-JJ.md`

1. Résumé : résultat de chaque commande du § 2, nombre de constats par priorité,
   les trois principaux en une phrase chacun.
2. Constats, du plus grave au moins grave : **Bloquant** (données perdues ou
   fausses, app inutilisable) → **Important** (bug que l'utilisateur rencontre) →
   **Confort** (rare, cosmétique, nettoyage).
3. Non vérifié : zones non lues, départs « partiel » de la sonde, vrai téléphone,
   vrai Supabase.

Chaque constat (exemple réel, corrigé en 3.60.1) :

```markdown
#### I1 - La 5e étoile sort de l'écran · Confirmé
- **Où** : `proto/modals.jsx:741` (`FactCell`)
- **Étapes** : écran de 320 px, boisson en mL avec un prix, ouvrir sa fiche.
- **Obtenu / attendu** : l'étoile finit à 330 px / les cinq étoiles visibles.
- **Cause** : la colonne « cL » s'ajoute à « Prix » : cinq colonnes sur une ligne.
- **Correctif** : …
- **Test** : …
```

En AUDIT : committer ce seul rapport, puis présenter les Bloquants et Importants
en langage courant (ce que l'utilisateur voit, pas le code).

## 6. Corriger (mode CORRIGE seulement)

Un constat à la fois, Bloquants d'abord :

1. Écrire le test qui reproduit, le **voir échouer**, corriger la cause (pas le
   symptôme), le voir passer.
2. Chercher le même motif ailleurs et le corriger dans le même commit.
3. `npm test` vert ; relancer la sonde si l'écran change.
4. Obligations de `CLAUDE.md` : jamais `proto/dist/` à la main, version de `sw.js`
   si un fichier servi change, docs concernées et ligne au journal de
   `docs/AlcoNote-prompts.md`. Ne jamais assouplir un test pour passer au vert.
5. Un commit par constat, en français, avec le pourquoi ; cocher le rapport.

**Demander avant** : formule gelée, migration Dexie, `supabase/schema.sql`, ou
comportement qui relève d'un choix. Les Confort attendent une demande.

À la fin : ce qui est corrigé, ce qui reste, et les parcours de
`docs/tests-manuels.md` à refaire sur un vrai téléphone.

## Si la revue est interrompue

Si une étape est refusée ou coupée (limite, garde-fou, outil absent), ne pas la
relancer sous une autre forme : noter la zone « non vérifiée » avec la raison,
passer à la suivante, et le dire à l'utilisateur. L'examen de sécurité est un
travail à part (`/security-review`, sur les changements d'une branche).
