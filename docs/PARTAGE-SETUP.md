# Partage entre amis — Configuration

La fonctionnalité « Amis » fonctionne **sans rien configurer** en mode
démonstration (`mock`) : des amis fictifs sont simulés en local. Pour le
partage **réel** entre appareils, branche un projet Supabase (gratuit, UE).

## 1. Créer le projet Supabase
1. Va sur https://supabase.com → **New project**.
2. Choisis une **région UE** (ex. *Frankfurt / eu-central-1*) — important pour
   le RGPD (données de santé).
3. Note le mot de passe de la base (non utilisé côté app, mais requis à la
   création).

## 2. Configurer les comptes (Authentication)
Le partage et la sauvegarde en ligne exigent un **compte** : Google (et
autres fournisseurs) ou e-mail + mot de passe. Sans compte, l'app reste
utilisable en local.

**a. URL de l'app** — *Authentication → URL Configuration* :
- **Site URL** : l'adresse Netlify de l'app (ex. `https://alconote.netlify.app`).
- **Redirect URLs** : ajoute la même adresse suivie de `/**`
  (ex. `https://alconote.netlify.app/**`). Sans elle, le retour depuis Google
  ou depuis un lien reçu par e-mail est refusé.

**b. E-mail + mot de passe** — *Authentication → Providers → Email* : activé
par défaut. Le serveur d'e-mails gratuit de Supabase n'envoie qu'à quelques
adresses (membres de l'équipe du projet) et très peu par heure. Deux options :
- **simple** : désactive **Confirm email** — l'inscription est immédiate, mais
  « mot de passe oublié » n'enverra rien à tes amis ;
- **complet** : branche un service d'envoi (*Authentication → Emails → SMTP
  Settings*, ex. Resend, Brevo — offres gratuites) et laisse la confirmation.

**c. Google** (~10 min) :
1. https://console.cloud.google.com → crée un projet → *APIs & Services →
   OAuth consent screen* : type **External**, nom « AlcoNote », ton e-mail,
   puis **Publish app** (sinon seuls les testeurs déclarés peuvent se connecter).
2. *Credentials → Create credentials → OAuth client ID* → **Web application** :
   - *Authorized JavaScript origins* : l'adresse Netlify de l'app ;
   - *Authorized redirect URIs* : `https://<ref>.supabase.co/auth/v1/callback`
     (la valeur exacte est affichée dans Supabase, étape 3).
3. Supabase → *Authentication → Providers → Google* : active, colle le
   **Client ID** et le **Client secret**, enregistre.

**d. Autres fournisseurs** (Apple, Microsoft, Facebook, GitHub, Discord) :
active-les de la même façon dans Supabase, puis ajoute leur id dans
`AUTH_PROVIDERS` (`js/share-config.js`, ex. `['google', 'apple']`). Apple
exige un compte Apple Developer payant.

**e. Anciens comptes anonymes** — *Providers → Anonymous* : **laisse-le
activé** tant que tous les membres n'ont pas créé leur compte (l'app n'en crée
plus de nouveaux, mais les sessions existantes s'en servent). Chaque ancien
membre voit dans l'onglet Amis « Crée ton compte pour garder ton groupe » :
en se connectant, son groupe, son rôle et ses boissons partagées passent sur
son compte (`start_account_link` / `finish_account_link`). Quand
`admin.members` n'affiche plus que des `has_account = true`, tu peux le
désactiver.

## 3. Créer les tables et les règles de sécurité
**SQL Editor → New query** : colle le contenu de
[`supabase/schema.sql`](../supabase/schema.sql) puis **Run**.
Cela crée les tables (`groups`, `group_members`, `invites`, `shared_drinks`,
`shared_profiles`, `personal_backups`, `personal_backup_records`,
`account_links`), les règles **RLS**,
les fonctions `create_group` / `join_group` / `leave_group` /
`finish_account_link` / `delete_my_account`… et le
schéma privé `admin` (cf. § Administration). Le script est idempotent : à
chaque mise à jour de l'app qui le modifie, **ré-exécute-le en entier**.

## 4. Récupérer les clés
**Project Settings → API** :
- **Project URL** (ex. `https://xxxx.supabase.co`)
- **anon public** key

> La clé `anon` est **publique** par conception (protégée par les règles RLS) :
> OK de la committer. Ne mets **jamais** la clé `service_role` côté client.

## 5. Renseigner l'app
Édite [`js/share-config.js`](../js/share-config.js) :
```js
window.SHARE_CONFIG = {
  TRANSPORT: 'supabase',
  SUPABASE_URL: 'https://xxxx.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi...',
  AUTH_PROVIDERS: ['google'],
  PULL_INTERVAL_MS: 10 * 60 * 1000,
};
```
Le SDK Supabase est chargé automatiquement à la demande (rien à ajouter).

## 6. Utiliser
1. Recharge l'app (un nouveau service worker s'active — la version affichée
   en pied des Paramètres change).
