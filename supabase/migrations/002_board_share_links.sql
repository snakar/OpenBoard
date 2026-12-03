-- =============================================================================
-- OpenBoard – Zeitlich begrenzte Linkfreigaben, Widerruf & Freigabe-Übersicht
-- =============================================================================
-- Idempotent: sicher im Supabase Studio SQL-Editor ausführbar (nach 001_openboard_schema.sql).

-- 1. Tabelle für individuelle Board-Linkfreigaben (mit optionalem Ablaufdatum)
create table if not exists public.board_share_links (
  id text primary key,
  token text not null unique,
  board_id text not null references public.boards(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  label text not null default '',
  access_level text not null default 'edit' check (access_level in ('view', 'edit')),
  require_auth boolean not null default false,
  expires_at timestamptz null, -- null = unbegrenzt gültig, sonst festes Ablaufdatum
  created_at timestamptz not null default now(),
  last_accessed_at timestamptz null
);

create index if not exists board_share_links_board_idx on public.board_share_links(board_id);
create index if not exists board_share_links_owner_idx on public.board_share_links(owner_id);
create index if not exists board_share_links_token_idx on public.board_share_links(token);
create index if not exists board_share_links_expires_idx on public.board_share_links(expires_at);

alter table public.board_share_links enable row level security;

-- Nur der Eigentümer darf seine eigenen Freigabe-Links sehen, erstellen, ändern & löschen
drop policy if exists "share_links_owner_select" on public.board_share_links;
create policy "share_links_owner_select"
  on public.board_share_links
  for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "share_links_owner_insert" on public.board_share_links;
create policy "share_links_owner_insert"
  on public.board_share_links
  for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.boards b
      where b.id = board_id and b.owner_id = auth.uid()
    )
  );

drop policy if exists "share_links_owner_update" on public.board_share_links;
create policy "share_links_owner_update"
  on public.board_share_links
  for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "share_links_owner_delete" on public.board_share_links;
create policy "share_links_owner_delete"
  on public.board_share_links
  for delete
  to authenticated
  using (owner_id = auth.uid());

-- 2. Storage-Policy für aktive Gast-Linkfreigaben (Bilder & PDFs auf aktiv geteilten Boards)
-- Hilfsfunktion mit SECURITY DEFINER, da anon keinen direkten Lesezugriff auf boards/board_share_links hat.
-- Sobald ein Link entfernt wird oder das Ablaufdatum überschritten ist, erlischt der Zugriff sofort.
create or replace function public.is_asset_in_active_guest_share(p_asset_name text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.board_share_links l
    join public.boards b on b.id = l.board_id
    where l.require_auth = false
      and (l.expires_at is null or l.expires_at > now())
      and (b.document -> 'assets') ? p_asset_name
  );
$$;

grant execute on function public.is_asset_in_active_guest_share(text) to anon, authenticated;

drop policy if exists "openboard_assets_select_active_guest_share" on storage.objects;
create policy "openboard_assets_select_active_guest_share"
  on storage.objects
  for select
  to anon
  using (
    bucket_id = 'openboard-assets'
    and public.is_asset_in_active_guest_share(storage.objects.name)
  );

-- 2b. Storage-Upload-Policy für aktive Gast-Bearbeitungslinks (Bilder & PDFs hochladen)
-- Erlaubt ausschließlich neue Datei-Uploads (INSERT, kein Überschreiben), solange mind. ein
-- aktiver, nicht abgelaufener Gast-Link mit Berechtigung 'edit' existiert.
create or replace function public.has_active_guest_edit_share()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.board_share_links l
    where l.require_auth = false
      and l.access_level = 'edit'
      and (l.expires_at is null or l.expires_at > now())
  );
$$;

grant execute on function public.has_active_guest_edit_share() to anon, authenticated;

drop policy if exists "openboard_assets_insert_active_guest_edit" on storage.objects;
create policy "openboard_assets_insert_active_guest_edit"
  on storage.objects
  for insert
  to anon
  with check (
    bucket_id = 'openboard-assets'
    and public.has_active_guest_edit_share()
  );

-- 3. RPC: Freigabe-Link serverseitig prüfen & Board laden (prüft Ablaufdatum & Auth-Pflicht)
create or replace function public.resolve_share_link(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.board_share_links%rowtype;
  v_board public.boards%rowtype;
begin
  select *
  into v_link
  from public.board_share_links
  where token = p_token
  limit 1;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_link.expires_at is not null and v_link.expires_at <= now() then
    return jsonb_build_object(
      'status', 'expired',
      'expires_at', v_link.expires_at
    );
  end if;

  select *
  into v_board
  from public.boards
  where id = v_link.board_id
  limit 1;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_link.require_auth and auth.uid() is null then
    return jsonb_build_object(
      'status', 'auth_required',
      'board_title', v_board.title,
      'access_level', v_link.access_level,
      'expires_at', v_link.expires_at
    );
  end if;

  update public.board_share_links
  set last_accessed_at = now()
  where id = v_link.id;

  return jsonb_build_object(
    'status', 'ok',
    'link_id', v_link.id,
    'board_id', v_board.id,
    'title', v_board.title,
    'label', v_link.label,
    'access_level', v_link.access_level,
    'require_auth', v_link.require_auth,
    'expires_at', v_link.expires_at,
    'document', v_board.document
  );
end;
$$;

-- 4. RPC: Änderungen auf einem per Edit-Link geteilten Board sicher speichern
create or replace function public.update_shared_board_by_token(
  p_token text,
  p_title text,
  p_document jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.board_share_links%rowtype;
begin
  select *
  into v_link
  from public.board_share_links
  where token = p_token
  limit 1;

  if not found then
    return false;
  end if;

  if v_link.access_level <> 'edit' then
    return false;
  end if;

  if v_link.expires_at is not null and v_link.expires_at <= now() then
    return false;
  end if;

  if v_link.require_auth and auth.uid() is null then
    return false;
  end if;

  update public.boards
  set title = coalesce(nullif(trim(p_title), ''), title),
      document = p_document,
      updated_at = now()
  where id = v_link.board_id;

  return true;
end;
$$;

grant execute on function public.resolve_share_link(text) to anon, authenticated;
grant execute on function public.update_shared_board_by_token(text, text, jsonb) to anon, authenticated;
