-- =============================================================================
-- OpenBoard – Datei-Uploads (Bilder & PDFs) über aktive Gast-Bearbeitungslinks
-- =============================================================================
-- Idempotent: sicher im Supabase Studio SQL-Editor ausführbar (nach 002_board_share_links.sql).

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
