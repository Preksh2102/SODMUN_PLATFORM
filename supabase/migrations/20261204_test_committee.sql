-- 20261204_test_committee.sql
-- A separate TEST committee for the test accounts (chair@sodmun.com, del@sodmun.com),
-- so nothing they do shows up in the real UNSC. Moves their messages and chits too.

insert into public.committees (code, name, kind, sort)
values ('TEST', 'Test committee (not a real committee)', 'traditional', 999)
on conflict (code) do update set name = excluded.name, sort = excluded.sort;

with t as (select id from public.users where email in ('chair@sodmun.com', 'del@sodmun.com'))
update public.messages set recipient_group = 'TEST'
 where recipient_group = 'UNSC' and sender_id in (select id from t);

with t as (select id from public.users where email in ('chair@sodmun.com', 'del@sodmun.com'))
update public.pois set committee = 'TEST'
 where committee = 'UNSC' and (from_user in (select id from t) or to_user in (select id from t));

update public.users set committee = 'TEST', full_name = 'Test Chair', position = 'Head Chair' where email = 'chair@sodmun.com';
update public.users set committee = 'TEST', full_name = 'Test Delegate' where email = 'del@sodmun.com';
