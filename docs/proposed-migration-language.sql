-- PROPOSED, NOT APPLIED. Language data for the Movies & Shows Tracker (Prompt 8).
-- Run in the Supabase SQL editor only when you want language/original-title data
-- saved with your titles, then set NEXT_PUBLIC_LANGUAGE_COLUMNS=1 (Vercel + .env.local)
-- and redeploy. supabase/schema.sql is intentionally unchanged until you decide.
alter table public.titles
  add column if not exists original_title text,
  add column if not exists original_language text
    check (original_language is null or original_language ~ '^[a-z]{2,3}$'),
  add column if not exists origin_countries text[] not null default '{}';
-- Existing table-level grants and RLS policies already cover new columns.
