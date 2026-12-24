# AlcoNote · Fiches de travail

Ce document est la liste des évolutions **validées par le propriétaire** et qui restent à faire, chacune sous forme d’une fiche prête à confier à un agent de code (Claude Code, Codex ou autre). Il ne contient que du travail à faire : une fiche livrée en sort.

Version de référence : **3.57.1** (lue dans `sw.js`). Dernière revue du propriétaire : décembre 2026.

## Sommaire

- [Lancer une fiche](#lancer-une-fiche)
- [Règles pour l’agent](#règles-pour-lagent)
- [Tenue de ce document](#tenue-de-ce-document)
- [Décisions du propriétaire](#décisions-du-propriétaire)
- [Fiches à réaliser](#fiches-à-réaliser)
  - [F. Technique](#f-technique) — fiche 1
- [Fiches abandonnées](#fiches-abandonnées)
- [Journal](#journal)

Les fiches sont numérotées dans l’ordre conseillé de réalisation. La fiche 1 se fait au fil des modifications de `stats.jsx`.

## Lancer une fiche

Ouvre le dépôt AlcoNote sur une branche à jour de `main`, puis copie l’un de ces messages en remplaçant le numéro et le titre.

**Réaliser une fiche**

> Dans le dépôt AlcoNote, lis `docs/AlcoNote-prompts.md` et réalise uniquement la fiche 1 « Découper `stats.jsx` », en appliquant les règles pour l’agent. Vérifie d’abord ce qui existe déjà dans le code. Implémente ce qui manque, ajoute les tests, lance `npm test`, puis mets ce document à jour comme indiqué dans « Tenue de ce document ». Résume en français ce que tu as vérifié et ce qui reste à tester sur un vrai téléphone.

**Reprendre une fiche interrompue**

> Reprends la fiche 1 « Découper `stats.jsx` » de `docs/AlcoNote-prompts.md`. Avant de modifier le code, inspecte l’état Git, les derniers commits, les changements non enregistrés et le résultat des tests. Préserve le travail en cours, termine les étapes restantes et vérifie le résultat. Si une partie annoncée comme faite est absente de la branche, dis-le au lieu de la supposer livrée.

**Enchaîner un groupe de fiches**

> Lis `docs/AlcoNote-prompts.md` et réalise les fiches du groupe F, une par une, dans l’ordre. Pour chacune : vérifie ce qui existe, implémente, teste, mets ce document à jour et fais un commit distinct. Si une fiche est bloquée, documente précisément le blocage et passe à la suivante.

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

Complétée par le cahier des charges v4 (3.53.0) : affichage et messages inchangés, mais le **calcul** est désormais pessimiste (β = 100 mg/L/h, traîne de Michaelis-Menten, enveloppe des boissons en cours, sobriété sous 50 mg/L). La décision est complétée, pas annulée.

### Classement

L’audit proposait de retirer les médailles du classement pour « Pic d’alcoolémie » et « Temps bourré ». Le propriétaire les garde : les podiums et médailles de `proto/leaderboard.jsx` restent tels quels.

## Fiches à réaliser

### F. Technique

#### 1 · Découper `stats.jsx` (au fil des modifications)

`proto/stats.jsx` compte encore près de 3 390 lignes (la carte est déjà dans `proto/stats-map.jsx`, le moteur d’alcoolémie dans `proto/bac-engine.jsx`). Ne le découpe pas d’un bloc : une extraction à la fois, quand une zone est touchée pour une autre raison.

> En travaillant sur une zone de `proto/stats.jsx`, extrais-la dans un fichier `proto/*.jsx` cohérent (périodes, agrégats, alcoolémie ou sections). Inventorie d’abord ses dépendances globales et ses tests. Préserve les interfaces exposées sur `window`, les valeurs de référence et le rendu. Mets à jour l’ordre des scripts dans `index.html`, `STATIC_FILES` et la version de `sw.js`, et les outils de test. Vérifie l’extraction avec les tests concernés dans un commit à part.

## Fiches abandonnées

Retirées par le propriétaire lors de la revue de décembre 2026. Ne pas les réintroduire sans demande explicite.

| Idée | Raison |
| --- | --- |
| Verres standards | Non souhaité ; seules les calories sont gardées. |
| Calendrier annuel jour par jour | Le calendrier existant suffit. |
| Projection du budget annuel | Extrapolation peu fiable (saisonnalité). |
| Tendances sur 7, 30, 90 et 365 jours | Non souhaité. |
| Comparer deux périodes au choix | Non souhaité. |
| Détection de changements d’habitudes | Remplacée par le bilan à trois règles (« Bilan automatique de la période »). |
| Écran « Mode Soirée » séparé | Doublon de l’accueil et de la page de session. |
| Suivi de l’eau | Nouvelle table Dexie et nouvelle version de schéma pour une fonction secondaire. |
| Rappels de pause et d’hydratation | Une PWA ne peut pas planifier de rappel fiable sur iOS quand l’app est fermée. |
| Soirée de groupe, dépenses collectives, objectifs collectifs | Nouvelles tables, règles d’accès et fonctions Supabase pour un usage incertain. |
| Période commune pour Comparer | Déjà en place : `compareRangeFor` donne les mêmes bornes à tous (sauf « Tout », voulu). |
| Aperçu « vu par un ami » | Non souhaité. |
| Classements de modération | Décision du propriétaire : le classement reste tel quel. |
| Verrouillage WebAuthn | Ne verrouille que l’interface (IndexedDB reste lisible) ; support PWA iOS capricieux. |

Réintroduit par le propriétaire, cahier des charges v4 : « une nouvelle table Dexie pour une fonction secondaire » n’est plus un motif de refus pour la table `events` (repas, vomis ; 3.53.0) ni pour `people` (compagnons ; 3.55.0). « Soirée de groupe » revient en partie avec les compagnons (lot 7, V1 ; la soirée commune et les tournées sont en V2). Le suivi de l’eau reste abandonné.

## Journal

Une ligne par intervention : version (lue dans `sw.js`), fiche par son titre, résultat vérifié et limites.

| Version | Fiche | Résultat |
| --- | --- | --- |
| 3.44.0 (`5c9b442`) | Jours sobres et 0 %, degré inconnu, profil incomplet, effacement définitif, sauvegarde chiffrée | Livrés avec leurs tests. |
| 3.44.1 | Heure de conduite et messages | Rétablis ; devenu une décision du propriétaire. |
| 3.45.2 | Revue du propriétaire | 16 idées abandonnées, bilan et changements d’habitudes fusionnés, partage réduit aux réglages manquants. |
| 3.45.2 | Refonte du document | Fiches livrées retirées, dont la chronologie de session (déjà en place) ; dépenses de session réduites aux prix manquants ; numérotation continue 1 à 19 ; introduction valable pour tout agent. |
| 3.46.0 | Restaurer les sauvegardes automatiques | Paramètres › Sauvegardes locales : liste (date, type, boissons), aperçu, restauration confirmée avec copie « Avant restauration » ; réglages de partage et horloge des snapshots conservés. Testé : sauvegarde ancienne, corrompue, copie impossible, annulation, réussite (jsdom). Reste à vérifier sur téléphone. |
| 3.46.1 | Calories issues de l’alcool | Tuile « kcal éthanol » à côté de l’alcool pur (Δ%), note « sucres et autres ingrédients exclus », détail par boisson dans Top boissons ; helper ethanolKcal gelé (7 kcal/g). Testé : 0 %, 10 g exacts, somme sans arrondi intermédiaire (jsdom). Lisibilité à 320 px à vérifier sur téléphone. |
| 3.46.2 | Bilan automatique de la période | Section « Bilan » (après Statistiques générales, absente sur « Tout ») : alcool pur, dépenses tarifées avec boissons sans prix, jours sobres vs la plage « à date » des Δ%. Helper pur buildPeriodRecap testé : période partielle, prix manquants, précédente à zéro, vue ami sans prix. Les utilisateurs ayant réordonné leurs sections la trouvent en dernier. |
| 3.46.3 | Temps écoulé depuis la dernière consommation | Résumé de la session en cours : « Dernière boisson alcoolisée HH:MM · il y a N min » ; 0 % et saisies futures ignorés, « Aucune » sinon ; recalcul au retour au premier plan. Testé : helper pur + page en cours avec horloge avancée (jsdom). Retour de veille réel à vérifier sur téléphone. |
| 3.46.4 | Prix manquants dans la session | Résumé de session : ligne « Prix » (N sans prix · N gratuites, ou « aucun prix ») sous la dépense ; Dépenses rappelle les boissons non comptées (aussi dans l’onglet Stats). Helper priceCoverage testé ; ajout, édition, prix de référence de famille, suppression puis annulation testés (jsdom). |
| 3.46.5 | Résumé du lendemain | Bandeau « Dernière session » sous l’en-tête (horaires, consos, alcool pur, dépense), ouvre la page de session ; vu = uid des boissons (setting session.recapSeen), limité aux sessions terminées de moins de 48 h. Testé : session après minuit, session ouverte, correction avant et après fermeture (jsdom). Affichage au réveil réel à vérifier sur téléphone. |
| 3.47.0 | Choisir les données partagées | Paramètres › Partage : « Historique détaillé » et « Notes » séparés ; prix et lieu jamais publiés. Retrait par la file d’envoi (testé hors ligne puis en ligne), tombstones vidées de leur contenu côté serveur, profil share_history (schema.sql, client compatible sans la colonne). Chez les autres : « Historique non partagé » (liste, fiche, Comparer, classement non classé). Testé en transport mock ; Supabase réel non testé, schema.sql à ré-exécuter. |
| 3.50.0 | AlcoNote Wrapped (écran, boisson favorite, découvertes, budget, lieux préférés, évolution, jours sans alcool, export en image) | Stats › Mois/Année › « Wrapped » : cartes plein écran (progression, pause, appui long, clavier, Retour, sans défilement auto en mouvement réduit). DA dans le seul objet `WRAPPED_STYLE` (DESIGN.md § 11, verrouillé). Cartes pures testées : période vide et en cours, ex æquo et noms longs, n° 1 = Top boissons, casse/accents et import antérieur, prix de réf./gratuits/sans prix, villes sans adresse ni coordonnées, départ à 0, 0 % et jour mixte, suite au 31 décembre. Export canvas 1080 px (lieux exclus par défaut, montant masquable) vérifié dans Chromium à 320 et 430 px, deux thèmes ; jsdom : entrée, navigation, export, Retour. Évolution d’un mois par semaine (pas par jour de semaine) pour avoir un départ et une arrivée. Partage système et appui long à vérifier sur téléphone. |
| 3.50.1 | Tests dans un vrai navigateur | `npm run test:e2e` (Playwright 1.63, Chromium, `tools/e2e/`) : premier lancement + zoom, ajout puis édition, Statistiques + Wrapped, export puis import dans un contexte vierge ; 320 et 430 px, deux thèmes, contextes isolés, données fictives, réseau coupé, partage simulé ; 16/16 sur deux passes (~22 s). L’export n’est plus chiffré (décision du compte 3.49) : le parcours teste l’export JSON en clair. A révélé que Ctrl/⌘ + « + » zoomait encore la page : garde clavier ajoutée. Émulation mobile seulement : clavier virtuel et iOS à vérifier sur téléphone. |
| 3.50.1 | Mesurer les performances | `npm run perf` (`tools/perf/bench.js`, Playwright, journal synthétique généré dans le navigateur de test, non livré) : 1 000 / 10 000 / 50 000 entrées, 3 passes, CPU ×4, empreinte des chiffres affichés. Tout sous la seconde jusqu’à 10 000 ; à 50 000, démarrage 4,0 s et période « Tout » 1,4 s (parcours linéaires listés dans `docs/ui.md`). Aucune optimisation faite, faute de lenteur à volume réaliste. Mesuré sur conteneur cloud, pas sur téléphone. |
| 3.50.2 | Découper `stats.jsx` (première extraction) | Section Carte (`MapSection`, chargeur Leaflet, tuiles, liste d’un rond) déplacée telle quelle dans `proto/stats-map.jsx`, chargé avant `stats.js` (le registre `STATS_SECTIONS` la référence au chargement) ; `index.html`, `STATIC_FILES`, version du SW, `boot-app` et `loadDist` des tests unitaires suivis ; checks statiques (SVG système, tuiles sans clé) pointés sur le nouveau fichier. 508/508, e2e 16/16 ; section vérifiée dans Chromium (Leaflet indisponible hors réseau : message « Carte indisponible »). La fiche reste ouverte pour les zones suivantes. |
| 3.51.0 | Héberger les dépendances restantes | Polices Geist, Geist Mono (variables) et Instrument Serif (latin + latin-ext, Fontsource 5.3.1, OFL) dans `assets/fonts/` ; Leaflet 1.9.4 (BSD-2), markercluster 1.5.3 (MIT) et leaflet.heat 0.2.0 (BSD-2) dans `assets/vendor/leaflet/`, mêmes versions qu’avant, avis de licence joints ; tout précaché par le SW, CSP sans unpkg ni Google Fonts, lien `media=print` retiré de `pwa.js`. États hors ligne : carte (points affichés + « Hors ligne : le fond de carte demande Internet »), catalogue produits (« Hors ligne : le catalogue de produits demande Internet »), synchronisation (bannière existante de l’onglet Amis). Vérifié dans Chromium avec SW réel : installation, redémarrage hors ligne (polices chargées, carte et heatmap prêtes), mise à jour 3.51.0 → 3.51.1 puis redémarrage hors ligne ; check statique et test jsdom ajoutés, 510/510, e2e 16/16. SDK Supabase laissé sur jsDelivr (partage = réseau de toute façon). Mode avion réel à vérifier sur téléphone. |
| 3.52.1 | Cahier des charges v4, lot 1 : moteur d’alcoolémie unique (aussi : Découper `stats.jsx`, deuxième extraction) | `proto/bac-engine.jsx` (chargé avant `stats.js`) : constantes du modèle, marche exacte `walkBac`, `computeBACSessions` / `computeBacOverTime` / `computeBacForecast` devenus des adaptateurs. Comportement identique : 300 journaux aléatoires comparés à l’ancien moteur, écart max 1,5·10⁻¹¹ mg/L ; valeurs en or inchangées ; tests `walkBac` ajoutés. Gel textuel pointé sur le nouveau fichier. |
| 3.53.0 | Cahier des charges v4, lots 2 à 4 : profil Watson, β prudent, Michaelis-Menten ; durée de consommation ; repas et vomis | Moteur réécrit (`simulateBac`, pas de 1 min) : Watson si date de naissance + taille (sinon Widmark), estomac du 1er ordre ralenti par un repas, β₀ = 100 mg/L/h avec traîne MM (Km = 100, plafonnée à β), sobre sous 50 mg/L, enveloppe max(bolus, uniforme) des boissons en cours. Dexie v6 (`events`, snapshot `pre-v6`), `drinks.endedAt`. UI : menu du FAB (Boisson · Repas · Vomi), « Je commence » / « Déjà finie ? », bandeau « En cours » (Fini, relance 1 h 30, clôture auto 4 h annulable), `EventSheet` + consignes 15 / 112, événements dans l’Historique et sur la courbe de session, stats vomis et durée de consommation, profil taille / date de naissance, message d’anniversaire. Les deux verrous de formules regelés sur les nouvelles valeurs. Corrige au passage `BackStack` : une couche qui se ferme pendant qu’une autre s’ouvre (menu → feuille) passe son entrée d’historique au lieu d’un `back()` en retard qui faisait quitter l’app. Non fait : réglage de publication des repas / vomis (D6 ; rien n’est publié), carte Wrapped « Vomis ». |
| 3.54.0 | Cahier des charges v4, lots 5 et 6 : calibration de β par éthylotest ; sauvegarde en ligne différentielle | Événement `breath` (valeur + unité de l’appareil, 2ᵉ souffle moyenné), saisie depuis le FAB, le bandeau « En cours » et la page de session ; tri des mesures exploitables (`breathSeries`, motifs affichés dans l’Historique), ANCOVA à pente commune, β retenu = β̂ − t₀,₉₅·SE borné à [80, 250] (`calibrateBeta`), branché sur le moteur via `CalibrationProvider`, points sur la courbe, carte « Éthylotest ». Constantes `CALIB_*`, `BETA_CALIB_*`, `BREATH_UNITS` ajoutées aux deux verrous. Sauvegarde : table Supabase `personal_backup_records` (+ RPC `backup_summary`), Dexie v7 additive (`backupOutbox`, `backupSent`), outbox remplie par différence avec l’empreinte de ce que le serveur a reçu, lots de 500 acquittés atomiquement, reprise hors ligne, contrôle de cohérence, confirmation si plus de la moitié des enregistrements distants serait effacée. La ligne `personal_backups` est conservée en repli (non purgée). Migration Supabase appliquée en prod (delta du lot 6 seul). Revue : repli sur l’ancienne ligne limité aux erreurs « table / fonction introuvable », « Garder en ligne » retenu pour la session. |
| 3.54.1 | Retours du propriétaire : bouton « Fini » introuvable, raccourcis de temps, champs écrasés | L’ajout rapide (« + », favori, « Ajouter » de la fiche) crée la boisson **en cours** : le bandeau « En cours » et son « Fini » apparaissent enfin pour le geste le plus courant (avant : seul « Je commence » du formulaire). `EventSheet` : raccourcis « Maintenant / Il y a 15 min… » retirés, date + heure seulement. Sélecteurs natifs date / heure : hauteur minimale (`PICKER_MIN_H` 40 / `PICKER_MIN_H_COMPACT` 30), un champ vide ne s’écrase plus sous iOS. |
| 3.55.0 | Cahier des charges v4, lot 7 : compagnons de soirée (V1, § 8.2 points 1 à 4) | Dexie v8 additive (`people`, `drinks.with` = uid), `proto/companions.jsx` (chargé avant `stats`). Champ « Avec… » (personnes, amis du groupe, « + Nouveau ») repris tant que la session est ouverte ; ligne « Avec : … · modifier » sur la page de session (toutes ses boissons) ; suggestion « Tu étais avec Paul ? » quand une session d’un ami qui partage son historique recouvre la mienne (Oui / Non retenu) ; section Stats « Compagnons » (sessions, alcool moyen, dépenses, ville ; moyenne sans compagnon ; rappel de corrélation), masquée chez un ami ; bandeau Souvenir désactivable ; carte Wrapped « Ton binôme », hors export par défaut. Export, import et sauvegarde en ligne (kind `person`) suivent ; rien n’est publié au partage. Testé : helpers purs, migration et nettoyage à la suppression, parcours jsdom. Non fait : confirmation côté ami de la suggestion (demanderait de publier). |
| 3.56.0 | Cahier des charges v4, lot 8 : version anglaise (§ 7) | `proto/i18n.jsx` chargé avant `shared` : `STRINGS.fr`/`STRINGS.en` (~1 150 clés, mêmes clés et paramètres), `t`/`tn` (pluriels `Intl.PluralRules`), `useLang` (obligatoire dans les `React.memo` qui affichent du texte), `langList` (jours, mois), `fmtDecimal`, `fmtOrdinal`. Réglage Paramètres › Apparence : Automatique · Français · English (`settings.lang`, suit l'export/import), bascule à chaud, `<html lang>` suivi. Constantes de chargement en getters ; alias anglais des catégories (icônes, teintes) et de la recherche ; `lc` OpenFoodFacts ; SW et manifeste bilingues. Messages anglais de la jauge rédigés (D7, **à valider par le propriétaire**) et gelés. Vérifications : aucune prose française hors dictionnaire (AST), parité fr/en, app jsdom en anglais, parcours e2e anglais à 320 px dans les deux thèmes. Limites : raccourcis du manifeste en français ; nombres affichés avec `toFixed` restent au point. |
| 3.56.1 | Revue du lot 8 : pluriels et langue des utilisateurs existants | Tous les comptes affichés passent par `tn` (clés `nBoissons`, `nConsos`, `nEntrees`… ; « 0 drinks », « 1 drink ») ; le suffixe `n > 1 ? 's' : ''` est interdit (static-checks) ; « N gratuite(s) » n'était pas traduit. `initLangSetting` : au premier lancement, un journal existant sans réglage `lang` reste en français, un nouvel utilisateur passe en « Automatique ». Test : les noms saisis (catégories, boissons) ne sont jamais traduits. Test anglais corrigé : « Mon » (lundi) n'est pas le « mon » français. |
| 3.56.2 | Partage : un lot refusé par la RLS ne bloque plus la file d'envoi | `flushOutbox` s'arrêtait au premier lot en échec : un lot enfilé sous une ancienne identité (session iOS perdue, liaison de compte) ou contenant un uid déjà publié par un autre auteur était refusé en boucle (« Droits manquants ») et plus rien ne partait. `_pushUpsertsResilient` publie sous l'auteur courant, puis, si la RLS refuse encore, ligne à ligne en abandonnant seulement les lignes refusées. Le message RLS est désormais affiché (il était masqué par la règle `42501`). Test : `app-friends-sync`. |
| 3.56.3 | Partage : plus aucune boisson abandonnée, auto-vérification | La ligne refusée parce que son uid est pris par un autre auteur n'est plus abandonnée : elle est partagée sous un uid de remplacement (`share.uidmap`, le journal n'est jamais modifié). Collision visible dans le pool remappée avant envoi. Un vrai refus de droits garde le lot en file. Auto-vérification une fois par (groupe, identité) : ce que le pubindex croit publié et que le serveur n'a pas est republié (répare les boissons abandonnées en 3.56.2). Tests : `app-friends-sync`. |
| 3.56.4 | Revue des PR 101 à 120 : compagnon saisi à la main perdu, doublons de partage | Un nom tapé dans « Avec… » sans toucher « Ajouter » était perdu à l'enregistrement (page de session et formulaire d'ajout), malgré le toast « Compagnons enregistrés » : `CompanionsField` expose `commitRef`, attendu par les deux parents. Bouton « + Nouveau » → « + Nouveau compagnon ». Partage : un uid en collision présent dans plusieurs lots créait un doublon par lot, et son retrait visait l'ancien uid ; `share.uidmap` est appliqué à l'envoi. `npm run test:app` pointait un test supprimé en 3.49 et `test:unit` / `test:app` oubliaient des fichiers : motifs génériques. |
| 3.57.0 | Stats en quatre vues, prévision et calculs corrigés | Onglet Stats refait : Général, Alcoolémie, Boissons, Tendances ; barres par catégorie, prévision posée sur la courbe d'alcoolémie, réorganisation par vue. Corrigés : rythme et durée de la prévision, temps bourré et cumul dans le futur, vomis du dernier jour, mois en cours, verre bu avant 6 h compté la veille. Détail : `docs/stats-quatre-vues.md`. |
| 3.57.1 | Revue des quatre vues : minuit, prévision, courbes exactes | Un nouveau jour recommence à **minuit** (la coupure à 6 h introduite en 3.57.0 est retirée : `drinkDay`/`currentDrinkDay` supprimés). Temps bourré figé sur sa valeur du montage → suit l'horloge ; une tournée notée à la même minute donnait 59 g/h et un pic prévu de 3 700 mg/L (plancher d'une heure) ; la courbe en direct perdait la montée d'une session de plus de 48 h (simulation sur 7 jours) ; la courbe d'une session passée s'écartait jusqu'à 66 mg/L de la vraie (points gardés dans les pliures : 1,3 mg/L). Prévision et courbe en direct sortent de la même simulation (`futurePoints` et `truncated` supprimés), toutes les heures d'une carte partent de `bacInfo.nowMs`, axe lisible sous 0,1. Vérifié contre une intégration RK4 indépendante (écart ≤ 0,34 mg/L) et 50 soirées simulées par profil de rythme. |
| 3.57.2 | Alcoolémie en direct : taux à la réouverture, couleurs et prévision justes | Le taux et les délais sont recalculés au retour au premier plan (890 mg/L affichés au lieu de 715 après 2 h de veille) ; les couleurs de la courbe changent sur les lignes de seuil (le rouge commençait vers 225 mg/L) ; après la fin de la courbe, l'infobulle ne lit que la prévision au lieu de répéter le dernier taux ; note propre à la première session ; à minuit, les deux périodes comparées gagnent un jour ensemble (`useToday` supprimé, une seule horloge `useMinuteTick`). Code mort retiré (`bacSessionsOnly`, replis de la jauge). Tests : `app-stats-live.test.js` avec horloge réglable (`bootApp({ now })`, `ctx.setClock`). |
| 3.58.0 | Catégories refaites, « + » dans la barre, nouvelle feuille de catégorie | Onglet Catégories : la grille et sa page de détail deviennent un rail de filtres et une liste, une ligne par boisson avec une pastille d'ajout par contenance (`groupFamilies`) ; la fiche passe d'une contenance à l'autre. Le « + » flottant (`Fab`, `FabMenu`, token `accentRing`) est supprimé : il est au milieu de la barre d'onglets et ouvre un panneau (`AddMenu`). Feuille de catégorie : aperçu en direct, 12 pastilles à la place du curseur de teinte, icônes dans la couleur choisie, « Remettre par défaut ». Bandeau « En cours » : raccourcis repas, vomi et éthylotest retirés (doublons du « + »). Après revue : la catégorie change pour toutes les contenances, le nom pour celles de même degré (`siblingFamilies`, `moveFamilyKeys`), renommer vers une boisson existante garde son prix et sa note (`saveEditedRating`), modifier l'heure d'un verre ne rend plus son prix « perso », la fiche d'un favori s'ouvre sur la contenance épinglée, elle suit quand une contenance n'a plus d'entrée, le panneau du « + » prend le focus et laisse « Annuler » accessible. `CLAUDE.md` rend la mise à jour de la documentation obligatoire. Tests : `app-drink-variants`, `unit-data`, `app-categories`, `app-ux-flows`, `app-boot`, parcours navigateur. |
| 3.59.0 | Historique refait : Sessions et Journal, page d'une session, « Modifier la session » | Deux vues (`Segmented`), recherche prête à écrire (boisson, lieu, session, ami), calendrier qui amène la session en haut, cernée. Carte `SessionCard` avec courbe à l'encre ; un tap ouvre la page de la session, en trois vues (tuiles qui commandent la figure, comparaison à la session moyenne, pics). `EditSessionSheet` : nom et `CompanionPicker` (4 personnes les plus fréquentes, « Autre » pour le reste), aussi au formulaire d'ajout. « + » sur chaque boisson du Journal et de la page. Retirés : pastilles de catégories (la recherche les couvre), jours repliables, `SessionGroup`, `RenameSessionSheet`, `CompanionsField`, `CompanionsSheet`, mode rejeu de `SvgBACProjection`, analyse temporelle sur la page de session, `SheetOverlay side="top"`. Corrigé au passage : un repas ou un vomi noté un jour sans boisson n'avait pas de ligne dans la vue par jour ; les sections repliées de la page de session étaient mémorisées sous un nom traduit. Détail : `docs/historique-refonte.md`. |
