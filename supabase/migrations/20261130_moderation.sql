-- SODMUN portal: chairs and admins can remove chat messages, and admins can
-- edit the word filter and slowmode from the Admin page.
-- Run once in Supabase → SQL Editor, after 20261130_word_filter_stars.sql. Safe to re-run.
-- No "$$" anywhere inside a function body below: it would end the function early.

create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as
$$ select coalesce((select role = 'Admin' from public.users where id = auth.uid()), false) $$;

-- ── Removing chat messages ───────────────────────────────────────────────
-- A removed message stays in place (so replies still make sense) but its text
-- is replaced for everyone. The original text is kept in
-- message_removed_content, which only admins can read, in case it's needed later.
alter table public.messages add column if not exists deleted_at timestamptz;
-- Plain uuid, no foreign key: a second messages→users link makes the app's
-- users(...) embeds ambiguous (PostgREST error PGRST201) and chat stops loading.
alter table public.messages add column if not exists deleted_by uuid;

-- Every removal, in order, so open chats can catch up without reloading.
create table if not exists public.message_deletions (
  id              bigint generated always as identity primary key,
  message_id      bigint      not null,
  recipient_group text        not null,
  deleted_by      uuid        references public.users(id) on delete set null,
  deleted_at      timestamptz not null default now()
);
create index if not exists message_deletions_message_idx on public.message_deletions (message_id);
alter table public.message_deletions enable row level security;
drop policy if exists message_deletions_read on public.message_deletions;
create policy message_deletions_read on public.message_deletions for select to authenticated using (true);

create table if not exists public.message_removed_content (
  message_id bigint      primary key,
  sender_id  uuid,
  content    text,
  removed_by uuid,
  removed_at timestamptz not null default now()
);
alter table public.message_removed_content enable row level security;
drop policy if exists message_removed_content_read on public.message_removed_content;
create policy message_removed_content_read on public.message_removed_content for select to authenticated using (public.is_admin());

-- Admins: any chat message. Chairs: messages sent by anyone in their committee.
-- Delegates can't remove messages, not even their own.
create or replace function public.delete_message(p_id bigint) returns void
  language plpgsql security definer set search_path = public as
$$
declare
  v_msg    public.messages%rowtype;
  v_sender public.users%rowtype;
begin
  select * into v_msg from public.messages where id = p_id for update;
  if not found then raise exception 'Message not found'; end if;
  if v_msg.recipient_group = '__announcements__' then raise exception 'Use the Announcements page for announcements'; end if;
  if v_msg.deleted_at is not null then return; end if;

  select * into v_sender from public.users where id = v_msg.sender_id;
  if not (public.is_admin()
          or (public.is_chair() and v_sender.committee is not distinct from public.my_committee())) then
    raise exception 'Only chairs and admins can remove messages';
  end if;

  insert into public.message_removed_content (message_id, sender_id, content, removed_by)
  values (v_msg.id, v_msg.sender_id, v_msg.content, auth.uid())
  on conflict (message_id) do nothing;

  update public.messages
     set content = 'This message was removed by a moderator.', deleted_at = now(), deleted_by = auth.uid()
   where id = p_id;

  insert into public.message_deletions (message_id, recipient_group, deleted_by)
  values (p_id, v_msg.recipient_group, auth.uid());
end $$;
grant execute on function public.delete_message(bigint) to authenticated;

-- ── Admins edit the word lists and slowmode ──────────────────────────────
drop policy if exists banned_words_admin on public.banned_words;
create policy banned_words_admin on public.banned_words for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists allowed_words_admin on public.allowed_words;
create policy allowed_words_admin on public.allowed_words for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists slowmode_settings_admin on public.slowmode_settings;
create policy slowmode_settings_admin on public.slowmode_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
