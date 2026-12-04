-- =============================================================================
-- OpenBoard – Authentik OIDC Custom Claims Allowlist & gehärtete Claim-Abfrage
-- =============================================================================
-- Hintergrund:
--   Supabase Auth (GoTrue >= v2.192.0) filtert bei Custom-OIDC-Providern
--   (z. B. `custom:authentik`) standardmäßig ALLE benutzerdefinierten Claims
--   heraus (`custom_claims_allowlist = '{}'`). Dadurch landen `dsn`,
--   `openboard-admin` und `groups` trotz korrektem Authentik-Token nicht in
--   `auth.identities.identity_data`.
--
-- Dieses Skript:
--   1. Härtet `public.get_current_oidc_claims()` (nur server-vertrauenswürdige
--      Quellen: `auth.identities.identity_data` + `auth.users.raw_app_meta_data`).
--   2. Ergänzt `dsn`, `openboard-admin` und `groups` in
--      `auth.custom_oauth_providers.custom_claims_allowlist`.
--
-- Danach einmal in OpenBoard abmelden und neu über Authentik anmelden!
-- Idempotent: sicher im Supabase Studio SQL-Editor ausführbar (nach 004).

create or replace function public.get_current_oidc_claims()
returns jsonb
language plpgsql
security definer
stable
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_app_meta jsonb := '{}'::jsonb;
  v_app_custom jsonb := '{}'::jsonb;
  v_active_provider text := null;
  v_identity_data jsonb := '{}'::jsonb;
  v_identity_custom jsonb := '{}'::jsonb;
  v_identity_merged jsonb := '{}'::jsonb;
begin
  if v_uid is null then
    return '{}'::jsonb;
  end if;

  select coalesce(u.raw_app_meta_data, '{}'::jsonb)
  into v_app_meta
  from auth.users u
  where u.id = v_uid;

  if v_app_meta is null then
    v_app_meta := '{}'::jsonb;
  end if;

  if jsonb_typeof(v_app_meta -> 'custom_claims') = 'object' then
    v_app_custom := v_app_meta -> 'custom_claims';
  end if;

  v_active_provider := nullif(btrim(v_app_meta ->> 'provider'), '');

  select coalesce(i.identity_data, '{}'::jsonb)
  into v_identity_data
  from auth.identities i
  where i.user_id = v_uid
    and i.provider <> 'email'
  order by
    case when v_active_provider is not null and i.provider = v_active_provider then 0 else 1 end,
    i.last_sign_in_at desc nulls last,
    i.updated_at desc nulls last
  limit 1;

  if v_identity_data is null then
    v_identity_data := '{}'::jsonb;
  end if;

  if jsonb_typeof(v_identity_data -> 'custom_claims') = 'object' then
    v_identity_custom := v_identity_data -> 'custom_claims';
  end if;
  v_identity_merged := v_identity_data || v_identity_custom;

  return v_identity_merged || v_app_meta || v_app_custom;
end;
$$;

do $$
declare
  v_has_table boolean;
  v_has_col boolean;
  v_updated integer := 0;
begin
  select exists (
    select 1
    from information_schema.tables
    where table_schema = 'auth'
      and table_name = 'custom_oauth_providers'
  ) into v_has_table;

  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'auth'
      and table_name = 'custom_oauth_providers'
      and column_name = 'custom_claims_allowlist'
  ) into v_has_col;

  if not v_has_table then
    raise notice 'OpenBoard: Tabelle auth.custom_oauth_providers existiert nicht (Supabase Auth < v2.186 oder keycloak-Provider aktiv).';
    return;
  end if;

  if not v_has_col then
    raise notice 'OpenBoard: Spalte auth.custom_oauth_providers.custom_claims_allowlist fehlt. Bitte supabase-auth auf >= v2.196.0 aktualisieren.';
    return;
  end if;

  update auth.custom_oauth_providers p
  set
    custom_claims_allowlist = (
      select array_agg(distinct claim order by claim)
      from unnest(
        coalesce(p.custom_claims_allowlist, array[]::text[])
        || array['dsn', 'openboard-admin', 'groups']
      ) as claim
      where claim is not null and btrim(claim) <> ''
    ),
    updated_at = now()
  where p.provider_type in ('oidc', 'oauth2');

  get diagnostics v_updated = row_count;
  raise notice 'OpenBoard: custom_claims_allowlist (dsn, openboard-admin, groups) für % Custom-OIDC-Provider aktualisiert.', v_updated;
exception
  when insufficient_privilege then
    raise notice 'OpenBoard: Keine Schreibrechte auf auth.custom_oauth_providers in dieser SQL-Rolle. Bitte custom_claims_allowlist über PUT /auth/v1/admin/custom-providers/custom:authentik setzen.';
end $$;
