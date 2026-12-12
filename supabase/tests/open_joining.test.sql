-- Launch: an account is enough to join, host and take part in the Feed.
-- Verified now means only "ID checked by Staff" (migration 20261205050000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Neither seed setting nor Staff has verified this account.
delete from dev_settings where key = 'auto_verify';
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values ('c0000000-0000-4000-8000-000000000021', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fresh@open.test', '{"name":"Fresh"}');
update profiles set phone_verified_at = null, id_verified_at = null where id = 'c0000000-0000-4000-8000-000000000021';
insert into profile_private (id, emergency_name, emergency_phone) values ('c0000000-0000-4000-8000-000000000021', 'Mum', '+44 7700 900000')
on conflict (id) do update set emergency_name = excluded.emergency_name, emergency_phone = excluded.emergency_phone;

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
set local role authenticated;

select ok(not is_verified(), 'a new account is not Verified');
select is(join_event('ebc12day', 'Keen to come', null), 'pending', 'an unverified account can ask to join');
select lives_ok($$insert into events (host_id, title, region, start_point, start_date, end_date, difficulty)
  values ('c0000000-0000-4000-8000-000000000021', 'Shivapuri day hike', 'kathmandu', 'Budhanilkantha', current_date + 10, current_date + 10, 'easy')$$,
  'an unverified account can host');
select throws_ok($$insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty)
  values ('staff', 'c0000000-0000-4000-8000-000000000021', 'Picked my own id', 'kathmandu', 'Thamel', current_date + 40, current_date + 40, 'easy')$$,
  '42501', null, 'a host cannot set columns the form never sends');
select lives_ok($$insert into posts (user_id, image_url) values ('c0000000-0000-4000-8000-000000000021', 'art:everest-3')$$,
  'an unverified account can post in the Feed');
select lives_ok($$insert into post_likes (user_id, post_id) values ('c0000000-0000-4000-8000-000000000021', (select min(id) from posts))$$,
  'an unverified account can like');
select lives_ok($$insert into direct_messages (sender_id, recipient_id, body)
  values ('c0000000-0000-4000-8000-000000000021', 'a0000000-0000-4000-8000-000000000008', 'Hi Jules')$$,
  'an unverified account can send a direct message');

-- Verified is Staff's ID check alone: no phone needed.
reset role;
update profiles set id_verified_at = now() where id = 'c0000000-0000-4000-8000-000000000021';
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
set local role authenticated;
select ok(is_verified(), 'an ID checked by Staff makes the account Verified');
reset role;

-- The emergency contact is still required to ask to join.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values ('c0000000-0000-4000-8000-000000000022', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nocontact@open.test', '{"name":"No Contact"}');
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000022","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select join_event('ebc12day', 'hi', null)$$, 'P0001',
  'Add an emergency contact to your profile before you ask to join.', 'an emergency contact is still needed to join');
reset role;

select * from finish();
rollback;
