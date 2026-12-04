-- =============================================================================
-- OpenBoard – Vorlagen-Verwaltung nach Geltungsbereich (Global, DSN, Privat)
-- =============================================================================
-- Unterstützt Authentik OIDC Claims:
--   - "dsn": Dienststellennummer (z. B. "04123" oder null)
--   - "openboard-admin": true/false (Standort-Admin für eigene Dienststelle)
--   - "groups": Array der Authentik-Gruppen (Gruppe "authentik Admins" = Global-Admin)
--
-- Idempotent: sicher im Supabase Studio SQL-Editor ausführbar (nach 001–003).

-- 1. Neue Spalten für Geltungsbereich (global / dsn / private), DSN & Metadaten
alter table public.templates
  add column if not exists scope text not null default 'private',
  add column if not exists dsn text null,
  add column if not exists created_by_name text not null default '',
  add column if not exists updated_at timestamptz not null default now();

-- Sicherstellen, dass Alt-Zeilen vor dieser Migration sauber auf 'private' stehen
-- (Global-/Standort-Admins können bestehende Vorlagen danach per Klick hochstufen)
update public.templates
set scope = 'private'
where scope is null or scope not in ('private', 'dsn', 'global');

update public.templates
set dsn = null
where scope <> 'dsn' and dsn is not null;

