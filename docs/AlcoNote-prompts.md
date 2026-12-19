# AlcoNote · Guide de reprise et prompts

**Version de référence 3.45.2** · Les six volets de l’audit d’origine, triés par le propriétaire (revue de décembre 2026)

## Reprendre dans un autre chat

Ouvre le dépôt AlcoNote sur la branche qui contient tes derniers changements. Si ce guide n’est pas encore dans la branche, joins le fichier au chat. Codex aura aussi besoin du code de l’application.

**Pour commencer**, copie ce message et remplace le numéro par celui de l’idée choisie.

> Dans le dépôt AlcoNote, lis `docs/AlcoNote-prompts.md` ou le fichier joint. Réalise uniquement la fiche 6.2 en appliquant les consignes communes. Vérifie d’abord ce qui existe sur ma branche. Implémente ce qui manque, exécute les tests, actualise la fiche et fais un commit local. Résume en français ce que tu as vérifié et ce qui reste à tester. Ne publie rien.

**Si la session s’interrompt**, utilise ce message en précisant la fiche.

> Reprends la fiche 6.2 du guide AlcoNote. Inspecte le statut Git, les derniers commits, les changements non enregistrés et les tests avant de modifier le code. Préserve mon travail, termine les étapes restantes et vérifie le résultat avant de faire le commit local. Si un changement est absent de cette branche, indique-le sans supposer qu’il est déjà livré.

**Pour traiter un volet entier**, par exemple les fondations techniques, utilise ce message.

> Lis le guide AlcoNote et réalise les fiches du volet 6, une par une. Commence par la restauration des sauvegardes (6.2), puis les tests navigateur (6.5). Pour chaque fiche, vérifie les besoins, implémente, teste, note l’état dans ce guide et fais un commit local distinct. Si une dépendance manque, documente précisément le blocage et continue les fiches indépendantes. Ne pousse rien et ne déploie rien.

