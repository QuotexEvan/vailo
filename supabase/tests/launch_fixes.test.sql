-- Launch-blocking bugs from Desmosy/vailo#19, one or more checks each.
-- Runs against the seed data (`npm run db:reset`) with `supabase test db`.
-- Everything happens in one transaction that is rolled back at the end.
--
-- Acting as someone: set the JWT claims and switch to the authenticated role,
-- the same path PostgREST uses. `reset role` goes back to the owner for setup.
--
-- Seed people:  Pasang ...01 (verified guide, account), Aiko ...04, Mardi host ...05,
--               Tom ...03 (langtang host, one seed strike), Maya ...07, Jules ...08 (abc-share host).
-- Seed guides:  Pasang b...01 (on ebc12day), Dawa Tamang b...02 (GL-10234, no account, on langtang).

begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- Two new accounts with no guide record: Sam and Bob.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values ('c0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sam@launch.test', '{"name":"Sam"}'),
       ('c0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob@launch.test', '{"name":"Bob"}');

-- G04: a new account can't take over an existing verified licence --------------
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select register_as_guide('gl-10234 ', 'Not Dawa', '')$$, 'P0001', null,
  'G04: claiming an existing licence number is refused');
reset role;
select is((select profile_id from guides where licence_number = 'GL-10234'), null,
  'G04: Dawa''s licence stays unlinked');

-- G12: someone with no guide record can't remove a trek's guide ----------------
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select remove_guide('langtang')$$, 'P0001', 'Only the host or the guide can do this',
  'G12: an outsider is refused');
reset role;
select ok(exists (select 1 from guide_assignments where event_id = 'langtang'), 'G12: the guide is still assigned');

-- R10: someone with no guide record can't appeal another person's decision ------
insert into sanctions (guide_id, kind, cause) values ('b0000000-0000-4000-8000-000000000001', 'warning', 'reliability');
insert into sanctions (user_id, kind, cause) values ('a0000000-0000-4000-8000-000000000007', 'warning', 'reliability');
-- Look the ids up as the owner: Sam can't see other people's sanctions.
select set_config('t.guide_sanction', (select max(id) from sanctions where guide_id = 'b0000000-0000-4000-8000-000000000001')::text, true);
select set_config('t.user_sanction', (select max(id) from sanctions where user_id = 'a0000000-0000-4000-8000-000000000007')::text, true);
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(format('select file_appeal(%s, %L)', current_setting('t.guide_sanction'), 'This is not my decision at all.'),
  'P0001', 'Decision not found', 'R10: appealing a guide''s decision is refused');
select throws_ok(format('select file_appeal(%s, %L)', current_setting('t.user_sanction'), 'This is not my decision at all.'),
  'P0001', 'Decision not found', 'R10: appealing a member''s decision is refused');
reset role;

-- T08: a host can't delete a trek outright ---------------------------------------
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$delete from events where id = 'abc-share'$$, '42501', null, 'T08: deleting a trek is refused');
reset role;
select ok(exists (select 1 from events where id = 'abc-share'), 'T08: the trek is still there');

-- D07: no treks starting today or earlier ----------------------------------------
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$insert into events (host_id, title, region, start_point, start_date, end_date, difficulty)
  values ('a0000000-0000-4000-8000-000000000008', 'Past trek', 'annapurna', 'Nayapul', current_date - 3, current_date + 2, 'moderate')$$,
  'P0001', null, 'D07: a start date in the past is refused');
select throws_ok($$insert into events (host_id, title, region, start_point, start_date, end_date, difficulty)
  values ('a0000000-0000-4000-8000-000000000008', 'Today trek', 'annapurna', 'Nayapul', current_date, current_date + 2, 'moderate')$$,
  'P0001', null, 'D07: a start date of today is refused');
reset role;

-- G08: a suspended guide loses guide access to their treks ----------------------
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select ok(is_event_guide('ebc12day'), 'G08: Pasang is the guide before suspension');
reset role;
update guides set suspended_at = now() where id = 'b0000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select ok(not is_event_guide('ebc12day'), 'G08: a suspended guide is not treated as the trek''s guide');
reset role;
update guides set suspended_at = null where id = 'b0000000-0000-4000-8000-000000000001';

