-- Cancellation grace (migration 20261210060000).
-- ebc12day: host ...01, with members going. gokyo: host ...07, with a member going.

begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- Fixture only: these dates overlap other seed treks for people in each group.
-- The overlap rule (event_plan_members) is not under test here, so skip it for the setup.
alter table events disable trigger event_plan_members;
-- Posted an hour ago, starts in 5 days, people have joined: cancelling is free.
update events set created_at = now() - interval '1 hour', start_date = current_date + 5, end_date = current_date + 12 where id = 'ebc12day';
alter table events enable trigger event_plan_members;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select cancel_event('ebc12day');
reset role;
select is((select count(*)::int from strikes where event_id = 'ebc12day' and reason = 'late_cancel'), 0, 'inside 24 hours of posting: no strike');
select ok((select cancelled_in_grace from events where id = 'ebc12day'), 'inside 24 hours: marked as in grace, so not shown');

-- Posted two days ago, same situation: a strike, and it shows.
alter table events disable trigger event_plan_members;
update events set created_at = now() - interval '2 days', start_date = current_date + 5, end_date = current_date + 12 where id = 'gokyo';
alter table events enable trigger event_plan_members;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}', true);
set local role authenticated;
select cancel_event('gokyo');
reset role;
select is((select count(*)::int from strikes where event_id = 'gokyo' and reason = 'late_cancel'), 1, 'after 24 hours: the late cancel is a strike');
select ok(not (select cancelled_in_grace from events where id = 'gokyo'), 'after 24 hours: it counts on the profile');

select * from finish();
rollback;