Une nouvelle conversation ne récupère pas automatiquement les fichiers d’une autre machine. Vérifie que le commit est accessible dans le dépôt sélectionné. Les numéros ci-dessous suivent l’audit initial, même si tu changes l’ordre de réalisation. Les fiches retirées gardent leur numéro libre : voir [Fiches abandonnées](#fiches-abandonnées).

## Sommaire

| Volet | Contenu | État au départ |
| --- | --- | --- |
| 1 | [Fiabilité et confidentialité](#1-fiabilité-et-confidentialité) | Intégré, avec deux décisions du propriétaire (1.6, 1.7) |
| 2 | [Statistiques personnalisées](#2-statistiques-personnalisées) | 2.1 et 2.5 à développer |
| 3 | [Soirée dans la page de session](#3-soirée-dans-la-page-de-session) | 3.2, 3.3, 3.4 et 3.7 à développer |
| 4 | [Amis et groupes](#4-amis-et-groupes) | 4.5 à développer |
| 5 | [AlcoNote Wrapped](#5-alconote-wrapped) | Volet complet à développer |
| 6 | [Fondations techniques](#6-fondations-techniques) | 6.2 et 6.5 à développer, le reste selon besoin |
| — | [Fiches abandonnées](#fiches-abandonnées) | Ne pas réintroduire |

**Ordre conseillé** — 6.2 (priorité n° 1 : les sauvegardes automatiques existent mais ne sont restaurables nulle part), puis 2.5 et le volet 3, 2.1, 4.5, le volet 5, et 6.5. Les fiches 6.1, 6.4 et 6.6 ne se font que si le besoin apparaît.

## Consignes communes pour Codex

- Lis `CLAUDE.md`, `DESIGN.md` et les documents du domaine dans `docs/`. Vérifie les fichiers réels et l’état Git. Les fiches décrivent une intention et des critères de vérification. Adapte les détails au code présent.
- AlcoNote est une PWA mobile en français. Préserve les thèmes clair et sombre, Geist et Instrument Serif, les couleurs du thème, les gestes, le bouton Retour et le zoom. Réutilise les composants existants.
- Modifie les sources React dans `proto/*.jsx`. Génère `proto/dist/*.js` avec `npm run build`. En cas de changement du contenu servi, actualise les trois versions de cache dans `sw.js` et la liste des ressources si nécessaire.
- Les données personnelles résident dans IndexedDB via Dexie, dans `js/database.js`. Préserve les anciennes sauvegardes, les identifiants, les données existantes et le fonctionnement hors ligne. Utilise des données fictives pour les essais.
- Réutilise les fonctions de calcul, les unités et les dates locales existantes. Ne change pas silencieusement le modèle de Widmark ni les tests qui verrouillent les formules. Pour les groupes, commence avec le transport simulé et vérifie les droits de chacun. Ne contacte pas la production pour les tests.
- Préserve les décisions 1.6 et 1.7 sauf demande explicite. Aucun autre volet ne doit les modifier indirectement. Ne réintroduis aucune fiche abandonnée.
- Ajoute des tests ciblés, lance `npm test`, vérifie `git diff --check` et contrôle les écrans modifiés sur petit écran. Distingue clairement navigateur simulé et appareil réel. Actualise les documents concernés et indique dans la fiche le travail vérifié et les limites. Fais un commit local sans inclure les modifications étrangères à la tâche. Aucun envoi ni déploiement sans demande.

## 1. Fiabilité et confidentialité

Les correctifs du commit `5c9b442` sont intégrés dans la version de référence. Les fiches de ce volet servent à vérifier ou rétablir les comportements sur une autre branche. Les décisions 1.6 et 1.7 remplacent les recommandations initiales sur le zoom et la conduite.

### 1.1 · Jours sobres et boissons à 0 % — intégré

> Dans AlcoNote, vérifie les jours sobres, les séries, Comparer et le classement. Centralise la sélection des dates avec alcool dans `alcoholDates`. Seul un degré positif rend une journée alcoolisée. Conserve les boissons à 0 % dans le journal, les volumes et les dépenses. Teste une semaine complète avec une seule bière à 0 % (7 jours sobres), puis ajoute une bière alcoolisée le même jour (6 jours sobres). Exclus les jours futurs.

### 1.2 · Degré inconnu et zéro explicite — intégré

> Dans AlcoNote, contrôle l’ajout manuel, le scan et l’édition d’une entrée ou d’une famille. Un degré inconnu doit rester vide jusqu’à la saisie. Accepte un zéro explicite et les décimales françaises entre 0 et 100. Vérifie que le scanner ne déduit rien de la catégorie et que le formulaire n’affiche pas 0 g quand le degré manque. Préserve les anciens zéros, dont l’origine est indéterminable.

### 1.3 · Profil incomplet — intégré

> Dans Paramètres › Profil d’AlcoNote, affiche uniquement les hypothèses nécessaires au calcul quand des champs manquent. Réutilise le poids par défaut du moteur et le coefficient masculin. Vérifie le poids seul, le sexe seul, les deux manquants puis les deux renseignés. Actualise l’affichage après chaque enregistrement et conserve la vue Alcoolémie prévue en 1.7.

### 1.4 · Suppression définitive sur l’appareil — intégré

> Dans AlcoNote, distingue la réinitialisation avec conservation des sauvegardes et l’effacement local définitif. Demande une confirmation claire avec annulation par défaut. Vérifie sur une base fictive la suppression du journal, des sauvegardes, des données de groupe locales, de la session et des caches personnels. Préserve les autres applications, les fichiers téléchargés et les données distantes. Vérifie aussi l’annulation et le redémarrage hors ligne.

### 1.5 · Sauvegarde chiffrée et export lisible — intégré

> Dans AlcoNote, vérifie la sauvegarde complète chiffrée par mot de passe avec Web Crypto et l’export JSON lisible sans les réglages `share.*`. Préviens que le JSON contient les lieux et le profil. Teste la restauration de l’identité depuis la sauvegarde chiffrée, les anciens fichiers, un mot de passe erroné et un fichier altéré. Une erreur doit laisser le journal intact. Conserve le format actuel et documente les limites de récupération.

### 1.6 · Zoom interdit — décision du propriétaire

L’audit proposait d’autoriser le zoom natif à deux doigts. Le propriétaire l’a refusé : le zoom de page est interdit (commit `b6c96a4`, détail dans `docs/plateforme.md`). Le prompt conserve cette décision.

> Dans AlcoNote, vérifie que le zoom de page reste verrouillé : pincement, double toucher et raccourcis clavier ne doivent pas agrandir la page, et l’ouverture du clavier ne doit pas zoomer sur un champ. Préserve le défilement dans les feuilles, les graphiques et les gestes de la carte Leaflet. Ne réactive jamais le zoom de page et n’ajoute pas de mécanisme qui en dépend.

### 1.7 · Heure de conduite et messages — décision du propriétaire

L’audit proposait de supprimer l’heure de conduite. Le propriétaire a ensuite demandé de la remettre avec les messages historiques et sans avertissement ajouté. La version 3.44.1 applique ce choix. Le prompt conserve cette décision.

> Dans AlcoNote, vérifie que la jauge reprend mot pour mot les cinq messages de `BAC_LEVELS` du commit `d9d9faa` ou, à défaut, du test de référence de la version 3.44.1. Conserve les deux cases « Sobriété » et « Conduite (<500) », le délai et l’heure locale estimée sous chacune, avec un tiret si le délai est nul. Utilise les résultats de la courbe existante, y compris pendant l’absorption. Vérifie aussi la ligne « Sous 0,5 g/L » dans une session. Garde les valeurs de profil par défaut dans les paramètres et n’ajoute pas de texte d’avertissement sous la jauge.

## 2. Statistiques personnalisées

### 2.1 · Bilan automatique de la période

Fusionne l’ancienne fiche 2.8 (changements d’habitudes), sans détection de « changement durable ».

> Ajoute dans Statistiques un bilan rédigé en français, calculé localement à partir des agrégats d’AlcoNote, sans IA distante. Limite-le à trois règles simples et documentées : évolution de l’alcool pur, des dépenses et des jours sobres par rapport à la période précédente de même durée. Chaque phrase doit être vérifiable à partir des chiffres affichés. Évite les diagnostics et les conclusions causales. Teste les périodes partielles, les prix manquants et une période précédente à zéro.

### 2.5 · Calories issues de l’alcool

> Dans AlcoNote, propose une estimation des calories de l’éthanol à partir des grammes d’alcool pur, avec le facteur approximatif de 7 kcal/g. Précise que sucres et autres ingrédients sont exclus. Affiche le détail par boisson et la somme par période. Teste une boisson à 0 %, 10 g d’éthanol et une somme sans arrondi intermédiaire.

## 3. Soirée dans la page de session

Pas d’écran « Mode Soirée » séparé : chaque fiche enrichit la page de session existante (`proto/sessions.jsx`) et la session en cours.

### 3.2 · Chronologie interactive

> Dans la soirée en cours, affiche les entrées par heure avec nom, quantité et degré. Un toucher ouvre la fiche existante pour corriger l’entrée. Réutilise les identifiants stables et les règles de session d’AlcoNote. Vérifie le passage à minuit, deux boissons à la même minute, une correction rétroactive et une suppression annulée.

### 3.3 · Temps écoulé depuis la dernière consommation

> Affiche dans la soirée le temps depuis la dernière consommation alcoolisée, avec une date de référence explicite. Recalcule depuis l’horodatage réel au retour de veille. Gère l’absence de consommation, les boissons à 0 %, les modifications et les saisies futures. Ne transforme pas le compteur en incitation à consommer.

### 3.4 · Dépenses en direct

> Dans la page de session d’AlcoNote, affiche le montant cumulé des boissons de la session et le nombre de prix manquants. Réutilise les règles de prix personnalisés et de référence. Actualise le total après ajout, édition, changement de famille ou annulation. Vérifie la cohérence avec la section Dépenses de cette session.

### 3.7 · Résumé du lendemain

> Affiche à la prochaine ouverture après une soirée terminée un résumé discret de la session, avec horaires, boissons, alcool pur et dépenses. Réutilise la page de session pour le détail. Permets de fermer le résumé et de le retrouver dans l’historique. Teste la fin après minuit, une session encore ouverte et les corrections tardives.

## 4. Amis et groupes

### 4.5 · Permissions de partage par donnée

État vérifié en 3.45.2 : un seul réglage existe, « partager l’alcoolémie » (`shareBac`). Les prix et la position ne sont jamais envoyés (`localDrinkToShared` dans `proto/share.jsx`) et doivent le rester. Les notes et le détail de chaque boisson sont toujours envoyés.

> Dans Paramètres › Partage, ajoute deux choix séparés : « Notes » et « Historique détaillé ». Ne rends pas les prix ni la position partageables. Documente les dépendances : sans historique détaillé, Comparer et le classement n’ont plus de données pour ce membre, il faut donc l’indiquer chez les autres ou envoyer des agrégats à la place. Vérifie ce qui est réellement envoyé, conservé côté serveur et mis en cache chez les autres membres. Un retrait doit être appliqué à la synchronisation, y compris après une période hors ligne. Commence avec le transport simulé.

## 5. AlcoNote Wrapped

### 5.1 · Récapitulatif mensuel ou annuel

> Crée un bilan AlcoNote Wrapped accessible depuis Statistiques pour un mois ou une année. Utilise des cartes plein écran et une navigation de type stories, avec progression, précédent, suivant, pause et fermeture. Réutilise les données calculées sur la période choisie, les thèmes et les animations existantes. Respecte la réduction des animations, le clavier et le bouton Retour. Teste les périodes vides et incomplètes.

### 5.2 · Boisson favorite

> Dans Wrapped, crée une carte présentant la boisson la plus souvent enregistrée sur la période. Distingue ce résultat des favoris épinglés manuellement. Réutilise les règles de regroupement d’AlcoNote, explique le critère choisi et gère les ex æquo, les variantes et les noms longs. Vérifie le résultat avec la section Top.

### 5.3 · Découvertes

> Crée une carte Wrapped des boissons découvertes pendant la période. Une découverte doit correspondre à la première apparition connue dans tout le journal. Gère les variantes de casse, les accents et les historiques importés. Présente le résultat comme une première saisie connue et évite les doublons. Masque la carte si la période ne contient aucune découverte.

### 5.4 · Budget total

> Dans Wrapped, présente le total des dépenses de la période et le nombre d’entrées sans prix. Réutilise le calcul officiel de Dépenses et le format monétaire de l’app. Teste les prix de référence, les tarifs personnels, les consommations gratuites et un historique sans prix. Permets de masquer ce montant avant l’export en image.

### 5.5 · Lieux préférés

> Dans Wrapped, ajoute une carte locale et facultative des lieux les plus fréquents, à partir des entrées déjà géolocalisées. Utilise des libellés de zone suffisamment larges. Ne demande aucune nouvelle position. Masque les lieux et coordonnées dans l’export par défaut. Teste des positions proches, un refus de permission et un journal sans localisation.

### 5.6 · Évolution des habitudes

> Dans Wrapped, compare la répartition des consommations par mois, par jour de semaine ou par horaire. Choisis une seule évolution lisible par carte. Réutilise les graphiques et la logique des périodes complètes. Affiche les unités et les valeurs de départ et d’arrivée. Teste un historique court et une période de référence à zéro.

### 5.7 · Périodes sans alcool

> Dans Wrapped, présente les jours sans alcool enregistré et les périodes consécutives correspondantes. Réutilise les règles de la fiche 1.1 en distinguant jours sans saisie et jours confirmés. Limite le calcul à la période observée. Teste une boisson à 0 %, une journée mixte, une série qui traverse le 31 décembre et une période en cours.

### 5.8 · Cartes exportables et partage facultatif

> Dans Wrapped, crée un export local en image verticale avec aperçu. Permets de choisir les cartes et de masquer les éléments sensibles avant génération. Vérifie que le rendu ne contient ni clé, ni identifiant technique, ni coordonnées précises. Offre le téléchargement et le partage système si disponible, uniquement sur action explicite. Teste les deux thèmes, les accents, les noms longs et le mode hors ligne.

## 6. Fondations techniques

### 6.1 · Performances sur plusieurs années

Seulement en cas de lenteur ressentie.

> Mesure les performances d’AlcoNote sur des journaux synthétiques de 1 000, 10 000 et 50 000 entrées. Chronomètre le démarrage, l’historique, la recherche, les sessions et les changements de période sur plusieurs exécutions. Identifie les opérations coûteuses avant d’optimiser. Compare avant et après sur les mêmes données et vérifie l’égalité des chiffres. Documente les mesures, le matériel et les limites sans inclure les données de test dans la PWA.

### 6.2 · Restaurer les sauvegardes automatiques

Priorité n° 1 : `maybeAutoBackup` écrit déjà cinq sauvegardes quotidiennes, mais aucun écran ne permet de les lister ni de les restaurer.

> Dans Paramètres › Données, ajoute une liste des sauvegardes locales déjà présentes dans la table Dexie `backups`. Indique date, type et nombre d’entrées, puis propose un aperçu et une restauration confirmée. Valide la sauvegarde, crée une copie de sécurité de l’état courant avant remplacement et abandonne si cette copie échoue. Réutilise les transactions d’import. Teste une sauvegarde ancienne, corrompue, annulée et restaurée. Préserve l’effacement définitif de la fiche 1.4.

### 6.4 · Découper le module Statistiques

Seulement au fil des modifications : une extraction à la fois, quand une zone de `stats.jsx` est touchée pour une autre raison.

> Réorganise progressivement `proto/stats.jsx` en modules cohérents pour les périodes, agrégats, calculs d’alcoolémie, sections et carte. Commence par inventorier les dépendances globales et les tests. Préserve les interfaces existantes, les valeurs de référence, les messages de 1.7 et le rendu. Mets à jour l’ordre des scripts dans `index.html`, les outils de test et `sw.js`. Vérifie chaque extraction avec les tests concernés et fais des commits intermédiaires indépendants.

### 6.5 · Tests dans un vrai navigateur

> Ajoute à AlcoNote une petite suite Playwright reproductible avec une commande documentée. Limite-la à trois ou quatre parcours (premier lancement, ajout et édition, statistiques, export chiffré puis import) sur deux largeurs, 320 et 430 px, dans les deux thèmes et en contextes isolés. Vérifie aussi que le zoom reste verrouillé (décision 1.6). Utilise un faux groupe et des données fictives. Conserve les tests Node et distingue émulation mobile et téléphone réel dans le compte rendu.

### 6.6 · Dépendances locales et fonctionnement hors ligne

Seulement si le besoin apparaît : React, ReactDOM et Dexie sont déjà hébergés dans `assets/vendor/`. Restent les polices Google, Leaflet et le SDK Supabase.

> Inventorie les scripts, polices, styles et bibliothèques chargés à distance par AlcoNote. Donne la priorité aux dépendances de démarrage. Héberge localement les versions compatibles après vérification des licences et conserve leurs avis de licence. Ajuste le cache, la politique de sécurité du contenu et les versions dans `sw.js`. Vérifie installation, mise à jour et redémarrage sans réseau. Prévois un état explicite pour les services nécessitant Internet, dont le catalogue de produits, la carte et la synchronisation.

## Fiches abandonnées

Retirées par le propriétaire lors de la revue de décembre 2026. Ne pas les réintroduire sans demande explicite.

| Fiche | Raison |
| --- | --- |
| 2.2 Verres standards | Non souhaité ; seules les calories (2.5) sont gardées. |
| 2.3 Calendrier annuel jour par jour | Le calendrier existant suffit. |
| 2.4 Projection du budget annuel | Extrapolation peu fiable (saisonnalité). |
| 2.6 Tendances sur 7, 30, 90 et 365 jours | Non souhaité. |
| 2.7 Deux périodes au choix | Non souhaité. |
| 2.8 Changements d’habitudes | Fusionnée dans 2.1, sans détection de changement durable. |
| 3.1 Écran Mode Soirée | Doublon de l’accueil et de la page de session : le volet 3 va dans la page de session. |
| 3.5 Suivi de l’eau | Nouvelle table Dexie et nouvelle version de schéma pour une fonction secondaire. |
| 3.6 Rappels de pause et d’hydratation | Une PWA ne peut pas planifier de rappel fiable sur iOS app fermée. |
| 4.1 Soirée de groupe | Nouvelles tables, RLS et RPC Supabase pour un usage incertain. |
| 4.2 Dépenses collectives | Dépend de 4.1. |
| 4.3 Période commune | Déjà en place : `compareRangeFor` donne les mêmes bornes à tous (sauf « Tout », voulu). |
| 4.4 Objectifs collectifs | Même coût serveur que 4.1. |
| 4.6 Aperçu « Vu par un ami » | Non souhaité. |
| 4.7 Classements et modération | Décision du propriétaire : les podiums et médailles actuels restent tels quels. |
| 6.3 Verrouillage WebAuthn | Ne verrouille que l’interface (IndexedDB reste lisible) ; support PWA iOS capricieux. |

## Journal de reprise

Après chaque intervention, renseigne une ligne. Note un résultat vérifié, les éventuelles limites et le prochain travail utile. Le numéro de version affiché provient de `sw.js`.

| Version ou commit | Fiches | Résultat et suite |
| --- | --- | --- |
| `5c9b442` · 3.44.0 | 1.1 à 1.6 | Correctifs intégrés et tests ajoutés. |
| 3.44.1 | 1.3 et 1.7 | Heure et messages rétablis. Valeurs par défaut dans Paramètres › Profil. |
| 3.45.2 | Guide | Revue du propriétaire : 1.6 devient une décision (zoom interdit), 2.1 et 2.8 fusionnées, 4.5 réduite, 16 fiches abandonnées. |
| Prochaine intervention | À compléter | Indiquer la fiche, le résultat, les tests et les limites. |
