-- Demo data for local development only. Never run this against production.

-- Demo badges are assigned explicitly below. Real sign-ups always start unverified.

insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
   confirmation_token, recovery_token, email_change, email_change_token_new)
select
  '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated',
  u.email, crypt('not-a-real-login', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}',
  jsonb_build_object('name', u.name, 'country', u.country), now(), now(), '', '', '', ''
from (values
  ('a0000000-0000-4000-8000-000000000001', 'pasang@sathi.test', 'Pasang Sherpa', 'NP'),
  ('a0000000-0000-4000-8000-000000000002', 'lena@sathi.test', 'Lena Vogel', 'DE'),
  ('a0000000-0000-4000-8000-000000000003', 'tom@sathi.test', 'Tom Hadley', 'GB'),
  ('a0000000-0000-4000-8000-000000000004', 'aiko@sathi.test', 'Aiko Mori', 'JP'),
  ('a0000000-0000-4000-8000-000000000005', 'sofia@sathi.test', 'Sofia Reyes', 'ES'),
  ('a0000000-0000-4000-8000-000000000006', 'anish@sathi.test', 'Anish Gurung', 'NP'),
  ('a0000000-0000-4000-8000-000000000007', 'maya@sathi.test', 'Maya Cohen', 'US'),
  ('a0000000-0000-4000-8000-000000000008', 'jules@sathi.test', 'Jules Martin', 'FR'),
  ('a0000000-0000-4000-8000-000000000009', 'team@sathi.test', 'Synoh Team', 'NP')
) as u(id, email, name, country);

update public.profiles set multiday_treks = 40, max_altitude_m = 5550, fitness = 5,
  bio = 'Grew up in Khumjung. I have walked to base camp more times than I can count and still like it.'
  where id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set multiday_treks = 2, max_altitude_m = 4200, fitness = 4,
  bio = 'Three months in Asia. Did the Alps hut to hut last summer, first time above 4,000 m.'
  where id = 'a0000000-0000-4000-8000-000000000002';
update public.profiles set multiday_treks = 6, max_altitude_m = 5416, fitness = 3,
  bio = 'Slow walker, early riser. I carry too much camera gear.'
  where id = 'a0000000-0000-4000-8000-000000000003';
update public.profiles set multiday_treks = 0, fitness = 3,
  bio = 'First trek ever. Working remotely from Kathmandu until spring.'
  where id = 'a0000000-0000-4000-8000-000000000004';
update public.profiles set multiday_treks = 1, max_altitude_m = 3500, fitness = 5,
  bio = 'Trail runner from Granada. Happy to go at any pace if the tea is good.'
  where id = 'a0000000-0000-4000-8000-000000000005';
update public.profiles set multiday_treks = 10, max_altitude_m = 5416, fitness = 4,
  bio = 'Pokhara local. I organise weekend hikes around the valley.'
  where id = 'a0000000-0000-4000-8000-000000000006';
update public.profiles set multiday_treks = 3, max_altitude_m = 5200, fitness = 4,
  bio = 'Nurse on a career break. I always have blister plasters.'
  where id = 'a0000000-0000-4000-8000-000000000007';
update public.profiles set multiday_treks = 1, max_altitude_m = 3210, fitness = 3,
  bio = 'Travelling overland from Paris. Looking for people to split a guide with.'
  where id = 'a0000000-0000-4000-8000-000000000008';

-- Private details: gender, Local or Visitor, emergency contact. Tom has no
-- emergency contact yet, so he can't ask to join anything.
update public.profiles set id_verified_at = now()
where id in (select id from auth.users where email like '%@sathi.test' and id::text like 'a0000000-0000-4000-8000-%');

update public.profile_private p set
  gender = v.gender, is_local = v.is_local,
  emergency_name = v.ec_name, emergency_relationship = v.ec_rel, emergency_phone = v.ec_phone, emergency_email = v.ec_email
