-- E-POI chits to the dais: a delegate can now send a chit to the whole dais
-- (every chair of their committee) or to one chair, as well as to a delegate.
-- Chits to the dais skip the approval step, since the chairs are the readers,
-- and a chair's answer goes straight back to the delegate.
-- Run once in Supabase → SQL Editor, after the earlier E-POI, slowmode and
-- word filter migrations. Safe to re-run.

-- ── Columns ──────────────────────────────────────────────────────────────
alter table public.pois add column if not exists to_dais boolean not null default false;
alter table public.pois add column if not exists answered_by uuid references public.users(id) on delete set null;
alter table public.pois alter column to_user drop not null;

alter table public.pois drop constraint if exists pois_recipient_check;
alter table public.pois add constraint pois_recipient_check
  check ((to_dais and to_user is null) or (not to_dais and to_user is not null));

-- ── Helper: is this person on the dais of the caller's committee? ─────────
create or replace function public.is_dais_member(p_user uuid) returns boolean
  language sql stable security definer set search_path = public as
$$
  select coalesce((select role <> 'Delegate' and committee = public.my_committee()
                     from public.users where id = p_user), false)
$$;
grant execute on function public.is_dais_member(uuid) to authenticated;

-- ── Sending: chits to the dais or a chair arrive already approved ────────
create or replace function public.pois_route() returns trigger
  language plpgsql security definer set search_path = public as
$$
begin
  if new.to_dais or public.is_dais_member(new.to_user) then
    new.question_status := 'approved';
  end if;
  return new;
end $$;
drop trigger if exists pois_route on public.pois;
create trigger pois_route before insert on public.pois
  for each row execute function public.pois_route();

drop policy if exists pois_ask on public.pois;
create policy pois_ask on public.pois for insert with check (
  from_user = auth.uid()
  and to_user is distinct from auth.uid()
  and committee = public.my_committee()
  and answer is null and answer_status is null and answered_by is null
  and (question_status = 'pending'
       or (question_status = 'approved' and (to_dais or public.is_dais_member(to_user))))
);

-- ── Reading ──────────────────────────────────────────────────────────────
-- The return type changes, so the old function has to go first.
drop function if exists public.poi_feed();
create function public.poi_feed()
returns table (
  id bigint, committee text, from_user uuid, to_user uuid, to_dais boolean,
  question text, question_status text, answer text, answer_status text,
  created_at timestamptz, updated_at timestamptz,
  asker_delegation text, asker_role text, asker_name text, asker_position text,
  recipient_delegation text, recipient_role text, recipient_name text, recipient_position text,
  answered_by uuid, answerer_name text, answerer_role text, answerer_position text
)
language sql stable security definer set search_path = public as
$$
  select p.id, p.committee, p.from_user, p.to_user, p.to_dais,
         p.question, p.question_status,
         -- chairs and the person answering see the answer; the asker only once approved
         case when public.is_chair() or p.to_user = auth.uid() or p.answer_status = 'approved'
              then p.answer end,
         p.answer_status, p.created_at, p.updated_at,
         a.delegation, a.role, a.full_name, a.position,
         r.delegation, r.role, r.full_name, r.position,
         p.answered_by, w.full_name, w.role, w.position
    from public.pois p
    join public.users a on a.id = p.from_user
    left join public.users r on r.id = p.to_user
    left join public.users w on w.id = p.answered_by
   where p.committee = public.my_committee()
     and (public.is_chair()
          or p.from_user = auth.uid()
          or (p.to_user = auth.uid() and p.question_status = 'approved'))
   order by p.created_at desc
   limit 300
$$;
grant execute on function public.poi_feed() to authenticated;

-- ── Answering ────────────────────────────────────────────────────────────
-- A delegate's answer waits for a chair. A chair answering a chit sent to the
-- dais (or to them) needs no approval.
create or replace function public.poi_answer(p_id bigint, p_answer text) returns void
  language plpgsql security definer set search_path = public as
$$
begin
  perform public.enforce_slowmode('poi_answer');

  if public.is_chair() then
    update public.pois
       set answer = public.censor_text(p_answer), answer_status = 'approved',
           answered_by = auth.uid(), updated_at = now()
     where id = p_id
       and committee = public.my_committee()
       and (to_dais or to_user = auth.uid())
       and question_status = 'approved'
       and (answer_status is null or answer_status = 'rejected');
  else
    update public.pois
       set answer = public.censor_text(p_answer), answer_status = 'pending',
           answered_by = auth.uid(), updated_at = now()
     where id = p_id
       and to_user = auth.uid()
       and question_status = 'approved'
       and (answer_status is null or answer_status = 'rejected');
  end if;

  if not found then raise exception 'You cannot answer this POI'; end if;
end $$;
grant execute on function public.poi_answer(bigint, text) to authenticated;
