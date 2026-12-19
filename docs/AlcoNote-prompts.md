# AlcoNote · Guide de reprise et prompts

**Version de référence 3.44.1** · Les six volets de l’audit d’origine

## Reprendre dans un autre chat

Ouvre le dépôt AlcoNote sur la branche qui contient tes derniers changements. Si ce guide n’est pas encore dans la branche, joins le fichier au chat. Codex aura aussi besoin du code de l’application.

**Pour commencer**, copie ce message et remplace le numéro par celui de l’idée choisie.

> Dans le dépôt AlcoNote, lis `docs/AlcoNote-prompts.md` ou le fichier joint. Réalise uniquement la fiche 6.2 en appliquant les consignes communes. Vérifie d’abord ce qui existe sur ma branche. Implémente ce qui manque, exécute les tests, actualise la fiche et fais un commit local. Résume en français ce que tu as vérifié et ce qui reste à tester. Ne publie rien.

**Si la session s’interrompt**, utilise ce message en précisant la fiche.

> Reprends la fiche 6.2 du guide AlcoNote. Inspecte le statut Git, les derniers commits, les changements non enregistrés et les tests avant de modifier le code. Préserve mon travail, termine les étapes restantes et vérifie le résultat avant de faire le commit local. Si un changement est absent de cette branche, indique-le sans supposer qu’il est déjà livré.

**Pour traiter un volet entier**, par exemple les fondations techniques, utilise ce message.

> Lis le guide AlcoNote et réalise les fiches du volet 6, une par une. Commence par les tests navigateur et la mesure des performances. Pour chaque fiche, vérifie les besoins, implémente, teste, note l’état dans ce guide et fais un commit local distinct. Si une dépendance manque, documente précisément le blocage et continue les fiches indépendantes. Ne pousse rien et ne déploie rien.

Une nouvelle conversation ne récupère pas automatiquement les fichiers d’une autre machine. Vérifie que le commit est accessible dans le dépôt sélectionné. Les numéros ci-dessous suivent l’audit initial, même si tu changes l’ordre de réalisation.

## Sommaire

