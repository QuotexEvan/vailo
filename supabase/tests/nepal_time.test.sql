-- Trek days follow Nepal time (#35, N01). 20261212070000_nepal_calendar.sql pins the time zone
-- on each function that reads today's date. A later `create or replace function` that leaves
-- out `set timezone to 'Asia/Kathmandu'` silently drops the setting, and the function falls
-- back to the server's UTC date. This catches that.

begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

select is(
  array(
    select p.proname::text
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosrc ~* '(current_date|localtimestamp|current_timestamp\s*::\s*date|now\(\)\s*::\s*date)'
      and not exists (
        select 1 from unnest(coalesce(p.proconfig, '{}')) c where lower(c) = 'timezone=asia/kathmandu'
      )
    order by 1
  ),
  '{}'::text[],
  'every function that reads today''s date runs in Nepal time'
);

-- The check above only works if it can see the setting. Make sure it does on a known function.
select ok(
  (select 'timezone=asia/kathmandu' = any (select lower(unnest(proconfig))) from pg_proc
   where oid = 'public.join_event(text, text, text)'::regprocedure),
  'join_event carries the Nepal time setting'
);

select * from finish();
rollback;
