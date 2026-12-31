# Partage entre amis — architecture

Fonctionnement du moteur de partage. Mise en place du backend Supabase :
`docs/PARTAGE-SETUP.md`.

Le partage est **local-first** : la PWA reste la source de vérité
locale (Dexie intact). `proto/share.jsx` :
- **publie** un sous-ensemble minimisé de mes boissons (sans GPS) vers
  un backend de groupe, et
- **recopie** les boissons partagées des autres dans la table Dexie
  `sharedPool` (**LECTURE SEULE**). Le moteur de partage n'écrit JAMAIS
  dans `drinks/categories/ratings/settings` — uniquement `sharedPool` et
  `shareOutbox` (file d'envoi).

**File d'envoi jamais bloquée, rien de perdu** (`_pushUpsertsResilient`,
3.56.2–3.56.3) : un lot part toujours sous l'auteur COURANT (l'authorId figé
à l'enfilage peut être une ancienne identité). Si la RLS le refuse, envoi
ligne à ligne ; une ligne qui passe sous un uid NEUF avait un uid déjà pris
par un autre auteur (import de l'export d'un ami) : elle est désormais
partagée sous cet uid de remplacement (`share.uidmap`, uid local → uid
partagé — la boisson locale, son journal et sa sauvegarde en ligne gardent
leur uid). Les lots et retraits enfilés AVANT le remappage sont traduits à
l'envoi (un seul uid de remplacement par boisson). Une collision visible dans le pool est remappée AVANT l'envoi.
Refusée même sous un uid neuf ⇒ vrai problème de droits : le lot reste en
file. Auto-vérification une fois par (groupe, identité) : tout uid du
pubindex absent du serveur sous MON auteur est republié (`listMyUids`).
L'inverse, retirer du serveur ce que ce journal ne contient pas, n'a lieu
qu'une fois la question « Restaurer ta sauvegarde ? » tranchée
(`claimJournal`, `share.claim` = compte concerné, tenu jusqu'à ce que ce soit
fait) : avant, un téléphone vide effacerait tout chez les amis.

**Fiche d'un ami = son app en lecture seule** : onglets « Statistiques » /
« Historique » (`FRIEND_VIEWS`, un onglet visité reste monté). L'historique
est le MÊME `HistoryTab` que le mien (`readOnly`, `storageScope`
`friend:<id>` pour sa vue, `allowSessions` = l'ami
partage son BAC) sous ses contextes : `FamiliesContext` =
`buildFamilies(ses boissons, ses notes)`, `CategoriesContext` =
`friendCategoriesFromDrinks` (dérivées de ses boissons). Mêmes vues (Sessions /
Journal, Journal seul sans son BAC), recherche, calendrier, pages de session ;
ni balayage, ni édition, ni « + », ni modification de session (`EntryRow` sans `onDelete`/`onOpenEntry`/`onDirectAdd`).

