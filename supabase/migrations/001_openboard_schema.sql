-- =============================================================================
-- OpenBoard – Supabase Schema, Row-Level Security (RLS), Storage & Realtime
-- =============================================================================
-- Idempotent: kann sicher im Supabase Studio SQL-Editor ausgeführt werden.

-- 1. Boards-Tabelle (speichert das flache CRDT-/Realtime-fähige BoardDocument)
create table if not exists public.boards (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Unbenanntes Board',
  document jsonb not null default '{}'::jsonb,
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists boards_owner_idx on public.boards(owner_id);
create index if not exists boards_updated_idx on public.boards(updated_at desc);
create index if not exists boards_shared_idx on public.boards(is_shared) where is_shared = true;

alter table public.boards enable row level security;

drop policy if exists "boards_select_own_or_shared" on public.boards;
create policy "boards_select_own_or_shared"
  on public.boards
  for select
  to authenticated
  using (owner_id = auth.uid() or is_shared = true);

drop policy if exists "boards_insert_own" on public.boards;
create policy "boards_insert_own"
  on public.boards
  for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "boards_update_own_or_shared" on public.boards;
create policy "boards_update_own_or_shared"
  on public.boards
  for update
  to authenticated
  using (owner_id = auth.uid() or is_shared = true)
  with check (owner_id = auth.uid() or is_shared = true);

drop policy if exists "boards_delete_own" on public.boards;
create policy "boards_delete_own"
  on public.boards
  for delete
  to authenticated
  using (owner_id = auth.uid());

-- 2. Benutzerdefinierte Vorlagen (Templates)
create table if not exists public.templates (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  category text not null default 'Eigene Vorlagen',
  is_shared boolean not null default true,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists templates_owner_idx on public.templates(owner_id);
create index if not exists templates_created_idx on public.templates(created_at desc);

alter table public.templates enable row level security;

drop policy if exists "templates_select_own_or_shared" on public.templates;
create policy "templates_select_own_or_shared"
  on public.templates
  for select
  to authenticated
  using (owner_id = auth.uid() or is_shared = true);

drop policy if exists "templates_insert_own" on public.templates;
create policy "templates_insert_own"
  on public.templates
  for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "templates_update_own" on public.templates;
create policy "templates_update_own"
  on public.templates
  for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "templates_delete_own" on public.templates;
create policy "templates_delete_own"
  on public.templates
  for delete
  to authenticated
  using (owner_id = auth.uid());

-- 3. Privater Supabase Storage Bucket für Bilder & PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'openboard-assets',
  'openboard-assets',
  false,
  52428800, -- 50 MB pro Datei
  array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml'
  ]
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS Policies: nur authentifizierte Authentik-Nutzer haben Zugriff
drop policy if exists "openboard_assets_select_auth" on storage.objects;
create policy "openboard_assets_select_auth"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'openboard-assets');

drop policy if exists "openboard_assets_insert_auth" on storage.objects;
create policy "openboard_assets_insert_auth"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'openboard-assets');

drop policy if exists "openboard_assets_update_auth" on storage.objects;
create policy "openboard_assets_update_auth"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'openboard-assets')
  with check (bucket_id = 'openboard-assets');

drop policy if exists "openboard_assets_delete_auth" on storage.objects;
create policy "openboard_assets_delete_auth"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'openboard-assets');

-- 4. Realtime für Live-Kollaboration aktivieren
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'boards'
  ) then
    alter publication supabase_realtime add table public.boards;
  end if;
end $$;
