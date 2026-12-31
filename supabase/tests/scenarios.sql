-- Scénarios du partage sur un vrai PostgreSQL (lancés par run.sh).
-- Chaque vérification échoue avec un message explicite (ON_ERROR_STOP).
\set ON_ERROR_STOP 1
\set QUIET 1

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false)
$$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'ÉCHEC : %', msg; end if;
end $$;
-- La requête `q` doit échouer avec un message qui contient `pat`.
create function pg_temp.fails(q text, pat text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if position(pat in sqlerrm) = 0 then
      raise exception 'ÉCHEC : attendu « % », reçu « % » pour : %', pat, sqlerrm, q;
    end if;
    return;
  end;
  raise exception 'ÉCHEC : aucune erreur (attendu « % ») pour : %', pat, q;
end $$;
create function pg_temp.v(k text) returns text language sql as $$ select current_setting('t.' || k) $$;
create function pg_temp.put(k text, val text) returns void language sql as $$ select set_config('t.' || k, val, false) $$;

\o /dev/null
insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'),   -- A : crée le groupe
  ('bbbbbbbb-0000-0000-0000-000000000002'),   -- B : membre
  ('cccccccc-0000-0000-0000-000000000003'),   -- C : un autre groupe
  ('dddddddd-0000-0000-0000-000000000004');   -- D : le vrai compte de B
update auth.users set is_anonymous = false where id = 'dddddddd-0000-0000-0000-000000000004';
select pg_temp.put('A', 'aaaaaaaa-0000-0000-0000-000000000001'),
       pg_temp.put('B', 'bbbbbbbb-0000-0000-0000-000000000002'),
       pg_temp.put('C', 'cccccccc-0000-0000-0000-000000000003'),
       pg_temp.put('D', 'dddddddd-0000-0000-0000-000000000004');
set role authenticated;

-- ── Création, adhésion ──────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.v('A'));
create temp table g as select public.create_group() j;
select pg_temp.put('gid', j->>'group_id'), pg_temp.put('code', j->>'invite_code') from g;
select pg_temp.ok(pg_temp.v('code') ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$', 'format du code');
select pg_temp.as_user(pg_temp.v('B'));
select public.join_group(lower(replace(pg_temp.v('code'), '-', ' ')));  -- casse/tiret indifférents
-- B (anonyme) prépare la liaison à son futur compte.
select public.start_account_link('TICKET-B-0123456789-0123456789-0123456789');
select pg_temp.fails($$select public.start_account_link('court')$$, 'invalid ticket');
select pg_temp.as_user(pg_temp.v('C'));
select pg_temp.put('gidC', (public.create_group())->>'group_id');

-- ── Écritures bornées, NULL intact ─────────────────────────────────────
select pg_temp.as_user(pg_temp.v('B'));
insert into public.shared_drinks (uid, group_id, author_id, name, quantity, alcohol_content, rating, updated_at)
  values ('d-null', pg_temp.v('gid')::uuid, auth.uid(), 'Leffe', null, null, null, 0),
         ('d-big',  pg_temp.v('gid')::uuid, auth.uid(), repeat('x', 300), -5, 400, 99, 0);
select pg_temp.ok(quantity is null and alcohol_content is null and rating is null, 'NULL reste NULL (boisson)')
  from public.shared_drinks where uid = 'd-null';
select pg_temp.ok(length(name) = 200 and quantity = 0 and alcohol_content = 100 and rating = 5 and updated_at > 0,
                  'valeurs aberrantes bornées, horodatage serveur')
  from public.shared_drinks where uid = 'd-big';
insert into public.shared_profiles (user_id, group_id, display_name, bac_weight, updated_at)
  values (auth.uid(), pg_temp.v('gid')::uuid, repeat('y', 300), null, 0);
select pg_temp.ok(length(display_name) = 100 and bac_weight is null and bac_height is null and bac_beta is null,
                  'profil : pseudo borné, poids, taille et β NULL intacts')
  from public.shared_profiles where user_id = auth.uid();

-- ── Fin de boisson, repas, profil complet ───────────────────────────────
insert into public.shared_drinks (uid, group_id, author_id, updated_at, ended_at, meals)
  values ('e-fin',   pg_temp.v('gid')::uuid, auth.uid(), 0, 1790000000000, '[{"type":"meal","at":1789990000000}]'),
         ('e-cours', pg_temp.v('gid')::uuid, auth.uid(), 0, 0, null),
         ('e-neg',   pg_temp.v('gid')::uuid, auth.uid(), 0, -5, '{"type":"meal"}'),
         ('e-loin',  pg_temp.v('gid')::uuid, auth.uid(), 0, 9000000000000000000,
          (select jsonb_agg(jsonb_build_object('type', 'meal', 'at', i)) from generate_series(1, 5000) i));
select pg_temp.ok((select ended_at = 1790000000000 and meals->0->>'type' = 'meal' from public.shared_drinks where uid = 'e-fin'),
                  'fin et repas gardés tels quels');
select pg_temp.ok((select ended_at = 0 and meals is null from public.shared_drinks where uid = 'e-cours'), 'boisson en cours = 0');
select pg_temp.ok((select bool_and(ended_at is null and meals is null) from public.shared_drinks where uid in ('e-neg', 'e-loin')),
                  'fin ou repas aberrants : inconnus, jamais « en cours »');
delete from public.shared_drinks where uid like 'e-%';
update public.shared_profiles set bac_weight = 72, bac_height = 99999, bac_birth_date = '1998-05-04T00:00:00Z', bac_beta = -3
 where user_id = auth.uid();
select pg_temp.ok(bac_weight = 72 and bac_height = 1000 and bac_birth_date = '1998-05-04' and bac_beta = 0, 'profil complet borné')
  from public.shared_profiles where user_id = auth.uid();
select pg_temp.ok(share_history and share_ratings, 'historique et notes partagés par défaut')
  from public.shared_profiles where user_id = auth.uid();
update public.shared_profiles set share_ratings = false, display_name = 'Bob' where user_id = auth.uid();
select pg_temp.ok(share_history and not share_ratings, 'notes retirées seules : retenu')
  from public.shared_profiles where user_id = auth.uid();

-- ── RLS ─────────────────────────────────────────────────────────────────
select pg_temp.fails($$update public.shared_drinks set group_id = current_setting('t.gidC')::uuid where uid = 'd-null'$$,
                     'row-level security');
select pg_temp.fails($$update public.shared_profiles set group_id = current_setting('t.gidC')::uuid$$,
                     'row-level security');
delete from public.group_members where user_id = auth.uid();   -- sans policy : 0 ligne
select pg_temp.ok((select count(*) from public.group_members) = 2, 'pas de DELETE direct dans group_members');
select pg_temp.fails('select * from public.group_bans', 'permission denied');
select pg_temp.fails('select * from public.account_links', 'permission denied');

-- ── Proximité : deux volontaires, moins d'1 km, jamais une position ──────
create function pg_temp.near(who text, lat numeric default null, lng numeric default null) returns text language plpgsql as $$
begin
  perform pg_temp.as_user(pg_temp.v(who));
  return coalesce((select string_agg(x->>'user_id', ',') from json_array_elements(public.nearby_friends(pg_temp.v('gid')::uuid, lat, lng)) x), '');
end $$;
select pg_temp.fails('select * from public.proximity_positions', 'permission denied');
select pg_temp.fails('select * from public.proximity_pairs', 'permission denied');
select pg_temp.ok(pg_temp.near('B', 50.8466, 4.3528) = '', 'proximité : seul volontaire, rien');
select pg_temp.ok(pg_temp.near('A') = '', 'proximité : sans déposer de position, rien');
select pg_temp.ok(pg_temp.near('A', 50.8556, 4.3528) = '', 'proximité : 1,001 km = trop loin');
reset role; update public.proximity_positions set at = at - interval '11 minutes'; set role authenticated;
select pg_temp.ok(pg_temp.near('A', 50.8546, 4.3528) = pg_temp.v('B'), 'proximité : 900 m = ensemble');
select pg_temp.ok(pg_temp.near('B') = pg_temp.v('A'), 'proximité : les deux sont prévenus');
select pg_temp.ok((select string_agg(k, ',' order by k) from json_object_keys(public.nearby_friends(pg_temp.v('gid')::uuid)->0) k) = 'met_at,user_id',
                  'proximité : ni position ni distance renvoyées');
-- Limite de débit : sonder d'autres points n'avance à rien avant 10 min.
select pg_temp.near('A', 10, 10);
reset role;
select pg_temp.ok((select lat = 50.855 and lng = 4.353 from public.proximity_positions where user_id = pg_temp.v('A')::uuid),
                  'proximité : arrondie à 3 décimales, une position par 10 min');
set role authenticated;
select pg_temp.near('A', 'NaN', 4), pg_temp.near('A', 95, 4), pg_temp.near('A', 50, 999);   -- hors bornes : ignorées
select pg_temp.as_user(pg_temp.v('B'));
select public.nearby_stop(pg_temp.v('gid')::uuid);
select pg_temp.ok(pg_temp.near('A') = '' and pg_temp.near('B') = '', 'proximité coupée : plus rien pour personne');
reset role;
select pg_temp.ok((select lat is null from public.proximity_positions where user_id = pg_temp.v('B')::uuid), 'proximité coupée : position effacée');
update public.proximity_positions set at = now() - interval '61 minutes';
set role authenticated;
select pg_temp.ok(pg_temp.near('B', 50.8546, 4.3528) = '', 'proximité : une position de plus d''une heure ne compte plus');
reset role;
select pg_temp.ok((select count(*) from public.proximity_positions) = 1, 'proximité : positions périmées effacées');
-- Antiméridien : 179,999 et -179,999 sont voisins.
update public.proximity_positions set lat = 0, lng = 179.999, at = now();
set role authenticated;
select pg_temp.ok(pg_temp.near('A', 0, -179.999) = pg_temp.v('B'), 'proximité : de part et d''autre de l''antiméridien');
select pg_temp.as_user(pg_temp.v('C'));
select pg_temp.fails(format('select public.nearby_friends(%L, 50, 4)', pg_temp.v('gid')), 'not a member');
select pg_temp.as_user(pg_temp.v('B'));

-- ── Droits d'administration ─────────────────────────────────────────────
select pg_temp.fails(format('select public.ban_member(%L, %L)', pg_temp.v('gid'), pg_temp.v('A')), 'only the group creator');
select pg_temp.fails(format('select public.list_bans(%L)', pg_temp.v('gid')), 'only the group creator');
select pg_temp.fails(format('select public.unban_member(%L, %L)', pg_temp.v('gid'), pg_temp.v('A')), 'only the group creator');

-- ── Expulser : purge, retour possible ───────────────────
select pg_temp.as_user(pg_temp.v('A'));
select public.remove_member(pg_temp.v('gid')::uuid, pg_temp.v('B')::uuid);
reset role;
select pg_temp.ok(not exists (select 1 from public.group_members where user_id = pg_temp.v('B')::uuid), 'expulsé : plus membre');
select pg_temp.ok(not exists (select 1 from public.shared_drinks where author_id = pg_temp.v('B')::uuid), 'expulsé : boissons purgées');
select pg_temp.ok(not exists (select 1 from public.proximity_positions where user_id = pg_temp.v('B')::uuid)
                  and not exists (select 1 from public.proximity_pairs), 'expulsé : position et rencontres purgées');
set role authenticated;
select pg_temp.as_user(pg_temp.v('B'));
select pg_temp.ok((public.join_group(pg_temp.v('code')))->>'group_id' = pg_temp.v('gid'), 'expulsé : peut revenir');
insert into public.shared_profiles (user_id, group_id, display_name, updated_at)
  values (auth.uid(), pg_temp.v('gid')::uuid, 'Bob', 0);

-- ── Bannir : code changé, retour refusé ────────────────────────────────
select pg_temp.as_user(pg_temp.v('A'));
select pg_temp.fails(format('select public.ban_member(%L, %L)', pg_temp.v('gid'), pg_temp.v('A')), 'cannot ban yourself');
select pg_temp.put('code2', (public.ban_member(pg_temp.v('gid')::uuid, pg_temp.v('B')::uuid))->>'invite_code');
select pg_temp.ok(pg_temp.v('code2') <> pg_temp.v('code'), 'ban : nouveau code');
select pg_temp.ok((select token from public.invites where group_id = pg_temp.v('gid')::uuid) = pg_temp.v('code2'),
                  'ban : seul le nouveau code reste (visible des membres)');
select pg_temp.ok(json_array_length(public.list_bans(pg_temp.v('gid')::uuid)) = 1
                  and public.list_bans(pg_temp.v('gid')::uuid)->0->>'display_name' = 'Bob', 'ban : listé avec son pseudo');
select pg_temp.as_user(pg_temp.v('B'));
select pg_temp.fails(format('select public.join_group(%L)', pg_temp.v('code')), 'invalid invite');
select pg_temp.fails(format('select public.join_group(%L)', pg_temp.v('code2')), 'banned from group');

-- ── Liaison au compte : le ban suit la personne ────────────────────────
select pg_temp.as_user(pg_temp.v('D'));
select pg_temp.fails($$select public.start_account_link('TICKET-D-0123456789-0123456789-0123456789')$$, 'already an account');
select pg_temp.fails($$select public.finish_account_link('mauvais ticket')$$, 'invalid ticket');
select public.finish_account_link('TICKET-B-0123456789-0123456789-0123456789');
select pg_temp.fails($$select public.finish_account_link('TICKET-B-0123456789-0123456789-0123456789')$$, 'invalid ticket');
reset role;
select pg_temp.ok(not exists (select 1 from auth.users where id = pg_temp.v('B')::uuid), 'liaison : compte anonyme supprimé');
select pg_temp.ok((select count(*) from public.group_bans where user_id = pg_temp.v('D')::uuid) = 1, 'liaison : ban transféré');
set role authenticated;
select pg_temp.as_user(pg_temp.v('D'));
select pg_temp.fails(format('select public.join_group(%L)', pg_temp.v('code2')), 'banned from group');

-- ── Débannir ────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.v('A'));
select public.unban_member(pg_temp.v('gid')::uuid, pg_temp.v('D')::uuid);
select pg_temp.ok(json_array_length(public.list_bans(pg_temp.v('gid')::uuid)) = 0, 'débanni : liste vide');
select pg_temp.as_user(pg_temp.v('D'));
select pg_temp.ok((public.join_group(pg_temp.v('code2')))->>'group_id' = pg_temp.v('gid'), 'débanni : peut revenir');

