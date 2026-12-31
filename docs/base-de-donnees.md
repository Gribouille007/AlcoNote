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
  `importData` (écrase tout) et `clearAllData` (réinitialisation du journal) passent
  par `_snapshotPersonalTables('pre-import' | 'pre-clear')` AVANT d'agir,
  et `normalizeCategoryData` snapshotte avant de fusionner des lignes.
- **Stockage persistant.** `ensurePersistentStorage()` (appelé au boot
  par le constructeur de `DatabaseManager`) demande
  `navigator.storage.persist()` : sans ce flag, IndexedDB est du
  stockage « best-effort » que le navigateur peut évincer sous pression
  disque (perte totale silencieuse). Best-effort, re-tenté à chaque boot
  tant que non accordé.
- **Snapshot automatique quotidien.** `maybeAutoBackup()` (appelé en
  idle au boot, cf. AppShell) écrit au plus un export complet par 24 h
  dans `backups` (label `'auto'`, garde-fou `backup.lastAutoAt`), via
  `_readPersonalTables` comme l'export : une nouvelle table perso y entre seule
  (une liste écrite à la main avait oublié `events` et `people` jusqu'à la 3.61.13).
  Un `lastAutoAt` dans le futur (horloge avancée un temps) est ignoré.
  Rétention : les 5 snapshots `'auto'` les plus récents ; les snapshots
  de migration (`pre-v5`, `pre-normalize-categories`, `pre-import`,
  `pre-clear`…) ne sont JAMAIS purgés par cette rotation.
- **Restauration d’un snapshot.** Paramètres › Sauvegardes locales liste
  `listBackups()` (résumé : date, label, comptes, période ; un JSON illisible
  reste listé `valid: false` et n’est pas restaurable). `restoreBackup(id)`
  valide le snapshot (`isBackupData`, même règle que l’import) puis passe par
  `_writeBackupData` comme `importData` : snapshot `'pre-restore'` dans la
  même transaction (échec ⇒ abandon), remplacement des tables perso. Les
  réglages `share.*` et `backup.*` de l’appareil sont conservés, et une table
  absente du snapshot (`pre-normalize-categories` n’a ni réglages ni notes ;
  `pre-v5`, `pre-v6` et les copies `'auto'` d’avant la 3.61.13 n’ont ni `events`
  ni `people`) garde l’état courant au lieu d’être vidée. À l’import d’un
  **fichier**, `events` et `people` absents donnent au contraire des tables vides.
- **Lectures rapides** : lire une table par clé primaire (`toArray()` →
  getAll natif) puis trier/filtrer en JS — JAMAIS un parcours curseur
  (`orderBy(index).reverse().toArray()`, `.filter().count()`) sur `drinks`,
  qui paie un aller-retour IndexedDB PAR enregistrement (~3,5× plus lent,
  mesuré). `getAllDrinks` = `sortDrinksByDateDesc(toArray())` (même ordre
  exact que l'ancien index inversé : date décroissante puis id, boissons sans
  date valide exclues — testé dans `db.test.js`) ; comptages/filtres de
  catégorie via `_drinksInCanonicalCategory`. Ces lectures tournent au boot
  et après CHAQUE écriture.
- **Hooks Dexie `updating`** : RENVOYER les modifications additionnelles
  (`return { updatedAt: new Date() }`) — Dexie 3 IGNORE toute mutation de
  l'argument `modifications` (bug historique : `updatedAt` jamais avancé →
  corrections jamais republiées au groupe). Testé dans `db.test.js`.
- **Hooks Dexie `creating`** : une date déjà présente sur la ligne est gardée
  (`keepDate`), sinon l'heure courante. Un import ou une restauration ne
  redate donc pas le journal.
