-- 20261204_soddy_switch.sql
-- Turn Soddy AI off: for one committee (its chairs or the Secretariat) or for
-- everyone (the Secretariat). The soddy-proxy function enforces it.

alter table public.committees add column if not exists soddy_on boolean not null default true;

create table if not exists public.platform_flags (
  key        text primary key,
  enabled    boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);
alter table public.platform_flags enable row level security;
drop policy if exists platform_flags_read on public.platform_flags;
create policy platform_flags_read on public.platform_flags for select using (auth.role() = 'authenticated');
insert into public.platform_flags (key, enabled) values ('soddy', true) on conflict (key) do nothing;

-- p_committee null = everyone (admins only); otherwise that committee
-- (admins, or a chair of that committee). Writes only go through here.
create or replace function public.set_soddy(p_committee text, p_on boolean) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if p_committee is null then
    if not public.is_admin() then raise exception 'Only the Secretariat can turn Soddy on or off for everyone'; end if;
    update public.platform_flags set enabled = p_on, updated_at = now(), updated_by = auth.uid() where key = 'soddy';
  else
    if not (public.is_admin() or (public.is_chair() and public.my_committee() = p_committee)) then
      raise exception 'You can only change Soddy for your own committee';
    end if;
    update public.committees set soddy_on = p_on where code = p_committee;
    if not found then raise exception 'No such committee'; end if;
  end if;
end $$;
revoke all on function public.set_soddy(text, boolean) from public;
grant execute on function public.set_soddy(text, boolean) to authenticated;