-- Constraints idempotent anlegen
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'templates_scope_check'
      and conrelid = 'public.templates'::regclass
  ) then
    alter table public.templates
      add constraint templates_scope_check
      check (scope in ('private', 'dsn', 'global'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'templates_dsn_required_check'
      and conrelid = 'public.templates'::regclass
  ) then
    alter table public.templates
      add constraint templates_dsn_required_check
      check (
        (scope = 'dsn' and dsn is not null and length(btrim(dsn)) > 0)
        or (scope <> 'dsn' and dsn is null)
      );
  end if;
end $$;

create index if not exists templates_scope_idx on public.templates(scope);
create index if not exists templates_dsn_idx on public.templates(dsn) where scope = 'dsn';

-- 2. Hilfsfunktionen zum Auslesen der Authentik OIDC Claims (SECURITY DEFINER)
-- Liest primär aus auth.identities.identity_data (nicht durch Client-API manipulierbar)
-- sowie auth.users.raw_app_meta_data, mit Fallback auf raw_user_meta_data.
create or replace function public.get_current_oidc_claims()
returns jsonb
language plpgsql
security definer
stable
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_identity_data jsonb := '{}'::jsonb;
  v_identity_custom jsonb := '{}'::jsonb;
  v_identity_merged jsonb := '{}'::jsonb;
  v_app_meta jsonb := '{}'::jsonb;
  v_user_meta jsonb := '{}'::jsonb;
  v_user_custom jsonb := '{}'::jsonb;
  v_has_oidc_keys boolean := false;
begin
  if v_uid is null then
    return '{}'::jsonb;
  end if;

  select coalesce(i.identity_data, '{}'::jsonb)
  into v_identity_data
  from auth.identities i
  where i.user_id = v_uid
    and i.provider <> 'email'
  order by i.last_sign_in_at desc nulls last, i.updated_at desc nulls last
  limit 1;

  if v_identity_data is null then
    v_identity_data := '{}'::jsonb;
  end if;

  if jsonb_typeof(v_identity_data -> 'custom_claims') = 'object' then
    v_identity_custom := v_identity_data -> 'custom_claims';
  end if;
  v_identity_merged := v_identity_data || v_identity_custom;

  select
    coalesce(u.raw_app_meta_data, '{}'::jsonb),
    coalesce(u.raw_user_meta_data, '{}'::jsonb)
  into v_app_meta, v_user_meta
  from auth.users u
  where u.id = v_uid;

  if v_app_meta is null then
    v_app_meta := '{}'::jsonb;
  end if;
  if v_user_meta is null then
    v_user_meta := '{}'::jsonb;
  end if;
  if jsonb_typeof(v_user_meta -> 'custom_claims') = 'object' then
    v_user_custom := v_user_meta -> 'custom_claims';
  end if;

  -- Wenn die OIDC-Identität bereits Claims trägt, diese autoritativ verwenden
  -- (verhindert Manipulation über supabase.auth.updateUser -> raw_user_meta_data).
  v_has_oidc_keys := (
    v_identity_merged ? 'dsn'
    or v_identity_merged ? 'DSN'
    or v_identity_merged ? 'openboard-admin'
    or v_identity_merged ? 'openboard_admin'
    or v_identity_merged ? 'groups'
    or v_identity_data ? 'custom_claims'
  );

  if v_has_oidc_keys then
    return v_identity_merged || v_app_meta;
  end if;

  return v_user_meta || v_user_custom || v_identity_merged || v_app_meta;
end;
$$;

create or replace function public.current_user_dsn()
returns text
language plpgsql
security definer
stable
set search_path = public, auth
as $$
declare
  v_claims jsonb := public.get_current_oidc_claims();
  v_raw text;
begin
  v_raw := coalesce(
    v_claims ->> 'dsn',
    v_claims ->> 'DSN',
    v_claims ->> 'dienststellennummer',
    v_claims ->> 'dienststelle'
  );

  if v_raw is null then
    return null;
  end if;

  v_raw := btrim(v_raw);
  if v_raw = '' or lower(v_raw) = 'null' then
    return null;
  end if;

  return v_raw;
end;
$$;

create or replace function public.current_user_groups()
returns text[]
language plpgsql
security definer
stable
set search_path = public, auth
as $$
declare
  v_claims jsonb := public.get_current_oidc_claims();
  v_groups jsonb := v_claims -> 'groups';
  v_result text[] := array[]::text[];
begin
  if v_groups is null then
    return v_result;
  end if;

  if jsonb_typeof(v_groups) = 'array' then
    select coalesce(array_agg(btrim(val)), array[]::text[])
    into v_result
    from jsonb_array_elements_text(v_groups) as t(val)
    where btrim(val) <> '';
    return v_result;
  end if;

  if jsonb_typeof(v_groups) = 'string' then
    select coalesce(array_agg(btrim(val)), array[]::text[])
    into v_result
    from unnest(string_to_array(v_claims ->> 'groups', ',')) as t(val)
    where btrim(val) <> '';
    return v_result;
  end if;

  return v_result;
end;
$$;

create or replace function public.current_user_is_global_admin()
returns boolean
language sql
security definer
stable
set search_path = public, auth
as $$
  select 'authentik Admins' = any(public.current_user_groups());
$$;

create or replace function public.current_user_is_site_admin()
returns boolean
language plpgsql
security definer
stable
set search_path = public, auth
as $$
declare
  v_claims jsonb := public.get_current_oidc_claims();
  v_raw text;
begin
  v_raw := coalesce(
    v_claims ->> 'openboard-admin',
    v_claims ->> 'openboard_admin',
    v_claims ->> 'openboardAdmin'
  );

  if v_raw is null then
    return false;
  end if;

  return lower(btrim(v_raw)) in ('true', '1', 't', 'yes');
end;
$$;

-- RPC für das Frontend, damit UI-Rechte exakt denselben OIDC-Stand nutzen wie RLS
create or replace function public.get_my_openboard_profile()
returns jsonb
language sql
security definer
stable
set search_path = public, auth
as $$
  select jsonb_build_object(
    'dsn', public.current_user_dsn(),
    'is_site_admin', public.current_user_is_site_admin(),
    'is_global_admin', public.current_user_is_global_admin(),
    'groups', to_jsonb(public.current_user_groups())
  );
$$;

grant execute on function public.current_user_dsn() to authenticated;
grant execute on function public.current_user_groups() to authenticated;
grant execute on function public.current_user_is_global_admin() to authenticated;
grant execute on function public.current_user_is_site_admin() to authenticated;
grant execute on function public.get_my_openboard_profile() to authenticated;

-- 3. Strenge Row-Level Security (RLS) für public.templates
drop policy if exists "templates_select_own_or_shared" on public.templates;
drop policy if exists "templates_insert_own" on public.templates;
drop policy if exists "templates_update_own" on public.templates;
drop policy if exists "templates_delete_own" on public.templates;

drop policy if exists "templates_select_scoped" on public.templates;
create policy "templates_select_scoped"
  on public.templates
  for select
  to authenticated
  using (
    scope = 'global'
    or (
      scope = 'dsn'
      and (
        (public.current_user_dsn() is not null and dsn = public.current_user_dsn())
        or public.current_user_is_global_admin()
      )
    )
    or (scope = 'private' and owner_id = auth.uid())
  );

drop policy if exists "templates_insert_scoped" on public.templates;
create policy "templates_insert_scoped"
  on public.templates
  for insert
  to authenticated
  with check (
    (scope = 'private' and owner_id = auth.uid() and dsn is null)
    or (scope = 'global' and public.current_user_is_global_admin() and dsn is null)
    or (
      scope = 'dsn'
      and dsn is not null
      and length(btrim(dsn)) > 0
      and (
        (
          public.current_user_is_site_admin()
          and public.current_user_dsn() is not null
          and dsn = public.current_user_dsn()
        )
        or public.current_user_is_global_admin()
      )
    )
  );

drop policy if exists "templates_update_scoped" on public.templates;
create policy "templates_update_scoped"
  on public.templates
  for update
  to authenticated
  using (
    (scope = 'private' and owner_id = auth.uid())
    or (scope = 'global' and public.current_user_is_global_admin())
    or (
      scope = 'dsn'
      and (
        (
          public.current_user_is_site_admin()
          and public.current_user_dsn() is not null
          and dsn = public.current_user_dsn()
        )
        or public.current_user_is_global_admin()
      )
    )
  )
  with check (
    (scope = 'private' and owner_id = auth.uid() and dsn is null)
    or (scope = 'global' and public.current_user_is_global_admin() and dsn is null)
    or (
      scope = 'dsn'
      and dsn is not null
      and length(btrim(dsn)) > 0
      and (
        (
          public.current_user_is_site_admin()
          and public.current_user_dsn() is not null
          and dsn = public.current_user_dsn()
        )
        or public.current_user_is_global_admin()
      )
    )
  );

drop policy if exists "templates_delete_scoped" on public.templates;
create policy "templates_delete_scoped"
  on public.templates
  for delete
  to authenticated
  using (
    (scope = 'private' and owner_id = auth.uid())
    or (scope = 'global' and public.current_user_is_global_admin())
    or (
      scope = 'dsn'
      and (
        (
          public.current_user_is_site_admin()
          and public.current_user_dsn() is not null
          and dsn = public.current_user_dsn()
        )
        or public.current_user_is_global_admin()
      )
    )
  );
