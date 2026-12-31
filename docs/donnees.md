# Données métier — familles, prix, boissons non comptées, recherche, catégories, géolocalisation

Complète `CLAUDE.md` § « Données » (hooks, mutations, contexts).

## Degré d’alcool

Les formulaires d’ajout et d’édition exigent une valeur de 0 à 100 %.
Le scanner laisse le champ vide si le degré est inconnu. Une boisson sans
alcool nécessite un zéro explicite. Les anciens zéros restent inchangés.

## Boissons à 0 % : compter ou non

Interrupteur « Compter dans les stats et les sessions » de la fiche
(`DrinkDetailSheet`), affiché **seulement à 0 %** : exclure une boisson
alcoolisée ferait sous-estimer le taux. Activé par défaut (une session
« sans alcoolémie » compte, décision du propriétaire, cf. `docs/stats.md`).
- **Stockage** : setting `stats.uncounted` (JSON array de `ratingKey(nom)`,
  suit l'export et la sauvegarde en ligne). Par NOM : toutes les contenances à
  0 % et les ajouts futurs ; une homonyme alcoolisée compte toujours
  (`isUncounted`). Aucune boisson n'est modifiée. Écrit par `setDrinkCounted`.
- **Effet** : `DrinksProvider` rend deux listes. `useDrinks().drinks` = ce qui
  compte (sessions, taux, Stats, Wrapped, Comparer, Classement, compagnons,
  totaux du mois de l'Historique) ; `useDrinks().all` = tout le journal
  (familles donc Catégories, fiche et Journal, scan, boissons en cours,
  dernière catégorie, calibration). **Un nouveau chiffre lit `drinks`.** Rien
  d'exclu ⇒ même référence, donc aucun recalcul des sessions.
- Un 0 % décoché bu pendant une soirée alcoolisée sort aussi de la page de
  cette session. Le calendrier de la vue Sessions ne montre que les boissons
  d'une session ; celui du Journal les montre toutes.
- **Renommer** la boisson ou une seule entrée (`carryUncounted`) : le choix suit
  le nouveau nom, sauf vers une boisson à 0 % existante, qui garde le sien, ou
  si elle devient alcoolisée.
- **Amis** : jamais publiée, et retirée si elle l'était (`docs/partage.md`).
- Tests : `app-uncounted-drinks`, `unit-share-curve` (chez les amis),
  `unit-data`, `db-read-failure`.

## Familles : déplacer, prix

- **Boisson et contenances** : l'onglet Catégories montre une ligne par
  boisson (`groupFamilies` : nom + catégorie), dont chaque famille est une
  contenance. `main` = celle que la fiche ouvre : l'épinglée la plus bue
  (`favorites`), sinon la plus bue.
- **Déplacer ou renommer** : la catégorie vaut pour TOUTE la boisson, le nom
  pour ses contenances de MÊME DEGRÉ (« Chouffe » 8° et 10° sont souvent deux
  bières : renommer l'une laisse l'autre), sauf correction de majuscules, qui
  vaut pour tous les degrés. Règle dans `siblingFamilies(families, family,
  newName)`. `updateFamily(family, updates, siblings)` écrit
  `updates` sur la famille, et seulement `name` / `category` sur ses autres
  contenances (une seule transaction) ; quantité, unité, degré et prix restent
  propres à chacune. Au renommage, `moveFamilyKeys` déplace le prix de référence,
  l'épingle et le « ne pas compter » de chaque contenance renommée, AVANT de renommer les boissons :
  si la lecture de ces réglages échoue, rien n'est renommé et réessayer suffit. **Renommer vers une boisson
  EXISTANTE** (« Orvall » → « Orval ») les fusionne : prix de référence et note
  de celle-ci restent, sauf si l'utilisateur a modifié le champ (`refChanged`,
  `saveEditedRating` — aussi pour `EditEntrySheet`). Exposé via « Déplacer vers… »
  (`DrinkDetailSheet`) et `EditFamilySheet`. « Supprimer toutes les entrées »
  ne vise que la contenance affichée.
- **Prix** : le prix d'UNE entrée vit sur le drink (`drink.price`,
  `priceIsCustom` : « perso » seulement si l'utilisateur a changé le prix dans
  `EditEntrySheet`, pas en modifiant l'heure ou un autre champ) ; le prix de **référence** d'une famille vit en setting
  `price.ref.<clé famille>` (repris par le « + » / « Ajouter à nouveau »).
  Vidé, il retombe sur le prix de la dernière boisson non « perso »
  (`buildFamilies`) ; `EditFamilySheet` le dit quand « Mettre à jour les
  boissons existantes » est coupé.
  **Prix intelligent** : `suggestPriceForVolume(families, name, volCl,
  abv)` dérive un €/L des familles homonymes tarifées (priorité :
  contenant exact > même degré > première famille tarifée) et suggère le
  prix au prorata, arrondi au centime. `AddDrinkSheet` préremplit le champ
  Prix avec cette suggestion tant que l'utilisateur n'a pas tapé dedans
  (`priceAuto`) — changer la quantité re-calcule ; une saisie manuelle
  n'est JAMAIS écrasée. Après une saisie manuelle, la suggestion reste
  visible sous le champ comme bouton « Suggestion : X € — appliquer »
  (aria-label « Appliquer le prix suggéré … ») qui ré-active `priceAuto`
  d'un tap — jamais d'écrasement sans ce geste explicite. Toute
  évolution du prix passe par cet helper, pas par un calcul local.

## Recherche (Catégories + Historique)

Source UNIQUE : § « Recherche tolérante » de `data.jsx` — jamais de
`.toLowerCase().includes()` local dans un onglet.
- `foldSearchText` (casse, accents NFKD, ligatures œ/æ/ß, `5,2` = `5.2`) →
  `searchTokens` (mots repliés) → `createSearcher(query)` compile la requête.
- **Multi-mots** : CHAQUE mot tapé doit correspondre à un mot de la fiche,
  dans n'importe quel ordre (« 50 jup »). Mots « texte » (nom, catégorie,
  lieu) : exact (0) > début (1) > contenu dès 2 lettres (2) > faute (3 + n).
  Mots « caractéristiques » (contenance, unité, « 50cl », degré, cf.
  `familySearchWords`) : exact ou début dès 2 caractères/chiffre, jamais
  contenu ni approché (sinon le « c » de « Histo C » trouve tous les cL).
  Un nombre ne matche qu'exactement ou en début (« 5 » → 5.2 / 50, jamais 25).
