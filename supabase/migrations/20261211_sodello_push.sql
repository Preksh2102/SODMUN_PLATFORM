-- Sodello (the tech/Sec walkie-talkie) push alerts.
-- Each device that turns on alerts stores its Web Push subscription here.
-- Nobody can read or write the table directly (RLS on, no policies). The three
-- functions below only work with the app's push token (only its SHA-256 hash
-- lives here). Sodello has no password, so this stops casual misuse of the
-- table rather than a determined person who reads the app's code.

create table if not exists public.sodello_push (
  endpoint   text primary key check (char_length(endpoint) between 20 and 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
alter table public.sodello_push enable row level security;

create or replace function public.sodello_push_ok(p_token text) returns boolean
language sql immutable as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
         = '4bb3b1d7020785e17d208e14470d2c5c7877fddd4f31475441f5ed286e8de59e';
$$;

create or replace function public.sodello_push_add(p_token text, p_endpoint text, p_p256dh text, p_auth text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.sodello_push_ok(p_token) then return false; end if;
  if (select count(*) from public.sodello_push) >= 500 then return false; end if;
  insert into public.sodello_push (endpoint, p256dh, auth) values (p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
  return true;
end $$;

create or replace function public.sodello_push_list(p_token text)
returns table (endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.sodello_push_ok(p_token) then return; end if;
  return query select s.endpoint, s.p256dh, s.auth from public.sodello_push s;
end $$;

create or replace function public.sodello_push_remove(p_token text, p_endpoint text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.sodello_push_ok(p_token) then return false; end if;
  delete from public.sodello_push where endpoint = p_endpoint;
  return true;
end $$;

revoke all on function public.sodello_push_add(text, text, text, text), public.sodello_push_list(text), public.sodello_push_remove(text, text) from public;
grant execute on function public.sodello_push_add(text, text, text, text), public.sodello_push_list(text), public.sodello_push_remove(text, text) to anon, authenticated;