2. **Paramètres** (menu en haut à gauche) → **Compte** : connecte-toi (ou
   directement depuis l'onglet **Amis**). Puis section **Partage entre amis** :
   active le partage, choisis un **pseudo**, puis **Créer un groupe**.
3. Partage le **code d'invitation** (Paramètres › Partage : un tap le copie ;
   s'il manque, il est re-demandé au serveur). Tes amis le saisissent dans
   l'onglet **Amis** → *Rejoindre*. La casse, le tiret et les espaces n'ont
   aucune importance : `abcd efgh` vaut `ABCD-EFGH`. Les invitations
   **n'expirent pas** — si « rejoindre » échouait avant, ré-exécute
   `supabase/schema.sql` en entier (il dépérime les invitations existantes et
   ajoute la fonction `ensure_invite`).
4. (Optionnel) Active **Partager mon alcoolémie** pour que tes amis voient ton
   BAC en direct : partage poids, sexe, taille, date de naissance, heure de fin
   des boissons, repas proches et élimination calibrée, pour que chacun voie
   exactement la même courbe. **Ré-exécute `supabase/schema.sql`** pour créer
   ces colonnes (l'app fonctionne sans, avec une courbe approchée chez les amis).
5. **Historique détaillé** et **Notes** (activés par défaut) se coupent
   séparément. Pour que les autres voient « Historique non partagé », la
   colonne `shared_profiles.share_history` doit exister : ré-exécute
   `supabase/schema.sql` (l’app reste compatible sans elle, mais l’indication
   n’apparaît alors pas chez les autres). La colonne `share_ratings` (3.61.13)
   se crée de la même façon : sans elle, des notes retirées seules repartent
   depuis un nouveau téléphone.

## Réinstallation, nouveau téléphone
Tout est lié au **compte** : après une réinstallation, il suffit de se
reconnecter (Paramètres › Compte ou onglet Amis). Groupe, rôle d'admin et
journal reviennent seuls — le journal est restauré depuis la **sauvegarde en
ligne**, envoyée automatiquement une minute après chaque modification et
quand l'app passe en arrière-plan. Depuis la 3.54.0 elle est
**différentielle** (`personal_backup_records`, un enregistrement par
boisson, catégorie, note, réglage ou événement : seuls les changements
partent) ; l'ancienne ligne unique `personal_backups` sert jusqu'au premier
envoi complet. **Ré-exécute `supabase/schema.sql`** avant de publier cette
version : sans la table et la fonction `backup_summary`, l'app continue
d'envoyer et de restaurer l'ancienne ligne, mais chaque envoi différentiel
échoue (« Dernière sauvegarde » ne progresse plus). Si le téléphone contient
déjà un autre journal, l'app demande avant de le remplacer.

La sauvegarde est stockée **en clair** dans la base (protégée par la RLS :
chaque compte ne lit que la sienne). En tant qu'administrateur du projet
Supabase, tu peux techniquement la lire.

## Administration (voir, réparer, purger les membres)
Tout se fait dans **Supabase › SQL Editor** (tu y es `postgres` ; rien de
ceci n'est accessible depuis l'app). Le schéma `admin` est aussi visible dans
**Table Editor** (menu déroulant *schema* en haut à gauche → `admin`).

**Voir tous les membres et leur activité :**
```sql
select pseudo, is_creator, days_inactive, last_activity_at, drinks_count,
       last_drink_at, has_account, user_id, group_id
  from admin.members
 order by days_inactive desc;
```
`last_activity_at` = le plus récent de : dernier passage dans l'app,
dernière boisson publiée, dernière modif du profil, dernière connexion.
(Le « dernier passage » n'est mesuré qu'à partir de cette version : un
membre qui n'a pas encore mis l'app à jour apparaît selon ses autres
signaux.)

**Purger les inactifs** (simulation d'abord, puis pour de vrai) :
```sql
select * from admin.purge_inactive(90);                      -- aperçu, ne supprime rien
select * from admin.purge_inactive(90, p_dry_run => false);  -- supprime
```
**Bannis d'un groupe** (le créateur les gère aussi dans l'app :
Amis › Administration du groupe) :
```sql
select * from public.group_bans order by banned_at desc;
```

**Supprimer une personne de partout** (données partagées, appartenances,
sauvegarde, compte — irréversible, à ne pas confondre avec Expulser) :
`select admin.remove_user('<user_id>');`
Si elle était admin d'un groupe, le rôle passe automatiquement au membre
actif le plus ancien.

**Réparer quelqu'un qui a créé un second compte** (il apparaît deux fois :
l'ancien inactif et le nouveau) :
```sql
select admin.merge_user('<ancien user_id>', '<nouveau user_id>');
```

**Comptes anonymes sans groupe** (réinstallations abandonnées…) :
```sql
select * from admin.orphan_accounts order by created_at;
```
Ils sont aussi listés dans **Authentication › Users** (filtre *Anonymous*),
d'où on peut les supprimer.

## Sécurité & vie privée
- Jamais de **GPS** ni de code-barres partagés avec le groupe.
- Le **profil** (poids, sexe, taille, date de naissance, élimination calibrée),
  l'heure de fin des boissons et les repas proches ne partent que si tu actives
  explicitement le BAC. Les vomis et les mesures d'éthylotest, jamais.
- **Proximité** (option éteinte par défaut) : la position arrondie à ~100 m est
  déposée à l'ajout d'une boisson, ne sert plus après une heure et n'est lisible
  par aucun membre (`nearby_friends` ne renvoie que qui et quand). Toi, qui
  administres la base, peux techniquement lire `proximity_positions`.
- **Quitter le groupe** efface tes données partagées côté serveur et purge le
  cache local des amis.
- Les données des amis vivent dans une table locale **séparée et en lecture
  seule** ; elles ne touchent jamais tes propres données.
- Pense à publier une **politique de confidentialité** (hébergement UE,
  consentement, droit à l'effacement) avant une diffusion publique.
