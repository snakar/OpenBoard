-- =============================================================================
-- OpenBoard – Beliebige Dateitypen im privaten Storage-Bucket erlauben
-- =============================================================================
-- Entfernt die bisherige Einschränkung auf Bilder & PDFs im Bucket
-- `openboard-assets`, sodass auch Office-Dokumente (Word, Excel, PowerPoint),
-- Archive (ZIP) und andere Dateien bis 50 MB auf dem Board abgelegt und
-- heruntergeladen werden können.
--
-- Idempotent: sicher im Supabase Studio SQL-Editor ausführbar (nach 001).

update storage.buckets
set
  allowed_mime_types = null,
  file_size_limit = greatest(coalesce(file_size_limit, 0), 52428800)
where id = 'openboard-assets';
