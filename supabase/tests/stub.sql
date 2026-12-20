-- Imitation minimale de l'environnement Supabase pour exécuter schema.sql
-- sur un PostgreSQL nu : rôles de l'API, schéma auth (auth.uid() lu dans
-- request.jwt.claim.sub, comme PostgREST le pose), pgcrypto dans extensions.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create schema extensions;
create extension pgcrypto schema extensions;
create table auth.users (
  id uuid primary key,
  created_at timestamptz default now(),
  last_sign_in_at timestamptz,
  is_anonymous boolean default true
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
