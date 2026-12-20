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

**Fiche d'un ami = son app en lecture seule** : onglets « Statistiques » /
« Historique » (`FRIEND_VIEWS`, un onglet visité reste monté). L'historique
est le MÊME `HistoryTab` que le mien (`readOnly`, `storageScope`
`friend:<id>` pour ses jours repliés/son mode, `allowSessions` = l'ami
partage son BAC) sous ses contextes : `FamiliesContext` =
`buildFamilies(ses boissons, ses notes)`, `CategoriesContext` =
`friendCategoriesFromDrinks` (dérivées de ses boissons). Mêmes vues (jour /
session), recherche, filtres, pages de session ; ni balayage, ni édition, ni
« + », ni renommage (`EntryRow` sans `onDelete`/`onOpenEntry`/`onDirectAdd`).

Les stats / le BAC d'un ami sont **recalculés en local** depuis ce pool
en **réutilisant le `StatsTab` existant** : `FriendStatsView` surcharge
`DrinksContext` / `SettingsContext` / `RatingsContext` (boissons + profil
de l'ami) puis monte `<StatsTab>`. **Aucune fonction de calcul n'est
dupliquée** — un ami passe par les mêmes `aggregateGeneral`,
`computeBACSessions`, `computeBacOverTime`, etc.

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
  groupe (poids/sexe = paramètres de MON taux chez eux) est comparé au mien
  à chaque pull et republié s'il diffère (`profileNeedsRepublish`) — une
  publication échouée hors-ligne n'était jamais retentée. Le SDK Supabase
  passe par `_timedFetch` (20 s).
- **Delta d'envoi = empreinte du CONTENU** : `reconcile()` republie une
  boisson quand `sharedFingerprint(d)` (tous les champs publiés) diffère de
  celle mémorisée dans `share.pubindex` (`{ u, h, r }`, `sharedNeedsPublish`)
  — pas sur `updatedAt` seul. Bug historique : le hook Dexie `updating` ne
  posait jamais `updatedAt` (cf. `docs/base-de-donnees.md`), une correction (« 20
  EcoCup » → « 20 cL ») n'était jamais republiée et les amis gardaient le
  taux énorme. Une entrée sans `h` (ancien format) est republiée une fois :
  auto-réparateur.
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
    toujours. Hors-ligne on ne forge JAMAIS une identité anonyme de
    remplacement (elle sortirait l'utilisateur de son groupe) — on retombe
    sur l'identité connue.
- **Cycle de vie du groupe** :
  - *Quitter* : `leave_group` (RPC) supprime MES lignes serveur ;
    `_resetGroupLocal()` purge l'état local (sharedPool, cursor, clés
    `share.*` de groupe, pubindex) sans toucher aux tables perso.
  - *Revenir* : `joinGroup` remet `share.pubindex` à zéro → `reconcile()`
    republie TOUT le catalogue local — « ses données le suivent ».
  - *Changer de groupe* : `joinGroup` sur un AUTRE groupe quitte d'abord
    l'ancien côté serveur puis `_resetGroupLocal()` (sinon le pool garde les
    boissons des anciens amis) et remet `creatorId` à null — le pull le
    reconfirmera. Deux entrées UI vers `JoinGroupForm` (friends.jsx) :
    l'écran d'amorçage hors groupe, et « Rejoindre un autre groupe » au pied
    de l'onglet quand on est déjà dans un groupe.
  - *Expulser quelqu'un* : RPC `remove_member(group, user)` — autorisé au
    **créateur** (`groups.created_by`), ou à **tout membre** si
    `created_by` est NULL ; le serveur purge drinks + profil +
    membership de l'expulsé (`admin.purge_member`) mais GARDE sa clé de
    récupération. L'expulsé **peut revenir** avec le code d'invitation (et
    l'app republie alors tout son historique local). UI : bouton sur la
    fiche ami (visible selon `shareState.creatorId`, le serveur
    re-vérifie), `Confirm.ask` danger.
  - *Bannir* : RPC `ban_member(group, user)` — **créateur strict**
    (`admin.assert_group_creator`), pas soi-même. Expulse, inscrit dans
    `group_bans` (RLS sans policy, aucun privilège client), et **change le
    code d'invitation** (anciens `invites` supprimés, nouveau code renvoyé) :
    un banni qui recrée un compte anonyme n'a plus de code valide.
    `join_group` refuse un uid banni (`banned from group`) ; `merge_user`
    fait suivre le ban sur la nouvelle identité (clé de récupération).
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
- **Identité et réinstallation (clé de récupération)** : l'identité est un
  compte Supabase ANONYME dont la session vit dans le stockage du
  navigateur — désinstaller la PWA la détruit et la réinstallation en crée
  une autre. Sans parade, la personne perdait groupe, rôle de créateur et
  historique partagé, et laissait un membre « fantôme ». Parade :
  - chaque appareil génère une **clé de récupération** (`genRecoveryKey`,
    20 caractères de `INVITE_ALPHABET`, ≈ 100 bits, `XXXXX-XXXXX-…`), en
    setting `share.recoveryKey` — **incluse dans la sauvegarde chiffrée uniquement** pour les nouveaux exports.
    Le serveur n'en garde que le SHA-256 (`member_recovery`, RLS sans
    policy, aucun privilège client) ;
  - `claim_identity(key, register)` (RPC) : clé inconnue → enregistrée
    (`registered`) ; à moi → `same` ; à un AUTRE uid → `admin.merge_user`
    transfère appartenances (date d'arrivée conservée), `created_by`,
    invitations, profil et boissons à l'identité courante → `restored`.
    Renvoie les groupes ; `_adoptRestored` ré-adopte le bon
    (`pickRestoredGroup` : le courant s'il en fait partie, sinon le plus
    ancien), reprend pseudo/BAC si l'appareil n'en a pas, remet curseur et
    `pubindex` à zéro (republication sous le nouvel uid) ;
  - **automatique** dans `ensureIdentityNow` quand `share.recoveryKeyUid`
    (uid pour lequel la clé a été présentée) ≠ identité courante — c'est le
    cas après import d'une sauvegarde (`shareEngine.reload()` est appelé
    après `importData`). Un appareil dont l'identité n'a pas changé ne
    re-présente JAMAIS sa clé : deux téléphones porteurs de la même clé ne
    se volent pas l'identité en boucle ;
  - **manuelle** : `shareEngine.restoreWithKey(key)` (`register: false` —
    une faute de frappe ne crée rien) depuis « J'avais déjà un compte »
    (écran d'amorçage de l'onglet Amis) ou Paramètres › Partage ;
  - le pull ne traite JAMAIS « je ne suis pas dans la liste » comme une
    exclusion tant que la clé n'a pas été présentée pour l'identité
    courante (`_recoveryPending`) — il la présente d'abord ; seule une
    erreur réseau reporte, toute autre issue = vraie exclusion.
  - Une personne qui a réinstallé SANS sa clé se répare côté serveur :
    `select admin.merge_user('<ancien uuid>', '<nouvel uuid>');`
    (cf. `docs/PARTAGE-SETUP.md` § Administration).