- **Fautes** (tolérance « modérée », choix produit) : 1 dès 4 lettres, 2 dès
  8, distance OSA bornée (`boundedEditDistance`) sur le mot entier OU son
  début (« jupli » → Jupiler). Jamais sous 4 lettres (Vin ≠ Gin).
- **Présentation** : « Toutes » (Catégories) = résultats exacts triés par
  pertinence (puis le plus bu), puis section « Résultats approchants » ;
  une catégorie et l'Historique (liste chronologique) = politique
  « exact d'abord » : les approchés ne s'affichent QUE s'il n'y a aucun
  exact, avec la mention « Aucune correspondance exacte — résultats
  approchants ». L'Historique cherche AUSSI le lieu (`filterHistoryEntries`)
  et, pour chaque boisson, le NOM et les compagnons de sa session (option
  `extraWords`) ; la catégorie se cherche comme un mot (« vin »).
- Saisie via `React.useDeferredValue` : le champ suit la frappe, le filtrage
  de la liste passe en priorité basse.
- **Alias anglais** (cahier v4 § 7) : les mots d'une famille incluent
  `categorySearchAliases(catégorie)` — la clé française d'une catégorie
  connue et ses alias (`CAT_ALIASES`) : « beer » trouve les boissons de
  « Bière », « bière » celles de « Beer ». Rien pour une catégorie libre.
- Tests : `unit-search.test.js` (règles, bornes, faux positifs, perf).

## Catégories

**Aucune catégorie créée d'office** : au premier lancement l'onglet est
vide (« Nouvelle catégorie », ou création à la volée depuis l'ajout d'une
boisson — `CategoryChips allowCreate` + `ensureCategory`). L'ancien seed des
5 catégories (setting `cat._initialized`) est supprimé ; « Tout effacer »
ne recrée rien non plus. Ne jamais réintroduire de seed.

`CAT_DEFAULT` dans `shared.jsx` mappe les 5 noms usuels
(Bière, Vin, Spiritueux, Cocktail, Autre) à leur teinte. Les noms
inconnus reçoivent une teinte hashée déterministe. Comparer les noms
de catégorie via `canonicalCat()` (trim + NFC), jamais par `===` brut.

