# Audit PWA AlcoNote v3.44.0

L’audit porte sur les fichiers du dépôt, sans vidéo. La livraison reste une application statique Netlify. Les formules d’alcoolémie, le schéma Dexie et les contrats Supabase sont conservés.

## Correctifs et risques

| Priorité | Avant | Après |
|---|---|---|
| Critique | Le worker absorbait une erreur de précache puis pouvait remplacer la version fonctionnelle. React, ReactDOM et Dexie dépendaient d’un CDN. | Les trois bibliothèques sont locales. Le précache groupé et la vérification du type des scripts conditionnent l’installation. Une empreinte générée au build distingue les versions du cache. |
| Critique | L’activation supprimait tous les autres caches de l’origine. | Nettoyage limité aux anciens caches statiques et dynamiques d’AlcoNote. La commande de vidage manuel conserve le démarrage hors ligne. |
| Critique | L’import et l’effacement continuaient si la sauvegarde préalable échouait. | Sauvegarde et remplacement sont dans une transaction unique. Un échec de quota annule l’opération. L’import contrôle la structure et demande confirmation. |
| Majeure | Une mise à jour pouvait prendre le contrôle pendant une saisie. | La mise à jour attend. Une confirmation est proposée hors des dialogues et du scanner. Seul l’onglet qui accepte se recharge, une fois. |
| Majeure | Les mises à jour d’une famille pouvaient rester partielles et relire tout l’historique à chaque déplacement. | Chaque lot d’écriture sur les boissons est transactionnel avec un recomptage groupé. |
| Majeure | Des recherches réseau pouvaient se prolonger, ou réécrire un lieu déjà modifié. | Délais et annulation des requêtes, contrôle de l’uid et de la valeur précédente avant écriture du lieu. |
| Majeure | Fermeture du scanner pendant la permission, écouteurs cumulés et arrêt de vidéos étrangères au scanner. | Démarrages sérialisés, invalidation des autorisations tardives, désabonnement et arrêt limité à la caméra du scanner. |
| Majeure | Scripts inline autorisés et coordonnées présentes dans les URL mises en cache. | Scripts inline interdits, chemins CDN restreints, aucun cache applicatif pour Supabase ou Nominatim. Consentement géographique corrigé. |

## Installation et performance mobile

- Manifeste avec identité stable, couleurs d’amorçage cohérentes, icônes standard et maskable séparées, deux captures réelles de la PWA avec données fictives. Correction de l’icône 72 px qui mesurait 78 px.
- Icône Apple de 180 px, maintien du statut iOS opaque, du mode portrait et des marges de sécurité. Les raccourcis Ajouter, Scanner et Stats ouvrent leur cible puis retirent le paramètre consommé.
- Le formulaire d’ajout est monté à la demande. L’animation de scan utilise une transformation et respecte la réduction des animations. Le scanner, la carte et le SDK de partage restent chargés à la demande avec reprise après échec.
- Le shell, les scripts et les ressources externes sélectionnées privilégient le cache. OpenFoodFacts privilégie le réseau et réutilise un produit connu en cas de coupure, d’erreur serveur ou de limitation. Le cache dynamique est limité à 100 entrées. Les polices de secours restent utilisables sans réseau.

## Résultats locaux

Le build de production a compilé les 13 fichiers JSX. Deux builds successifs ont produit le même worker. Les 439 tests ont réussi (424 existants et 15 nouveaux), sans échec ni test ignoré. Des avertissements React `act(...)` persistent dans le harnais jsdom. Les vérifications de syntaxe JavaScript et TOML ont réussi.

Chromium a validé le manifeste et les critères d’installation avec un profil persistant. Les parcours 2 à 4 ci-dessous ont réussi, y compris le démarrage sans CDN et le retour depuis le scanner. Le contrôle des largeurs porte sur le cadre de l’application et la page, sans mesure de fréquence d’affichage.

## Vérifications reproductibles

1. Sous Node 20, lancer `npm ci`, `npm run build` puis `npm test`. La suite inclut les contrôles statiques du dépôt. Aucun vérificateur de types ni script ESLint distinct n’est configuré.
2. Servir la racine en HTTPS ou sur localhost. Sur un profil Chromium persistant, vérifier le manifeste et les critères d’installation. Contrôler les quatre onglets à 320, 360, 390 et 430 px.
3. Attendre la prise de contrôle du worker, couper le réseau, ajouter une boisson et recharger. Vérifier la persistance, les trois raccourcis et le retour du scanner vers le formulaire.
4. Sur une origine de test, préparer une nouvelle version référençant un script absent. Vérifier que l’ancienne démarre encore hors ligne. Publier une version correcte sur cette origine, différer puis accepter l’actualisation. Vérifier les données, le changement de cache et la conservation des caches étrangers.

## Publication et limites

- Servir à la racine sous HTTPS. Publier ensemble les fichiers générés, les icônes, le manifeste et le worker. Vérifier les en-têtes de `netlify.toml` sur l’URL déployée, notamment la revalidation du worker et le type MIME du manifeste. Éviter les réécritures HTML sur les scripts absents.
- Les clients encore sous l’ancien shell ne possèdent pas le nouveau dialogue. Fermer tous les onglets et fenêtres PWA après téléchargement de la première mise à jour permet son activation normale.
- Les tests Chromium en émulation mobile ne couvrent pas les barres système d’un iPhone, la caméra physique, les permissions GPS ni la synchronisation Supabase réelle. Suivre `docs/tests-manuels.md` sur les appareils cibles. Les essais hors ligne bloquent volontairement les services tiers.
- La persistance du navigateur dépend de l’OS. Les sauvegardes IndexedDB restent sur la même origine. Un export externe protégé reste nécessaire contre une suppression du site ou la perte de l’appareil. Les exports JSON peuvent inclure des positions et une clé de récupération.
- Le code de scan doit avoir été téléchargé avant une utilisation sans réseau. Les services tiers, dont le SDK Supabase chargé depuis jsDelivr, restent des dépendances de confiance. Les tuiles non disponibles, les nouveaux produits, le géocodage et la synchronisation nécessitent le réseau.
- La proposition de mise à jour est locale. Elle ne requiert ni notification push ni clé VAPID.