- **Rôle de créateur toujours tenu** : `admin.ensure_group_creator` (appelé
  par `leave_group`, `remove_member`, `join_group`, `admin.remove_user`)
  passe le rôle au membre le plus ancien parmi les actifs des 30 derniers
  jours quand `created_by` n'est plus membre (le créateur part, est purgé).
  `created_by` NULL (groupe historique) reste inchangé.
- **Activité des membres** : `group_members.last_seen_at`, posé par la RPC
  `touch_member` (au plus 1×/6 h par appareil, après un pull sain ; 1×/h
  côté serveur). Lu UNIQUEMENT par l'administration (`admin.members`).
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
    `share_history: false` et `share_bac: false` sans poids ni sexe
    (`effectiveShareBac`) : sans boissons, le taux est incalculable. Le réglage
    BAC est conservé et revient avec l’historique. Réactiver = index vide ⇒
    tout le catalogue repart.
  - *Hors ligne* : le retrait est une entrée de `shareOutbox` (persistante),
    vidée par le prochain `flushOutbox` (pull au premier plan, retry) ; le
    profil non publié est réparé au pull suivant (`profileNeedsRepublish`
    compare aussi `shareHistory`).
  - *Côté serveur* : une tombstone ne garde que uid, groupe, auteur,
    `deleted` et `updated_at` (`scrubTombstone` / `scrubTombstoneRow`) — vrai
    aussi pour une simple suppression de boisson. *Chez les autres* : le pull
    supprime ces uid du `sharedPool`.
  - *Dépendances* : sans historique, la fiche ami, Comparer et le classement
    n’ont aucune donnée pour ce membre ; ils l’indiquent (« Historique non
    partagé » dans la liste et le classement — non classé —, note dans la
    fiche ami et Comparer) au lieu d’afficher des zéros. Pas d’agrégats
    envoyés à la place.
  - *Compatibilité* : colonne `shared_profiles.share_history` (schema.sql).
    Le pull lit `select('*')` et `setProfile` réessaie sans la colonne si le
    backend ne la connaît pas encore : rien ne casse avant la migration.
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