from (values
  ('a0000000-0000-4000-8000-000000000001', 'man', true, 'Dawa Sherpa', 'Brother', '+977 980 100 0001', ''),
  ('a0000000-0000-4000-8000-000000000002', 'woman', false, 'Petra Vogel', 'Mother', '+49 151 0000 0002', 'petra@example.com'),
  ('a0000000-0000-4000-8000-000000000003', 'man', false, '', '', '', ''),
  ('a0000000-0000-4000-8000-000000000004', 'woman', false, 'Kenji Mori', 'Father', '+81 90 0000 0004', ''),
  ('a0000000-0000-4000-8000-000000000005', 'woman', false, 'Lucia Reyes', 'Sister', '', 'lucia@example.com'),
  ('a0000000-0000-4000-8000-000000000006', 'man', true, 'Sita Gurung', 'Wife', '+977 980 100 0006', ''),
  ('a0000000-0000-4000-8000-000000000007', 'woman', false, 'Dan Cohen', 'Partner', '+1 555 000 0007', 'dan@example.com'),
  ('a0000000-0000-4000-8000-000000000008', 'non_binary', false, 'Claire Martin', 'Friend', '+33 6 00 00 00 08', ''),
  ('a0000000-0000-4000-8000-000000000009', 'prefer_not_to_say', true, 'Office', 'Work', '+977 1 000 0009', '')
) as v(id, gender, is_local, ec_name, ec_rel, ec_phone, ec_email)
where p.id = v.id::uuid;

insert into public.events
  (id, host_id, title, region, start_point, start_date, end_date, flexible_dates, difficulty,
   max_altitude_m, capacity, guide_slot, budget_usd, cover_seed, description)
