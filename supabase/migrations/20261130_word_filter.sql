-- SODMUN portal: block swear words and slurs in chat messages and E-POI chits.
-- Run once in Supabase → SQL Editor, after 20261130_slowmode.sql. Safe to re-run.
--
-- A blocked message is refused by the database, so it's never stored or seen.
-- The app reads the same list from public.banned_words to warn before sending.
-- src/wordFilter.ts mirrors find_banned_word() below; change both together.
--
-- What it catches, besides the plain word:
--   letters left out     fking, fck, fkn, sht, btch      (vowel-less spellings, plus listed short forms)
--   symbols and numbers  f*ck, sh!t, a5s, b1tch, @ss
--   stretched letters    fuuuuck, shiiit, asssss
--   spaced or dotted     f u c k, f.u.c.k, f-u-c-k
--   inside other words   motherfucker, bullshit, dumbass (for the 'sub' words only)
--   endings              fucking, pissed, asses, dickhead
-- What it leaves alone: country names (Niger, Nigeria), ordinary words that
-- contain a short bad word (class, assessment, constitution, Hancock, cockpit,
-- spices, Shiite, pornography), plain numbers (455), and serious MUN topics
-- (rape, genocide, Nazi), which delegates need to be able to name.
-- public.allowed_words lists real words a rule would otherwise catch.
--
-- To add a word:     insert into public.banned_words (word, mode) values ('newword', 'word');
-- To drop a word:    delete from public.banned_words where word = 'damn';
-- To allow a word:   insert into public.allowed_words (word) values ('cocked');
-- mode 'sub':  blocked anywhere inside a word. Use only for words that never
--              appear inside an innocent word.
-- mode 'word': blocked as a whole word, with common endings (s, ed, ing, er…).
-- skeleton:    also block the spelling with its vowels left out (fck, btch).

create table if not exists public.banned_words (
  word     text    primary key check (word ~ '^[a-z]+$'),
  mode     text    not null check (mode in ('sub', 'word')),
  skeleton boolean not null default true
);
alter table public.banned_words enable row level security;
drop policy if exists banned_words_read on public.banned_words;
create policy banned_words_read on public.banned_words for select to authenticated using (true);

insert into public.banned_words (word, mode, skeleton) values
  -- anywhere inside a word
  ('fuck','sub',true), ('shit','sub',true), ('cunt','sub',false), ('bitch','sub',true),
  ('bastard','sub',true), ('whore','sub',false), ('slut','sub',true), ('twat','sub',true),
  ('pussy','sub',true), ('nigg','sub',true), ('fagg','sub',true),
  ('asshole','sub',true), ('arsehole','sub',true), ('jackass','sub',true), ('dumbass','sub',true),
  ('smartass','sub',true), ('badass','sub',true), ('goddamn','sub',true), ('dickhead','sub',true),
  ('cocksucker','sub',true), ('wanker','sub',true), ('bollock','sub',true), ('douche','sub',true),
  ('jizz','sub',true), ('dildo','sub',false), ('skank','sub',true), ('jerkoff','sub',true),
  ('motherf','sub',false),
  -- whole words (with endings)
  ('ass','word',false), ('arse','word',true), ('dick','word',true), ('cock','word',true),
  ('tit','word',false), ('tits','word',false), ('titty','word',false), ('titties','word',false),
  ('boob','word',false), ('boobs','word',false), ('boobies','word',false),
  ('piss','word',true), ('crap','word',true), ('crappy','word',false), ('damn','word',true),
  ('dammit','word',false), ('prick','word',true), ('wank','word',true), ('fag','word',false),
  ('hoe','word',false), ('thot','word',false), ('retard','word',true), ('spic','word',false),
  ('chink','word',true), ('kike','word',false), ('coon','word',false), ('tranny','word',true),
  ('dyke','word',false), ('porn','word',false), ('porno','word',false), ('damnit','word',false),
  -- abbreviations and deliberate misspellings
  ('wtf','word',false), ('stfu','word',false), ('gtfo','word',false), ('fml','word',false),
  ('lmfao','word',false), ('omfg','word',false), ('kys','word',false), ('mf','word',false),
  ('mofo','word',false), ('fk','word',false), ('fkn','word',false), ('fuk','word',false),
  ('fuq','word',false), ('fuc','word',false), ('fucc','word',false), ('phuck','word',false),
  ('phuk','word',false), ('fcuk','word',false), ('fuxk','word',false), ('fvck','word',false),
  ('effing','word',false), ('effin','word',false), ('shyt','word',false), ('biatch','word',false),
  ('beyotch','word',false), ('ahole','word',false), ('azz','word',false)
on conflict (word) do nothing;

-- Real words that a rule above would wrongly catch. Never blocked.
create table if not exists public.allowed_words (
  word text primary key check (word ~ '^[a-z]+$')
);
alter table public.allowed_words enable row level security;
drop policy if exists allowed_words_read on public.allowed_words;
create policy allowed_words_read on public.allowed_words for select to authenticated using (true);