- **v6 (cahier v4, lot 4)** : table additive **`events`** (`++id, uid, type,
  at, updatedAt` ; `type` ∈ `snack` / `meal` / `vomit`, `at` ISO), précédée
  du snapshot `backups` **`pre-v6`**. Champ **`drinks.endedAt`** sans index
  ni migration : absent = ancienne saisie (bolus), `null` = en cours, ISO =
  finie (`addDrink` le recopie dès qu'il n'est pas `undefined`). CRUD
  `getAllEvents` (trié par `at`), `addEvent`, `updateEvent`, `deleteEvent`
  (renvoie la ligne, pour l'« Annuler »). Testé dans `db-migration-v6.test.js`.
  Au partage, seuls l'heure et le type des repas proches d'une boisson partent,
  avec l'alcoolémie ; vomis et éthylotests jamais.
- **v7 (cahier v4, lot 6)** : deux tables additives propres à l'appareil,
  hors export et hors tables perso : **`backupOutbox`** (`++id, &key, kind` ;
  `key` = `kind|uid`, `op` upsert/delete, ordre FIFO, une clé re-mise en file
  garde sa place) et **`backupSent`** (`key, kind` → `hash` : ce que le
  serveur a reçu). `queueBackupOutbox`, `getBackupOutbox`,
  `ackBackupBatch(ids, sent, deletedKeys)` (sortie de l'outbox ET empreinte
  dans la même transaction), `rebaseBackupManifest(rows)`. Pas de snapshot :
  aucune donnée existante n'est touchée. Une mesure d'éthylotest est un
  événement `breath` avec `value` + `unit` (copiés par `addEvent`).
- **v8 (cahier v4, lot 7)** : table additive **`people`** (`++id, uid, name,
  friendAuthorId, updatedAt` ; contact libre, ou ami du partage lié par
  `friendAuthorId`) et champ non indexé **`drinks.with`** (tableau d'**uid**
  de `people`, jamais d'`id` local : l'`id` ne survit pas à la sauvegarde
  en ligne ; absent = seul·e, `addDrink` ne l'écrit que non vide). CRUD
  `getAllPeople` (trié par nom), `addPerson` (nom requis), `updatePerson`,
  `deletePerson` (retire aussi l'uid de toutes les boissons, même
  transaction), `setDrinksCompanions(ids, uids)` (page de session). Pas de
  snapshot : aucune donnée existante touchée. `people` est une table perso
  (export, import, sauvegarde en ligne kind `person`) ; un fichier antérieur
  (sans `people`) s'importe avec une table vide. Testé dans
  `db-migration-v6.test.js`.
- **`uid` stable par boisson** (`genUid`, rétro-rempli en v5) : identité
  globale pour le partage, indépendante de l'`++id` local.
- **Lecture ratée ≠ table vide.** Safari perd souvent la connexion
  IndexedDB au retour d'arrière-plan. Tout lecteur de `dbManager` qui rend une
  liste ou un réglage (`getAll*`, `getDrinksByCategory`, `getCategoryByName`,
  `getSetting`, `getOutbox`) passe par `_read` et LÈVE alors (message
  `lectureImpossible`, affichable tel quel) ; `[]` et `null` veulent dire
  « rien », rien d'autre. Sinon l'appelant efface ou remplace : la sauvegarde
  en ligne remplaçait le journal au lancement, le partage supprimait les
  boissons chez les amis. Un réglage qui est une LISTE (favoris, noms de
  session, boissons non comptées, sections de Stats, suggestions refusées) se
  relit en base juste avant d'être réécrit, et l'erreur remonte jusqu'à un
  message : jamais de `catch` qui rend une liste vide avant une écriture. Sans
  action de l'utilisateur (providers, langue, partage), on garde l'état déjà
  chargé ; les providers relisent 2 s plus tard (`useChannelRead`).
  `getDrinkById` et `getCategoryById` rendent encore `null` : un ajout réussi
  finit par cette relecture, une erreur le ferait ressaisir. Tests :
  `db-read-failure.test.js`, `app-read-failure.test.js`,
  `app-share-read-error.test.js`, `app-account.test.js`.
- **Écriture ratée ≠ réussite.** `setSetting`, `setRating`, `deleteRating` et
  les écritures du partage (`addOutbox`, `upsertSharedDrinks`,
  `deleteSharedByUids`) passent par `_write` et LÈVENT (message
  `ecritureImpossible`), au lieu de rendre `false` que personne ne lisait.
  L'écran affiche l'erreur (`setErr`, ou `.catch(toastError)` sans
  formulaire) : jamais de « enregistré » avant la fin de l'écriture. Dans une
  action à plusieurs écritures, ce qui peut se refaire sans dégât (note, prix)
  passe AVANT l'ajout de la boisson, sinon réessayer la doublerait. Tests :
  `db-write-failure.test.js`, `app-write-failure.test.js`.
- **`setSetting(key, null)` SUPPRIME la clé** (pas de valeur `null`
  fantôme). Les préférences partagées (`share.*`, dont `share.favoriteId`)
  suivent cette convention.
- `importData` / `clearAllData` ne touchent **que** les tables perso
  (`categories`, `drinks`, `settings`, `drinkRatings`, `events`, `people`) et sont
  **transactionnels** (rollback complet si échec). `clearAllData` remet les
  réglages par défaut mais garde `lang` (cf. `docs/ui.md` § Langue). `sharedPool` /
  `shareOutbox` / `backups` ne sont pas wipés par là — `sharedPool` est
  dérivé/jetable (rechargé au pull, purgé au `leaveGroup`).

## Exports et suppression locale

- `exportData()` produit un JSON personnel lisible qui contient les lieux
  et le profil. Le marqueur `personalOnly` préserve les réglages `share.*`
  de l’appareil à l’import et ces clés sont exclues du fichier.
- L’export n’est plus chiffré (Paramètres › Exporter télécharge le JSON
  directement). Le JSON porte `events` depuis la v6 ; un fichier plus
  ancien, sans ce tableau, reste accepté (table vide). `importData(json, password)` relit encore les fichiers de
  l’ancien format chiffré `AlcoNote-AES-GCM-v1` (AES-256-GCM, PBKDF2-SHA-256
  600 000 itérations) : le mot de passe n’est demandé que pour eux, et le
  fichier est authentifié avant toute écriture. Les anciens JSON complets
  restent acceptés.
- Ce même JSON sert de **sauvegarde en ligne** du compte
  (`personal_backups`, cf. `docs/partage.md` § Identité = compte).
- Seul l’effacement définitif confirmé appelle `eraseDevice()`. Il supprime
  la base entière avec ses sauvegardes, les clés locales de l’application,
  la session Supabase locale et les caches dynamiques d’AlcoNote. L’application
  redémarre avec une base neuve. Pour effacer les données du groupe sur le
  serveur, quitter le groupe avant de supprimer la base locale.
