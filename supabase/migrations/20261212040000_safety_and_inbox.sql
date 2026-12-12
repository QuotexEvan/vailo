-- Evaluate inbox rows under the same policies as opening each thread.
alter policy "read own dms" on public.direct_messages using (
  auth.uid() in (sender_id, recipient_id)
  and not public.blocked_with(case when sender_id = auth.uid() then recipient_id else sender_id end)
);
create or replace function public.my_inbox()
returns table (
  kind text,
  id text,
  title text,
  region text,
  cover_seed integer,
  cover_url text,
  avatar_url text,
  last_body text,
  last_sender text,
  last_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select 'event', e.id, case when e.status = 'cancelled' then 'Cancelled · ' || e.title else e.title end, e.region, e.cover_seed, e.cover_url, null::text,
         lm.body, lp.name, coalesce(lm.created_at, g.joined_at)
  from (
    select event_id, min(joined_at) as joined_at from (
      select event_id, created_at as joined_at from memberships
    where user_id = auth.uid() and status = 'going'
    union
    select a.event_id, a.created_at from guide_assignments a join guides gd on gd.id = a.guide_id
    where gd.profile_id = auth.uid() and gd.licence_status = 'verified' and gd.suspended_at is null
    ) seats group by event_id
  ) g
  join events e on e.id = g.event_id
  left join lateral (
    select body, user_id, created_at from messages
    where event_id = e.id and channel = 'group' and not blocked_with(user_id)
    order by created_at desc, messages.id desc limit 1
  ) lm on true
  left join profiles lp on lp.id = lm.user_id

  union all

  select 'dm', p.id::text, p.name, null, null, null, p.avatar_url,
         d.body, case when d.sender_id = auth.uid() then 'You' else p.name end, d.created_at
  from (
    select distinct on (other) *
    from (
      select dm.*, case when sender_id = auth.uid() then recipient_id else sender_id end as other
      from direct_messages dm
      where auth.uid() in (sender_id, recipient_id)
    ) x
    order by other, created_at desc, x.id desc
  ) d
  join profiles p on p.id = d.other

  order by 10 desc;
$$;

-- The host role takes precedence even for a licensed host-guide.
create or replace function public.role_on(p_event text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when is_host(p_event) then 'host'
    when is_event_guide(p_event) then 'guide'
    when is_going(p_event) then 'member'
  end;
$$;

create or replace function public.check_in_group(p_event text, p_note text default '') returns int
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  role text := role_on(p_event);
  n int;
begin
  perform check_standing('post');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if coalesce(role, '') not in ('host', 'guide') then raise exception 'Only the host or the guide can check in the group.'; end if;
  perform check_in_window(e);
  insert into check_ins (event_id, user_id, by_user, by_role, note)
  select p_event, m.user_id, auth.uid(), case when m.user_id = auth.uid() then 'self' else role end,
         left(btrim(coalesce(p_note, '')), 200)
  from (
    select user_id from memberships where event_id = p_event and status = 'going'
    union
    select g.profile_id from guide_assignments a join guides g on g.id = a.guide_id
      where a.event_id = p_event and g.profile_id is not null
        and g.licence_status = 'verified' and g.suspended_at is null
  ) m;
  get diagnostics n = row_count;
  return n;
end $$;

create function public.latest_check_ins(p_event text) returns setof public.check_ins
language sql stable security invoker set search_path = public as $$
  select distinct on (user_id) * from check_ins where event_id = p_event
    order by user_id, created_at desc, id desc;
$$;
revoke execute on function public.latest_check_ins(text) from public, anon;
grant execute on function public.latest_check_ins(text) to authenticated;

create or replace function public.status_by_token(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (
    select 1 from memberships where event_id = e.id and user_id = l.user_id and status = 'going'
    union all select 1 from guide_assignments a join guides g on g.id = a.guide_id
      where a.event_id = e.id and g.profile_id = l.user_id and g.licence_status = 'verified' and g.suspended_at is null
  ) then jsonb_build_object('left_group', true, 'first_name', first_name(l.user_id), 'title', e.title)
  else jsonb_build_object(
    'first_name', first_name(l.user_id),
    'title', e.title,
    'start_date', e.start_date,
    'end_date', e.end_date,
    'start_point', e.start_point,
    'region', e.region,
    'status', e.status,
    'check_ins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', c.created_at,
        'by_role', c.by_role,
        'by_name', case when c.by_role = 'self' then null else first_name(c.by_user) end,
        'note', c.note
      ) order by c.created_at desc)
      from (select * from check_ins where event_id = l.event_id and user_id = l.user_id order by created_at desc limit 10) c
    ), '[]'::jsonb)
  ) end
  from status_links l join events e on e.id = l.event_id
  where l.token = p_token and current_date <= e.end_date;
$$;

