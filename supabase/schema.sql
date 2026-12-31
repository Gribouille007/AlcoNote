-- AlcoNote — Schéma Supabase pour le partage entre amis.
-- À exécuter dans Supabase › SQL Editor (région UE).
-- Idempotent : ré-exécutable sans casse.
--
-- Sécurité : Row-Level Security (RLS) sur toutes les tables. L'adhésion à un
-- groupe se fait UNIQUEMENT via la fonction join_group() (SECURITY DEFINER),
-- jamais par écriture directe dans group_members — ce qui ferme la faille
-- « n'importe qui se rajoute à n'importe quel groupe ».

-- ── Tables ────────────────────────────────────────────────────────────────
create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text,
  created_by  uuid,
  created_at  timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id     uuid not null references public.groups(id) on delete cascade,
  user_id      uuid not null,
  display_name text,
  joined_at    timestamptz not null default now(),
  primary key (group_id, user_id)
);
-- Dernière activité connue du membre (posée par touch_member, au plus une
-- fois par heure) : sert UNIQUEMENT à l'administration (vue admin.members,
-- purge des inactifs). Jamais lue par l'app.
alter table public.group_members add column if not exists last_seen_at timestamptz;

create table if not exists public.invites (
  token       text primary key,
  group_id    uuid not null references public.groups(id) on delete cascade,
  created_by  uuid,
  expires_at  timestamptz,
  max_uses    int  not null default 50,
  uses        int  not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.shared_drinks (
  uid             text primary key,
  group_id        uuid not null references public.groups(id) on delete cascade,
  author_id       uuid not null,
  ts_utc          bigint,
  "date"          text,
  "time"          text,
  name            text,
  quantity        numeric,
  unit            text,
  quantity_in_cl  numeric,
  alcohol_content numeric,
  category        text,
  rating          int,
  updated_at      bigint not null,
  deleted         boolean not null default false
);
-- Ce qui façonne la courbe d'alcoolémie en plus de la boisson, publié
-- seulement par qui partage son alcoolémie : heure de fin (ms ; 0 = boisson en
-- cours, NULL = inconnue ou non partagée) et repas proches
-- ([{type: 'meal'|'snack', at: ms}]). Sans eux, les amis calculaient une autre
-- courbe que celle de l'intéressé.
alter table public.shared_drinks
  add column if not exists ended_at bigint,
  add column if not exists meals    jsonb;
-- Pagination « keyset » du pull : (updated_at, uid) croissants. Couvre aussi
-- les requêtes sur (group_id, updated_at) : l'ancien index sur ces deux seules
-- colonnes faisait doublon.
create index if not exists shared_drinks_group_updated_uid_idx
  on public.shared_drinks (group_id, updated_at, uid);
drop index if exists public.shared_drinks_group_updated_idx;
-- Boissons d'un auteur (quitter, expulser, bannir, fusion d'identités).
create index if not exists shared_drinks_author_idx
  on public.shared_drinks (author_id);

-- Horodatage SERVEUR de chaque écriture. Le pull incrémental des amis avance
-- un curseur sur updated_at : avec l'horloge du téléphone qui publie, un
-- appareil en retard (ou un envoi lent) écrivait SOUS le curseur des autres
-- et sa boisson n'était jamais vue — le taux d'alcoolémie affiché chez les
-- amis différait du sien. L'horloge du serveur est commune à tous ; le client
-- relit en plus les 10 dernières minutes à chaque pull (PULL_OVERLAP_MS).
--
-- Le même trigger NETTOIE la ligne au lieu de la refuser : une valeur
-- aberrante (nom de 10 Mo, degré à 400 %, note à 99) est tronquée / bornée.
-- Un CHECK la rejetterait, et un seul envoi rejeté bloque TOUTE la file
-- d'envoi du membre (flushOutbox réessaie en boucle) : ses boissons
-- suivantes ne seraient plus jamais partagées. Les bornes sont larges : une
-- saisie normale n'est jamais modifiée.
-- Borne v dans [lo, hi] en laissant NULL intact. least/greatest ne
-- conviennent PAS seuls : ils ignorent NULL, donc greatest(NULL, 0) vaut 0
-- (une note ou un poids « inconnu » devenait 0).
create or replace function public.clamp(v numeric, lo numeric, hi numeric)
returns numeric language sql immutable
set search_path = public
as $$
  select case when v is null then null else least(greatest(v, lo), hi) end;
$$;

create or replace function public.stamp_shared_drink()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at      := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  new.name            := left(new.name, 200);
  new.category        := left(new.category, 100);
  new.unit            := left(new.unit, 20);
  new."date"          := left(new."date", 20);
  new."time"          := left(new."time", 20);
  new.quantity        := public.clamp(new.quantity, 0, 100000);
  new.quantity_in_cl  := public.clamp(new.quantity_in_cl, 0, 100000);
  new.alcohol_content := public.clamp(new.alcohol_content, 0, 100);
  new.rating          := public.clamp(new.rating, 0, 5);
  -- Hors bornes = inconnue (et surtout pas 0 : « en cours »).
  if new.ended_at not between 0 and 4102444800000 then new.ended_at := null; end if;
  if jsonb_typeof(new.meals) is distinct from 'array' or length(new.meals::text) > 4000 then new.meals := null; end if;
  return new;
end;
$$;
drop trigger if exists shared_drinks_stamp on public.shared_drinks;
create trigger shared_drinks_stamp
  before insert or update on public.shared_drinks
  for each row execute function public.stamp_shared_drink();

create table if not exists public.shared_profiles (
  user_id      uuid not null,
  group_id     uuid not null references public.groups(id) on delete cascade,
  display_name text,
  share_enabled boolean not null default true,
  share_bac    boolean not null default false,
  bac_weight   numeric,
  bac_gender   text,
  updated_at   bigint not null,
  primary key (user_id, group_id)
);
-- Choix « Historique détaillé » (Paramètres › Partage). false = le membre ne
-- publie aucune boisson : les autres affichent « Historique non partagé ».
-- Les clients tolèrent un backend où la colonne manque encore.
alter table public.shared_profiles
  add column if not exists share_history boolean not null default true;