Les stats / le BAC d'un ami sont **recalculés en local** depuis ce pool
en **réutilisant le `StatsTab` existant** : `FriendStatsView` surcharge
`DrinksContext` / `SettingsContext` / `RatingsContext` (boissons + profil
de l'ami) puis monte `<StatsTab>`. **Aucune fonction de calcul n'est
dupliquée** — un ami passe par les mêmes `aggregateGeneral`,
`computeBACSessions`, `computeBacOverTime`, etc.

**Tout le monde voit la même courbe** (3.60.0). La courbe dépend du poids, du
sexe, de la taille, de la date de naissance, de la fin de chaque boisson, des
repas et de β. Avant, seuls le poids et le sexe partaient : les amis
calculaient en Widmark, boissons bues d'un trait, à jeun, β par défaut — un pic
plus haut et plus tôt (512 à 17:10 au lieu de 393 à 17:49). Désormais :
- *Ce qui part*, seulement avec « Partager mon alcoolémie » : profil
  (`bac_height`, `bac_birth_date`, `bac_beta`) et, sur chaque boisson,
  `ended_at` (ms ; 0 = en cours, NULL = inconnue) et `meals`
  (`[{type, at}]`, `drinkBacExtras` : seuls les repas pris de 3 h avant à 12 h
  après la boisson). **Jamais** les vomis ni les mesures d'éthylotest : β seul.
- *Une seule façon de calculer le taux d'un ami* : `memberBac(membre,
  boissons)` → `{ weight, gender, opts }` (pastilles, compagnons, Comparer,
  Classement) ; la fiche passe `memberSettings` à `SettingsContext`, les repas
  reçus à `EventsContext.meals` (comptés, jamais affichés) et β à
  `CalibrationContext`. Lire `bacWeight` ailleurs casse un static-check. MOI
  aussi, dans Comparer et Classement, je passe par `useBacOpts()`.
- *`bacBeta` renseigné = profil complet* (β par défaut sans calibration).
  Sinon la fiche affiche « Courbe approchée ».
- *Accord* : `share.bacConsent`. Qui partageait déjà n'avait accepté que
  « poids et sexe » : rien de plus ne part avant sa réponse au bandeau
  `BacConsentBanner` (« Partager » / « Ne plus partager mon taux »).
  `setShareBac` écrit l'accord AVANT `share.shareBac` : interrompu entre les
  deux, rien ne s'active au lancement suivant.
- *Serveur pas encore migré* : `share.bacColumns` passe à vrai quand le pull
  voit la colonne `bac_beta` ; avant, aucune requête ne nomme les nouvelles
  colonnes (PostgREST refuserait tout le lot). À la bascule, `reconcile` et le
  profil repartent seuls.
- *Ami qui met l'app à jour après moi* : son ancienne app a reçu mes boissons en
  ignorant fins et repas. À la première lecture des colonnes, `_pullOnce` remet
  le curseur à zéro (avant le drapeau `share.bacColumns` : une coupure reprend)
  et relit tout le pool, une fois. `_samePoolList` compare aussi fin et repas :
  à `updatedAt` égal, le cache aurait gardé les anciennes lignes.
- *Même arrondi partout* : instants tirés de `tsUtc`, boissons de même heure
  départagées par `uid`, courbe échantillonnée sur les minutes de la
  simulation (l'heure du pic sautait d'une minute selon la seconde).
- *Limite* : l'auteur qui change de fuseau PENDANT une soirée (ses boissons
  locales gardent l'heure murale) peut voir une courbe décalée de la leur.

Tests : `unit-share-curve` (plusieurs téléphones, faux serveur Supabase,
`helpers/share-lab.js`, comparaison au bit près) et `app-share-curve`.

**Proximité : « Tu es avec Paul ? »** (option, éteinte par défaut,
`share.proximity`). À l'ajout d'une boisson de moins d'une heure,
`attachLocationToDrink` donne la position à `shareEngine.reportPosition`, qui
l'ignore si elle est précise à plus de 1 km, l'arrondit à 3 décimales (~100 m)
et l'envoie à la RPC `nearby_friends`. Le serveur la compare aux positions de
moins d'une heure des membres du groupe qui ont eux aussi activé l'option ;
sous 1 000 m, il note la rencontre pour les DEUX. La RPC ne renvoie que
`user_id` et `met_at` ; les tables `proximity_*` n'ont ni policy ni privilège
client. Chaque pull relit les rencontres (`_refreshNearby`) ; `NearbyBanner`
pose la question pour la session en cours à cet instant (`nearbySession`), Oui
ajoute le compagnon, Non est retenu comme les autres refus. Éteindre appelle
`nearby_stop` (position et rencontres effacées). Une position par 10 min et par
membre : situer quelqu'un en sondant de faux points est lent, et chaque
réussite lui pose aussi la question. *Limites* : une PWA n'a pas de position en
arrière-plan, il faut donc que chacun ajoute une boisson dans l'heure ; les
lignes périmées sont effacées au prochain appel de n'importe quel membre.

- Bus dédié `shareBus` (distinct de `dataBus`). Hooks : `useShare`,
  `useGroupMembers`, `useFavoriteFriend`, `useSharedDrinks`,
  `useSharedRatings`, `useFriendsBac`.
- Pas de socket : pull à l'ouverture + auto au premier plan (10 min au
  repos, **2 min en soirée** — une boisson, la mienne ou d'un ami, de moins
  de 12 h : `pullIntervalMs`) + bouton « Rafraîchir ». Passage en
  arrière-plan ⇒ `reconcile()` immédiat (le verre qu'on vient de noter part
  avant que le système ne suspende la page). Le « live » du BAC est un recalcul local
  (`useFriendsBac`, tick 60 s). **Sobriété données** : le pull est
  incrémental (cursor `share.cursor.<groupId>` sur `updated_at`) et la
  méta (profils + membres + `groups.created_by`) n'est demandée que sur
  la **première page** du drainage (`pullSince(cursor, { withMeta })`).
- **Aucune boisson d'ami perdue** (bug « mon ami ne voit pas le même taux
  que moi ») : (1) pagination **keyset** sur `(updated_at, uid)`
  (`pullSince(since, { afterUid })`) — un `gt(updated_at)` seul sautait les
  lignes de même horodatage au-delà de 1000 (republication du catalogue) ;
  (2) chaque pull relit `PULL_OVERLAP_MS` (10 min) AVANT le curseur
  (horloge d'un téléphone en retard, envoi lent commité après un pull plus
  récent), et le curseur n'est jamais dans le futur ; (3) côté serveur le
  trigger `shared_drinks_stamp` (schema.sql) pose `updated_at` à l'horloge
  du SERVEUR ; (4) `localizeSharedDrink` ré-exprime date/heure depuis
  `tsUtc` si l'ami est dans un autre fuseau ; (5) mon profil vu par le
  groupe (paramètres de MON taux chez eux) est comparé au mien
  à chaque pull et republié s'il diffère (`profileNeedsRepublish`) — une
  publication échouée hors-ligne n'était jamais retentée ; publications en
  file (`publishMyProfile`), la dernière valeur gagne. `reconcile()` est lui
  aussi **sérialisé** : deux passes parallèles pouvaient laisser l'ancienne
  version d'une boisson sur le serveur. Le SDK Supabase
  passe par `_timedFetch` (20 s). Il est hébergé (`assets/vendor/supabase.js`,
  2.121.0) et chargé à la demande, mais précaché : une app
  pas encore mise à jour garde le SDK livré avec elle. Changer de version :
  `npm pack @supabase/supabase-js@x.y.z`, copier `dist/umd/supabase.js` et
  `LICENSE`, mettre à jour le numéro ici et dans `ensureSupabaseSdk`.
- **Delta d'envoi = empreinte du CONTENU** : `reconcile()` republie une
  boisson quand `sharedFingerprint(d, extras)` (tous les champs publiés) diffère de
  celle mémorisée dans `share.pubindex` (`{ u, h, r }`, `sharedNeedsPublish`)
  — pas sur `updatedAt` seul. Bug historique : le hook Dexie `updating` ne
  posait jamais `updatedAt` (cf. `docs/base-de-donnees.md`), une correction (« 20
  EcoCup » → « 20 cL ») n'était jamais republiée et les amis gardaient le
  taux énorme. Une entrée sans `h` (ancien format) est republiée une fois :
  auto-réparateur.
- **Réglages illisibles** : si `share.pubindex` ou `share.uidmap` ne se lit pas,
  la passe s'arrête (pris pour vide, l'index oubliait les boissons supprimées,
  qui restaient chez les amis). `initShare` lit tous les réglages `share.*` d'un
  coup ; ratée, la lecture laisse l'état en mémoire et recommence 2 s après (clé
  par clé, une lecture ratée remettait en partage un historique retiré). Même règle pour `reconcile` :
  boissons, notes, repas ou index illisibles ⇒ la passe s'arrête sans rien
  publier (une liste vide supprimait toutes mes boissons chez les amis).
  Écritures : un CHOIX de l'utilisateur (`setShareHistory`, `setShareBac`…)
  s'enregistre AVANT de prendre effet (`_ssetChoice`, erreur affichée), sinon
  l'ancien reviendrait au prochain lancement ; l'état interne (`_sset`) est
  refait à la passe suivante. Boissons d'amis pas enregistrées ⇒ le curseur
  n'avance pas.
- **Watermark d'envoi** : `localDrinkToShared` publie TOUJOURS
  `updatedAt = Date.now()` (jamais le `updatedAt` du drink) — sinon une
  republication au re-join reste sous le cursor des autres membres et
  devient invisible à leur pull pour toujours. Même convention que les
  tombstones. La détection de delta locale reste `drink.updatedAt`
  (`share.pubindex`).
- **Codes d'invitation — « rejoindre doit marcher, toujours »** :
  - Un code a une forme **canonique** (`normalizeInviteCode` : majuscules,
    sans séparateur) et une forme **transmissible** (`formatInviteCode` :
    `XXXX-XXXX`). Un code circule à l'oral / par SMS / en copier-coller :
    casse, tiret et espaces ne doivent JAMAIS le faire refuser. La MÊME
    normalisation existe côté serveur (`public.normalize_invite_code`) et
    `join_group` compare des codes normalisés. Le client envoie la forme
    transmissible (celle stockée dans `invites.token`), pour rester
    compatible avec un backend pas encore migré.
  - Une invitation **ne périme jamais** et ne s'épuise pas (`expires_at`
    NULL, `max_uses` immense). L'ancien couple 30 jours / 50 usages, sans
    aucun moyen de régénérer un code, fermait le groupe DÉFINITIVEMENT —
    c'était le bug « rejoindre ne fonctionne plus du tout ». Ne jamais
    réintroduire d'expiration sans exposer d'abord une régénération.
  - `ensure_invite(group)` (RPC) rend le code courant du groupe, et en crée
    un si aucun n'est valide. Côté client `shareEngine.ensureInviteCode()`
    l'appelle au boot quand le code local manque (réinstallation, adhésion
    depuis un autre appareil) et à la copie depuis Paramètres. Le code local
    n'est qu'un CACHE, jamais la source de vérité.
  - `ensureIdentityNow()` **vérifie** l'identité à chaque appel au lieu de
    croire le cache `share.userId` : une session perdue faisait partir les
    RPC sans jeton (`auth.uid()` NULL) et « rejoindre » échouait pour
    toujours. On ne forge JAMAIS une identité anonyme de
    remplacement (elle sortirait l'utilisateur de son groupe) — on retombe
    sur l'identité connue.
- **Cycle de vie du groupe** :
  - *Quitter* : `leave_group` (RPC) supprime MES lignes serveur ; en échec
    (hors ligne), l'erreur s'affiche et je reste membre, ici comme là-bas ;
    `_resetGroupLocal()` purge l'état local (sharedPool, cursor, clés
    `share.*` de groupe, pubindex) sans toucher aux tables perso.
  - *Revenir* : `joinGroup` remet `share.pubindex` à zéro → `reconcile()`
    republie TOUT le catalogue local — « ses données le suivent ».
  - *Changer de groupe* : `joinGroup` sur un AUTRE groupe quitte d'abord
    l'ancien côté serveur (échec ⇒ erreur, je reste dans l'ancien) puis
    `_resetGroupLocal()` (sinon le pool garde les
    boissons des anciens amis) et remet `creatorId` à null — le pull le
    reconfirmera. Deux entrées UI vers `JoinGroupForm` (friends.jsx) :
    l'écran d'amorçage hors groupe, et « Rejoindre un autre groupe » au pied
    de l'onglet quand on est déjà dans un groupe.
  - *Expulser quelqu'un* : RPC `remove_member(group, user)` — autorisé au
    **créateur** (`groups.created_by`), ou à **tout membre** si
    `created_by` est NULL ; le serveur purge drinks + profil +
    membership de l'expulsé (`admin.purge_member`) mais GARDE son compte et
    sa sauvegarde. L'expulsé **peut revenir** avec le code d'invitation (et
    l'app republie alors tout son historique local). UI : bouton sur la
    fiche ami (visible selon `shareState.creatorId`, le serveur
    re-vérifie), `Confirm.ask` danger.
  - *Bannir* : RPC `ban_member(group, user)` — **créateur strict**
    (`admin.assert_group_creator`), pas soi-même. Expulse, inscrit dans
    `group_bans` (RLS sans policy, aucun privilège client), et **change le
    code d'invitation** (anciens `invites` supprimés, nouveau code renvoyé) :
    un banni qui crée un autre compte n'a plus de code valide.
    `join_group` refuse un uid banni (`banned from group`) ; `merge_user`
    fait suivre le ban sur le compte lié (ticket de liaison).
    Les autres membres reçoivent le nouveau code au pull suivant (le pull
    lit `invites`, le plus récent ; `inviteCode: undefined` = inconnu,
    jamais effacé). `list_bans` / `unban_member` : créateur strict.
  - *Administration visuelle* : `GroupAdminPanel` (friends.jsx, sous la
    liste des amis) — panneau « Administration du groupe » listant les
    profils avec « Expulser » et « Bannir » chacun, puis la liste
    « Bannis » (« Débannir »). Rendu UNIQUEMENT quand
    `creatorId === userId` (créateur strict, pas le cas `created_by`
    NULL). La SÉCURITÉ ne repose jamais sur cet affichage : les RPC
    re-vérifient les droits côté serveur quoi que fasse l'UI —
    masquer/afficher n'est qu'un reflet des droits.
  - *Chez les autres* : après chaque pull à liste de membres saine, le
    moteur **prune** du `sharedPool` les boissons d'auteurs absents de la
    liste (les DELETE serveur sont invisibles au pull incrémental).
  - *Être retiré* : un exclu reçoit 0 ligne SANS erreur (RLS) ; le moteur
    le détecte (`authUserId` confirmé + absent de `members`) → reset
    local + toast. `members: null` (requête échouée) ne déclenche RIEN —
    une erreur réseau n'est pas une exclusion.
  - *Écritures bornées, jamais rejetées* : les triggers
    `stamp_shared_drink` / `clean_shared_profile` tronquent les textes et
    bornent les nombres (degré 0–100, note 0–5…) via `public.clamp`, qui
    laisse `NULL` intact (`greatest(NULL, 0)` vaut 0). Pas de `CHECK` sur les
    tables partagées : un seul upsert rejeté bloquerait TOUTE la file
    d'envoi du membre (`flushOutbox` réessaie en boucle).
  - Toute modification des droits/RPC passe par `supabase/schema.sql`
    (idempotent, à ré-exécuter intégralement dans SQL Editor).
- **Identité = compte** (`proto/account.jsx`, `accountEngine`) : le partage
  exige un vrai compte Supabase (OAuth — `SHARE_CONFIG.AUTH_PROVIDERS`, Google
  par défaut — ou e-mail + mot de passe). `ensureIdentity` ne crée plus
  JAMAIS de compte anonyme : sans session → `account required` (« Connecte-toi
  … »). Se reconnecter après une réinstallation redonne le même uid, donc
  groupe et rôle.
  - **Après chaque connexion** (`_afterSignIn`) : groupes du compte
    (`my_groups`) → `shareEngine.adoptAccount(uid, groups)` (identité ou
    groupe changé ⇒ index de publication et curseur remis à zéro ; sinon ils sont
    gardés, un lancement ne renvoie rien ; groupe local étranger au compte
    quitté localement), puis réconciliation de la sauvegarde.
    Le partage ne s'allume tout seul que s'il n'a JAMAIS été réglé sur cet
    appareil (`share.enabled` absent). Coupé, il le reste à chaque lancement et
    à chaque reconnexion : le groupe est retrouvé, rien ne part.
    **Nouveau téléphone** : `share.*` n'est pas sauvegardé et tout vaut
    « partagé » par défaut. Avant d'adopter un groupe que l'appareil ne connaît
    pas (connexion, ou code d'invitation), mon profil publié est relu
    (`myProfile`) : `share_history` faux ⇒ historique ET notes restent retirés ;
    `share_ratings` faux ⇒ les notes seules ;
    `share_enabled` faux (posé par `stopSharing` quand on coupe le partage) ⇒ il
    reste coupé. Lecture ratée ⇒ rien n'est adopté ni publié, réessai au
    lancement suivant. *Limites* : sans la colonne `share_ratings`
    (`schema.sql` pas relancé), les notes retirées seules repartent ; un
    téléphone déjà dans le groupe ne relit pas les choix faits ailleurs.
  - **Anciennes identités anonymes** (avant les comptes) : elles continuent
    de fonctionner et voient `LinkAccountBanner`. Juste avant la connexion,
    `_prepareLink` dépose le hash d'un ticket aléatoire (256 bits,
    `start_account_link`, session anonyme) ; le compte connecté le consomme
    (`finish_account_link`, usage unique, 1 jour) ⇒ `admin.merge_user`
    (appartenances, rôle, invitations, boissons, bans) puis suppression du
    compte anonyme. Le ticket survit à la redirection OAuth (localStorage).
  - **Déconnexion** (`shareEngine.signedOut`) : le groupe quitte l'appareil
    (rien n'est supprimé côté serveur), le journal reste. Les uid publiés, et
    ceux dont le retrait attendait encore, sont notés dans `share.signedOut`.
    À la reconnexion du MÊME compte au même groupe, si le journal est toujours
    sa copie (`owner`), ils servent d'index : une boisson supprimée entre-temps
    est retirée chez les amis. La liste vit dans la même base que le journal :
    vidée par le navigateur, elle disparaît avec lui et rien n'est retiré.
  - **Sauvegarde en ligne** (`personal_backups`, une ligne par compte, RLS
    propriétaire + `account_is_permanent()`) : le JSON de `exportData()`
    (sans `share.*`), envoyé 60 s après un `dataBus.bump` et au passage en
    arrière-plan (un changement survenu pendant un envoi laisse le journal « à
    envoyer »), seulement si ce journal est la copie du compte
    (`alconote.account.owner`) et jamais s'il est vide (base évincée ≠
    journal effacé). À la connexion : téléphone vide ⇒ restauration
    d'office (journal ILLISIBLE ≠ vide : rien n'est touché, on revérifie au
    lancement suivant) ; autre journal ⇒ `Confirm` (« Restaurer » / « Garder ce
    téléphone »). Restaurer passe par `importData` (snapshot local d'abord).
    « Garder ce téléphone » écraserait la seule version en ligne : une 2e
    `Confirm` (danger) le demande ; refus/fermeture ⇒ rien n'est envoyé et
    l'appareil ne devient pas `owner` (la question revient au lancement).
  - **Sauvegarde différentielle** (cahier v4 § 6, 3.54.0) : table
    `personal_backup_records(user_id, kind, uid, payload ≤ 16 Ko, hash,
    deleted, updated_at serveur)`, même RLS. `backupRecordsFromExport`
    découpe l'export en enregistrements (`kind|uid` : catégorie par nom,
    boisson et événement par `uid`, note par `drinkName`, réglage par clé ;
    `share.*`/`backup.*` exclus). Les `id` locaux ne partent pas : une icône ou
    une couleur (`cat.icon.id.<id>`) emporte le NOM de sa catégorie, et la
    restauration refait la clé avec le nouvel id ; sans nom (sauvegarde d'avant
    3.61.13, jusqu'au prochain envoi), elle est écartée. Un réglage long
    (`session.names`) part en morceaux `clé#1`… (`SETTING_PART_CHARS`), la clé
    n'en donnant que le nombre : au-delà de 16 Ko, le serveur refuserait tout
    le lot, boissons comprises. `planBackupDiff` compare à l'empreinte
    locale `backupSent` (Dexie v7) et remplit `backupOutbox` (upsert / delete,
    FIFO) ; envoi par lots de 500 (`pushRecords`), une ligne quittant
    l'outbox seulement à l'accusé (`ackBackupBatch`) ⇒ reprise après coupure.
    Journal vide ⇒ aucun envoi ; plus de 50 % des enregistrements distants
    supprimés ⇒ `Confirm` (`needsDeleteConfirm`), sauf remplacement déjà
    confirmé ; « Garder en ligne » vaut jusqu'au prochain lancement (ou
    recalage) : plus aucune suppression ne part, sans reposer la question.
    **Repli serveur non migré** : seules les erreurs « table / fonction
    introuvable » (`backupBackendMissing` : `PGRST202`, `PGRST205`,
    `42883`, `42P01`) font lire ou écrire l'ancienne ligne seule ; toute
    autre erreur (jeton expiré, 5xx) remonte — jamais de restauration
    silencieuse depuis l'ancienne ligne, périmée après la bascule.
    Au changement de compte, un recalage en échec (hors table absente)
    interrompt la réconciliation : le téléphone ne devient pas la copie du
    nouveau compte (sinon l'empreinte de l'ancien ferait sauter les
    enregistrements inchangés), réessai au prochain lancement.
    **Bascule** : tant que l'enregistrement `(setting,
    '__complete')` manque, l'ancienne ligne `personal_backups` reste envoyée
    et c'est elle qu'on restaure ; ensuite elle n'est plus réécrite (gardée
    comme repli). **Cohérence** : à chaque lancement connecté,
    `backup_summary()` (par type : nombre + somme des 48 premiers bits des
    empreintes mod 2⁴⁸) est comparé à `backupSummaryOf(backupSent)` ; écart
    ⇒ `_rebaseBackupManifest` (empreinte = état réel du serveur) puis envoi
    du différentiel. Même rebase au changement de compte et après une
    restauration. Pas de synchronisation multi-appareils : un téléphone est
    la copie du compte.
  - **Supprimer mon compte** : `delete_my_account` (sauvegarde + données
    partagées + compte), le journal local reste.
- **Rôle de créateur toujours tenu** : `admin.ensure_group_creator` (appelé
  par `leave_group`, `remove_member`, `join_group`, `admin.remove_user`)
  passe le rôle au membre le plus ancien parmi les actifs des 30 derniers
  jours quand `created_by` n'est plus membre (le créateur part, est purgé).
  `created_by` NULL (groupe historique) reste inchangé.
- **Activité des membres** : `group_members.last_seen_at`, posé par la RPC
  `touch_member` (au plus 1×/6 h par appareil, après un pull sain ; 1×/h
  côté serveur). Lu UNIQUEMENT par l'administration (`admin.members`).
- **Erreur affichée** (`shareState.error`) : `'sync'` (envoi) ne s'efface que
  quand la file est partie, `'pull'` (lecture) qu'après une lecture réussie. Une
  lecture qui marche ne cache jamais un envoi refusé.
- **Pull sérialisé** : un seul `pull()` en vol (`_pullPromise`) ; un appel
  concurrent demande une passe de plus et attend la MÊME promesse (jamais de
  retour à vide ni de pulls parallèles). `pullFullHistory` attend le pull en
  vol AVANT de remettre le curseur à 0 (sinon il le réécrivait). Chaque pull
  capture le `groupId` au départ et abandonne toute écriture si le groupe a
  changé entre-temps (quitter pendant un pull ré-injectait les anciens amis).
- **File d'envoi et changement de groupe** : `_resetGroupLocal()` purge aussi
  `shareOutbox` (ses enregistrements visent l'ANCIEN groupe, refusés par RLS,
  ils bloquaient la file) ; `flushOutbox` abandonne tout upsert d'un autre
  groupe. Rien n'est perdu : la file est dérivée des boissons locales.
- **Cache du pool** : ne JAMAIS relire `sharedPool` directement dans un hook.
  `loadPoolByAuthor()` / `peekPoolByAuthor()` lisent une Map auteur → boissons
  mise en cache par `_poolVersion` ; toute écriture du pool (pull, retrait,
  reset) appelle `_touchPool()`. Les tableaux par auteur restent la MÊME
  référence tant que leur contenu (uid + updatedAt) ne change pas → un bump
  anodin du `shareBus` ne coûte rien. Hooks : `useSharedPool(id)` →
  `{ drinks, loading }` (la fiche ami ne flashe plus « vide »),
  `useSharedDrinks`, `useFriendsBac` (recalcul au tick 60 s, à la version du
  pool ou au profil des membres ; init synchrone depuis le cache).
- **Liste d'amis** : ordre stable `sortGroupMembers` (favori, puis
  alphabétique fr). La fiche ami lit le profil VIVANT du membre (pseudo,
  partage BAC republiés) et se referme si l'ami n'est plus dans le groupe.
- **Données partagées au choix** (Paramètres › Partage) : `share.shareHistory`
  et `share.shareRatings` (`false` stocké, absent = partagé, comportement
  historique ; jamais remis à zéro par `leaveGroup`). Prix, lieu et code-barres
  ne sont JAMAIS publiés (`localDrinkToShared`), quel que soit le réglage.
  - *Notes coupées* : `reconcile` publie `rating: 0` (empreinte `r` changée ⇒
    republication de chaque boisson) ; `sharedRatingsMap` ignore les 0, donc
    plus aucune note chez les autres après leur pull.
  - *Historique coupé* : `reconcile` ne « voit » plus aucune boisson ⇒ une
    tombstone par uid publié, et plus rien de nouveau ne part. Le profil publie
    `share_history: false` et `share_bac: false` sans aucune donnée du calcul
    (`effectiveShareBac`) : sans boissons, le taux est incalculable. Le réglage
    BAC est conservé et revient avec l’historique. Réactiver = index vide ⇒
    tout le catalogue repart.
  - *Boisson à 0 % décochée* (« Compter dans les stats et les sessions ») :
    même retrait, boisson par boisson, pour que les amis voient mes chiffres.
    `reconcile` part aussi à chaque écriture de réglage.
  - *Hors ligne* : le retrait est une entrée de `shareOutbox` (persistante),
    vidée par le prochain `flushOutbox` (pull au premier plan, retry) ; le
    profil non publié est réparé au pull suivant (`profileNeedsRepublish`
    compare aussi `shareHistory` et `shareRatings`).
  - *Côté serveur* : une tombstone ne garde que uid, groupe, auteur,
    `deleted` et `updated_at` (`scrubTombstone` / `scrubTombstoneRow`) — vrai
    aussi pour une simple suppression de boisson. *Chez les autres* : le pull
    supprime ces uid du `sharedPool`.
  - *Dépendances* : sans historique, la fiche ami, Comparer et le classement
    n’ont aucune donnée pour ce membre ; ils l’indiquent (« Historique non
    partagé » dans la liste et le classement — non classé —, note dans la
    fiche ami et Comparer) au lieu d’afficher des zéros. Pas d’agrégats
    envoyés à la place.
  - *Compatibilité* : colonnes `shared_profiles.share_history` et
    `share_ratings` (schema.sql). Le pull lit `select('*')` et `setProfile`
    réessaie sans la colonne que le backend ne connaît pas encore : rien ne
    casse avant la migration, le choix part au premier lancement qui la suit.
- **Comparer et Classement laissés ouverts** : tick minute et retour au premier
  plan (`useMinuteTick`) ; « Tout » finit aujourd'hui, pas au jour où la vue a
  été ouverte (`cachedCompareProfile`). Les autres périodes gardent le choix.
- **Mode « Comparer »** (`proto/compare.jsx`, `CompareView`) : deux
  personnes côte à côte — par défaut MOI (gauche, ambre `T.accent`) face à un
  ami (droite, vert `T.good`, = couleurs des pastilles BAC). Entrées : carte
  « Comparer » en tête de l'onglet Amis (ami favori, sinon premier de la
  liste) et bouton de la fiche ami. Les deux côtés sont modifiables
  (`ComparePersonSheet`, choisir la personne d'en face = inverser) et
  inversables. Même sélecteur de période que Stats (« Tout » démarre à la 1re
  boisson DE CHACUN, avec avertissement si les historiques diffèrent).
  **Écart = relatif au PLUS PETIT**, affiché côté du plus grand
  (`compareDiff`) ; plus petit = 0 → écart ABSOLU (pas de division par zéro) ;
  grandeurs déjà en % ou bornées (degré, part de catégorie, note /5) → écart
  en POINTS. Lignes « duel » lisibles (grands chiffres serif + badge + barre
  de parts pleine largeur), pas de petits graphes. Alcoolémie comparée
  seulement si les DEUX partagent leur BAC. Tous les calculs passent par les
  helpers de stats (`buildCompareProfile` n'en réimplémente aucun) ; helpers
  purs testés dans `unit-compare.test.js`.
  **Répartition par catégorie** : seules les catégories COMMUNES aux deux
  sont comparées (une catégorie qu'une seule personne a n'apparaît pas), et
  les noms proches sont rapprochés — `categoriesMatch` (clé
  `categoryMatchKey` : casse, accents, ponctuation et pluriel s/x ignorés,
  plus UNE faute de frappe tolérée si les deux clés font ≥ 4 lettres :
  Vin=Vins, Bière=Bières=Bier, mais Vin≠Gin). Regroupement transitif
  (union-find) dans `buildCategoryDuel` ; les parts restent celles du TOTAL
  de chacun (mêmes chiffres que Stats) ; le nom d'en face s'affiche « ≈ … »
  sous le nom quand il diffère.
- **Classement** (`proto/leaderboard.jsx`, `LeaderboardView`) : tout le
  groupe, MOI compris (ligne ambre), classé sur une stat du registre
  `LEADERBOARD_STATS` (familles Volume / Fréquence / Alcoolémie ; `multiDay`,
  `periods`, `total`, `bac`). Entrée : carte « Classement » sous « Comparer »
  (`FriendsEntryCard`, même gabarit). Même sélecteur de période que Comparer
  (« Tout » = depuis la 1re boisson de chacun, note sur les cumuls). Podium
  2·1·3 (tokens `T.medalGold/Silver/Bronze` + `*Soft`) puis liste avec barre
  ∝ valeur. Rang « compétition » sur la valeur AFFICHÉE (`rankLeaderboard`).
  Stat d'alcoolémie + BAC non partagé ⇒ NON classé, en bas, « BAC non
  partagé » (jamais un taux inventé) ; aucune session ⇒ « Aucune session ».
  Chaque personne est évaluée par `cachedCompareProfile` : un chiffre du
  classement est celui de Comparer. Monté SOUS la fiche ami (zIndex 59 <
  60) : taper un ami ouvre sa fiche par-dessus, Retour revient au
  classement. Tests : `unit-leaderboard`, `app-friends-leaderboard`.
- **Latence Comparer / Classement** (mesurée, CPU ×6) : le coût au tap était
  (1) le re-rendu de TOUS les onglets montés par l'`AppShell` — corrigé par
  les éléments d'onglet mémoïsés (`categoriesEl`/`historyEl`/`statsEl`/
  `friendsEl`, verrou static-checks) — et (2) la construction du DOM de la
  vue. Règles : calculs via le cache module (`cachedCompareProfile`,
  `cachedBACSessions`, `cachedLiveBac`, `cachedSharedRatings` — WeakMap clé
  = TABLEAU de boissons, invalidé naturellement par toute écriture) ;
  préchauffage en idle depuis l'onglet Amis (`useFriendsPrewarm`, une
  personne par tranche) ; rendu PROGRESSIF (`useProgressiveStages` : page
  seule à la 1re image, puis contenu par morceaux pendant l'animation
  d'entrée). Ne jamais recalculer `computeBACSessions` directement dans ces
  vues ni rendre tout leur contenu dans le commit du tap.
- Transport derrière l'interface `ShareTransport` : `MockShareTransport`
  (amis fictifs Léa/Tom pour développer hors-ligne) ou
  `SupabaseShareTransport`. Choix dans **`js/share-config.js`** (édité à
  la main). La clé `anon`/`publishable` est publique (protégée par RLS) :
  OK à committer ; **jamais** la clé `service_role`.
- **Pastille favori** : un seul ami (qui partage son BAC) peut être mis
  en « favori » (étoile dans la liste / la fiche). Stocké en setting
  `share.favoriteId` ; `shareEngine.toggleFavorite(userId)` est une
  préférence **purement locale** (rien n'est publié au groupe).
  `HeaderBacStack` (friends.jsx, monté à droite du titre dans `AppHeader`)
  empile ma pastille (ambre) et celle du favori (`BacPill tone="good"`,
  verte) dans un **slot à hauteur fixe de 38 px** (= bouton menu) : la
  hauteur du header ne change JAMAIS. Seule, ma pastille garde sa taille
  normale ; à deux, les deux passent en variante `compact` de `BacPill`
  et `alignItems: stretch` aligne leurs largeurs. Les abonnements (tick
  BAC 60 s + shareBus) restent confinés à `HeaderBacStack`. **Résolution
  paresseuse** : si l'ami quitte le groupe la pastille disparaît sans
  effacer le choix ; seul `leaveGroup` purge `favoriteId`. Réutiliser
  `BacPill` (props `tone`/`compact`) pour toute nouvelle pastille —
  jamais de couleur en dur.

## Compagnons de soirée (cahier v4 § 8)

Les compagnons (`people`, `drinks.with`) sont **locaux** : `localDrinkToShared`
ne copie pas `with`, rien n'est publié, aucun ami n'est « tagué » chez les
autres. La sauvegarde en ligne les inclut (kind `person`, déjà autorisé par la
contrainte de `personal_backup_records`). Le partage sert seulement à :
- proposer les amis du groupe dans le champ « Avec… » ;
- **suggérer** « Tu étais avec Paul ? » sur la page de session quand une
  session d'un ami **qui partage son historique** recouvre la mienne
  (`companionSuggestions`, mêmes sessions que l'onglet Amis via
  `cachedBACSessions`) ; rien n'est écrit sans « Oui », « Non » est retenu
  (`companions.dismissed`, clé = première boisson + ami). La confirmation
  côté ami (§ 8.2 point 2, « des deux côtés ») demanderait une publication :
  non fait, faute de réglage de consentement dédié.


## Langue des messages (cahier v4 § 7)

Le serveur ne renvoie jamais de texte destiné à l'utilisateur : le client
associe le message Supabase brut (anglais, codes PostgreSQL, motifs de RPC
comme `banned from group`, `not a member`, `invalid invite`) à une clé, dans
`shareErrorMessage` (`share.jsx`) et `accountErrorMessage` (`account.jsx`),
puis l'affiche via `t()` dans la langue active. Les données publiées
(`shared_drinks`, profils) ne contiennent aucun texte traduit : un ami
anglophone voit les noms de boissons et de catégories tels que saisis. Le
transport mock garde ses données fictives (noms propres) hors
dictionnaire (`i18n-ignore`).