| Volet | Contenu | État au départ |
| --- | --- | --- |
| 1 | [Fiabilité et confidentialité](#1-fiabilité-et-confidentialité) | Intégré, avec une décision modifiée |
| 2 | [Statistiques personnalisées](#2-statistiques-personnalisées) | À développer |
| 3 | [Mode Soirée](#3-mode-soirée) | À développer |
| 4 | [Amis et groupes](#4-amis-et-groupes) | À développer |
| 5 | [AlcoNote Wrapped](#5-alconote-wrapped) | À développer |
| 6 | [Fondations techniques](#6-fondations-techniques) | À développer |

**Ordre conseillé au moment de l’audit** — fiabilité, bilans personnalisés, mode Soirée, Wrapped, soirées entre amis, fondations techniques. Tu peux aussi passer directement au volet 6. Les sauvegardes locales en 6.2 et les tests en 6.5 sont indépendants des nouvelles fonctionnalités.

## Consignes communes pour Codex

- Lis `CLAUDE.md`, `DESIGN.md` et les documents du domaine dans `docs/`. Vérifie les fichiers réels et l’état Git. Les fiches décrivent une intention et des critères de vérification. Adapte les détails au code présent.
- AlcoNote est une PWA mobile en français. Préserve les thèmes clair et sombre, Geist et Instrument Serif, les couleurs du thème, les gestes, le bouton Retour et le zoom. Réutilise les composants existants.
- Modifie les sources React dans `proto/*.jsx`. Génère `proto/dist/*.js` avec `npm run build`. En cas de changement du contenu servi, actualise les trois versions de cache dans `sw.js` et la liste des ressources si nécessaire.
- Les données personnelles résident dans IndexedDB via Dexie, dans `js/database.js`. Préserve les anciennes sauvegardes, les identifiants, les données existantes et le fonctionnement hors ligne. Utilise des données fictives pour les essais.
- Réutilise les fonctions de calcul, les unités et les dates locales existantes. Ne change pas silencieusement le modèle de Widmark ni les tests qui verrouillent les formules. Pour les groupes, commence avec le transport simulé et vérifie les droits de chacun. Ne contacte pas la production pour les tests.
- Préserve la décision 1.7 sauf demande explicite. Aucun autre volet ne doit la modifier indirectement.
- Ajoute des tests ciblés, lance `npm test`, vérifie `git diff --check` et contrôle les écrans modifiés sur petit écran. Distingue clairement navigateur simulé et appareil réel. Actualise les documents concernés et indique dans la fiche le travail vérifié et les limites. Fais un commit local sans inclure les modifications étrangères à la tâche. Aucun envoi ni déploiement sans demande.

## 1. Fiabilité et confidentialité

Les correctifs du commit `5c9b442` sont intégrés dans la version de référence. Les fiches de ce volet servent à vérifier ou rétablir les comportements sur une autre branche. La décision 1.7 remplace la recommandation initiale sur la conduite.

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

### 1.6 · Zoom mobile et accessibilité — intégré

> Dans AlcoNote, vérifie le zoom natif à deux doigts et au clavier, le défilement dans les feuilles et l’usage des graphiques. Distingue le zoom de l’ouverture du clavier via `visualViewport`. Préserve les gestes de la carte Leaflet. Teste à 200 % sur petit écran et contrôle que les boutons restent atteignables.

### 1.7 · Heure de conduite et messages — décision du propriétaire

L’audit proposait de supprimer l’heure de conduite. Le propriétaire a ensuite demandé de la remettre avec les messages historiques et sans avertissement ajouté. La version 3.44.1 applique ce choix. Le prompt conserve cette décision.

> Dans AlcoNote, vérifie que la jauge reprend mot pour mot les cinq messages de `BAC_LEVELS` du commit `d9d9faa` ou, à défaut, du test de référence de la version 3.44.1. Conserve les deux cases « Sobriété » et « Conduite (<500) », le délai et l’heure locale estimée sous chacune, avec un tiret si le délai est nul. Utilise les résultats de la courbe existante, y compris pendant l’absorption. Vérifie aussi la ligne « Sous 0,5 g/L » dans une session. Garde les valeurs de profil par défaut dans les paramètres et n’ajoute pas de texte d’avertissement sous la jauge.

## 2. Statistiques personnalisées

### 2.1 · Bilan automatique de la période

> Ajoute dans Statistiques un bilan rédigé en français, calculé localement à partir des agrégats d’AlcoNote, sans IA distante ni abonnement. Sélectionne trois à cinq observations utiles sur l’alcool pur, les dépenses, les jours sobres, la durée des sessions et la répartition par jour. Compare des durées équivalentes. Chaque phrase doit être vérifiable à partir des chiffres affichés. Teste les périodes partielles, les prix manquants et une période précédente à zéro.

### 2.2 · Verres standards

> Dans AlcoNote, ajoute l’équivalent en verres standards à côté des grammes d’alcool pur. Pour le repère français, utilise 10 g par verre et indique clairement cette convention. Réutilise les grammes existants sans arrondir les valeurs intermédiaires. Distingue le nombre de boissons du nombre de verres standards. Vérifie plusieurs degrés, les unités cL, L et EcoCup, et les boissons sans alcool.

### 2.3 · Calendrier annuel thermique

> Étends le calendrier existant d’AlcoNote avec une vue annuelle en grille de jours, façon calendrier de contributions. Utilise l’alcool pur journalier, une légende lisible dans les deux thèmes et une fiche au toucher ouvrant la journée. Distingue une journée sans saisie, une journée à 0 g et le futur. Vérifie les années bissextiles, les dates locales et la navigation au clavier.

### 2.4 · Projection du budget annuel

> Dans Dépenses, estime le budget annuel à partir des dépenses enregistrées sur une fenêtre de référence clairement indiquée. Affiche le montant déjà enregistré, la projection et la part de boissons tarifées. Distingue les prix manquants des boissons gratuites. Masque la projection quand les données sont insuffisantes et teste les débuts d’année, les journées sans dépense et les années bissextiles.

### 2.5 · Calories issues de l’alcool

> Dans AlcoNote, propose une estimation des calories de l’éthanol à partir des grammes d’alcool pur, avec le facteur approximatif de 7 kcal/g. Précise que sucres et autres ingrédients sont exclus. Affiche le détail par boisson et la somme par période. Teste une boisson à 0 %, 10 g d’éthanol et une somme sans arrondi intermédiaire.

### 2.6 · Tendances sur 7, 30, 90 et 365 jours

> Étends Tendances avec quatre fenêtres glissantes de 7, 30, 90 et 365 jours. Réutilise les graphiques et sélecteurs existants. Affiche les évolutions d’alcool pur, des dépenses et des jours sobres, avec une comparaison sur la fenêtre précédente. Teste les changements d’heure, un historique court et le passage au 1er janvier. Évite de reparcourir tout le journal pour chaque point.

### 2.7 · Deux périodes au choix

> Ajoute dans AlcoNote un comparateur personnel de deux plages de dates libres. Sépare-le du comparateur entre amis. Affiche les bornes, le nombre de jours, les totaux et les moyennes par jour lorsque les durées diffèrent. Signale les données incomplètes. Teste les plages identiques, chevauchantes, inversées, vides et à cheval sur deux années.

### 2.8 · Changements d’habitudes

> Dans le bilan d’AlcoNote, détecte les changements durables de fréquence, d’horaires, de dépenses et de quantité d’alcool pur. Utilise une règle locale transparente et documentée, une durée minimale d’observation et des périodes comparables. Évite les diagnostics et les conclusions causales. Fournis des scénarios stables, une variation ponctuelle et une évolution durable, avec les résultats attendus.

## 3. Mode Soirée

Pour un mode complet, commence par 3.1 et ajoute les autres fiches à cette vue. Chaque fiche peut aussi s’intégrer à la page d’une session existante.

### 3.1 · Accès en un geste et favoris

> Crée dans AlcoNote un mode Soirée accessible en un geste depuis l’accueil et la session en cours. Conçois une vue mobile utilisable d’une main, avec de grandes cibles, les favoris et le bouton d’ajout habituel. Réutilise les actions d’ajout rapide et d’annulation. Préserve l’accès au formulaire complet, empêche les doubles enregistrements et vérifie le retour à l’écran précédent.

### 3.2 · Chronologie interactive

> Dans la soirée en cours, affiche les entrées par heure avec nom, quantité et degré. Un toucher ouvre la fiche existante pour corriger l’entrée. Réutilise les identifiants stables et les règles de session d’AlcoNote. Vérifie le passage à minuit, deux boissons à la même minute, une correction rétroactive et une suppression annulée.

### 3.3 · Temps écoulé depuis la dernière consommation

> Affiche dans la soirée le temps depuis la dernière consommation alcoolisée, avec une date de référence explicite. Recalcule depuis l’horodatage réel au retour de veille. Gère l’absence de consommation, les boissons à 0 %, les modifications et les saisies futures. Ne transforme pas le compteur en incitation à consommer.

### 3.4 · Dépenses en direct

> Dans la vue Soirée d’AlcoNote, affiche le montant cumulé des boissons de la session et le nombre de prix manquants. Réutilise les règles de prix personnalisés et de référence. Actualise le total après ajout, édition, changement de famille ou annulation. Vérifie la cohérence avec la section Dépenses de cette session.

### 3.5 · Suivi de l’eau

> Ajoute un bouton « Eau » dans la soirée, avec quantité configurable, cumul et annulation. Garde ce suivi distinct des statistiques d’alcool, des séries et du classement. Préserve les données à travers l’export et l’import. Vérifie qu’une prise d’eau seule ne crée ni ne prolonge une session alcoolisée et que le suivi reste local par défaut.

### 3.6 · Rappels de pause et d’hydratation

> Dans AlcoNote, ajoute deux rappels facultatifs et réglables pour l’eau et les pauses. Permets de les reporter, de les suspendre et de les arrêter à la fin de la soirée. Commence par des rappels dans l’app. Demande une permission système uniquement après une action explicite et explique les limites de l’arrière-plan sur iOS et Android. Teste le refus, la mise en veille et la reprise sans doublon.

### 3.7 · Résumé du lendemain

> Affiche à la prochaine ouverture après une soirée terminée un résumé discret de la session, avec horaires, boissons, alcool pur, dépenses et eau si disponible. Réutilise la page de session pour le détail. Permets de fermer le résumé et de le retrouver dans l’historique. Teste la fin après minuit, une session encore ouverte et les corrections tardives.

## 4. Amis et groupes

### 4.1 · Soirée commune et participants

> Dans AlcoNote, ajoute une soirée de groupe facultative avec invitation, participation explicite, liste des membres, départ et clôture. Garde les journaux personnels indépendants. Définis les droits côté serveur et reproduis les opérations dans le transport simulé. Teste l’accès d’un non-membre, une reconnexion, une exclusion et les doubles envois. Prépare les migrations nécessaires sans les appliquer en production.

### 4.2 · Récapitulatif collectif des dépenses

> Pour une soirée de groupe, affiche les dépenses volontairement partagées, le total et le nombre de participants ayant contribué. Les prix personnels restent privés par défaut. Préfère un total par participant si le détail est inutile. Distingue inconnu et gratuit, gère les retraits de consentement et vérifie qu’un tiers ne peut pas lire le récapitulatif.

### 4.3 · Comparaisons sur des dates identiques

> Ajoute à Comparer et au classement d’AlcoNote une option de période commune, avec les mêmes bornes locales pour chaque membre. Conserve le mode historique actuel. Indique la couverture réelle des données, distingue une absence de partage d’une valeur nulle et masque les indicateurs non autorisés. Teste deux historiques de longueurs différentes et une synchronisation incomplète.

### 4.4 · Objectifs collectifs de modération

> Propose au groupe des objectifs volontaires, par exemple des jours sans alcool ou une réduction des dépenses. Chaque participant choisit son objectif et ce qu’il partage. Affiche une progression collective sans pénaliser les membres qui se retirent. Distingue les jours confirmés des jours sans saisie. Teste la création, la participation, le départ et la fin de période.

### 4.5 · Permissions de partage par donnée

> Dans Paramètres › Partage, ajoute des choix séparés pour les données utiles au groupe, notamment les notes, l’historique, les dépenses et les informations nécessaires à l’alcoolémie. Documente les dépendances. Vérifie ce qui est réellement envoyé, conservé côté serveur et mis en cache chez les autres membres. Un retrait doit être appliqué à la synchronisation, y compris après une période hors ligne. N’envoie jamais les lieux par défaut.

### 4.6 · Aperçu « Vu par un ami »

> Dans AlcoNote, propose un aperçu en lecture seule de ce qu’un membre choisi voit de mon profil. Construis-le avec le même jeu de données filtré que pour le partage réel. Montre les éléments absents et distingue les modifications en attente de synchronisation. Teste plusieurs combinaisons de permissions et vérifie que les données privées ne sont pas présentes dans la vue.

### 4.7 · Classements et modération

> Revois les podiums dans `proto/leaderboard.jsx`. Propose des classements facultatifs sur les objectifs volontaires ou les jours sans alcool confirmés. Présente les pics d’alcoolémie et les durées d’alcoolisation comme des statistiques descriptives, sans médailles récompensant les plus fortes valeurs. Préserve l’accès aux comparaisons autorisées. Vérifie les ex æquo, les données manquantes et les profils sans partage.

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

> Mesure les performances d’AlcoNote sur des journaux synthétiques de 1 000, 10 000 et 50 000 entrées. Chronomètre le démarrage, l’historique, la recherche, les sessions et les changements de période sur plusieurs exécutions. Identifie les opérations coûteuses avant d’optimiser. Compare avant et après sur les mêmes données et vérifie l’égalité des chiffres. Documente les mesures, le matériel et les limites sans inclure les données de test dans la PWA.

### 6.2 · Restaurer les sauvegardes automatiques

> Dans Paramètres › Données, ajoute une liste des sauvegardes locales déjà présentes dans la table Dexie `backups`. Indique date, type et nombre d’entrées, puis propose un aperçu et une restauration confirmée. Valide la sauvegarde, crée une copie de sécurité de l’état courant avant remplacement et abandonne si cette copie échoue. Réutilise les transactions d’import. Teste une sauvegarde ancienne, corrompue, annulée et restaurée. Préserve l’effacement définitif de la fiche 1.4.

### 6.3 · Verrouillage facultatif sur l’appareil

> Étudie la disponibilité de WebAuthn et de la vérification locale de l’utilisateur sur les navigateurs et PWA ciblés. Implémente un verrouillage facultatif d’AlcoNote à l’ouverture et après une durée d’inactivité configurable. Prévois l’activation vérifiée, le déverrouillage, la désactivation, la récupération et les appareils incompatibles. Explique que l’appareil peut proposer son code à la place de la biométrie. Distingue verrouillage de l’interface et chiffrement du stockage. Teste refus, perte d’accès et reprise hors ligne avant d’activer l’option.

### 6.4 · Découper le module Statistiques

> Réorganise progressivement `proto/stats.jsx` en modules cohérents pour les périodes, agrégats, calculs d’alcoolémie, sections et carte. Commence par inventorier les dépendances globales et les tests. Préserve les interfaces existantes, les valeurs de référence, les messages de 1.7 et le rendu. Mets à jour l’ordre des scripts dans `index.html`, les outils de test et `sw.js`. Vérifie chaque extraction avec les tests concernés et fais des commits intermédiaires indépendants.

### 6.5 · Tests dans un vrai navigateur

> Ajoute à AlcoNote une suite Playwright reproductible avec une commande documentée. Teste dans des contextes isolés les écrans de largeur 320, 375 et 430 px, un écran large, les deux thèmes, le zoom et la reprise hors ligne. Couvre le premier lancement, l’ajout et l’édition, les statistiques, l’export chiffré, l’import et l’annulation de l’effacement. Utilise un faux groupe et des données fictives. Conserve les tests Node et distingue émulation mobile et téléphone réel dans le compte rendu.

### 6.6 · Dépendances locales et fonctionnement hors ligne

> Inventorie les scripts, polices, styles et bibliothèques chargés à distance par AlcoNote. Donne la priorité aux dépendances de démarrage. Héberge localement les versions compatibles après vérification des licences et conserve leurs avis de licence. Ajuste le cache, la politique de sécurité du contenu et les versions dans `sw.js`. Vérifie installation, mise à jour et redémarrage sans réseau. Prévois un état explicite pour les services nécessitant Internet, dont le catalogue de produits, la carte et la synchronisation.

## Journal de reprise

Après chaque intervention, renseigne une ligne. Note un résultat vérifié, les éventuelles limites et le prochain travail utile. Le numéro de version affiché provient de `sw.js`.

| Version ou commit | Fiches | Résultat et suite |
| --- | --- | --- |
| `5c9b442` · 3.44.0 | 1.1 à 1.6 | Correctifs intégrés et tests ajoutés. |
| 3.44.1 | 1.3 et 1.7 | Heure et messages rétablis. Valeurs par défaut dans Paramètres › Profil. |
| Prochaine intervention | À compléter | Indiquer la fiche, le résultat, les tests et les limites. |
