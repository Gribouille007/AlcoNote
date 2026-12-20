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

## 2. Activer l'authentification anonyme
**Authentication → Providers → Anonymous** : activer.
(Chaque utilisateur reçoit une identité anonyme, sans email.)

## 3. Créer les tables et les règles de sécurité
**SQL Editor → New query** : colle le contenu de
[`supabase/schema.sql`](../supabase/schema.sql) puis **Run**.
Cela crée les tables (`groups`, `group_members`, `invites`, `shared_drinks`,
`shared_profiles`, `member_recovery`), les règles **RLS**, les fonctions
`create_group` / `join_group` / `leave_group` / `claim_identity`… et le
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
  PULL_INTERVAL_MS: 10 * 60 * 1000,
};
```
Le SDK Supabase est chargé automatiquement à la demande (rien à ajouter).

## 6. Utiliser
1. Recharge l'app (un nouveau service worker s'active — la version affichée
   en pied des Paramètres change).
2. **Paramètres** (menu en haut à gauche) → section **Partage entre amis** :
   active le partage, choisis un **pseudo**, puis **Créer un groupe**.
3. Partage le **code d'invitation** (Paramètres › Partage : un tap le copie ;
   s'il manque, il est re-demandé au serveur). Tes amis le saisissent dans
   l'onglet **Amis** → *Rejoindre*. La casse, le tiret et les espaces n'ont
   aucune importance : `abcd efgh` vaut `ABCD-EFGH`. Les invitations
   **n'expirent pas** — si « rejoindre » échouait avant, ré-exécute
   `supabase/schema.sql` en entier (il dépérime les invitations existantes et
   ajoute la fonction `ensure_invite`).
4. (Optionnel) Active **Partager mon alcoolémie** pour que tes amis voient ton
   BAC en direct (partage poids + sexe).
5. **Historique détaillé** et **Notes** (activés par défaut) se coupent
   séparément. Pour que les autres voient « Historique non partagé », la
   colonne `shared_profiles.share_history` doit exister : ré-exécute
   `supabase/schema.sql` (l’app reste compatible sans elle, mais l’indication
   n’apparaît alors pas chez les autres).

## Réinstallation : garder son groupe et son rôle
L'identité de chacun est un compte **anonyme** lié au stockage du téléphone :
désinstaller l'app l'efface. Pour la retrouver, chaque appareil possède une
**clé de récupération** (Paramètres › Partage › *Clé de récupération*, un tap
la copie). Après réinstallation :
- **avec une sauvegarde** (Paramètres › Importer) : rien à faire, la clé est
  dans la sauvegarde — groupe, rôle d'admin et historique reviennent seuls ;
- **sans sauvegarde** : onglet Amis › *J'avais déjà un compte — restaurer
  avec ma clé* (ou Paramètres › Partage › *Restaurer avec une clé*).
- **ni l'un ni l'autre** : la personne rejoint avec le code d'invitation, puis
  l'admin fusionne ses deux identités (§ Administration, « Réparer »).

## Administration (voir, réparer, purger les membres)
Tout se fait dans **Supabase › SQL Editor** (tu y es `postgres` ; rien de
ceci n'est accessible depuis l'app). Le schéma `admin` est aussi visible dans
**Table Editor** (menu déroulant *schema* en haut à gauche → `admin`).

**Voir tous les membres et leur activité :**
```sql
select pseudo, is_creator, days_inactive, last_activity_at, drinks_count,
       last_drink_at, has_recovery_key, user_id, group_id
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

**Supprimer une personne de partout** (données partagées, appartenances, clé,
compte — irréversible, à ne pas confondre avec Expulser) :
`select admin.remove_user('<user_id>');`
Si elle était admin d'un groupe, le rôle passe automatiquement au membre
actif le plus ancien.

**Réparer quelqu'un qui a réinstallé sans sa clé** (il apparaît deux fois :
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
- Jamais de **GPS** ni de code-barres partagés.
- Le **poids/sexe** ne partent que si tu actives explicitement le BAC.
- **Quitter le groupe** efface tes données partagées côté serveur et purge le
  cache local des amis.
- Les données des amis vivent dans une table locale **séparée et en lecture
  seule** ; elles ne touchent jamais tes propres données.
- Pense à publier une **politique de confidentialité** (hébergement UE,
  consentement, droit à l'effacement) avant une diffusion publique.
