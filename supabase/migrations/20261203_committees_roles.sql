-- 20261203_committees_roles.sql
-- One fixed list of committees, names and positions on every account, and a
-- "Sec Member" role with the same powers as Admin.

-- ── Committees ────────────────────────────────────────────────────────────
create table if not exists public.committees (
  code  text primary key,              -- what users.committee and the chat room use
  name  text not null,
  kind  text not null check (kind in ('traditional', 'junior', 'crisis', 'special', 'press', 'secretariat')),
  sort  int  not null default 0
);
alter table public.committees enable row level security;
drop policy if exists committees_read on public.committees;
create policy committees_read on public.committees for select using (auth.role() = 'authenticated');

insert into public.committees (code, name, kind, sort) values
  ('GA1',         'The First General Assembly',                         'traditional', 10),
  ('GA2',         'The Second General Assembly',                        'traditional', 20),
  ('UNSC',        'United Nations Security Council',                    'traditional', 30),
  ('UNHRC',       'United Nations Human Rights Council',                'traditional', 40),
  ('UNCSW',       'United Nations Commission on the Status of Women',   'traditional', 50),
  ('IAEA',        'International Atomic Energy Agency',                 'traditional', 60),
  ('CCPCJ',       'Commission on Crime Prevention and Criminal Justice','traditional', 70),
  ('IPC',         'International Press Corps',                          'press',       80),
  ('UNODC Jr',    'United Nations Office on Drugs and Crime (Junior)',  'junior',      90),
  ('UNSC Jr',     'Security Council (Junior)',                          'junior',     100),
  ('CSC',         'Crisis Space Council',                               'crisis',     110),
  ('TWH',         'The White House',                                    'crisis',     120),
  ('Doomsday',    'Doomsday',                                           'crisis',     130),
  ('FCC',         'Futuristic Crisis Committee',                        'crisis',     140),
  ('FIFA',        'Fédération Internationale de Football Association',  'crisis',     150),
  ('HP',          'Harry Potter',                                       'crisis',     160),
  ('UKFC',        'United Kingdom Foreign Court',                       'special',    170),
  ('ICC',         'International Cricket Council',                      'special',    180),
  ('ES',          'Entrepreneurship Summit',                            'special',    190),
  ('F1',          'Formula 1',                                          'special',    200),
  ('Secretariat', 'Secretariat',                                        'secretariat',  0)
on conflict (code) do update set name = excluded.name, kind = excluded.kind, sort = excluded.sort;

-- The only committee value in use that isn't a code yet (test accounts and their data)
update public.users              set committee       = 'UNSC' where committee       = 'United Nations Security Council';
update public.messages           set recipient_group = 'UNSC' where recipient_group = 'United Nations Security Council';
update public.blocs              set committee       = 'UNSC' where committee       = 'United Nations Security Council';
update public.pois               set committee       = 'UNSC' where committee       = 'United Nations Security Council';
update public.resolution_uploads set committee       = 'UNSC' where committee       = 'United Nations Security Council';
update public.resolutions        set committee       = 'UNSC' where committee       = 'United Nations Security Council';

-- Every account must sit in a real committee; renaming a code carries everyone with it
alter table public.users drop constraint if exists users_committee_fkey;
alter table public.users add constraint users_committee_fkey
  foreign key (committee) references public.committees (code) on update cascade;

-- ── Names, positions, roles ───────────────────────────────────────────────
alter table public.users add column if not exists full_name text;
alter table public.users add column if not exists position  text;   -- Head Chair, Co Chair, Judge…

alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check
  check (role in ('Delegate', 'Chair', 'Admin', 'Sec Member'));

-- Sec Members have the same powers as Admins
create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('Admin', 'Sec Member') from public.users where id = auth.uid()), false)
$$;

-- Rules that used to check for the exact text 'Admin'
drop policy if exists "Only admins can post announcements" on public.messages;
create policy "Only admins can post announcements" on public.messages for insert
  with check (recipient_group <> '__announcements__' or public.is_admin());

drop policy if exists "Only admins can create polls" on public.polls;
create policy "Only admins can create polls" on public.polls for insert with check (public.is_admin());
drop policy if exists "Only admins can update polls" on public.polls;
create policy "Only admins can update polls" on public.polls for update using (public.is_admin());

drop policy if exists "Only admins can upload announcement photos" on storage.objects;
create policy "Only admins can upload announcement photos" on storage.objects for insert
  with check (bucket_id = 'announcement-photos' and public.is_admin());
drop policy if exists "Only admins can delete announcement photos" on storage.objects;
create policy "Only admins can delete announcement photos" on storage.objects for delete
  using (bucket_id = 'announcement-photos' and public.is_admin());

-- Slowmode: Sec Members follow the Admin row (the Admin page edits "Admin / Sec")
create or replace function public.slowmode_seconds(p_kind text) returns integer
  language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.seconds from public.slowmode_settings s
       join public.users u on u.id = auth.uid()
      where s.kind = p_kind
        and s.role = case when u.role = 'Sec Member' then 'Admin' else u.role end),
    (select seconds from public.slowmode_settings where kind = p_kind and role = '*'),
    0)
$$;