-- Choix « Notes ». Les notes elles-mêmes sont déjà retirées des boissons ; la
-- colonne le retient pour le prochain téléphone du même compte.
alter table public.shared_profiles
  add column if not exists share_ratings boolean not null default true;
-- Reste du profil utilisé par le calcul (équation de Watson, élimination
-- calibrée), publié seulement par qui partage son alcoolémie. `bac_beta`
-- renseigné = profil complet : la courbe des amis est exactement la sienne.
alter table public.shared_profiles
  add column if not exists bac_height     numeric,
  add column if not exists bac_birth_date text,
  add column if not exists bac_beta       numeric;
create index if not exists shared_profiles_group_idx
  on public.shared_profiles (group_id);

-- Même principe que stamp_shared_drink : on borne, on ne rejette pas.
create or replace function public.clean_shared_profile()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.display_name := left(new.display_name, 100);
  new.bac_gender   := left(new.bac_gender, 20);
  new.bac_weight   := public.clamp(new.bac_weight, 0, 1000);
  new.bac_height   := public.clamp(new.bac_height, 0, 1000);
  new.bac_beta     := public.clamp(new.bac_beta, 0, 1000);
  new.bac_birth_date := left(new.bac_birth_date, 10);
  return new;
end;
$$;
drop trigger if exists shared_profiles_clean on public.shared_profiles;
create trigger shared_profiles_clean
  before insert or update on public.shared_profiles
  for each row execute function public.clean_shared_profile();

-- ── Privilèges de table (RLS filtre ENSUITE les lignes) ────────────────────
-- Les rôles anon/authenticated reçoivent normalement ces droits par défaut sur
-- le schéma public, mais on les pose EXPLICITEMENT : sans GRANT, PostgREST
-- renvoie « permission denied for table … » même quand les policies RLS sont
-- correctes (cause classique de « aucune donnée partagée »). RLS reste la vraie
-- barrière de sécurité ligne-à-ligne (les écritures interdites restent bloquées
-- faute de policy INSERT/UPDATE correspondante).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.groups, public.group_members, public.invites,
  public.shared_drinks, public.shared_profiles
  to anon, authenticated;

-- ── Helper : appartenance au groupe ────────────────────────────────────────
create or replace function public.is_member(gid uuid)
returns boolean
language sql security definer stable
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid()
  );
$$;

-- ── RLS ────────────────────────────────────────────────────────────────────
alter table public.groups          enable row level security;
alter table public.group_members   enable row level security;
alter table public.invites         enable row level security;
alter table public.shared_drinks   enable row level security;
alter table public.shared_profiles enable row level security;

-- groups : lecture réservée aux membres ; pas d'écriture directe (RPC only).
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select using (public.is_member(id));

-- group_members : un membre voit ses co-membres. Aucune écriture directe :
-- quitter passe par leave_group (qui purge aussi mes boissons et mon profil,
-- et transmet le rôle de créateur). L'ancienne policy members_delete_self
-- permettait de contourner tout ça.
drop policy if exists members_select on public.group_members;
create policy members_select on public.group_members
  for select using (public.is_member(group_id));
drop policy if exists members_delete_self on public.group_members;

-- invites : visibles par les membres du groupe (création via RPC).
drop policy if exists invites_select on public.invites;
create policy invites_select on public.invites
  for select using (public.is_member(group_id));

-- shared_drinks : lecture = membres ; écriture = auteur membre uniquement.
-- L'UPDATE re-vérifie l'appartenance sur la ligne MODIFIÉE : sans ça, un
-- auteur pouvait réécrire group_id vers un groupe dont il n'est pas membre
-- (injection de boissons chez des inconnus).
-- `(select auth.uid())` : évalué une fois par requête, pas une fois par ligne.
drop policy if exists drinks_select on public.shared_drinks;
create policy drinks_select on public.shared_drinks
  for select using (public.is_member(group_id));
drop policy if exists drinks_insert on public.shared_drinks;
create policy drinks_insert on public.shared_drinks
  for insert with check (author_id = (select auth.uid()) and public.is_member(group_id));
drop policy if exists drinks_update on public.shared_drinks;
create policy drinks_update on public.shared_drinks
  for update using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and public.is_member(group_id));
drop policy if exists drinks_delete on public.shared_drinks;
create policy drinks_delete on public.shared_drinks
  for delete using (author_id = (select auth.uid()));

-- shared_profiles : lecture = membres ; écriture = soi-même, dans un groupe
-- dont on est membre (même raison que drinks_update).
drop policy if exists profiles_select on public.shared_profiles;
create policy profiles_select on public.shared_profiles
  for select using (public.is_member(group_id));
drop policy if exists profiles_upsert on public.shared_profiles;
create policy profiles_upsert on public.shared_profiles
  for insert with check (user_id = (select auth.uid()) and public.is_member(group_id));
drop policy if exists profiles_update on public.shared_profiles;
create policy profiles_update on public.shared_profiles
  for update using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_member(group_id));

