# Stats en quatre vues : design

**Pourquoi.** L'onglet Stats est une page d'environ 8 300 px : douze sections
à la suite, des informations en double (cumul, taux moyen, records) et deux
courbes d'alcoolémie séparées. But : retrouver une donnée sans faire défiler
toute la page, avec les noms et les options qui existent déjà.

**Approuvé** par l'utilisateur sur maquette cliquable (v2), le 2026-12-22.

## Approches

- A. Même page, nouvel habillage : le moins risqué, ne règle pas la longueur.
- **B. Quatre vues fixes en haut (retenue)** : tout est à un toucher, chaque
  vue tient en deux à trois écrans.
- C. Tableau de bord à tuiles + pages de détail : joli, mais un aller-retour
  pour chaque chiffre.

## Ce qui est construit

Onglets **Général · Alcoolémie · Boissons · Tendances**, puis la période.

- **Général** : Wrapped, Statistiques générales (6 tuiles ; la tuile touchée
  pilote le graphique dessous ; le reste sous « Voir tout »), Bilan en barres
  Actuelle / Précédente, Calendrier avec les jours sobres.
- **Alcoolémie** : jauge en direct avec Sobriété et Conduite, Projection avec
  la prévision superposée (bascule Affichée / Masquée conservée), Sessions
  (Récentes / Records), Distribution (Pics / Durées), Vomis et Éthylotest
  quand il y en a.
- **Boissons** : Analyse par catégorie (Boissons / Volume / Alcool pur /
  Dépenses), Top 10, Dépenses.
- **Tendances** : Par mois (12 mois) / Moyenne mobile / Cumul, Analyse
  temporelle, Compagnons, Carte.

Conservés : sections repliables, ordre et masquage personnels (maintenant
rangés par vue), Δ% « à date », vue d'un ami, page d'une session, pastille
d'alcoolémie qui ouvre la bonne vue.

## Calculs corrigés

| Calcul | Avant | Après |
|---|---|---|
| Prévision de session | n verres divisés par n − 1 intervalles : un verre de trop ; durée moyenne de toutes les sessions même si celle-ci l'a dépassée | n verres sur n intervalles, plancher d'une heure (une tournée notée d'un coup n'est pas un rythme) ; durée moyenne des sessions passées au moins aussi longues que celle-ci |
| Temps bourré | comptait les heures futures d'une session en cours, puis restait figé sur sa valeur du montage | s'arrête à maintenant et suit l'horloge (tick minute) |
| Courbe en direct | fenêtre de 48 h : une session de festival perdait sa montée (13 279 mg/L réels affichés 8 481) | simulation sur 7 jours, affichage limité aux 48 dernières heures |
| Courbe d'une session passée | un point toutes les 5 min : jusqu'à 66 mg/L d'écart avec la courbe réelle dans les montées | chaque minute dans les pliures, 1,3 mg/L d'écart |
| Taux à la réouverture | minuteur suspendu en veille : ancien taux affiché jusqu'à une minute | recalculé dès le retour au premier plan |
| Couleurs de la courbe | dégradé calé sur la hauteur du trait : rouge dès 225 mg/L environ | calé sur l'axe : orange à 200, rouge à 500 |
| Infobulle après la fin de la courbe | répétait le dernier taux (32 mg/L pendant des heures) | seule la prévision est lue |
| Page ouverte à minuit | la période en cours gagnait un jour, pas la précédente | les deux ensemble |
| Heures d'une même carte | chaque ligne relisait l'horloge (sobriété, pic, « il y a … ») | un seul instant (`bacInfo.nowMs`) pour toute la carte |
| Vomis | ignorait le dernier jour de la période (toujours 0 en « Jour ») | dernier jour compris |
| Cumul | courbe plate dans le futur | s'arrête à aujourd'hui |
| Par mois | finissait au dernier mois avec des données | finit au mois en cours |

## Hors périmètre

Modèle d'alcoolémie (vérifié : écart < 1 mg/L avec une intégration
indépendante), Comparer / Classement / Wrapped (ils profitent seulement des
calculs corrigés qu'ils partagent), calibration par éthylotest, schéma de la
base.

## Laissé à la réalisation

Détails graphiques, dans les limites de `DESIGN.md`. Lots : calculs, puis
charts, puis sections, puis tests navigateur et documentation.
