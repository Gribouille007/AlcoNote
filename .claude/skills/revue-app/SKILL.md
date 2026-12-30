---
name: revue-app
description: Revue qualité d'AlcoNote - trouver, reproduire et classer les bugs de l'app, écrire les tests qui manquent, puis corriger sur demande. À lancer uniquement quand l'utilisateur tape /revue-app.
argument-hint: "[audit|tests|corrige] [db|donnees|stats|partage|ui|animations|sw|plateforme|tout]"
disable-model-invocation: true
---

# /revue-app : trouver les bugs d'AlcoNote

Arguments reçus : `$ARGUMENTS`

- `audit` ou rien → **AUDIT** : rapport seulement, aucun fichier de l'app modifié.
- `tests` → **TESTS** : l'audit, puis les tests permanents qui manquent (§ 6). Aucun
  bug corrigé.
- `corrige` → **CORRIGE** : part du rapport le plus récent de la zone dans
  `docs/revue/` (fait l'audit s'il n'y en a pas), puis corrige « Bloquant » et
  « Important » (§ 7).

**Une zone par session** (tableau § 3) : tout lire d'un coup donne une lecture
superficielle. Sans zone, prendre la première du tableau qui n'a pas de rapport ;
si toutes en ont un, celle dont les fichiers ont le plus changé depuis le sien.
En `corrige` sans zone, prendre le rapport qui a les constats ouverts les plus
graves. Annoncer la zone choisie. `tout` les enchaîne toutes, dans l'ordre.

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
4. Anciens rapports : `docs/revue/`, et ceux d'autres branches : `git log --all --oneline -- docs/revue`.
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
| partage | `proto/share.jsx`, `account.jsx`, `friends.jsx`, `compare.jsx`, `leaderboard.jsx`, `js/share-config.js`, `supabase/schema.sql` | `docs/partage.md` |
| ui | `proto/shared.jsx`, `i18n.jsx`, `app.jsx`, `history.jsx`, `categories.jsx` | `docs/ui.md`, `DESIGN.md` |
| animations | gestes et sheets de `shared.jsx`, `history.jsx`, `wrapped.jsx` | `DESIGN.md`, `CLAUDE.md` § DA |
| sw | `sw.js` | `CLAUDE.md` § Service worker |
| plateforme | `index.html`, `manifest.json`, `js/pwa.js` | `docs/plateforme.md` |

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

## 5. Rapport : `docs/revue/AAAA-MM-JJ-<zone>.md`

1. Résumé : résultat de chaque commande du § 2, nombre de constats par priorité,
   les trois principaux en une phrase chacun.
2. Constats, du plus grave au moins grave : **Bloquant** (données perdues ou
   fausses, app inutilisable) → **Important** (bug que l'utilisateur rencontre) →
   **Confort** (rare, cosmétique, nettoyage).
3. Non vérifié : zones non lues, départs « partiel » de la sonde, vrai téléphone,
   vrai Supabase.

Chaque constat porte un numéro préfixé par sa zone, que son test reprend. Exemple
réel, corrigé en 3.60.1 :

```markdown
#### donnees-I1 - La 5e étoile sort de l'écran · Confirmé
- **Où** : `proto/modals.jsx:741` (`FactCell`)
- **Étapes** : écran de 320 px, boisson en mL avec un prix, ouvrir sa fiche.
- **Obtenu / attendu** : l'étoile finit à 330 px / les cinq étoiles visibles.
- **Cause** : la colonne « cL » s'ajoute à « Prix » : cinq colonnes sur une ligne.
- **Correctif** : …
- **Test** : …
```

En AUDIT : committer ce seul rapport, puis présenter les Bloquants et Importants
en langage courant (ce que l'utilisateur voit, pas le code).

## 6. Écrire les tests qui manquent (mode TESTS seulement)

Fichiers modifiables : `tools/tests/`, `tools/e2e/`, le rapport, et les docs que
`CLAUDE.md` impose. Jamais le code de l'app, même pour une correction évidente.

1. **Chercher les trous.** Pour chaque comportement promis par le doc et chaque
   action de l'utilisateur (§ 3), noter le test qui le vérifie, ou « aucun ». Un
   test qui exécute le code sans contrôler le résultat compte pour « aucun ».
2. **Choisir.** Données perdues, puis chiffre faux, puis écran cassé. Dix tests
   utiles valent mieux que cent évidents. Les trous laissés vont au rapport.
3. **Écrire**, dans le fichier de test existant du sujet, avec les helpers du § 4
   et une horloge fixée. Le résultat attendu vient du doc ou d'un calcul
   indépendant, **jamais de ce que le code renvoie aujourd'hui** : sinon le test
   gèle le bug.
4. **Prouver que chaque test sert.** Poser un défaut plausible (condition inversée,
   `await` retiré, borne décalée) dans une copie, jamais dans le dépôt. Le test
   doit y échouer, sur son `assert` ; sinon le réécrire ou le supprimer.

   ```bash
   # COPIE = un dossier neuf du scratchpad ; lancer depuis la racine du dépôt
   mkdir "$COPIE" && tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C "$COPIE"
   ln -s "$PWD/node_modules" "$COPIE/node_modules"
   # poser le défaut dans $COPIE, puis (les tests lisent proto/dist : rebâtir) :
   (cd "$COPIE" && node tools/build.js && node --test tools/tests/<fichier>.test.js)
   ```
5. **Un test qui révèle un bug reste**, marqué `{ todo: 'stats-I1' }` : il échoue
   sans rendre `npm test` rouge. Jamais `todo` sur un test existant, ni sur un
   échec inexpliqué. Si rien ne dit qui du doc ou du code a tort, demander.
6. `npm test` vert, puis un commit : tests, rapport, docs. Le rapport gagne une
   section « Tests ajoutés » : comportement, test, défaut posé qu'il a détecté.

## 7. Corriger (mode CORRIGE seulement)

Un constat à la fois, Bloquants d'abord. Partir d'un dépôt propre (`git status`) et
garder une copie d'avant (recette du § 6) : c'est la **référence**. Y passer les
trois premières commandes du § 2.

1. **Test du bug.** Reprendre le test marqué `todo` à ce numéro, sinon l'écrire ; le
   **voir échouer**.
2. **Ce que la correction peut casser.** `grep` de tous les appelants de ce qu'on va
   modifier, des données écrites et de qui les relit (amis, sauvegarde, export,
   Wrapped). Pour chaque comportement voisin sans test, en écrire un, **vert avant
   la correction** : c'est lui qui verra le dégât.
3. **Corriger la cause**, pas le symptôme, au plus petit. Même motif ailleurs
   (`grep`) : le corriger dans le même commit. Retirer `todo` (sinon une régression
   ne rendrait plus la suite rouge).
4. **Attaquer la correction**, comme si un autre l'avait écrite :
   - relire le diff avec chaque famille du § 3 et essayer de le mettre en défaut par
     un script : vide, zéro, double tap, app fermée au milieu, anciennes données ;
   - repasser les trois commandes. Tout test vert dans la référence et rouge ici est
     un dégât de la correction, jusqu'à preuve du contraire ;
   - la sonde varie d'un passage à l'autre : ne comparer que ses pistes, et rejouer
     toute piste nouvelle dans la référence. Absente là-bas = dégât ;
   - liste, base ou calcul touché : `npm run perf` dans les deux.
5. **Un dégât trouvé = la solution est rejetée.** Garder le test qui le montre,
   annuler le code de la correction (pas les tests), dire pourquoi elle échoue, et
   reprendre au 3 avec une **autre idée**. Ne pas empiler une rustine dessus.
   Recommencer jusqu'à une solution qui passe tout le 4.
6. **Après trois idées rejetées, s'arrêter** : la cause est mal comprise ou le bug
   vient de la conception. Remettre le code d'origine et `todo`, noter les trois
   essais dans le rapport, et proposer les choix à l'utilisateur.
7. Obligations de `CLAUDE.md` : jamais `proto/dist/` à la main, version de `sw.js`
   si un fichier servi change, docs concernées et ligne au journal de
   `docs/AlcoNote-prompts.md`. Ne jamais assouplir un test pour passer au vert.
8. Un commit par constat, en français, avec le pourquoi ; cocher le rapport et y
   noter les voisins vérifiés, les solutions rejetées et ce qui n'a pas pu l'être.
   Ce commit devient la référence du constat suivant.

Ne jamais écrire « aucun nouveau bug » : écrire ce qui a été vérifié.

**Demander avant** : formule gelée, migration Dexie, `supabase/schema.sql`, ou
comportement qui relève d'un choix. Les Confort attendent une demande.

À la fin : ce qui est corrigé, ce qui reste (dont `grep -rn "todo:" tools/tests
tools/e2e`), et les parcours de
`docs/tests-manuels.md` à refaire sur un vrai téléphone.

## Fin de session

Dire les zones qui ont un rapport, celles qui restent, et la commande suivante à
taper. Les rapports et les tests doivent être fusionnés avant la session suivante :
elle repart de la branche principale.

## Si la revue est interrompue

Si une étape est refusée ou coupée (limite, garde-fou, outil absent), ne pas la
relancer sous une autre forme : noter la zone « non vérifiée » avec la raison,
passer à la suivante, et le dire à l'utilisateur. L'examen de sécurité est un
travail à part (`/security-review`, sur les changements d'une branche).