**Canonicalisation de bout en bout** (« plus jamais le bug rename/
couleur ») : la même forme canonique existe côté DB (`canonicalName`,
js/database.js — DOIT rester identique à `canonicalCat`). Toutes les
opérations DB matchent canoniquement : `getCategoryByName` (exact
indexé puis repli canonique, `undefined` si absente),
`getDrinksByCategory`, `updateCategoryDrinkCount`, la cascade de
`renameCategory` (qui accepte un renommage de casse/normalisation de
la MÊME ligne et ne bloque que sur un VRAI doublon — une autre ligne),
le comptage de `deleteCategory` (déplacement des boissons et suppression
dans une seule transaction, `runDrinkBatch`). **Ne jamais réintroduire un
`where('category').equals(...)`** pour matcher des boissons par
catégorie : une chaîne héritée en NFD ou avec espace parasite serait
ratée (boissons orphelines après rename → la catégorie « réapparaît »).
En complément, `db.normalizeCategoryData()` (one-time, gatée par le
setting `cat._namesNormalized.v1` via `normalizeCategoryNamesOnce()`
de data.jsx, appelée au boot et par `CategoriesProvider`) réécrit les
noms hérités en NFC+trim, fusionne les lignes doublons et migre leurs
surcharges icône/couleur id-keyées — snapshot `backups` AVANT toute
écriture, transaction, idempotent.