values
  ('ebc12day', 'a0000000-0000-4000-8000-000000000001', 'Everest Base Camp, 12 days, no rush',
   'everest', 'Lukla', current_date + 9, current_date + 20, false, 'hard', 5364, 6, 'open', 950, 11,
   E'The classic route with two acclimatisation days, one in Namche and one in Dingboche. I guide this as my job, but this one is with friends and I am only asking people to share costs.\n\nDay 1 to 2: Lukla to Namche\nDay 3: rest day in Namche, walk up to the Everest View Hotel\nDay 4 to 6: Tengboche, Dingboche, rest day\nDay 7 to 8: Lobuche, Gorak Shep, base camp\nDay 9: Kala Patthar at sunrise, then down to Pheriche\nDay 10 to 12: back to Lukla\n\nBudget covers teahouses, food and permits. Flights to Lukla are extra.'),
  ('poonhill', 'a0000000-0000-4000-8000-000000000006', 'Poon Hill sunrise loop',
   'annapurna', 'Nayapul, Pokhara', current_date + 3, current_date + 6, false, 'easy', 3210, 8,
   'none', 140, 23,
   E'Four easy days from Pokhara. Stone steps to Ulleri on day one are the only hard part. We get up at 4:30 for sunrise on Poon Hill, then walk through rhododendron forest to Ghandruk.\n\nGood first trek. Bring a warm layer for the morning.'),
  ('abc-share', 'a0000000-0000-4000-8000-000000000008', 'Annapurna Base Camp, looking to split a guide',
   'annapurna', 'Pokhara', current_date + 14, current_date + 22, true, 'moderate', 4130, 4, 'open', 480, 37,
   E'I want to do ABC in about 9 days and would like 2 or 3 people to share a guide with. Dates can move a few days either way.\n\nI am not fast. I like long lunches.'),
  ('langtang', 'a0000000-0000-4000-8000-000000000003', 'Langtang Valley and Kyanjin Ri',
   'langtang', 'Syabrubesi', current_date + 6, current_date + 13, false, 'moderate', 4773, 5, 'open', 420, 42,
   E'Eight days. Bus from Kathmandu to Syabrubesi, three days up the valley to Kyanjin Gompa, one day for Kyanjin Ri, then back down.\n\nGuide is booked. Two spots are taken by me and my partner.'),
  ('mardi', 'a0000000-0000-4000-8000-000000000005', 'Mardi Himal, fast and light',
   'annapurna', 'Kande, Pokhara', current_date + 11, current_date + 14, false, 'moderate', 4500, 4,
   'open', 220, 58,
   E'Four days, long days. Kande to Forest Camp, High Camp, base camp viewpoint and back down to Siding.\n\nPlease only ask to join if you are comfortable with 7 to 8 hours of walking a day.'),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000004', 'Morning hike to Shivapuri peak',
   'kathmandu', 'Budhanilkantha gate', current_date + 2, current_date + 2, false, 'moderate', 2732,
   10, 'none', 15, 64,
   E'Day hike in Shivapuri National Park. We meet at the Budhanilkantha gate at 7:00, reach the top around 11:00 and are back in Thamel for a late lunch.\n\nPark entry is paid at the gate. Bring 2 litres of water.'),
  ('champadevi', 'a0000000-0000-4000-8000-000000000006', 'Champadevi ridge walk',
   'kathmandu', 'Pharping', current_date + 5, current_date + 5, false, 'easy', 2278, 12, 'none', 10, 71,
   E'Half day ridge walk on the south rim of the valley. Clear mornings give you a view from Langtang to Gauri Shankar.'),
  ('manaslu', 'a0000000-0000-4000-8000-000000000002', 'Manaslu Circuit over Larkya La',
   'manaslu', 'Machha Khola', current_date + 24, current_date + 37, true, 'strenuous', 5106, 5,
   'open', 1100, 86,
   E'Fourteen days around Manaslu. This is a restricted area, so the permit needs at least two trekkers and a licensed guide. That is the main reason I am looking for a group.\n\nI have done one high trek before. I would like people who are patient on the acclimatisation days.'),
  ('gokyo', 'a0000000-0000-4000-8000-000000000007', 'Gokyo Lakes and Gokyo Ri',
   'everest', 'Lukla', current_date + 18, current_date + 29, false, 'hard', 5357, 6, 'open', 900, 93,
   E'A quieter way into the Everest region. Turquoise lakes, the Ngozumpa glacier and a view of four 8,000 m peaks from Gokyo Ri.\n\nMingma Lama will guide us. She grew up in Machhermo.'),
  ('mustang', 'a0000000-0000-4000-8000-000000000003', 'Lower Mustang: Jomsom to Muktinath',
   'mustang', 'Jomsom', current_date + 30, current_date + 34, true, 'easy', 3800, 6, 'open', 350, 104,
   E'Five days in the rain shadow. Kagbeni, Muktinath temple, apple pie in Marpha. Dry, windy and very different from the rest of Nepal.');

insert into public.memberships (event_id, user_id, status) values
  ('ebc12day', 'a0000000-0000-4000-8000-000000000002', 'going'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000007', 'going'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000003', 'going'),
  ('poonhill', 'a0000000-0000-4000-8000-000000000004', 'going'),
  ('poonhill', 'a0000000-0000-4000-8000-000000000008', 'going'),
  ('poonhill', 'a0000000-0000-4000-8000-000000000005', 'going'),
  ('abc-share', 'a0000000-0000-4000-8000-000000000004', 'going'),
  ('langtang', 'a0000000-0000-4000-8000-000000000007', 'going'),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000002', 'going'),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000008', 'going'),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000006', 'going'),
  ('champadevi', 'a0000000-0000-4000-8000-000000000004', 'going'),
  ('manaslu', 'a0000000-0000-4000-8000-000000000005', 'going'),
  ('abc-share', 'a0000000-0000-4000-8000-000000000007', 'going'),
  ('gokyo', 'a0000000-0000-4000-8000-000000000005', 'going');

