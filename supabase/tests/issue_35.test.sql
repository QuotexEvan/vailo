-- Run on a local, seeded Supabase database with supabase test db.
begin;
set local timezone to 'Asia/Kathmandu';
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
select u.id::uuid, '00000000-0000-0000-0000-000000000000','authenticated','authenticated',u.email
from (values
  ('c0000000-0000-4000-8000-000000000091','host@issue35.test'),
  ('c0000000-0000-4000-8000-000000000092','first@issue35.test'),
  ('c0000000-0000-4000-8000-000000000093','later@issue35.test')
) u(id,email);
update profiles set name = 'Test member' where id in ('c0000000-0000-4000-8000-000000000091', 'c0000000-0000-4000-8000-000000000092', 'c0000000-0000-4000-8000-000000000093');
select ok((select id_verified_at is null from profiles where id = 'c0000000-0000-4000-8000-000000000092'), 'no automatic badge');
select ok(not valid_emergency_contact('Test', '+1 12', ''), 'short number is not a contact');
select ok(not valid_emergency_contact('Test', '', 'not-an-email'), 'reject malformed email');
update profile_private set emergency_name = 'Family', emergency_email = 'family@example.org', gender = 'woman'
  where id in ('c0000000-0000-4000-8000-000000000091', 'c0000000-0000-4000-8000-000000000092', 'c0000000-0000-4000-8000-000000000093');
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity, budget_usd)
  values ('case-35','c0000000-0000-4000-8000-000000000091','Consent test','kathmandu','Thamel',current_date+10,current_date+11,'easy',8,100);
update events set plan_sent_at = now() where id = 'case-35';

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000092","role":"authenticated"}', true);
set local role authenticated;
select is(join_event('case-35'), 'pending', 'request before invitation');
reset role;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000091","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select invite_member('case-35','c0000000-0000-4000-8000-000000000092')$$, 'host invites a pending applicant');
reset role;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000092","role":"authenticated"}', true);
set local role authenticated;
select is(accept_member_invite('case-35'), 'going', 'accepting supersedes a request');
select throws_ok($$select accept_member_invite('case-35')$$, 'P0001', null, 'invite consumed exactly once');
reset role;
select ok(exists(select 1 from email_outbox where event_id='case-35' and user_id='c0000000-0000-4000-8000-000000000092' and kind='plan'),
  'late join queues an emergency plan');
update profile_private set emergency_email = 'new@example.org' where id = 'c0000000-0000-4000-8000-000000000092';
select is((select to_email from email_outbox where event_id='case-35' and user_id='c0000000-0000-4000-8000-000000000092'
  and kind='plan' and sent_at is null), 'new@example.org', 'no duplicate or stale unsent plan');
select ok(not was_in_event('c0000000-0000-4000-8000-000000000092','case-35'), 'cannot tag a future trek');

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000091","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select edit_event('case-35','{"budget_usd":110}')$$,'exactly 10 percent');
select ok((select reconfirm is null from memberships where event_id='case-35' and user_id='c0000000-0000-4000-8000-000000000092'),
  '10 percent alone does not ask');
select invite_member('case-35','c0000000-0000-4000-8000-000000000093');
reset role;
insert into sanctions (user_id,kind,cause) values ('c0000000-0000-4000-8000-000000000093','ban','safety');
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000093","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select accept_member_invite('case-35')$$, 'P0001', null, 'ban after invitation still applies');
select file_appeal((select id from sanctions where user_id=auth.uid()), 'Please check the record.');
reset role;
update sanctions set lifted_at=now() where user_id='c0000000-0000-4000-8000-000000000093';
select is((select status from appeals where user_id='c0000000-0000-4000-8000-000000000093'),'overturned','lift resolves the open appeal');
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000093","role":"authenticated"}', true);
set local role authenticated;
select is(accept_member_invite('case-35'),'going','member agrees to the new price');
reset role;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000091","role":"authenticated"}', true);
set local role authenticated;
select edit_event('case-35','{"budget_usd":121}');
select is((select reconfirm from memberships where event_id='case-35' and user_id='c0000000-0000-4000-8000-000000000092'),
  'needed', 'cumulative price change crosses the original baseline');
select ok((select reconfirm is null from memberships where event_id='case-35' and user_id='c0000000-0000-4000-8000-000000000093'),
  'later member is still at exactly 10 percent');
select edit_event('case-35',jsonb_build_object('end_date',current_date+12));
reset role;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000092","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select reconfirm_event(id,plan_version-1,now()) from events where id='case-35'$$,
  'P0001', 'The plan changed. Refresh the trek and review the latest details.', 'reject stale plan');
select ok((select pending_changes like '%121%dates%' from memberships where event_id='case-35' and user_id=auth.uid()),
  'unanswered changes accumulate');
select lives_ok($$select reconfirm_event(e.id,e.plan_version,m.reconfirm_asked_at)
  from events e join memberships m on e.id=m.event_id where e.id='case-35' and m.user_id=auth.uid()$$,
  'fresh prompt succeeds');
reset role;
select is((select agreed_budget_usd from memberships where event_id='case-35' and user_id='c0000000-0000-4000-8000-000000000092'),121,
  'agreement updates the baseline');
select is(confirmation_due('2026-12-11 17:30+00','2026-12-12'),'2026-12-11 18:15+00'::timestamptz,
  'the Nepal day boundary caps a late ask');
update memberships set reconfirm_asked_at=now()-interval '25 hours' where event_id='case-35' and user_id='c0000000-0000-4000-8000-000000000093';
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000093","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select reconfirm_event(id,plan_version,now()-interval '25 hours') from events where id='case-35'$$,
  'P0001','The reconfirmation deadline has passed.','deadline enforced without waiting for cron');
reset role;
select release_unconfirmed();
select ok((status_by_token(status_token('case-35','c0000000-0000-4000-8000-000000000093'))->>'left_group')::boolean,
  'status link reports departure');

-- Legacy rows from before reports_check_target existed: insert them past that check.
alter table reports disable trigger reports_check_target;
insert into reports (reporter_id,target_type,target_id,reason) values
  ('c0000000-0000-4000-8000-000000000092','message','12345678901234567890123','Bad message'),
  ('c0000000-0000-4000-8000-000000000092','post','not-a-number','Bad post');
alter table reports enable trigger reports_check_target;
update profiles set is_staff = true where id='c0000000-0000-4000-8000-000000000091';
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000091","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from staff_other_reports() where target_id in ('12345678901234567890123','not-a-number')
  and subject_id is null),2,'malformed targets remain actionable in the staff queue');
select lives_ok($$select * from staff_content_reports()$$,'a bad id cannot break content reports');
select throws_ok($$select * from expired_post_photos()$$,'42501',null,'cleanup is server only');
select lives_ok($$select * from my_inbox()$$, 'inbox can run under member policies');
reset role;

select * from finish();
rollback;