**Créer / modifier / supprimer** : `EditCategorySheet` gère les deux
modes — `mode="create"` (titre « Nouvelle catégorie », pas de bouton
Supprimer ; `addCategory` + icône et teinte choisies, puis la catégorie
s'ouvre) et le mode édition (« Personnaliser »)
par défaut (renommer / changer l'icône / supprimer, avec pré-validation
du doublon). « Nouvelle » est la dernière vignette du
rail (`CategoryRail`).

Les **icônes personnalisées** sont stockées dans `settings` par **id**
sous la clé `cat.icon.id.<id>` (les anciennes clés `cat.icon.<nom>` sont
migrées une fois par `migrateCategoryIconsToId`). `loadCategoryIcons()`
charge la map `id→glyph`, que `CategoryIconsProvider` (`useChannelRead` :
lecture ratée = relue 2 s après) rejoint avec `id→nom` et expose via `CategoryIconsContext` ; `<CategoryGlyph>` la lit.

Les **couleurs personnalisées** (pastille `CAT_HUES` d'`EditCategorySheet` ; une
teinte libre posée par l'ancien curseur est gardée tant qu'on n'en choisit
pas une autre)
suivent EXACTEMENT le même schéma id-keyé : setting `cat.color.id.<id>`
(entier 0-359 ; `null` SUPPRIME = « Remettre par défaut »), `setCategoryColor(id, hue|null)` /
`loadCategoryColors()`, seed boot `window.__alcoCatColorsInitial`, canal
`dataBus.bump('cat-colors')`. `CategoryIconsProvider` charge AUSSI les
couleurs, expose `id→hue`→`nom→hue` via `CategoryColorsContext` (lu par le
sheet pour cocher la pastille) et **applique** les teintes au registre
module `CAT` via `applyCatHueOverrides(byName)` dans un `useMemo` (avant le
premier paint → pas de flash). `applyCatHueOverrides` ne touche QUE la
teinte (`hue`) — chroma/clarté du défaut conservés (DA) — et **clone**
chaque palette `CAT_DEFAULT` (le spread initial partage les refs : muter en
place corromprait les défauts). Rename-safe (id-keyé, comme les icônes).
`catColor`/`catBg` relisent `CAT` à chaque appel ; le REPAINT, lui,
passe par l'abonnement `useCatPalette()` de chaque composant peintre
(cf. règle DA « Couleurs de catégorie » — la mutation de `CAT` seule ne
re-rend RIEN, et `React.memo` bloquerait même un re-render parent).

**Alias anglais** (cahier v4 § 7) : les noms ne sont jamais traduits ni
fusionnés, mais `catDefaultKey(nom)` (`shared.jsx`, table `CAT_ALIASES` :
Beer, Wine, Spirits, Other, Cider…) ramène un nom anglais à la clé
française de `CAT_DEFAULT` / `GLYPHS` : une catégorie « Beer » a l'icône et
la teinte par défaut de « Bière » (`_ensureCat`, `defaultCatHue`,
`CategoryGlyph`). Les surcharges (icône, teinte) restent rangées sous
`canonicalCat(nom)`, donc par nom réel. Le scanner propose
`localCatName(catégorie)` (« Beer » en anglais) quand aucune catégorie
existante ne correspond.

## Géolocalisation & permissions

Tout vit dans `data.jsx` (§ Géolocalisation) — à réutiliser, jamais
re-demander une permission ailleurs :
- **Une seule demande** : le consentement APP est mémorisé en
  localStorage (`alconote.geoConsent`, via `ensureGeoConsent()` —
  dialogue `Confirm.ask` posé une seule fois). L'invite NAVIGATEUR est
  du ressort du navigateur ; on ne la déclenche qu'à l'acquisition, et
  `geoPermissionState()` (Permissions API, sans invite) court-circuite :
  refus navigateur ⇒ consentement app 'denied' (plus aucune tentative),
  accord navigateur ⇒ pas de double dialogue app. Après un « Non merci », seul
  « Localiser » (`captureLocationForDrink`, geste volontaire) repose la question
  (choix du propriétaire) ; « Autoriser » y réactive aussi l'ajout automatique.
- **Hors-ligne** : le GPS matériel marche sans réseau — on garde
  TOUJOURS les coordonnées et on laisse `address: null` ; le libellé est
  rattrapé par `backfillMissingAddresses` (au boot en idle ET au retour
  du réseau via l'event 'online'), une requête par lieu (≈ 11 m) et non par
  boisson. Ne jamais bloquer un ajout sur le
  reverse-geocode : `attachLocationToDrink` écrit d'abord les coordonnées
  (`capturePosition`), puis l'adresse (`withAddress`, jusqu'à 19 s).
- **Notée après coup** (choix du propriétaire) : une boisson commencée il y a
  plus d'une heure ne reçoit aucun lieu automatique, et ne déclenche ni question
  ni GPS ; « Localiser » reste possible.
- **Modifier une entrée** : `EditEntrySheet` n'écrit `location` que si
  l'utilisateur a touché au champ « Lieu » ; le GPS ou l'adresse peuvent
  arriver pendant que la feuille est ouverte.
- **Cache de position** : `getPosition()` passe `maximumAge: 300000`
  (5 min) — plusieurs ajouts au même endroit réutilisent le fix sans
  nouvelle acquisition ; la dernière position est persistée
  (`alconote.lastPos`) et sert de repli 15 min sur timeout GPS.
- **Caméra** : la SEULE demande de permission part de `getUserMedia()` (`camera-scanner.js`)
  quand l'utilisateur ouvre le scanner. `checkCameraPermission()`
  n'utilise QUE la Permissions API (jamais un `getUserMedia` « pour
  vérifier » — c'est une invite + un flash de caméra).
- Tests : `app-geolocation`, `db-backfill-address` .

## Compagnons (`people`, `drinks.with`)

- Une **personne** est un contact libre ou un ami du partage
  (`friendAuthorId` = son `userId`). `ensurePersonForFriend(member)`
  crée la personne liée au premier choix de l'ami, puis la réutilise (lecture et
  création dans une seule transaction : un double tap n'en crée qu'une).
- `drinks.with` stocke des **uid** de `people`, sur chaque boisson (pas sur la
  session, dont l'id n'est pas stable). La page de session applique la même
  liste à toutes ses boissons (`setDrinksCompanions`).
- **Reprise** : à l'ouverture du formulaire d'ajout, `companionsCarryOver`
  préremplit « Avec… » avec les compagnons de la dernière boisson de la
  session **ouverte** ; session close ⇒ vide.
- **Suppression** (Paramètres › Compagnons) : la personne disparaît de toutes
  les boissons, les boissons restent.
- **Confidentialité** : tout est local (export, sauvegarde du compte) ;
  jamais publié au partage. La proximité (option, `docs/partage.md`) ne fait que
  proposer un compagnon. Un nom saisi pour un nouveau compagnon qui existe
  déjà (casse ignorée) sélectionne l'existant.