-- Join requests: two waiting for an answer, and one on the waitlist of a full group.
-- abc-share holds 4: Jules (host), Aiko, Maya and the place held for a guide.
insert into public.join_requests (event_id, user_id, status, note, created_at, expires_at) values
  ('ebc12day', 'a0000000-0000-4000-8000-000000000008', 'pending',
   'I have done Poon Hill and walk most days. Happy to split the jeep to Ramechhap.',
   now() - interval '20 hours', now() - interval '20 hours' + interval '72 hours'),
  ('mardi', 'a0000000-0000-4000-8000-000000000004', 'pending',
   'First high trek, but I run three times a week.',
   now() - interval '2 hours', now() - interval '2 hours' + interval '72 hours'),
  ('abc-share', 'a0000000-0000-4000-8000-000000000002', 'waitlisted',
   'My dates are flexible too. Put me down in case someone drops out.',
   now() - interval '5 hours', null);

insert into public.messages (event_id, user_id, channel, body, created_at) values
  ('ebc12day', 'a0000000-0000-4000-8000-000000000008', 'public',
   'Is a sleeping bag needed or do the teahouses have blankets?', now() - interval '2 days'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000001', 'public',
   'Bring one rated to about -10 C. Blankets are there but it gets cold above Dingboche. You can rent one in Thamel.',
   now() - interval '2 days' + interval '40 minutes'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000002', 'group',
   'Booked my Lukla flight from Ramechhap for the morning. Anyone want to share the jeep from Kathmandu?',
   now() - interval '1 day'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000007', 'group',
   'Yes please. I am staying near Thamel.', now() - interval '23 hours'),
  ('poonhill', 'a0000000-0000-4000-8000-000000000004', 'public',
   'Can I join only for the first two days?', now() - interval '5 hours'),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000006', 'group',
   'I will bring sel roti for everyone.', now() - interval '3 hours');

update public.events set route_key = 'ebc' where id = 'ebc12day';
update public.events set route_key = 'poon-hill' where id = 'poonhill';
update public.events set route_key = 'abc' where id = 'abc-share';
update public.events set route_key = 'langtang' where id = 'langtang';
update public.events set route_key = 'mardi' where id = 'mardi';
update public.events set route_key = 'manaslu' where id = 'manaslu';
update public.events set route_key = 'gokyo' where id = 'gokyo';

-- Mardi asks for some experience. Aiko's request was sent before the host
-- raised it, so it stays. Gokyo is women-only and asks for a female guide.
update public.events set min_level = 'some' where id = 'mardi';
update public.events set women_only = true, female_guide_only = true where id = 'gokyo';

-- Feed demo posts
insert into public.posts (user_id, image_url, caption, event_id, created_at) values
  ('a0000000-0000-4000-8000-000000000001', 'art:everest-3', 'Base camp this morning. Clear sky, no wind, tea was still warm when we got there.', null, now() - interval '3 hours'),
  ('a0000000-0000-4000-8000-000000000006', 'art:annapurna-2', 'Poon Hill at 5:40. Worth every one of the Ulleri steps.', null, now() - interval '1 day'),
  ('a0000000-0000-4000-8000-000000000003', 'art:langtang-2', 'Kyanjin Ri from last season. Looking for two more for December.', null, now() - interval '2 days'),
  ('a0000000-0000-4000-8000-000000000002', 'art:manaslu-3', 'The bridge before Jagat. I did not look down.', null, now() - interval '4 days'),
  ('a0000000-0000-4000-8000-000000000007', 'art:everest-1', 'Gokyo. The colour is real.', null, now() - interval '6 days');
insert into public.post_likes (post_id, user_id)
select p.id, u.id from public.posts p join public.profiles u on u.name in ('Lena Vogel','Tom Hadley','Aiko Mori','Sofia Reyes') and u.id <> p.user_id and (p.id + ascii(u.name)) % 3 <> 0;
insert into public.post_comments (post_id, user_id, body, created_at)
select p.id, 'a0000000-0000-4000-8000-000000000008', 'How cold was it at night?', p.created_at + interval '40 minutes' from public.posts p where p.image_url = 'art:everest-3';
insert into public.post_comments (post_id, user_id, body, created_at)
select p.id, 'a0000000-0000-4000-8000-000000000001', 'About -12 C in Gorak Shep. Bring the good sleeping bag.', p.created_at + interval '70 minutes' from public.posts p where p.image_url = 'art:everest-3';