-- ── Sauvegarde personnelle : propriétaire, vrai compte ─────────────────
select pg_temp.as_user(pg_temp.v('D'));
insert into public.personal_backups (data, drinks) values ('{"drinks": [1, 2]}', 2);
select pg_temp.ok((select drinks from public.personal_backups) = 2, 'sauvegarde : lisible par son propriétaire');
update public.personal_backups set data = '{"drinks": [1]}', drinks = 1;
select pg_temp.as_user(pg_temp.v('A'));   -- compte anonyme
select pg_temp.ok((select count(*) from public.personal_backups) = 0, 'sauvegarde : invisible aux autres');
select pg_temp.fails($$insert into public.personal_backups (data) values ('{}')$$, 'row-level security');
select pg_temp.as_user(pg_temp.v('D'));
select pg_temp.fails(format($$insert into public.personal_backups (user_id, data) values (%L, '{}')$$, pg_temp.v('A')), 'row-level security');
-- ── Sauvegarde différentielle : RLS, bornage, idempotence, résumé ──────
insert into public.personal_backup_records (kind, uid, payload, hash) values
  ('drink', 'd1', '{"name": "Pils"}', 'aaaaaaaaaaaa0000'),
  ('drink', 'd2', '{"name": "Leffe"}', '000000000001ffff'),
  ('drink', 'd3', '{"name": "Kwak"}', 'ffffffffffff'),
  ('category', 'Bière', '{"name": "Bière"}', 'ffffffffffff');
