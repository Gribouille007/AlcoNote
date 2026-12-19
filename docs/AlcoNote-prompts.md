# AlcoNote · Fiches de travail

Ce document est la liste des évolutions **validées par le propriétaire** et qui restent à faire, chacune sous forme d’une fiche prête à confier à un agent de code (Claude Code, Codex ou autre). Il ne contient que du travail à faire : une fiche livrée en sort.

Version de référence : **3.45.2** (lue dans `sw.js`). Dernière revue du propriétaire : décembre 2026.

## Sommaire

- [Lancer une fiche](#lancer-une-fiche)
- [Règles pour l’agent](#règles-pour-lagent)
- [Tenue de ce document](#tenue-de-ce-document)
- [Décisions du propriétaire](#décisions-du-propriétaire)
- [Fiches à réaliser](#fiches-à-réaliser)
  - [A. Données](#a-données) — fiche 1
  - [B. Statistiques](#b-statistiques) — fiches 2 et 3
  - [C. Page de session](#c-page-de-session) — fiches 4 à 6
  - [D. Partage](#d-partage) — fiche 7
  - [E. AlcoNote Wrapped](#e-alconote-wrapped) — fiches 8 à 15
  - [F. Technique](#f-technique) — fiches 16 à 19
- [Fiches abandonnées](#fiches-abandonnées)
- [Journal](#journal)

Les fiches sont numérotées dans l’ordre conseillé de réalisation. Les fiches 17 à 19 ne se font que si le besoin apparaît.

## Lancer une fiche

Ouvre le dépôt AlcoNote sur une branche à jour de `main`, puis copie l’un de ces messages en remplaçant le numéro et le titre.

**Réaliser une fiche**

> Dans le dépôt AlcoNote, lis `docs/AlcoNote-prompts.md` et réalise uniquement la fiche 1 « Restaurer les sauvegardes automatiques », en appliquant les règles pour l’agent. Vérifie d’abord ce qui existe déjà dans le code. Implémente ce qui manque, ajoute les tests, lance `npm test`, puis mets ce document à jour comme indiqué dans « Tenue de ce document ». Résume en français ce que tu as vérifié et ce qui reste à tester sur un vrai téléphone.

**Reprendre une fiche interrompue**

> Reprends la fiche 1 « Restaurer les sauvegardes automatiques » de `docs/AlcoNote-prompts.md`. Avant de modifier le code, inspecte l’état Git, les derniers commits, les changements non enregistrés et le résultat des tests. Préserve le travail en cours, termine les étapes restantes et vérifie le résultat. Si une partie annoncée comme faite est absente de la branche, dis-le au lieu de la supposer livrée.

**Enchaîner un groupe de fiches**

> Lis `docs/AlcoNote-prompts.md` et réalise les fiches du groupe E, une par une, dans l’ordre. Pour chacune : vérifie ce qui existe, implémente, teste, mets ce document à jour et fais un commit distinct. Si une fiche est bloquée, documente précisément le blocage et passe à la suivante.

## Règles pour l’agent

- **`CLAUDE.md` est la source de vérité** sur l’architecture, la direction artistique, les tests et les interdits. Lis-le en entier, ainsi que les documents du domaine qu’il désigne (`DESIGN.md`, `docs/*.md`), avant de toucher au code. Ce document ne les répète pas.
- **Une fiche décrit une intention et des critères de vérification**, pas une implémentation. Vérifie le code réel avant de coder : une partie peut déjà exister, ou le code peut avoir évolué depuis la rédaction de la fiche.
- **Les décisions du propriétaire priment** sur toute fiche. Aucune fiche ne doit les modifier, même indirectement.
- **Données personnelles** : préserve les données existantes, les identifiants, les anciennes sauvegardes et le fonctionnement hors ligne. Utilise des données fictives pour les essais. Pour le partage, travaille d’abord avec le transport simulé et ne contacte jamais la production pendant les tests.
- **Vérification** : `npm test` doit passer et `git diff --check` doit être propre. Contrôle les écrans modifiés sur petit écran, dans les deux thèmes. Dans le compte rendu, distingue ce qui a été vérifié en navigateur simulé et ce qui reste à tester sur un vrai téléphone.
- **Périmètre** : une fiche, un commit (ou une suite de commits) qui ne contient que cette fiche. Rien n’est poussé ni déployé sans demande explicite du propriétaire.

## Tenue de ce document

- **Une fiche livrée est supprimée de ce document**, dans le même commit que son implémentation. Si seule une partie est livrée, réécris la fiche pour ne garder que ce qui manque.
- **Si une fiche se révèle déjà implémentée** en vérifiant le code, supprime-la aussi, sans recoder.
- **Après chaque suppression, renumérote** les fiches restantes pour garder une suite continue (1, 2, 3…), et mets à jour le sommaire.
- **Ajoute une ligne au journal** : version, titre de la fiche (le titre, pas le numéro, qui change), résultat vérifié et limites.
- **Ne réintroduis jamais une fiche abandonnée** sans demande explicite du propriétaire. Une nouvelle idée validée par le propriétaire s’ajoute à la place qui correspond à sa priorité.

## Décisions du propriétaire

Ces choix remplacent des recommandations de l’audit d’origine. Ils ne sont pas à « corriger ».

### Zoom interdit

L’audit proposait d’autoriser le zoom natif à deux doigts. Le propriétaire l’a refusé : le zoom de page est interdit (commit `b6c96a4`, détail dans `docs/plateforme.md`). Pincement, double toucher et raccourcis clavier ne doivent pas agrandir la page, et l’ouverture du clavier ne doit pas zoomer sur un champ. Ne réactive jamais le zoom de page et n’ajoute pas de mécanisme qui en dépend.

### Heure de conduite et messages de la jauge

L’audit proposait de supprimer l’heure de conduite. Le propriétaire l’a fait rétablir, avec les messages historiques et sans avertissement ajouté (version 3.44.1). La jauge reprend mot pour mot les cinq messages de `BAC_LEVELS` (commit `d9d9faa`, verrouillés par les tests). Elle garde les deux cases « Sobriété » et « Conduite (<500) », avec sous chacune le délai et l’heure locale estimée (un tiret si le délai est nul), calculés à partir de la courbe existante, y compris pendant l’absorption. La ligne « Sous 0,5 g/L » reste dans la page de session. Aucun texte d’avertissement sous la jauge.

### Classement

L’audit proposait de retirer les médailles du classement pour « Pic d’alcoolémie » et « Temps bourré ». Le propriétaire les garde : les podiums et médailles de `proto/leaderboard.jsx` restent tels quels.

## Fiches à réaliser

### A. Données

#### 1 · Restaurer les sauvegardes automatiques

`maybeAutoBackup` (`js/database.js`) écrit déjà jusqu’à cinq sauvegardes quotidiennes dans la table Dexie `backups`, mais aucun écran ne permet de les lister ni de les restaurer : aujourd’hui, elles ne servent à rien à l’utilisateur.

> Dans Paramètres › Données, ajoute la liste des sauvegardes locales de la table `backups`, avec pour chacune la date, le type et le nombre d’entrées. Propose un aperçu puis une restauration confirmée par `Confirm.ask`. Valide la sauvegarde avant de toucher aux données, crée une copie de sécurité de l’état courant avant le remplacement, et abandonne si cette copie échoue. Réutilise les transactions de l’import existant. Préserve l’effacement définitif existant. Teste une sauvegarde ancienne, une sauvegarde corrompue, une restauration annulée et une restauration réussie.

### B. Statistiques

#### 2 · Calories issues de l’alcool

> Dans Statistiques, affiche une estimation des calories de l’éthanol à côté des grammes d’alcool pur, avec le facteur approximatif de 7 kcal/g, dans un helper pur testé. Précise que les sucres et autres ingrédients sont exclus. Affiche le détail par boisson et la somme sur la période, sans arrondi intermédiaire. Teste une boisson à 0 %, une boisson contenant exactement 10 g d’éthanol et une somme de plusieurs boissons.

#### 3 · Bilan automatique de la période

> Ajoute dans Statistiques un court bilan rédigé en français, calculé localement à partir des agrégats existants, sans service distant. Limite-le à trois règles simples et documentées : évolution de l’alcool pur, des dépenses et des jours sobres par rapport à la période précédente de même durée. Chaque phrase doit être vérifiable à partir des chiffres affichés. Pas de diagnostic, pas de conclusion causale, pas de détection de « changement durable ». Mets la logique dans un helper pur testé. Teste une période partielle, des prix manquants et une période précédente à zéro.

### C. Page de session

Ces fiches enrichissent la page de session existante (`proto/sessions.jsx`) et la session en cours. Pas d’écran « Mode Soirée » séparé. La liste chronologique des boissons, avec ouverture de l’entrée au toucher, existe déjà.

#### 4 · Temps écoulé depuis la dernière consommation

> Dans la page de la session en cours, affiche le temps écoulé depuis la dernière consommation alcoolisée, avec l’heure de cette consommation. Recalcule à partir de l’horodatage réel au retour de veille. Ignore les boissons à 0 %. Gère l’absence de consommation, les modifications d’entrée et les saisies dans le futur. Le compteur ne doit pas devenir une incitation à boire : pas de formulation du type « prêt pour le suivant ».

#### 5 · Prix manquants dans la session

La dépense de la session est déjà affichée (résumé et section Dépenses). Il manque le nombre de boissons sans prix.

> Dans la page de session, indique à côté de la dépense le nombre de boissons sans prix, en distinguant un prix manquant d’une boisson gratuite. Réutilise les règles de prix existantes (`isPricedDrink`, prix personnalisés et de référence). Vérifie que le compte suit un ajout, une édition, un changement de famille et une annulation, et qu’il reste cohérent avec la section Dépenses.

#### 6 · Résumé du lendemain

> À la première ouverture après une session terminée, affiche un résumé discret de cette session : horaires, nombre de boissons, alcool pur et dépense. Un toucher ouvre la page de session existante. Le résumé se ferme et ne revient pas pour la même session. Teste une session qui finit après minuit, une session encore ouverte et une correction faite après l’affichage.

### D. Partage

#### 7 · Choisir les données partagées

État vérifié en 3.45.2 : un seul réglage existe, « partager l’alcoolémie » (`shareBac`). Les prix et la position ne sont jamais envoyés (`localDrinkToShared` dans `proto/share.jsx`) et doivent le rester. Les notes et le détail de chaque boisson sont toujours envoyés.

> Dans Paramètres › Partage, ajoute deux réglages séparés : « Notes » et « Historique détaillé ». Ne rends pas les prix ni la position partageables. Documente les dépendances : sans historique détaillé, Comparer et le classement n’ont plus de données pour ce membre, il faut donc l’indiquer chez les autres ou envoyer des agrégats à la place. Vérifie ce qui est réellement envoyé, conservé côté serveur et mis en cache chez les autres membres. Un retrait doit s’appliquer à la synchronisation, y compris après une période hors ligne. Commence avec le transport simulé.

### E. AlcoNote Wrapped

La fiche 8 crée l’écran ; les fiches 9 à 15 y ajoutent chacune une carte.

#### 8 · Écran Wrapped mensuel ou annuel

> Crée un bilan AlcoNote Wrapped accessible depuis Statistiques, pour un mois ou une année. Utilise des cartes plein écran avec une navigation de type stories : progression, précédent, suivant, pause et fermeture. Réutilise les données calculées sur la période choisie, les thèmes et les animations existantes. Respecte la réduction des animations, le clavier et le bouton Retour. Teste une période vide et une période incomplète.

#### 9 · Carte « Boisson favorite »

> Dans Wrapped, crée une carte présentant la boisson la plus souvent enregistrée sur la période. Distingue ce résultat des favoris épinglés à la main. Réutilise les règles de regroupement par famille, explique le critère retenu, et gère les ex æquo, les variantes et les noms longs. Vérifie que le résultat concorde avec la section Top boissons.

#### 10 · Carte « Découvertes »

> Dans Wrapped, crée une carte des boissons découvertes pendant la période. Une découverte est la première apparition connue dans tout le journal. Gère les variantes de casse, les accents et les historiques importés, et évite les doublons. Présente le résultat comme une « première saisie connue ». Masque la carte si la période ne contient aucune découverte.

#### 11 · Carte « Budget »

> Dans Wrapped, présente le total des dépenses de la période et le nombre d’entrées sans prix. Réutilise le calcul de la section Dépenses et le format monétaire de l’app. Teste les prix de référence, les tarifs personnels, les consommations gratuites et un historique sans aucun prix. Permets de masquer ce montant avant l’export en image.

#### 12 · Carte « Lieux préférés »

> Dans Wrapped, ajoute une carte facultative des lieux les plus fréquents, calculée localement à partir des entrées déjà géolocalisées. Utilise des libellés de zone larges, jamais une adresse précise. Ne demande aucune nouvelle position. Masque lieux et coordonnées dans l’export par défaut. Teste des positions proches, un refus de permission et un journal sans localisation.

#### 13 · Carte « Évolution des habitudes »

> Dans Wrapped, montre une seule évolution lisible par carte : répartition par mois, par jour de semaine ou par horaire. Réutilise les graphiques et la logique des périodes complètes. Affiche les unités ainsi que les valeurs de départ et d’arrivée. Teste un historique court et une période de référence à zéro.

#### 14 · Carte « Jours sans alcool »

> Dans Wrapped, présente les jours sans alcool et les plus longues suites de jours consécutifs. Réutilise `alcoholDates` : seul un degré positif rend une journée alcoolisée, et une journée sans saisie n’est pas une journée confirmée. Limite le calcul à la période observée. Teste une boisson à 0 %, une journée mixte, une suite qui traverse le 31 décembre et une période en cours.

#### 15 · Export des cartes en image

> Dans Wrapped, crée un export local en image verticale, avec aperçu. Dessine l’image sur un `<canvas>` sans nouvelle dépendance. Permets de choisir les cartes et de masquer les éléments sensibles avant la génération. Vérifie que l’image ne contient ni clé, ni identifiant technique, ni coordonnées précises. Propose le téléchargement et le partage système quand il est disponible, uniquement sur action explicite. Teste les deux thèmes, les accents, les noms longs et le mode hors ligne.

### F. Technique

#### 16 · Tests dans un vrai navigateur

> Ajoute une petite suite Playwright reproductible, lancée par une commande documentée, sans remplacer les tests Node. Limite-la à quatre parcours : premier lancement, ajout puis édition d’une boisson, Statistiques, export chiffré puis import. Exécute-les en contextes isolés, aux largeurs 320 et 430 px, dans les deux thèmes, avec des données fictives. Vérifie aussi que le zoom reste verrouillé. Dans le compte rendu, distingue émulation mobile et vrai téléphone.

#### 17 · Mesurer les performances (si lenteur ressentie)

> Mesure les performances d’AlcoNote sur des journaux synthétiques de 1 000, 10 000 et 50 000 entrées : démarrage, Historique, recherche, sessions et changement de période, sur plusieurs exécutions. Identifie les opérations coûteuses avant d’optimiser. Compare avant et après sur les mêmes données et vérifie que les chiffres affichés sont identiques. Documente les mesures, la machine et les limites, sans livrer les données de test dans la PWA.

#### 18 · Découper `stats.jsx` (au fil des modifications)

`proto/stats.jsx` dépasse 4 000 lignes. Ne le découpe pas d’un bloc : une extraction à la fois, quand une zone est touchée pour une autre raison.

> En travaillant sur une zone de `proto/stats.jsx`, extrais-la dans un fichier `proto/*.jsx` cohérent (périodes, agrégats, alcoolémie, sections ou carte). Inventorie d’abord ses dépendances globales et ses tests. Préserve les interfaces exposées sur `window`, les valeurs de référence et le rendu. Mets à jour l’ordre des scripts dans `index.html`, `STATIC_FILES` et la version de `sw.js`, et les outils de test. Vérifie l’extraction avec les tests concernés dans un commit à part.

#### 19 · Héberger les dépendances restantes (si besoin)

React, ReactDOM et Dexie sont déjà hébergés dans `assets/vendor/`. Restent les polices Google, Leaflet et le SDK Supabase.

> Héberge localement les polices, puis si utile Leaflet, après vérification des licences, en conservant leurs avis de licence. Ajuste le cache et les versions dans `sw.js` ainsi que la politique de sécurité du contenu d’`index.html`. Vérifie l’installation, la mise à jour et le redémarrage sans réseau. Prévois un état explicite pour les services qui nécessitent Internet : catalogue de produits, carte et synchronisation.

## Fiches abandonnées

Retirées par le propriétaire lors de la revue de décembre 2026. Ne pas les réintroduire sans demande explicite.

| Idée | Raison |
| --- | --- |
| Verres standards | Non souhaité ; seules les calories sont gardées. |
| Calendrier annuel jour par jour | Le calendrier existant suffit. |
| Projection du budget annuel | Extrapolation peu fiable (saisonnalité). |
| Tendances sur 7, 30, 90 et 365 jours | Non souhaité. |
| Comparer deux périodes au choix | Non souhaité. |
| Détection de changements d’habitudes | Remplacée par le bilan à trois règles (fiche 3). |
| Écran « Mode Soirée » séparé | Doublon de l’accueil et de la page de session. |
| Suivi de l’eau | Nouvelle table Dexie et nouvelle version de schéma pour une fonction secondaire. |
| Rappels de pause et d’hydratation | Une PWA ne peut pas planifier de rappel fiable sur iOS quand l’app est fermée. |
| Soirée de groupe, dépenses collectives, objectifs collectifs | Nouvelles tables, règles d’accès et fonctions Supabase pour un usage incertain. |
| Période commune pour Comparer | Déjà en place : `compareRangeFor` donne les mêmes bornes à tous (sauf « Tout », voulu). |
| Aperçu « vu par un ami » | Non souhaité. |
| Classements de modération | Décision du propriétaire : le classement reste tel quel. |
| Verrouillage WebAuthn | Ne verrouille que l’interface (IndexedDB reste lisible) ; support PWA iOS capricieux. |

## Journal

Une ligne par intervention : version (lue dans `sw.js`), fiche par son titre, résultat vérifié et limites.

| Version | Fiche | Résultat |
| --- | --- | --- |
| 3.44.0 (`5c9b442`) | Jours sobres et 0 %, degré inconnu, profil incomplet, effacement définitif, sauvegarde chiffrée | Livrés avec leurs tests. |
| 3.44.1 | Heure de conduite et messages | Rétablis ; devenu une décision du propriétaire. |
| 3.45.2 | Revue du propriétaire | 16 idées abandonnées, bilan et changements d’habitudes fusionnés, partage réduit aux réglages manquants. |
| 3.45.2 | Refonte du document | Fiches livrées retirées, dont la chronologie de session (déjà en place) ; dépenses de session réduites aux prix manquants ; numérotation continue 1 à 19 ; introduction valable pour tout agent. |