-- More tagged posts from people who were in the group, and older posts so
-- the feed has more than one page.
insert into public.posts (user_id, image_url, caption, event_id, created_at) values
  ('a0000000-0000-4000-8000-000000000002', 'art:everest-2', 'Namche on the acclimatisation day. Bakery count: three.', null, now() - interval '5 hours'),
  ('a0000000-0000-4000-8000-000000000005', 'art:annapurna-3', 'Rhododendrons on the way down to Ghandruk.', null, now() - interval '26 hours');
insert into public.posts (user_id, image_url, caption, created_at)
select
  (array['a0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000005','a0000000-0000-4000-8000-000000000007'])[1 + n % 4]::uuid,
  (array['art:kathmandu-1','art:kathmandu-2','art:mustang-1','art:mustang-2','art:langtang-3','art:other-1','art:other-2','art:other-3'])[1 + n % 8],
  (array['Tea stop with a view.','Prayer flags at the pass.','Long day, good dal bhat.','Morning light on the ridge.','Market day in town.','Dust, wind and apple pie.'])[1 + n % 6],
  now() - interval '7 days' - n * interval '19 hours'
from generate_series(1, 14) as n;

-- A reported post and a reported comment, waiting in the staff queue.
insert into public.post_comments (post_id, user_id, body, created_at)
select p.id, 'a0000000-0000-4000-8000-000000000003', 'DM me for cheap permits, no guide needed, cash only.', p.created_at + interval '2 hours'
from public.posts p where p.image_url = 'art:annapurna-2';
insert into public.reports (reporter_id, target_type, target_id, reason)
select 'a0000000-0000-4000-8000-000000000004', 'comment', c.id::text, 'Selling permits and telling people to skip the guide.'
from public.post_comments c where c.body like 'DM me for cheap permits%';
insert into public.reports (reporter_id, target_type, target_id, reason)
select 'a0000000-0000-4000-8000-000000000005', 'post', p.id::text, 'This photo is mine. They took it from my Instagram.'
from public.posts p where p.image_url = 'art:manaslu-3';

-- Aiko has blocked Tom. Neither sees the other's posts or comments, and
-- neither can message the other. Tom is not told.
insert into public.blocks (blocker_id, blocked_id) values
  ('a0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000003');

-- Staff: one demo team member who checks licences.
update public.profiles set is_staff = true, multiday_treks = 8,
  bio = 'Checks guide licences and reads reports.'
  where id = 'a0000000-0000-4000-8000-000000000009';

-- Guides. Pasang and Anish have accounts; the others were entered by hosts.
insert into public.guides (id, licence_number, name, gender, profile_id, licence_status, checked_by, checked_at, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'GL-20117', 'Pasang Sherpa', 'man', 'a0000000-0000-4000-8000-000000000001',
   'verified', 'a0000000-0000-4000-8000-000000000009', now() - interval '30 days', 'a0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', 'GL-10234', 'Dawa Tamang', 'man', null,
   'verified', 'a0000000-0000-4000-8000-000000000009', now() - interval '10 days', 'a0000000-0000-4000-8000-000000000003'),
  ('b0000000-0000-4000-8000-000000000003', 'GL-31876', 'Mingma Lama', 'woman', null,
   'pending', null, null, 'a0000000-0000-4000-8000-000000000007'),
  ('b0000000-0000-4000-8000-000000000004', 'GL-28890', 'Anish Gurung', 'man', 'a0000000-0000-4000-8000-000000000006',
   'verified', 'a0000000-0000-4000-8000-000000000009', now() - interval '20 days', 'a0000000-0000-4000-8000-000000000006'),
  ('b0000000-0000-4000-8000-000000000005', 'GL-40512', 'Ram Thapa', 'man', null,
   'pending', null, null, 'a0000000-0000-4000-8000-000000000008');

