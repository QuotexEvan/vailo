-- Check-ins open on a trek's first day, not the day before (migration 20261210050000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.
-- Isolate this window from the seed group's other commitments.

begin;
set local timezone to 'Asia/Kathmandu';
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, instance_id, aud, role, email)
values ('c0000000-0000-4000-8000-000000000088','00000000-0000-0000-0000-000000000000','authenticated','authenticated','host@window.test');
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty)
values ('window-test','c0000000-0000-4000-8000-000000000088','Window test','kathmandu','Thamel',current_date+1,current_date+8,'easy');
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000088","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select check_in('window-test')$$, 'P0001',
  'Check-ins open on the first day of the trek and close the day after it ends.',
  'the day before the start, check-ins are still closed');
reset role;

update events set start_date = current_date, end_date = current_date + 7 where id = 'window-test';
set local role authenticated;
select lives_ok($$select check_in('window-test')$$, 'on the first day, the host can check in');
reset role;

update events set start_date = current_date - 9, end_date = current_date - 2 where id = 'window-test';
set local role authenticated;
select throws_ok($$select check_in('window-test')$$, 'P0001', null, 'two days after the end, check-ins are closed');
reset role;

select * from finish();
rollback;