-- R05: voiding a strike recalculates later sanctions ------------------------------
insert into strikes (user_id, event_id, reason) values ('c0000000-0000-4000-8000-000000000002', 'khopra', 'no_show');
insert into strikes (user_id, event_id, reason) values ('c0000000-0000-4000-8000-000000000002', 'langtang', 'no_show');
insert into strikes (user_id, event_id, reason) values ('c0000000-0000-4000-8000-000000000002', 'mardi', 'no_show');
select is(standing('c0000000-0000-4000-8000-000000000002'), 'banned', 'R05: three strikes ban Bob');
select void_strike((select min(id) from strikes where user_id = 'c0000000-0000-4000-8000-000000000002'), 'Wrongly marked');
select is(standing('c0000000-0000-4000-8000-000000000002'), 'blocked', 'R05: voiding the first strike leaves a block, not a ban');
select void_strike((select min(id) from strikes where user_id = 'c0000000-0000-4000-8000-000000000002' and voided_at is null), 'Wrongly marked');
select is(standing('c0000000-0000-4000-8000-000000000002'), 'ok', 'R05: one strike left is only a warning');

insert into strikes (guide_id, event_id, reason) values ('b0000000-0000-4000-8000-000000000001', 'khopra', 'no_show');
insert into strikes (guide_id, event_id, reason) values ('b0000000-0000-4000-8000-000000000001', 'langtang', 'no_show');
insert into strikes (guide_id, event_id, reason) values ('b0000000-0000-4000-8000-000000000001', 'mardi', 'no_show');
select void_strike((select min(id) from strikes where guide_id = 'b0000000-0000-4000-8000-000000000001'), 'Wrongly marked');
select ok(not exists (select 1 from sanctions where guide_id = 'b0000000-0000-4000-8000-000000000001'
               and kind = 'guide_suspended' and lifted_at is null),
  'R05: voiding a guide strike lifts the suspension sanction too');

-- R06 and J06: approving a request --------------------------------------------------
-- Request 2: Aiko is pending on mardi (host ...05).
insert into sanctions (user_id, kind, cause) values ('a0000000-0000-4000-8000-000000000004', 'ban', 'safety');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select respond_to_request(2, true)$$, 'P0001', null, 'R06: a banned person''s request can''t be approved');
reset role;
update sanctions set lifted_at = now() where user_id = 'a0000000-0000-4000-8000-000000000004' and kind = 'ban';
-- Put request 2 back to pending, in case the step above let it through.
update join_requests set status = 'pending', decided_at = null where id = 2;
delete from memberships where event_id = 'mardi' and user_id = 'a0000000-0000-4000-8000-000000000004';
-- Keep this one-day fixture free of the host's other commitments.
update events set start_date = current_date, end_date = current_date where id = 'mardi';
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select respond_to_request(2, true)$$, 'P0001', 'This trek has already started',
  'J06: a request can''t be approved on the start day');
reset role;

-- J07: the database itself holds the 3-pending-requests limit ----------------------
insert into join_requests (event_id, user_id, status, expires_at) values
  ('abc-share', 'c0000000-0000-4000-8000-000000000001', 'pending', now() + interval '72 hours'),
  ('langtang', 'c0000000-0000-4000-8000-000000000001', 'pending', now() + interval '72 hours'),
  ('gokyo', 'c0000000-0000-4000-8000-000000000001', 'pending', now() + interval '72 hours');
select throws_ok($$insert into join_requests (event_id, user_id, status, expires_at)
  values ('ebc12day', 'c0000000-0000-4000-8000-000000000001', 'pending', now() + interval '72 hours')$$, 'P0001', null,
  'J07: a 4th pending request is refused');

-- C08: leaving a cancelled trek is never a late drop-out -----------------------------
-- Last, because it cancels abc-share.
update memberships set reconfirm = 'done', reconfirm_reason = 'starting_soon' where event_id = 'abc-share' and user_id = 'a0000000-0000-4000-8000-000000000007';
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
set local role authenticated;
select cancel_event('abc-share');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000007","role":"authenticated"}', true);
select is(leave_event('abc-share'), 'free', 'C08: leaving a cancelled trek is free');
reset role;
select ok(not exists (select 1 from strikes where user_id = 'a0000000-0000-4000-8000-000000000007' and event_id = 'abc-share'),
  'C08: no strike');

select * from finish();
rollback;
