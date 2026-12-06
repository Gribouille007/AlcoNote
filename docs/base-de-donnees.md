# Base de données & zéro perte de données

`js/database.js` (Dexie). À lire avant TOUTE modification du schéma, d'une
migration, de l'import/export ou d'une lecture de table.

`js/database.js` (Dexie). **Règle d'or : ne JAMAIS perdre de données
utilisateur.**

- **Versions monotones & additives.** Ne jamais réutiliser ni baisser un
  numéro `version(n)`. Une migration **ajoute** (table / index) — elle ne
  drop / rename / réécrit jamais une table contenant des données. Un drop
  n'est toléré que sur une table **vide/orpheline** (cf. v4 qui supprime
  `bacRecords`, jamais écrite).
- **Snapshot avant toute étape destructive.** La migration v5 écrit
  d'abord un export complet v4 dans la table `backups`, **puis** seulement
  rétro-remplit les `uid`. Si l'`upgrade` jette, Dexie **annule** le bump
  (pas d'état à moitié migré). Reproduire ce schéma pour toute future
  migration qui touche des données. Même règle hors migration :
  `importData` (écrase tout) et `clearAllData` (« Tout effacer ») passent
  par `_snapshotOrRefuse('pre-import' | 'pre-clear')` AVANT d'agir — si
  le snapshot ne peut pas s'écrire (quota), l'opération est REFUSÉE
  (« Sauvegarde de sécurité impossible… », affiché tel quel par l'UI),
  et `normalizeCategoryData` snapshotte avant de fusionner des lignes.
- **Stockage persistant.** `ensurePersistentStorage()` (appelé au boot
  par le constructeur de `DatabaseManager`) demande
  `navigator.storage.persist()` : sans ce flag, IndexedDB est du
  stockage « best-effort » que le navigateur peut évincer sous pression
  disque (perte totale silencieuse). Best-effort, re-tenté à chaque boot
  tant que non accordé.
- **Snapshot automatique quotidien.** `maybeAutoBackup()` (appelé en
  idle au boot, cf. AppShell) écrit au plus un export complet par 24 h
  dans `backups` (label `'auto'`, garde-fou `backup.lastAutoAt`).
  Rétention : les 5 snapshots `'auto'` les plus récents ; les snapshots
  de migration (`pre-v5`, `pre-normalize-categories`, `pre-import`,
  `pre-clear`…) ne sont JAMAIS purgés par cette rotation.
- **Lectures rapides** : lire une table par clé primaire (`toArray()` →
  getAll natif) puis trier/filtrer en JS — JAMAIS un parcours curseur
  (`orderBy(index).reverse().toArray()`, `.filter().count()`) sur `drinks`,
  qui paie un aller-retour IndexedDB PAR enregistrement (~3,5× plus lent,
  mesuré). `getAllDrinks` = `sortDrinksByDateDesc(toArray())` (même ordre
  exact que l'ancien index inversé : date décroissante puis id, boissons sans
  date valide exclues — testé dans `db.test.js`) ; comptages/filtres de
  catégorie via `_drinksInCanonicalCategory`. Ces lectures tournent au boot
  et après CHAQUE écriture.
- **`getAllDrinks` rend `[]` sur erreur** (l'UI affiche une liste vide
  plutôt que de planter). Ne JAMAIS en déduire des suppressions : un code
  qui compare à un état antérieur (ex. `reconcile` du partage, qui émet des
  tombes) lit `sortDrinksByDateDesc(await db.db.drinks.toArray())`, qui
  propage l'erreur (revue 2026-12-06, I2).
- **Hooks Dexie `updating`** : RENVOYER les modifications additionnelles
  (`return { updatedAt: new Date() }`) — Dexie 3 IGNORE toute mutation de
  l'argument `modifications` (bug historique : `updatedAt` jamais avancé →
  corrections jamais republiées au groupe). Testé dans `db.test.js`.
- **Hooks Dexie `creating`** : posent `createdAt`/`updatedAt` SEULEMENT
  s'ils manquent (`keepDate`) — une ligne importée garde les siens (ISO du
  JSON ranimé en `Date`). Pour forcer un horodatage neuf, ne pas passer le
  champ (cf. l'annulation de suppression, qui le retire).
- **`uid` stable par boisson** (`genUid`, rétro-rempli en v5) : identité
  globale pour le partage, indépendante de l'`++id` local.
- **`setSetting(key, null)` SUPPRIME la clé** (pas de valeur `null`
  fantôme). Les préférences partagées (`share.*`, dont `share.favoriteId`)
  suivent cette convention.
- `importData` / `clearAllData` ne touchent **que** les tables perso
  (`categories`, `drinks`, `settings`, `drinkRatings`) et sont
  **transactionnels** (rollback complet si échec). `sharedPool` /
  `shareOutbox` / `backups` ne sont pas wipés par là — `sharedPool` est
  dérivé/jetable (rechargé au pull, purgé au `leaveGroup`).
