-- Skema lengkap ada di supabase/schema-history.zip (untuk restore/fresh install).
-- Folder migrations ini hanya menyimpan kunci keamanan yang wajib ditinjau.

create extension if not exists pgcrypto with schema extensions;