insert into public.guide_contacts (guide_id, phone) values
  ('b0000000-0000-4000-8000-000000000001', '+977 980 000 0001'),
  ('b0000000-0000-4000-8000-000000000002', '+977 980 000 0002'),
  ('b0000000-0000-4000-8000-000000000003', '+977 980 000 0003'),
  ('b0000000-0000-4000-8000-000000000004', '+977 980 000 0004'),
  ('b0000000-0000-4000-8000-000000000005', '+977 980 000 0005');

-- ebc12day: Pasang hosts and guides it himself, so he counts once.
-- langtang: a verified guide without an account.
-- gokyo: a guide whose licence is still being checked.
insert into public.guide_assignments (event_id, guide_id, rate_usd) values
  ('ebc12day', 'b0000000-0000-4000-8000-000000000001', null),
  ('langtang', 'b0000000-0000-4000-8000-000000000002', 200),
  ('gokyo', 'b0000000-0000-4000-8000-000000000003', 360);

insert into public.guide_offers (event_id, guide_id, direction, rate_usd, created_by) values
  -- Anish offers to guide Jules's ABC trek.
  ('abc-share', 'b0000000-0000-4000-8000-000000000004', 'offer', 300, 'a0000000-0000-4000-8000-000000000006'),
  -- Lena invites Anish to guide Manaslu.
  ('manaslu', 'b0000000-0000-4000-8000-000000000004', 'invite', 700, 'a0000000-0000-4000-8000-000000000002');

-- Slice 6: a trek Tom cancelled (shows on his profile), and the 3-day
-- reconfirm prompt for treks starting soon (pg_cron also runs it every 15 min).
insert into public.events
  (id, host_id, title, region, start_point, start_date, end_date, difficulty, max_altitude_m, capacity, guide_slot, budget_usd, cover_seed, status, cancelled_at, description)
values
  ('helambu', 'a0000000-0000-4000-8000-000000000003', 'Helambu circuit', 'langtang', 'Sundarijal', current_date + 12, current_date + 17,
   'moderate', 3640, 6, 'none', 250, 115, 'cancelled', now() - interval '3 days',
   E'Six days through Sherpa villages north of Kathmandu.');
select public.run_reminders();

-- Slice 7: two finished treks.
-- khopra ended 3 days ago: Lena hosted, Maya, Sofia and Tom went, Anish guided.
-- Attendance isn't marked yet, and Maya has reviewed Lena (hidden until Lena
-- reviews her back, or 14 days pass).
-- sarangkot ended 20 days ago: Anish marked Tom as a no-show, so Tom has one
-- strike and a warning.
insert into public.events
  (id, host_id, title, region, start_point, start_date, end_date, difficulty, max_altitude_m, capacity, guide_slot, budget_usd, cover_seed, description, attendance_prompt_at)
values
  ('khopra', 'a0000000-0000-4000-8000-000000000002', 'Khopra Ridge, off the busy trail', 'annapurna', 'Ghorepani',
   current_date - 8, current_date - 3, 'moderate', 3660, 6, 'open', 300, 121,
   E'Six days on the community lodge route to Khopra Danda.', null),
  ('sarangkot', 'a0000000-0000-4000-8000-000000000006', 'Sarangkot sunrise and paragliding day', 'annapurna', 'Lakeside, Pokhara',
   current_date - 20, current_date - 20, 'easy', 1600, 8, 'none', 20, 127,
   E'Early walk up for sunrise, then down for the paragliders.', now() - interval '19 days');