-- Upsert idempotent sur (user_id, kind, uid) : rejouer un lot ne duplique rien.
insert into public.personal_backup_records (kind, uid, payload, hash) values ('drink', 'd1', '{"name": "Pils"}', 'aaaaaaaaaaaa0000')
  on conflict (user_id, kind, uid) do update set payload = excluded.payload, hash = excluded.hash, deleted = false;
select pg_temp.ok((select count(*) from public.personal_backup_records) = 4, 'enregistrements : upsert idempotent');
update public.personal_backup_records set deleted = true, payload = null, hash = '' where uid = 'd3';
select pg_temp.ok((public.backup_summary()->'kinds'->'drink'->>'count')::int = 2, 'résumé : suppressions exclues');
select pg_temp.ok(public.backup_summary()->'kinds'->'drink'->>'sum' = '187649984473771', 'résumé : somme des empreintes');
select pg_temp.ok(public.backup_summary()->'kinds'->'category'->>'sum' = '281474976710655', 'résumé : modulo 2^48');
select pg_temp.ok(not (public.backup_summary()->>'complete')::boolean, 'résumé : pas encore complet');
insert into public.personal_backup_records (kind, uid, payload, hash) values ('setting', '__complete', '{}', '');
select pg_temp.ok((public.backup_summary()->>'complete')::boolean, 'résumé : premier envoi complet signalé');
select pg_temp.ok((select updated_at from public.personal_backup_records where uid = 'd1') > '2000-01-01', 'horodatage serveur');
select pg_temp.fails($$insert into public.personal_backup_records (kind, uid, payload) values ('drink', 'big', jsonb_build_object('x', repeat('a', 20000)))$$, 'personal_backup_records_size');
select pg_temp.fails($$insert into public.personal_backup_records (kind, uid) values ('photo', 'p1')$$, 'personal_backup_records_kind');
select pg_temp.fails($$insert into public.personal_backup_records (kind, uid, hash) values ('drink', 'h', 'XYZ')$$, 'personal_backup_records_hash');
select pg_temp.fails(format($$insert into public.personal_backup_records (user_id, kind, uid) values (%L, 'drink', 'x')$$, pg_temp.v('A')), 'row-level security');
select pg_temp.as_user(pg_temp.v('A'));   -- compte anonyme : ni lecture ni écriture
select pg_temp.ok((select count(*) from public.personal_backup_records) = 0, 'enregistrements : invisibles aux autres');
select pg_temp.ok((public.backup_summary()->'kinds')::text = '{}', 'résumé : vide pour un autre compte');
select pg_temp.fails($$insert into public.personal_backup_records (kind, uid) values ('drink', 'x')$$, 'row-level security');
select pg_temp.as_user(pg_temp.v('D'));
select pg_temp.ok(json_array_length(public.my_groups()) = 1, 'my_groups : mon groupe');
select public.delete_my_account();
reset role;
select pg_temp.ok(not exists (select 1 from public.personal_backups where user_id = pg_temp.v('D')::uuid), 'suppression : sauvegarde effacée');
select pg_temp.ok(not exists (select 1 from public.personal_backup_records where user_id = pg_temp.v('D')::uuid), 'suppression : enregistrements effacés');
select pg_temp.ok(not exists (select 1 from public.group_members where user_id = pg_temp.v('D')::uuid), 'suppression : plus membre');
select pg_temp.ok(not exists (select 1 from auth.users where id = pg_temp.v('D')::uuid), 'suppression : compte effacé');
set role authenticated;

-- ── Sans session ────────────────────────────────────────────────────────
select pg_temp.as_user('');
select pg_temp.fails(format('select public.join_group(%L)', pg_temp.v('code2')), 'not authenticated');
select pg_temp.fails(format('select public.list_bans(%L)', pg_temp.v('gid')), 'not authenticated');
select pg_temp.fails(format('select public.nearby_friends(%L, 50, 4)', pg_temp.v('gid')), 'not a member');

\o
\echo 'scenarios SQL : OK'
