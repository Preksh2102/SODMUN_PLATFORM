-- Fix: chat messages stopped loading after 20261130_moderation.sql.
-- Run once in Supabase → SQL Editor. Safe to re-run.
--
-- That migration linked messages.deleted_by to users, giving messages two
-- links to users. The app asks for "each message with its sender" as
-- users(...), and with two links PostgREST refuses (error PGRST201), so
-- chat, previews and notifications came back empty. deleted_by only records
-- who removed a message; it doesn't need the link.
alter table public.messages drop constraint if exists messages_deleted_by_fkey;

-- Make the API notice the change straight away.
notify pgrst, 'reload schema';