insert into public.memberships (event_id, user_id, status) values
  ('khopra', 'a0000000-0000-4000-8000-000000000007', 'going'),
  ('khopra', 'a0000000-0000-4000-8000-000000000005', 'going'),
  ('khopra', 'a0000000-0000-4000-8000-000000000003', 'going'),
  ('sarangkot', 'a0000000-0000-4000-8000-000000000003', 'going'),
  ('sarangkot', 'a0000000-0000-4000-8000-000000000004', 'going');
insert into public.guide_assignments (event_id, guide_id, rate_usd) values
  ('khopra', 'b0000000-0000-4000-8000-000000000004', 240);
update public.memberships set attendance = 'completed', attendance_by = 'a0000000-0000-4000-8000-000000000006', attendance_at = now() - interval '19 days'
  where event_id = 'sarangkot' and user_id = 'a0000000-0000-4000-8000-000000000004';
update public.memberships set attendance = 'no_show', attendance_by = 'a0000000-0000-4000-8000-000000000006', attendance_at = now() - interval '19 days'
  where event_id = 'sarangkot' and user_id = 'a0000000-0000-4000-8000-000000000003';
insert into public.strikes (user_id, event_id, reason, created_by, created_at) values
  ('a0000000-0000-4000-8000-000000000003', 'sarangkot', 'no_show', 'a0000000-0000-4000-8000-000000000006', now() - interval '19 days');
insert into public.reviews (event_id, reviewer_id, subject_user, would_again, tags, body) values
  ('khopra', 'a0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000002', true,
   '{"Good company","Well prepared"}', 'Lena planned every day well and never rushed anyone.');
select public.run_reminders();

-- Slice 8, LOCAL DEVELOPMENT ONLY: Emergency Contact emails go to Mailpit
-- (http://127.0.0.1:54324). Don't copy these settings to production.
insert into public.app_settings (key, value) values
  ('email_provider', 'mailpit'),
  ('email_send_url', 'http://supabase_inbucket_sathi:8025/api/v1/send'),
  ('email_from', 'safety@vailo.test'),
  ('app_url', 'http://localhost:8081');

-- Medical info: Maya hides hers from the host, Lena doesn't.
insert into public.medical_info (user_id, notes, hide_from_host) values
  ('a0000000-0000-4000-8000-000000000007', 'Asthma, inhaler in the top pocket of my pack. Allergic to penicillin.', true),
  ('a0000000-0000-4000-8000-000000000002', 'Took Diamox before on Mont Blanc, no side effects.', false);

-- Shivapuri starts in 2 days: Lena has already checked herself in.
insert into public.check_ins (event_id, user_id, by_user, by_role, note, created_at) values
  ('shivapuri', 'a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'self', 'In Kathmandu, all packed.', now() - interval '3 hours');

-- Slice 9: more for the staff queues. A report on a trek, on a person and on
-- a public question, and Tom's appeal against his warning.
insert into public.reports (reporter_id, target_type, target_id, reason) values
  ('a0000000-0000-4000-8000-000000000008', 'event', 'mustang', 'The host asked me to pay a deposit to his own account.'),
  ('a0000000-0000-4000-8000-000000000004', 'user', 'a0000000-0000-4000-8000-000000000003', 'Keeps messaging me after I said no.');
insert into public.messages (event_id, user_id, channel, body, created_at) values
  ('mardi', 'a0000000-0000-4000-8000-000000000003', 'public', 'Skip the permit, I know a way round the checkpoint. DM me.', now() - interval '6 hours');
insert into public.reports (reporter_id, target_type, target_id, reason)
select 'a0000000-0000-4000-8000-000000000005', 'message', m.id::text, 'Telling people to skip the permit.'
from public.messages m where m.body like 'Skip the permit%';
insert into public.appeals (sanction_id, user_id, body)
select s.id, s.user_id, 'I messaged the host the night before to say I was ill. I can show the messages.'
from public.sanctions s where s.user_id = 'a0000000-0000-4000-8000-000000000003' and s.kind = 'warning';