-- ── Codes d'invitation ─────────────────────────────────────────────────────
-- Forme canonique d'un code : MAJUSCULES sans séparateur. Un code se transmet
-- à l'oral, par SMS, en copier-coller : « ab12-cd34 », « AB12 CD34 » et
-- « AB12CD34 » désignent LE MÊME code. Toute comparaison passe par ici (côté
-- client comme côté serveur) — sinon un tiret oublié = « code invalide ».
create or replace function public.normalize_invite_code(raw text)
returns text language sql immutable
set search_path = public
as $$
  select upper(regexp_replace(coalesce(raw, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Recherche indexée d'un invite par code normalisé (non unique : deux codes
-- distincts ne peuvent pas se normaliser pareil en pratique, et un index
-- unique ferait échouer la migration sur une base historique douteuse).
create index if not exists invites_token_norm_idx
  on public.invites (public.normalize_invite_code(token));
create index if not exists invites_group_idx on public.invites (group_id);

-- Génère un code lisible (sans I/O/0/1), format XXXX-XXXX. Tirage
-- cryptographique (pgcrypto) : random() est prévisible. 256 est un multiple
-- de 32, donc `octet % 32` reste uniforme sur l'alphabet.
create or replace function public.gen_invite_code()
returns text language sql volatile
set search_path = public
as $$
  with picked as (
    select string_agg(
             substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b.bytes, i) % 32 + 1, 1),
             '' order by i) as t
    from (select extensions.gen_random_bytes(8) as bytes) b, generate_series(0, 7) i
  )
  select substr(t, 1, 4) || '-' || substr(t, 5, 4) from picked;
$$;

-- ── Migration : les invitations ne périment plus ───────────────────────────
-- Un code d'invitation est le SEUL moyen d'entrer dans un groupe et l'app
-- n'offrait aucun moyen d'en régénérer un : une expiration (30 j) ou un
-- compteur d'usages épuisé rendait le groupe DÉFINITIVEMENT inaccessible
-- (« rejoindre ne marche plus du tout »). On lève les deux limites, ici pour
-- les groupes existants et plus bas dans create_group pour les nouveaux.
alter table public.invites alter column max_uses set default 1000000000;
update public.invites
   set expires_at = null,
       max_uses   = greatest(max_uses, 1000000000)
 where expires_at is not null or max_uses < 1000000000;

-- ── Schéma admin (invisible depuis l'app) ──────────────────────────────────
-- PostgREST n'expose que le schéma `public` : rien de ce qui vit dans `admin`
-- n'est appelable avec la clé anon. On révoque en plus explicitement tous les
-- droits (défense en profondeur). Usage : Supabase › SQL Editor (rôle
-- postgres) — cf. docs/PARTAGE-SETUP.md § Administration.
create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;

-- ── Comptes (remplacent les clés de récupération) ──────────────────────────
-- Un membre a désormais un VRAI compte (Google, Apple… ou e-mail + mot de
-- passe) : se reconnecter après une réinstallation redonne le même uid, donc
-- le même groupe et le même rôle. Les anciens comptes ANONYMES rejoignent
-- leur compte via un ticket à usage unique (start/finish_account_link).
-- Ancien mécanisme de clé : retiré (la vue admin.members, qui le lisait, est
-- recréée plus bas).
drop view if exists admin.members;
drop function if exists public.claim_identity(text, boolean);
drop function if exists public.recovery_key_hash(text);
drop table if exists public.member_recovery;

-- Vrai compte (pas une session anonyme). SECURITY DEFINER : le rôle client
-- ne lit pas auth.users. Utilisée par la RLS de personal_backups.
create or replace function public.account_is_permanent()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from auth.users
                  where id = auth.uid() and not coalesce(is_anonymous, false));
$$;

