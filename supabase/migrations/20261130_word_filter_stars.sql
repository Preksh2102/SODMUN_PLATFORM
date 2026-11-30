-- SODMUN portal: swear words become stars instead of blocking the message.
-- "what the fking hell" is saved as "what the ***** hell".
-- Run once in Supabase → SQL Editor, after 20261130_word_filter.sql. Safe to re-run.
--
-- Uses the same word lists (public.banned_words, public.allowed_words) and the
-- same matching (public.banned_in_token) as before; only what happens on a
-- match changes. src/wordFilter.ts censorText() mirrors censor_text() below.
-- No "$$" anywhere inside a function body below: it would end the function early.

-- One raw piece of text between separators → its letters a–z after undoing
-- disguises (accents, look-alike letters, f*ck, sh!t, a5s), or '' if none.
create or replace function public.normalize_token(raw text) returns text
  language plpgsql immutable set search_path = public as
$$
declare t text;
begin
  t := lower(normalize(raw, NFKD));
  t := regexp_replace(t, '[̀-ͯ​-‍⁠﻿­]', '', 'g');
  t := translate(t, 'аеорсхукмтвні', 'aeopcxykmtbhi');
  if t ~ '^[0-9]+$' then return ''; end if;                      -- plain numbers: 455 stays 455
  t := regexp_replace(t, '^!+|!+$', '', 'g');                    -- "fuck!!" but keep "sh!t"
  t := translate(t, '013457@$|!+8€', 'oieastasiitbe');           -- 0→o 1→i 3→e 4→a 5→s 7→t @→a dollar→s |→i !→i +→t 8→b €→e
  return regexp_replace(t, '[^a-z]', '', 'g');                   -- f*ck → fck
end $$;

-- Whole message → the same message with each banned word turned into stars.
create or replace function public.censor_text(p text) returns text
  language plpgsql stable security definer set search_path = public as
$$
declare
  sep  constant text := '[\s.,;:?"''()\[\]{}<>/\\_~=-]+';
  toks text[];
  seps text[];
  norm text[] := '{}';
  bad  boolean[] := '{}';
  n    int;
  i    int;
  j    int;
  k    int;
  acc  text;
  res  text := '';
begin
  if p is null or p = '' then return p; end if;
  toks := regexp_split_to_array(p, sep);                         -- the words…
  seps := array(select m[1] from regexp_matches(p, '(' || sep || ')', 'g') as m);   -- …and what's between them
  n := array_length(toks, 1);
  for i in 1..n loop
    norm[i] := public.normalize_token(toks[i]);
    bad[i]  := false;
  end loop;

  i := 1;
  while i <= n loop
    if length(norm[i]) = 1 then
      -- single letters in a row: "f u c k" is checked as "fuck"
      j := i; acc := '';
      while j <= n and length(norm[j]) <= 1 loop
        acc := acc || norm[j]; j := j + 1;
      end loop;
      if length(acc) >= 2 and public.banned_in_token(acc) is not null then
        for k in i..j - 1 loop
          if norm[k] <> '' then bad[k] := true; end if;
        end loop;
      end if;
      i := j;
    else
      if norm[i] <> '' and public.banned_in_token(norm[i]) is not null then bad[i] := true; end if;
      i := i + 1;
    end if;
  end loop;

  for i in 1..n loop
    res := res || case when bad[i] then repeat('*', char_length(toks[i])) else toks[i] end;
    if i <= coalesce(array_length(seps, 1), 0) then res := res || seps[i]; end if;
  end loop;
  return res;
end $$;

-- ── Chat (not announcements): star out, don't refuse ─────────────────────
create or replace function public.messages_filter() returns trigger
  language plpgsql security definer set search_path = public as
$$
begin
  if new.recipient_group <> '__announcements__' then
    new.content := public.censor_text(new.content);
  end if;
  return new;
end $$;
drop trigger if exists messages_filter on public.messages;
create trigger messages_filter before insert or update of content on public.messages
  for each row execute function public.messages_filter();

-- ── E-POI chits: questions ───────────────────────────────────────────────
create or replace function public.pois_filter() returns trigger
  language plpgsql security definer set search_path = public as
$$
begin
  new.question := public.censor_text(new.question);
  return new;
end $$;
drop trigger if exists pois_filter on public.pois;
create trigger pois_filter before insert on public.pois
  for each row execute function public.pois_filter();

-- ── E-POI chits: answers ─────────────────────────────────────────────────
create or replace function public.poi_answer(p_id bigint, p_answer text) returns void
  language plpgsql security definer set search_path = public as
$$
begin
  perform public.enforce_slowmode('poi_answer');
  update public.pois
     set answer = public.censor_text(p_answer), answer_status = 'pending', updated_at = now()
   where id = p_id
     and to_user = auth.uid()
     and question_status = 'approved'
     and (answer_status is null or answer_status = 'rejected');
  if not found then raise exception 'You cannot answer this POI'; end if;
end $$;
grant execute on function public.poi_answer(bigint, text) to authenticated;

-- The old refuse-the-message check is no longer used.
drop function if exists public.enforce_clean_text(text);