create or replace function public.plan_email_body(p_event text, p_user uuid, p_contact text) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  e events%rowtype;
  who text := first_name(p_user);
  group_line text;
  guide_line text;
  link text;
begin
  select * into e from events where id = p_event;
  select string_agg(first_name(m.user_id) || coalesce(' (' || c.name || ')', ''), ', ' order by m.created_at)
  into group_line
  from memberships m join profiles p on p.id = m.user_id left join countries c on c.code = p.country
  where m.event_id = p_event and m.status = 'going';

  select g.name || ', licence ' || g.licence_number
         || case when g.licence_status = 'verified' and g.suspended_at is null then ' (checked by Synoh)' else ' (not yet checked by Synoh)' end
  into guide_line
  from guide_assignments a join guides g on g.id = a.guide_id where a.event_id = p_event;

  link := coalesce(setting('app_url'), 'https://synoh.app') || '/status/' || status_token(p_event, p_user);

  return 'Hi ' || coalesce(nullif(split_part(btrim(p_contact), ' ', 1), ''), 'there') || E',\n\n'
    || who || E' named you as their emergency contact on Synoh. This is the plan for their trek.\n\n'
    || 'Trek: ' || e.title || E'\n'
    || 'Where: ' || initcap(e.region) || ', starting at ' || e.start_point || E'\n'
    || 'Dates: ' || day_range(e.start_date, e.end_date) || ' ' || to_char(e.end_date, 'YYYY') || E'\n'
    || 'Group: ' || coalesce(group_line, who) || E'\n'
    || 'Guide: ' || coalesce(guide_line, 'no licensed guide on this trek') || E'\n\n'
    || 'Check-ins: ' || link || E'\n'
    || who || ' checks in on Synoh whenever there is signal. Days without signal are normal on the trail, '
    || E'so a quiet day or two is not by itself a reason to worry.\n\n'
    || E'If the plan changes, we send you the new one. If you are worried and can''t reach them, reply to this email.\n\n'
    || 'Synoh';
end $$;

-- Replace any unsent copy for just this person. The regular plan job still
-- owns the event-wide watermark. Never mail an old address after an edit.
create function public.refresh_contact_plan(p_event text, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e events%rowtype;
begin
  select * into e from events where id = p_event;
  delete from email_outbox where kind = 'plan' and event_id = p_event and user_id = p_user and sent_at is null;
  if e.end_date < current_date or (e.plan_sent_at is null and e.status <> 'cancelled') then return; end if;
  insert into email_outbox (kind, to_email, to_name, subject, body, event_id, user_id)
  select 'plan', btrim(pp.emergency_email), pp.emergency_name,
    left(first_name(p_user) || case when e.status = 'cancelled' then ' cancelled trek: ' else ' trek plan: ' end || e.title, 200),
    case when e.status = 'cancelled' then 'The host has cancelled ' || e.title || '. The previous plan no longer applies.'
         else plan_email_body(p_event, p_user, pp.emergency_name) end,
    p_event, p_user
  from profile_private pp join memberships m on m.user_id = pp.id and m.event_id = p_event
  where pp.id = p_user and m.status = 'going' and btrim(pp.emergency_email) like '%@%';
end $$;
revoke execute on function public.refresh_contact_plan(text, uuid) from public, anon, authenticated;

create function public.contact_plan_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_table_name = 'memberships' then
    if tg_op = 'INSERT' or new.status is distinct from old.status then
      perform refresh_contact_plan(new.event_id, new.user_id);
    end if;
  elsif tg_table_name = 'profile_private' then
    if tg_op = 'UPDATE' and (new.emergency_email, new.emergency_name) is not distinct from
                            (old.emergency_email, old.emergency_name) then return new; end if;
    for r in select m.event_id from memberships m join events e on e.id = m.event_id
      where m.user_id = new.id and m.status = 'going' and e.status = 'open' and e.end_date >= current_date
    loop
      delete from status_links where event_id = r.event_id and user_id = new.id;
      perform refresh_contact_plan(r.event_id, new.id);
    end loop;
  elsif tg_table_name = 'events' then
    for r in select user_id from memberships where event_id = new.id and status = 'going' loop
      perform refresh_contact_plan(new.id, r.user_id);
    end loop;
  end if;
  return new;
end $$;
create trigger refresh_join_plan after insert or update of status on public.memberships
  for each row execute function public.contact_plan_changed();
create trigger refresh_emergency_plan after insert or update of emergency_email, emergency_name on public.profile_private
  for each row execute function public.contact_plan_changed();
create trigger cancel_contact_plan after update of status on public.events
  for each row when (new.status = 'cancelled' and old.status is distinct from new.status)
  execute function public.contact_plan_changed();

create or replace function public.was_in_event(p_user uuid, p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = p_event and status = 'open' and start_date <= current_date)
    and trekked_in(p_user, p_event);
$$;
