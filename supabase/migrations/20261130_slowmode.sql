-- SODMUN portal: slowmode (like Discord's) for chat messages and E-POI chits.
-- Run once in Supabase → SQL Editor. Safe to re-run.
--
-- Every role is throttled, delegates the most. The wait is enforced by the
-- database, so it holds even if someone calls the API directly. The app reads
-- the same numbers to show a countdown in the composer.
--
-- To change a wait later, edit public.slowmode_settings, e.g.
--   update public.slowmode_settings set seconds = 10 where kind = 'chat' and role = 'Delegate';
-- 0 turns slowmode off for that role. Role '*' covers any role not listed.

-- ── Settings: how long each role waits between sends ─────────────────────
create table if not exists public.slowmode_settings (
  kind    text not null check (kind in ('chat', 'poi', 'poi_answer')),
  role    text not null,
  seconds int  not null check (seconds between 0 and 3600),
  primary key (kind, role)
);
alter table public.slowmode_settings enable row level security;
drop policy if exists slowmode_settings_read on public.slowmode_settings;
create policy slowmode_settings_read on public.slowmode_settings for select using (true);

insert into public.slowmode_settings (kind, role, seconds) values
  ('chat',       'Delegate',  5),
  ('chat',       'Chair',     2),
  ('chat',       'Admin',     2),
  ('chat',       '*',         2),
  ('poi',        'Delegate', 60),
  ('poi',        '*',        30),
  ('poi_answer', 'Delegate', 15),
  ('poi_answer', '*',        10)
on conflict (kind, role) do nothing;

-- ── When each person last sent each kind ─────────────────────────────────
-- Nobody reads or writes this directly; only the functions below touch it.
create table if not exists public.slowmode_last (
  user_id uuid        not null references public.users(id) on delete cascade,
  kind    text        not null,
  last_at timestamptz not null,
  primary key (user_id, kind)
);
alter table public.slowmode_last enable row level security;

create or replace function public.slowmode_seconds(p_kind text) returns int
  language sql stable security definer set search_path = public as
$$
  select coalesce(
    (select s.seconds from public.slowmode_settings s
       join public.users u on u.id = auth.uid()
      where s.kind = p_kind and s.role = u.role),
    (select seconds from public.slowmode_settings where kind = p_kind and role = '*'),
    0)
$$;

-- Raises 'slowmode:<seconds left>' if the caller sent this kind too recently,
-- otherwise records now as their last send.
create or replace function public.enforce_slowmode(p_kind text) returns void
  language plpgsql security definer set search_path = public as
$$
declare
  v_uid  uuid := auth.uid();
  v_wait int;
  v_last timestamptz;
  v_left numeric;
begin
  if v_uid is null then return; end if;          -- service role / dashboard: not throttled
  v_wait := public.slowmode_seconds(p_kind);
  if v_wait <= 0 then return; end if;

  insert into public.slowmode_last (user_id, kind, last_at)
  values (v_uid, p_kind, '-infinity') on conflict do nothing;
  -- Row lock: two sends at the same instant can't both slip through.
  select last_at into v_last from public.slowmode_last
   where user_id = v_uid and kind = p_kind for update;

  v_left := v_wait - extract(epoch from (clock_timestamp() - v_last));
  if v_left > 0 then
    raise exception 'slowmode:%', ceil(v_left)::int using errcode = 'P0429',
      hint = 'Slowmode is on. Wait before sending again.';
  end if;

  update public.slowmode_last set last_at = clock_timestamp()
   where user_id = v_uid and kind = p_kind;
end $$;
revoke execute on function public.enforce_slowmode(text) from public, anon, authenticated;

-- What the app shows: the wait for each kind and how much of it is left now.
create or replace function public.my_slowmode()
returns table (kind text, seconds int, remaining int)
language sql stable security definer set search_path = public as
$$
  select k.kind,
         public.slowmode_seconds(k.kind),
         -- clamp before the cast: a first-ever send gives -infinity, which int can't hold
         greatest(0, ceil(public.slowmode_seconds(k.kind)
                  - extract(epoch from (clock_timestamp() - coalesce(l.last_at, '-infinity')))))::int
    from (values ('chat'), ('poi'), ('poi_answer')) as k(kind)
    left join public.slowmode_last l on l.user_id = auth.uid() and l.kind = k.kind
$$;
grant execute on function public.my_slowmode() to authenticated;

-- ── Chat: every message except announcements ─────────────────────────────
create or replace function public.messages_slowmode() returns trigger
  language plpgsql security definer set search_path = public as
$$
begin
  if new.recipient_group <> '__announcements__' then
    perform public.enforce_slowmode('chat');
  end if;
  return new;
end $$;
drop trigger if exists messages_slowmode on public.messages;
create trigger messages_slowmode before insert on public.messages
  for each row execute function public.messages_slowmode();

-- ── E-POI chits: asking ──────────────────────────────────────────────────
create or replace function public.pois_slowmode() returns trigger
  language plpgsql security definer set search_path = public as
$$
begin
  perform public.enforce_slowmode('poi');
  return new;
end $$;
drop trigger if exists pois_slowmode on public.pois;
create trigger pois_slowmode before insert on public.pois
  for each row execute function public.pois_slowmode();

-- ── E-POI chits: answering (same as before, plus the slowmode check) ─────
create or replace function public.poi_answer(p_id bigint, p_answer text) returns void
  language plpgsql security definer set search_path = public as
$$
begin
  perform public.enforce_slowmode('poi_answer');
  update public.pois
     set answer = p_answer, answer_status = 'pending', updated_at = now()
   where id = p_id
     and to_user = auth.uid()
     and question_status = 'approved'
     and (answer_status is null or answer_status = 'rejected');
  if not found then raise exception 'You cannot answer this POI'; end if;
end $$;
grant execute on function public.poi_answer(bigint, text) to authenticated;
