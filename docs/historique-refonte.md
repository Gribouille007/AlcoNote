# Historique en deux vues : design

**Pourquoi.** L'ancien Historique mélangeait deux besoins dans la même liste
(« Par jour » / « Par session »), cachait le nom et les personnes d'une
session, et n'avait ni calendrier ni recherche prête à écrire.

**Approuvé** par l'utilisateur sur maquette cliquable (v3), le 2026-12-24.

## Approches

- **A. Deux vues, Sessions et Journal (retenue)**, avec le calendrier de C.
- B. Une seule frise continue : belle, mais une boisson précise se perd.
- C. Calendrier d'abord : pratique pour une date, pas pour hier soir.

## Ce qui est construit

- **En-tête** : `Segmented` Sessions | Journal (mémorisé, Sessions par
  défaut), Rechercher, Calendrier.
- **Sessions** : une carte par session (`SessionCard`). Titre, plage avec les
  DEUX jours, courbe à l'encre (chacune à sa propre échelle, le pic en haut),
  verres, pic. Un tap ouvre la page de stats de la SESSION, jamais celle d'un jour.
  Le crayon et la ligne « Avec qui ? » ouvrent « Modifier la session ».
- **Journal** : chaque boisson, jour par jour, dans l'ordre des heures, avec
  un « + » qui la rajoute maintenant ; l'en-tête du jour mène à sa session.
- **Rechercher** : le champ s'ouvre avec le curseur dedans. Boisson,
  catégorie, lieu, nom de session, ami présent. Les pastilles de catégories
  disparaissent : taper « vin » fait la même chose.
- **Calendrier** : un point par boisson (vue Sessions : celles d'une session),
  les jours d'une même session reliés.
  Toucher un jour le referme et amène la session en haut, cernée à l'encre.
- **Modifier la session** (`EditSessionSheet`) : le titre se tape directement,
  puis « Avec qui ? » (`CompanionPicker`) ne montre que les 4 personnes les
  plus fréquentes ; « Autre » ouvre la recherche dans toutes les autres. Rien
  n'est écrit avant « Enregistrer ». Le formulaire d'ajout a le même choix.
- **Page d'une session** : trois vues comme les Stats. Général (9 tuiles, la
  tuile touchée commande la figure ; carte), Alcoolémie (courbe, comparée à la
  session moyenne, pic de chaque session), Boissons (liste avec « + »,
  catégories, top, dépenses).
- **Figures à l'encre** : blanches en sombre, noires en clair. Seuls le point
  du pic (niveau) et les boissons (catégorie) gardent une couleur. L'onglet
  Stats garde les siennes.

## Choix

- Un jour va de minuit à minuit, comme dans les Stats (décision de
  l'utilisateur, `docs/stats.md`) : un verre de 00 h 30 est au lendemain, et le
  calendrier relie les deux jours.
- L'analyse par heure quitte la page d'une session : la courbe et les barres
  de Général la montrent déjà.

## Hors périmètre

Modèle d'alcoolémie et formules (inchangés), onglet Stats, schéma de la base.