-- Sauvegarde personnelle complète (le JSON de l'export) : UNE ligne par
-- compte, remplacée à chaque envoi. Lisible et modifiable par son seul
-- propriétaire, et seulement avec un vrai compte. Supprimée avec le compte.
create table if not exists public.personal_backups (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data       jsonb not null,
  drinks     int not null default 0,
  updated_at timestamptz not null default now(),
  constraint personal_backups_size check (pg_column_size(data) <= 20 * 1024 * 1024)
);
alter table public.personal_backups enable row level security;
revoke all on public.personal_backups from anon, authenticated;
grant select, insert, update, delete on public.personal_backups to authenticated;
drop policy if exists personal_backups_own on public.personal_backups;
create policy personal_backups_own on public.personal_backups for all to authenticated
  using (user_id = (select auth.uid()) and public.account_is_permanent())
  with check (user_id = (select auth.uid()) and public.account_is_permanent());
-- Horodatage SERVEUR (l'horloge du téléphone peut mentir).
create or replace function public.personal_backups_stamp()
returns trigger language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists personal_backups_stamp on public.personal_backups;
create trigger personal_backups_stamp
  before insert or update on public.personal_backups
  for each row execute function public.personal_backups_stamp();

-- Sauvegarde DIFFÉRENTIELLE (cahier v4 § 6) : un enregistrement par ligne du
-- journal (boisson, catégorie, note, réglage, événement), envoyé seulement
-- quand il change. `deleted` = suppression (pierre tombale). `hash` :
-- empreinte calculée par le client, base du contrôle de cohérence
-- (backup_summary). Même règle d'accès que personal_backups ; supprimé avec
-- le compte. Le premier envoi complet se signale par l'enregistrement
-- (setting, '__complete') : avant lui, la restauration lit personal_backups.
create table if not exists public.personal_backup_records (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null,
  uid        text not null,
  payload    jsonb,
  hash       text not null default '',
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, uid),
  constraint personal_backup_records_kind
    check (kind in ('drink', 'category', 'rating', 'setting', 'event', 'person', 'calibration')),
  constraint personal_backup_records_uid check (length(uid) between 1 and 200),
  constraint personal_backup_records_hash check (hash ~ '^[0-9a-f]{0,64}$'),
  constraint personal_backup_records_size check (payload is null or pg_column_size(payload) <= 16 * 1024)
);
alter table public.personal_backup_records enable row level security;
revoke all on public.personal_backup_records from anon, authenticated;
grant select, insert, update, delete on public.personal_backup_records to authenticated;
drop policy if exists personal_backup_records_own on public.personal_backup_records;
create policy personal_backup_records_own on public.personal_backup_records for all to authenticated
  using (user_id = (select auth.uid()) and public.account_is_permanent())
  with check (user_id = (select auth.uid()) and public.account_is_permanent());
drop trigger if exists personal_backup_records_stamp on public.personal_backup_records;
create trigger personal_backup_records_stamp
  before insert or update on public.personal_backup_records
  for each row execute function public.personal_backups_stamp();

-- Résumé de MA sauvegarde : par type, nombre d'enregistrements vivants et
-- somme des 48 premiers bits de leurs empreintes modulo 2^48 (indépendant de
-- l'ordre ; même calcul que backupSummaryOf côté client). Invocateur : la RLS
-- s'applique (un compte anonyme ne voit rien).
create or replace function public.backup_summary()
returns json
language sql stable
set search_path = public
as $$
  select json_build_object(
    'complete', exists (select 1 from public.personal_backup_records
                         where user_id = auth.uid() and kind = 'setting'
                           and uid = '__complete' and not deleted),
    'updatedAt', (select max(updated_at) from public.personal_backup_records where user_id = auth.uid()),
    'kinds', coalesce((
      select json_object_agg(kind, json_build_object('count', n, 'sum', s))
        from (select kind, count(*) as n,
                     (sum(('x' || lpad(left(hash, 12), 16, '0'))::bit(64)::bigint) % 281474976710656)::text as s
                from public.personal_backup_records
               where user_id = auth.uid() and not deleted
               group by kind) t), '{}'::json));
$$;
revoke all on function public.backup_summary() from public, anon;
grant execute on function public.backup_summary() to authenticated;

-- Tickets de liaison : un compte anonyme (ancienne installation) dépose le
-- HASH d'un secret aléatoire juste avant la connexion ; le compte connecté
-- le présente ensuite pour reprendre groupes, rôle et boissons partagées.
-- Usage unique, valable 1 jour. RLS sans policy, aucun privilège client.
create table if not exists public.account_links (
  ticket_hash text primary key,
  anon_id     uuid not null unique,
  created_at  timestamptz not null default now()
);
alter table public.account_links enable row level security;
revoke all on public.account_links from anon, authenticated;

-- ── Bannissements ──────────────────────────────────────────────────────────
-- Expulser (remove_member) retire quelqu'un, qui peut revenir avec le code
-- d'invitation. Bannir l'en empêche : join_group refuse un uid banni, et
-- ban_member change le code du groupe (un banni qui recrée un compte
-- anonyme n'a plus de code valide). Le ban suit la personne si elle
-- est fusionné dans un autre compte (merge_user).
-- `display_name` = pseudo au moment du ban, pour la liste des bannis (le
-- profil du banni est supprimé).
create table if not exists public.group_bans (
  group_id     uuid not null references public.groups(id) on delete cascade,
  user_id      uuid not null,
  display_name text,
  banned_by    uuid,
  banned_at    timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_bans_user_idx on public.group_bans (user_id);
-- Comme account_links : RLS sans policy, aucun privilège client. Lecture
-- et écriture UNIQUEMENT via list_bans / ban_member / unban_member.
alter table public.group_bans enable row level security;
revoke all on public.group_bans from anon, authenticated;

-- Rôle de créateur toujours tenu par un MEMBRE : si `created_by` désigne
-- quelqu'un qui n'est plus dans le groupe, le rôle passe au membre le plus
-- ancien parmi les actifs des 30 derniers jours (à défaut, le plus ancien).
-- `created_by` NULL (groupe historique, « tout membre peut retirer ») et
-- groupe vide : inchangés.
create or replace function admin.ensure_group_creator(p_group_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare v_creator uuid; v_next uuid;
begin
  select created_by into v_creator from public.groups where id = p_group_id;
  if v_creator is null then return; end if;
  if exists (select 1 from public.group_members
              where group_id = p_group_id and user_id = v_creator) then
    return;
  end if;
  select user_id into v_next from public.group_members
   where group_id = p_group_id
   order by (last_seen_at > now() - interval '30 days') desc nulls last,
            joined_at asc
   limit 1;
  if v_next is not null then
    update public.groups set created_by = v_next where id = p_group_id;
  end if;
end;
$$;

-- Retire `p_user_id` du groupe et supprime ses données PARTAGÉES dans ce
-- groupe (boissons, profil). Ses données personnelles et son compte restent
-- intacts : s'il revient (expulsion), l'app republie tout son historique.
create or replace function admin.purge_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  delete from public.shared_drinks   where group_id = p_group_id and author_id = p_user_id;
  delete from public.shared_profiles where group_id = p_group_id and user_id   = p_user_id;
  delete from public.group_members   where group_id = p_group_id and user_id   = p_user_id;
  perform admin.ensure_group_creator(p_group_id);
end;
$$;

-- Droit d'administrer : le CRÉATEUR du groupe uniquement.
create or replace function admin.assert_group_creator(p_group_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.groups
                  where id = p_group_id and created_by = auth.uid()) then
    raise exception 'only the group creator can manage bans';
  end if;
end;
$$;

-- Fusionne l'identité `p_old` dans `p_new` : appartenances (date d'arrivée
-- d'origine conservée), rôle de créateur, invitations, profil (pseudo/BAC de
-- l'ancienne identité), boissons partagées. Le trigger
-- shared_drinks_stamp ré-horodate les boissons transférées : les autres
-- membres les re-tirent sous le nouvel auteur, et purgent l'ancien (parti de
-- la liste des membres). Appelée par finish_account_link, ou à la main depuis
-- le SQL Editor pour réparer un ami qui a recréé un autre compte :
--   select admin.merge_user('<ancien uuid>', '<nouvel uuid>');
create or replace function admin.merge_user(p_old uuid, p_new uuid)
returns int
language plpgsql security definer
set search_path = public
as $$
declare r record; n int := 0;
begin
  if p_old is null or p_new is null or p_old = p_new then return 0; end if;
  for r in select * from public.group_members where user_id = p_old loop
    insert into public.group_members (group_id, user_id, display_name, joined_at, last_seen_at)
      values (r.group_id, p_new, r.display_name, r.joined_at, now())
      on conflict (group_id, user_id) do update
        set joined_at    = least(public.group_members.joined_at, excluded.joined_at),
            last_seen_at = now();
    -- Le profil de l'ancienne identité (pseudo, partage BAC) remplace celui,
    -- souvent vide, créé par la nouvelle ; l'app republie ensuite le sien.
    if exists (select 1 from public.shared_profiles
                where group_id = r.group_id and user_id = p_old) then
      delete from public.shared_profiles where group_id = r.group_id and user_id = p_new;
      update public.shared_profiles set user_id = p_new
       where group_id = r.group_id and user_id = p_old;
    end if;
    n := n + 1;
  end loop;
  update public.shared_drinks set author_id  = p_new where author_id  = p_old;
  update public.groups        set created_by = p_new where created_by = p_old;
  update public.invites       set created_by = p_new where created_by = p_old;
  -- Un ban suit la personne : changer de compte ne lève pas le ban.
  insert into public.group_bans (group_id, user_id, display_name, banned_by, banned_at)
    select group_id, p_new, display_name, banned_by, banned_at
      from public.group_bans where user_id = p_old
    on conflict (group_id, user_id) do nothing;
  delete from public.group_bans where user_id = p_old;
  for r in select b.group_id from public.group_bans b
            join public.group_members m on m.group_id = b.group_id and m.user_id = p_new
           where b.user_id = p_new loop
    perform admin.purge_member(r.group_id, p_new);
  end loop;
  update public.group_bans set banned_by = p_new where banned_by = p_old;
  delete from public.shared_profiles where user_id = p_old;
  delete from public.group_members   where user_id = p_old;
  return n;
end;
$$;

-- Mes groupes, avec ce qu'il faut pour les ré-adopter sur un nouvel appareil
-- (créateur, code d'invitation valide, mon pseudo et mon choix BAC).
create or replace function public.my_groups()
returns json
language plpgsql stable security definer
set search_path = public
as $$
declare v json;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select coalesce(json_agg(json_build_object(
           'group_id',     gm.group_id,
           'created_by',   g.created_by,
           'display_name', sp.display_name,
           'share_bac',    sp.share_bac,
           'invite_code',  (select i.token from public.invites i
                             where i.group_id = gm.group_id
                               and (i.expires_at is null or i.expires_at > now())
                               and i.uses < i.max_uses
                             order by i.created_at desc limit 1)
         ) order by gm.joined_at), '[]'::json)
    into v
    from public.group_members gm
    join public.groups g on g.id = gm.group_id
    left join public.shared_profiles sp
      on sp.group_id = gm.group_id and sp.user_id = gm.user_id
   where gm.user_id = auth.uid();
  return v;
end;
$$;

-- 1re étape de la liaison, depuis la session ANONYME : dépose le hash du
-- ticket (≥ 32 caractères, tiré au hasard par l'app). Un nouveau ticket
-- remplace le précédent.
create or replace function public.start_account_link(p_ticket text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if public.account_is_permanent() then raise exception 'already an account'; end if;
  if length(coalesce(p_ticket, '')) < 32 then raise exception 'invalid ticket'; end if;
  delete from public.account_links where anon_id = auth.uid() or created_at < now() - interval '1 day';
  insert into public.account_links (ticket_hash, anon_id)
    values (encode(sha256(convert_to(p_ticket, 'UTF8')), 'hex'), auth.uid());
end;
$$;

-- 2e étape, depuis le VRAI compte : consomme le ticket et fusionne l'ancienne
-- identité anonyme dans la mienne (appartenances, rôle, boissons partagées),
-- puis supprime le compte anonyme devenu vide. Renvoie mes groupes.
create or replace function public.finish_account_link(p_ticket text)
returns json
language plpgsql security definer
set search_path = public
as $$
declare v_anon uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.account_is_permanent() then raise exception 'account required'; end if;
  delete from public.account_links
   where ticket_hash = encode(sha256(convert_to(coalesce(p_ticket, ''), 'UTF8')), 'hex')
     and created_at > now() - interval '1 day'
  returning anon_id into v_anon;
  if v_anon is null then raise exception 'invalid ticket'; end if;
  if v_anon <> auth.uid()
     and exists (select 1 from auth.users where id = v_anon and coalesce(is_anonymous, false)) then
    perform admin.merge_user(v_anon, auth.uid());
    begin
      delete from auth.users where id = v_anon;
    exception when insufficient_privilege then null;  -- reste en compte orphelin
    end;
  end if;
  return public.my_groups();
end;
$$;

-- Supprime MON compte : données partagées, sauvegarde, puis le compte
-- lui-même (le rôle de créateur passe au membre suivant).
create or replace function public.delete_my_account()
returns void
language plpgsql security definer
set search_path = public
as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'not authenticated'; end if;
  delete from public.personal_backups where user_id = v;
  delete from public.personal_backup_records where user_id = v;
  perform admin.remove_user(v);
end;
$$;

-- « Je suis encore là » : horodate ma dernière activité dans le groupe, au
-- plus une fois par heure (l'app l'appelle elle-même au plus toutes les 6 h).
create or replace function public.touch_member(p_group_id uuid)
returns void
language sql security definer
set search_path = public
as $$
  update public.group_members set last_seen_at = now()
   where group_id = p_group_id and user_id = auth.uid()
     and (last_seen_at is null or last_seen_at < now() - interval '1 hour');
$$;

-- ── Proximité : « Tu es avec Paul ? » ───────────────────────────────────────
-- Option désactivée par défaut. À l'ajout d'une boisson, le téléphone dépose
-- sa position ARRONDIE (3 décimales, ~100 m) ; à moins d'1 km d'un membre qui a
-- fait de même dans l'heure, les DEUX reçoivent la même question. Les tables
-- n'ont ni policy ni privilège client : aucune requête de l'app ne peut lire
-- une position, la fonction ne renvoie que « qui » et « quand ».
create table if not exists public.proximity_positions (
  group_id uuid not null,
  user_id  uuid not null,
  lat      numeric(6, 3),   -- NULL : option coupée (la ligne garde la limite de débit)
  lng      numeric(6, 3),
  at       timestamptz not null default now(),
  primary key (group_id, user_id),
  foreign key (group_id, user_id) references public.group_members (group_id, user_id) on delete cascade
);
create table if not exists public.proximity_pairs (   -- deux lignes par rencontre
  group_id  uuid not null,
  user_id   uuid not null,
  friend_id uuid not null,
  met_at    timestamptz not null,
  primary key (group_id, user_id, friend_id),
  foreign key (group_id, user_id)   references public.group_members (group_id, user_id) on delete cascade,
  foreign key (group_id, friend_id) references public.group_members (group_id, user_id) on delete cascade
);
alter table public.proximity_positions enable row level security;
alter table public.proximity_pairs     enable row level security;
revoke all on public.proximity_positions, public.proximity_pairs from anon, authenticated;

-- Sans position : seulement les rencontres en attente (appel de chaque pull).
-- Une position par 10 min au plus : sonder de faux points pour situer
-- quelqu'un est lent, et chaque réussite pose aussi la question à l'autre.
create or replace function public.nearby_friends(p_group_id uuid, p_lat numeric default null, p_lng numeric default null)
returns json
language plpgsql security definer
set search_path = public
as $$
declare me public.proximity_positions;
begin
  if not public.is_member(p_group_id) then raise exception 'not a member'; end if;
  delete from public.proximity_positions where at < now() - interval '1 hour';
  delete from public.proximity_pairs     where met_at < now() - interval '12 hours';
  if p_lat between -90 and 90 and p_lng between -180 and 180 then
    insert into public.proximity_positions (group_id, user_id, lat, lng)
      values (p_group_id, auth.uid(), p_lat, p_lng)
      on conflict (group_id, user_id) do update
        set lat = excluded.lat, lng = excluded.lng, at = now()
        where proximity_positions.at < now() - interval '10 minutes';
  end if;
  select * into me from public.proximity_positions where group_id = p_group_id and user_id = auth.uid();
  if me.lat is not null then
    with near as (
      select o.user_id as friend, greatest(o.at, me.at) as met
        from public.proximity_positions o
       where o.group_id = p_group_id and o.user_id <> me.user_id and o.lat is not null
         and 12742000 * asin(least(1, sqrt(                       -- haversine, mètres
               power(sin(radians((o.lat - me.lat)::float8) / 2), 2)
               + cos(radians(o.lat::float8)) * cos(radians(me.lat::float8))
               * power(sin(radians((o.lng - me.lng)::float8) / 2), 2)))) < 1000)
    insert into public.proximity_pairs (group_id, user_id, friend_id, met_at)
      select p_group_id, me.user_id, friend, met from near
      union all
      select p_group_id, friend, me.user_id, met from near
      order by 2, 3                                               -- même ordre de verrous pour tous
      on conflict (group_id, user_id, friend_id) do update set met_at = excluded.met_at;
  end if;
  return coalesce((select json_agg(json_build_object('user_id', friend_id,
                                                     'met_at', (extract(epoch from met_at) * 1000)::bigint))
                     from public.proximity_pairs
                    where group_id = p_group_id and user_id = auth.uid()), '[]'::json);
end;
$$;

-- Option coupée : position et rencontres effacées tout de suite.
create or replace function public.nearby_stop(p_group_id uuid)
returns void
language sql security definer
set search_path = public
as $$
  update public.proximity_positions set lat = null, lng = null
   where group_id = p_group_id and user_id = auth.uid();
  delete from public.proximity_pairs
   where group_id = p_group_id and auth.uid() in (user_id, friend_id);
$$;

-- ── RPC : créer / rejoindre / quitter un groupe ────────────────────────────

create or replace function public.create_group()
returns json
language plpgsql security definer
set search_path = public
as $$
declare gid uuid; code text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.groups (created_by) values (auth.uid()) returning id into gid;
  insert into public.group_members (group_id, user_id) values (gid, auth.uid());
  code := public.gen_invite_code();
  -- expires_at NULL = invitation permanente (cf. migration ci-dessus).
  insert into public.invites (token, group_id, created_by, expires_at)
    values (code, gid, auth.uid(), null);
  return json_build_object('group_id', gid, 'invite_code', code);
end;
$$;

-- Rejoindre un groupe. Robuste par construction :
--   · comparaison sur le code NORMALISÉ (casse, tirets, espaces indifférents) ;
--   · un membre déjà présent re-rejoint sans erreur (idempotent) — c'est le
--     chemin de la réinstallation / du changement d'appareil ;
--   · le compteur d'usages n'avance que sur une VRAIE adhésion, jamais sur une
--     re-adhésion, et l'invitation ne périme plus (cf. migration).
create or replace function public.join_group(invite_token text)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  inv     public.invites;
  v_norm  text;
  v_rows  int := 0;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  v_norm := public.normalize_invite_code(invite_token);
  if v_norm = '' then raise exception 'invalid invite'; end if;
  select * into inv from public.invites
    where public.normalize_invite_code(token) = v_norm
    limit 1;
  if inv.token is null then raise exception 'invalid invite'; end if;
  if inv.expires_at is not null and inv.expires_at < now() then raise exception 'expired invite'; end if;
  if inv.uses >= inv.max_uses then raise exception 'invite exhausted'; end if;
  if exists (select 1 from public.group_bans
              where group_id = inv.group_id and user_id = auth.uid()) then
    raise exception 'banned from group';
  end if;
  insert into public.group_members (group_id, user_id)
    values (inv.group_id, auth.uid())
    on conflict (group_id, user_id) do nothing;
  -- row_count vaut 1 sur une VRAIE adhésion, 0 sur un re-join (do nothing).
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    update public.invites set uses = uses + 1 where token = inv.token;
  end if;
  update public.group_members set last_seen_at = now()
   where group_id = inv.group_id and user_id = auth.uid();
  -- Groupe sans créateur présent (il est parti, groupe vidé) : le rôle
  -- revient au membre le plus ancien — éventuellement celui qui arrive.
  perform admin.ensure_group_creator(inv.group_id);
  return json_build_object('group_id', inv.group_id, 'invite_code', inv.token);
end;
$$;

-- Code d'invitation COURANT d'un groupe, pour n'importe lequel de ses membres.
-- Indispensable pour que « rejoindre » marche toujours : sans cette RPC, un
-- membre qui a réinstallé l'app (ou qui a rejoint sans jamais créer) n'avait
-- plus aucun code à transmettre, et un groupe dont l'invitation avait péri
-- devenait fermé pour toujours. Réutilise une invitation valide s'il en existe
-- une, en crée une sinon.
create or replace function public.ensure_invite(p_group_id uuid)
returns json
language plpgsql security definer
set search_path = public
as $$
declare code text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.is_member(p_group_id) then raise exception 'not a member'; end if;
  select token into code from public.invites
    where group_id = p_group_id
      and (expires_at is null or expires_at > now())
      and uses < max_uses
    order by created_at desc
    limit 1;
  if code is null then
    code := public.gen_invite_code();
    insert into public.invites (token, group_id, created_by, expires_at)
      values (code, p_group_id, auth.uid(), null);
  end if;
  return json_build_object('group_id', p_group_id, 'invite_code', code);
end;
$$;

create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  delete from public.shared_drinks   where group_id = p_group_id and author_id = auth.uid();
  delete from public.shared_profiles where group_id = p_group_id and user_id   = auth.uid();
  delete from public.group_members   where group_id = p_group_id and user_id   = auth.uid();
  -- Le créateur s'en va : le rôle passe au membre restant le plus ancien
  -- (sinon plus personne ne pourrait administrer le groupe).
  perform admin.ensure_group_creator(p_group_id);
end;
$$;

-- EXPULSER un membre du groupe (et purger ses données partagées dans ce
-- groupe). Il peut revenir avec le code d'invitation ; pour l'en empêcher :
-- ban_member. Droits : le CRÉATEUR du groupe (groups.created_by) peut
-- expulser n'importe qui ; si created_by est NULL (groupe historique au
-- créateur inconnu), tout membre peut expulser. Pas de nouvelle policy
-- nécessaire : les écritures passent par SECURITY DEFINER et la lecture de
-- groups.created_by côté client est déjà couverte par la policy groups_select.
create or replace function public.remove_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare v_creator uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.is_member(p_group_id) then raise exception 'not a member'; end if;
  select created_by into v_creator from public.groups where id = p_group_id;
  if v_creator is not null and v_creator <> auth.uid() then
    raise exception 'only the group creator can remove members';
  end if;
  -- Compte et sauvegarde de l'expulsé restent intacts : il peut revenir.
  perform admin.purge_member(p_group_id, p_user_id);
end;
$$;

-- BANNIR : expulser + interdire le retour + changer le code d'invitation du
-- groupe (les membres récupèrent le nouveau au pull suivant). Créateur
-- uniquement ; on ne peut pas se bannir soi-même. Renvoie le nouveau code.
create or replace function public.ban_member(p_group_id uuid, p_user_id uuid)
returns json
language plpgsql security definer
set search_path = public
as $$
declare v_name text; v_code text;
begin
  perform admin.assert_group_creator(p_group_id);
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'cannot ban yourself'; end if;
  select coalesce(nullif(sp.display_name, ''), nullif(gm.display_name, ''))
    into v_name
    from public.group_members gm
    left join public.shared_profiles sp on sp.group_id = gm.group_id and sp.user_id = gm.user_id
   where gm.group_id = p_group_id and gm.user_id = p_user_id;
  insert into public.group_bans (group_id, user_id, display_name, banned_by)
    values (p_group_id, p_user_id, v_name, auth.uid())
    on conflict (group_id, user_id) do update
      set banned_by = excluded.banned_by,
          display_name = coalesce(excluded.display_name, public.group_bans.display_name);
  perform admin.purge_member(p_group_id, p_user_id);
  delete from public.invites where group_id = p_group_id;
  v_code := public.gen_invite_code();
  insert into public.invites (token, group_id, created_by, expires_at)
    values (v_code, p_group_id, auth.uid(), null);
  return json_build_object('group_id', p_group_id, 'invite_code', v_code);
end;
$$;

-- Lever un ban : la personne pourra revenir avec le code d'invitation
-- actuel. Créateur uniquement.
create or replace function public.unban_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform admin.assert_group_creator(p_group_id);
  delete from public.group_bans where group_id = p_group_id and user_id = p_user_id;
end;
$$;

-- Liste des bannis du groupe (plus récents d'abord). Créateur uniquement.
create or replace function public.list_bans(p_group_id uuid)
returns json
language plpgsql security definer
set search_path = public
as $$
declare v json;
begin
  perform admin.assert_group_creator(p_group_id);
  select coalesce(json_agg(json_build_object(
           'user_id', b.user_id, 'display_name', b.display_name, 'banned_at', b.banned_at)
         order by b.banned_at desc), '[]'::json)
    into v
    from public.group_bans b where b.group_id = p_group_id;
  return v;
end;
$$;

grant execute on function public.normalize_invite_code(text) to anon, authenticated;
grant execute on function public.create_group()              to anon, authenticated;
grant execute on function public.join_group(text)            to anon, authenticated;
grant execute on function public.ensure_invite(uuid)         to anon, authenticated;
grant execute on function public.leave_group(uuid)           to anon, authenticated;
grant execute on function public.remove_member(uuid, uuid)   to anon, authenticated;
grant execute on function public.my_groups()                to authenticated;
grant execute on function public.start_account_link(text)   to authenticated;
grant execute on function public.finish_account_link(text)  to authenticated;
grant execute on function public.delete_my_account()        to authenticated;
grant execute on function public.account_is_permanent()     to authenticated;
grant execute on function public.touch_member(uuid)          to anon, authenticated;
grant execute on function public.nearby_friends(uuid, numeric, numeric) to authenticated;
grant execute on function public.nearby_stop(uuid)          to authenticated;
grant execute on function public.ban_member(uuid, uuid)      to anon, authenticated;
grant execute on function public.unban_member(uuid, uuid)    to anon, authenticated;
grant execute on function public.list_bans(uuid)             to anon, authenticated;

-- ══ Administration (SQL Editor uniquement) ═════════════════════════════════
-- Vue d'ensemble : une ligne par (groupe, membre), avec sa dernière activité.
--   select * from admin.members order by last_activity_at nulls first;
-- `last_activity_at` = le plus récent de : dernier passage dans l'app
-- (touch_member), dernière boisson publiée, dernière mise à jour du profil,
-- dernière connexion du compte.
create or replace view admin.members as
select
  gm.group_id,
  (g.created_by = gm.user_id)                          as is_creator,
  gm.user_id,
  coalesce(nullif(sp.display_name, ''), nullif(gm.display_name, ''), '(sans pseudo)') as pseudo,
  gm.joined_at,
  gm.last_seen_at,
  coalesce(d.drinks_count, 0)                          as drinks_count,
  to_timestamp(d.last_drink_ms / 1000.0)               as last_drink_at,
  greatest(gm.last_seen_at,
           to_timestamp(d.last_push_ms / 1000.0),
           to_timestamp(sp.updated_at / 1000.0),
           u.last_sign_in_at)                          as last_activity_at,
  date_part('day', now() - greatest(gm.last_seen_at,
           to_timestamp(d.last_push_ms / 1000.0),
           to_timestamp(sp.updated_at / 1000.0),
           u.last_sign_in_at, gm.joined_at))::int      as days_inactive,
  not coalesce(u.is_anonymous, true)                   as has_account,
  u.created_at                                         as account_created_at
from public.group_members gm
join public.groups g on g.id = gm.group_id
left join public.shared_profiles sp
  on sp.group_id = gm.group_id and sp.user_id = gm.user_id
left join lateral (
  select count(*) filter (where not sd.deleted)       as drinks_count,
         max(sd.ts_utc) filter (where not sd.deleted) as last_drink_ms,
         max(sd.updated_at)                            as last_push_ms
    from public.shared_drinks sd
   where sd.group_id = gm.group_id and sd.author_id = gm.user_id
) d on true
left join auth.users u on u.id = gm.user_id;

-- Comptes anonymes qui ne sont membres d'AUCUN groupe (réinstallations
-- abandonnées, partage activé puis jamais utilisé…).
create or replace view admin.orphan_accounts as
select u.id as user_id, u.created_at, u.last_sign_in_at, u.is_anonymous
  from auth.users u
 where not exists (select 1 from public.group_members gm where gm.user_id = u.id);

-- Supprime un utilisateur de PARTOUT : boissons partagées, profils,
-- appartenances (le rôle de créateur passe au membre suivant), sauvegarde
-- personnelle et — par défaut — son compte d'authentification.
--   select admin.remove_user('<uuid>');
create or replace function admin.remove_user(p_user_id uuid, p_delete_account boolean default true)
returns void
language plpgsql security definer
set search_path = public
as $$
declare r record;
begin
  for r in select group_id from public.group_members where user_id = p_user_id loop
    delete from public.group_members where group_id = r.group_id and user_id = p_user_id;
    perform admin.ensure_group_creator(r.group_id);
  end loop;
  delete from public.shared_drinks   where author_id = p_user_id;
  delete from public.shared_profiles where user_id   = p_user_id;
  delete from public.personal_backups where user_id  = p_user_id;
  delete from public.personal_backup_records where user_id = p_user_id;
  if p_delete_account then
    -- Selon les droits du projet sur le schéma auth, la suppression du
    -- compte peut être refusée : les données partagées sont déjà purgées,
    -- le compte se supprime alors à la main (Authentication › Users).
    begin
      delete from auth.users where id = p_user_id;
    exception when insufficient_privilege then
      raise notice 'Compte % non supprimé (droits) : Authentication › Users', p_user_id;
    end;
  end if;
end;
$$;

-- Purge des membres inactifs depuis `p_days` jours. SIMULATION par défaut :
-- liste sans rien supprimer ; repasser avec p_dry_run => false pour agir.
--   select * from admin.purge_inactive(90);                       -- aperçu
--   select * from admin.purge_inactive(90, p_dry_run => false);   -- suppression
create or replace function admin.purge_inactive(p_days int default 90, p_dry_run boolean default true)
returns table (user_id uuid, pseudo text, group_id uuid, is_creator boolean, last_activity_at timestamptz)
language plpgsql security definer
set search_path = public
as $$
declare r record;
begin
  for r in
    select m.user_id, m.pseudo, m.group_id, m.is_creator, m.last_activity_at
      from admin.members m
     where coalesce(m.last_activity_at, m.joined_at) < now() - make_interval(days => p_days)
     order by m.last_activity_at nulls first
  loop
    user_id := r.user_id; pseudo := r.pseudo; group_id := r.group_id;
    is_creator := r.is_creator; last_activity_at := r.last_activity_at;
    return next;
    if not p_dry_run then perform admin.remove_user(r.user_id); end if;
  end loop;
end;
$$;

-- Rien dans `admin` n'est accessible avec les clés anon/publishable.
revoke all on all tables    in schema admin from public, anon, authenticated;
revoke all on all functions in schema admin from public, anon, authenticated;