insert into public.allowed_words (word) values
  ('shiite'), ('shiites'), ('shiitake'), ('shitake'), ('scunthorpe'), ('matsushita'),
  ('spice'), ('spices'), ('spiced'), ('spicer'), ('spicier'),
  ('niggle'), ('niggles'), ('niggled'), ('niggling'), ('niggard'), ('niggardly'),
  ('pricked'), ('pricking'), ('titer'), ('titers'), ('psst')
on conflict (word) do nothing;

-- ── Matching ─────────────────────────────────────────────────────────────
-- One normalised token (letters a–z only) → the banned word it matches, or null.
create or replace function public.banned_in_token(t text) returns text
  language sql stable security definer set search_path = public as
$$
  with f as (   -- the token with stretched letters squeezed: to two, and to one
    select distinct x from unnest(array[
      regexp_replace(t, '(.)\1\1+', '\1\1', 'g'),
      regexp_replace(t, '(.)\1+',   '\1',   'g')]) as x
  ),
  c as (        -- ...and each of those with a common ending taken off
    select x from f
    union
    select left(f.x, length(f.x) - length(s))
      from f, unnest(array['s','es','ed','d','er','ers','r','ing','in','ng','n','head','face','hole','wad','bag','off']) as s
     where right(f.x, length(s)) = s and length(f.x) - length(s) >= 2
  ),
  w as (
    select word, mode, skeleton, regexp_replace(word, '[aeiouy]', '', 'g') as skel
      from public.banned_words
  )
  select w.word from w
   where not exists (select 1 from public.allowed_words a where a.word = t or a.word in (select x from f))
     and ((w.mode = 'sub' and exists (select 1 from f where position(w.word in f.x) > 0))
      or exists (select 1 from c where c.x = w.word)
      or (w.skeleton and length(w.skel) >= 3
          and exists (select 1 from c where c.x !~ '[aeiouy]' and c.x = w.skel)))
   limit 1
$$;

-- Whole message → the first banned word found, or null.
create or replace function public.find_banned_word(p text) returns text
  language plpgsql stable security definer set search_path = public as
$$
declare
  s    text;
  t    text;
  run  text := '';
  hit  text;
begin
  if p is null or p = '' then return null; end if;
  -- lower case, accents off (é → e), invisible characters out, look-alike Cyrillic letters to Latin
  s := lower(normalize(p, NFKD));
  s := regexp_replace(s, '[̀-ͯ​-‍⁠﻿­]', '', 'g');
  s := translate(s, 'аеорсхукмтвні', 'aeopcxykmtbhi');

  foreach t in array regexp_split_to_array(s, '[\s.,;:?"''()\[\]{}<>/\\_~=-]+') loop
    if t ~ '^[0-9]+$' then continue; end if;                    -- plain numbers: 455 is not "ass"
    t := regexp_replace(t, '^!+|!+$', '', 'g');                  -- "fuck!!" but keep "sh!t"
    t := translate(t, '013457@$|!+8€', 'oieastasiitbe');         -- 0→o 1→i 3→e 4→a 5→s 7→t @→a $→s |→i !→i +→t 8→b €→e
    t := regexp_replace(t, '[^a-z]', '', 'g');                   -- f*ck → fck
    if t = '' then continue; end if;
    if length(t) = 1 then run := run || t; continue; end if;     -- f u c k → fuck
    if length(run) >= 2 then
      hit := public.banned_in_token(run);
      if hit is not null then return hit; end if;
    end if;
    run := '';
    hit := public.banned_in_token(t);
    if hit is not null then return hit; end if;
  end loop;
  if length(run) >= 2 then return public.banned_in_token(run); end if;
  return null;
end $$;

create or replace function public.enforce_clean_text(p text) returns void
  language plpgsql stable security definer set search_path = public as
$$
begin
  if auth.uid() is null then return; end if;   -- service role / dashboard
  if public.find_banned_word(p) is not null then
    raise exception 'blocked_word' using errcode = 'P0422',
      hint = 'This contains language that is not allowed on the SODMUN portal.';
  end if;
end $$;
revoke execute on function public.enforce_clean_text(text) from public, anon, authenticated;

-- ── Chat (not announcements) ─────────────────────────────────────────────
-- Named so it runs before the slowmode trigger: a blocked message doesn't
-- use up the sender's slowmode wait.
create or replace function public.messages_filter() returns trigger
  language plpgsql security definer set search_path = public as
$$
begin
  if new.recipient_group <> '__announcements__' then
    perform public.enforce_clean_text(new.content);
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
  perform public.enforce_clean_text(new.question);
  return new;
end $$;
drop trigger if exists pois_filter on public.pois;
create trigger pois_filter before insert on public.pois
  for each row execute function public.pois_filter();

-- ── E-POI chits: answers (as in 20261130_slowmode.sql, plus the filter) ──
create or replace function public.poi_answer(p_id bigint, p_answer text) returns void
  language plpgsql security definer set search_path = public as
$$
begin
  perform public.enforce_clean_text(p_answer);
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
