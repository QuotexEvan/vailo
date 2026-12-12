-- #35. Keep fixture verification out of the sign-up path. Existing badges need
-- an audit against id_reviews before launch, never blanket-unverify real users.
drop trigger if exists profiles_auto_verify_dev on public.profiles;
drop function if exists public.auto_verify_in_dev();
delete from public.dev_settings where key = 'auto_verify';

create function public.valid_emergency_contact(person text, phone text, email text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(btrim(person) <> '' and (btrim(phone) <> '' or btrim(email) <> '')
    and (btrim(phone) = '' or regexp_replace(phone, '[ ().-]', '', 'g') ~ '^[+]?[1-9][0-9]{7,14}$')
    and (btrim(email) = '' or btrim(email) ~ '^[^[:space:]@]+@[^[:space:]@.]+([.][^[:space:]@.]+)+$'), false)
$$;

-- Do not invalidate old rows on unrelated profile updates. Check legacy
-- entries again when applying and when accepting someone into the group.
create function public.check_contact_format() returns trigger
language plpgsql set search_path = public as $$
begin
  if btrim(new.emergency_name || new.emergency_phone || new.emergency_email || new.emergency_relationship) <> ''
     and not valid_emergency_contact(new.emergency_name, new.emergency_phone, new.emergency_email) then
    raise exception 'Add an emergency contact name and a valid phone or email. Check every method you enter.';
  end if;
  return new;
end $$;
create trigger profile_contact_format before insert or update of emergency_name, emergency_phone, emergency_email, emergency_relationship
  on public.profile_private for each row execute function public.check_contact_format();

create function public.valid_contact_for(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profile_private where id = p_user
    and valid_emergency_contact(emergency_name, emergency_phone, emergency_email))
$$;
revoke execute on function public.valid_contact_for(uuid) from public, anon, authenticated;
create or replace function public.has_emergency_contact() returns boolean
language sql stable security definer set search_path = public as $$
  select valid_contact_for(auth.uid())
$$;

-- A guide with an account shares one lock with their member/host identity.
-- Unlinked guides use the guide id. No event titles are returned to hosts.
create function public.lock_schedule(person uuid) returns void
language sql volatile set search_path = public as $$
  select pg_advisory_xact_lock(hashtextextended('schedule:' || person::text, 0))
$$;
revoke execute on function public.lock_schedule(uuid) from public, anon, authenticated;

create or replace function public.busy_on(p_user uuid, p_event text, p_start date, p_end date)
returns text language sql volatile security definer set search_path = public as $$
  select e.title from events e
  where e.status = 'open' and e.id is distinct from p_event
    and e.start_date <= p_end and e.end_date >= p_start
    and (e.host_id = p_user
      or exists (select 1 from memberships m where m.event_id = e.id and m.user_id = p_user and m.status = 'going')
      or exists (select 1 from guide_assignments a join guides g on g.id = a.guide_id
                 where a.event_id = e.id and coalesce(g.profile_id, g.id) = p_user))
  order by e.start_date limit 1
$$;

create or replace function public.event_dates_free() returns trigger
language plpgsql security definer set search_path = public as $$
declare clash text;
begin
  if auth.uid() is null then return new; end if;
  perform lock_schedule(new.host_id);
  clash := busy_on(new.host_id, new.id, new.start_date, new.end_date);
  if clash is not null then
    raise exception 'You are already going on "%" on these dates. Pick other dates or leave that trek first.', clash;
  end if;
  return new;
end $$;

create function public.check_plan_members() returns trigger
language plpgsql security definer set search_path = public as $$
declare person uuid;
begin
  if new.women_only and not old.women_only and exists (
    select 1 from memberships m left join profile_private p on p.id = m.user_id
    where m.event_id = new.id and m.status = 'going' and p.gender is distinct from 'woman'
  ) then raise exception 'Talk to your group first. Not everyone qualifies for a women-only trek.'; end if;
  if (new.start_date, new.end_date) is distinct from (old.start_date, old.end_date) then
    for person in
      select new.host_id
      union select user_id from memberships where event_id = new.id and status = 'going'
      union select coalesce(g.profile_id, g.id) from guide_assignments a join guides g on g.id = a.guide_id
            where a.event_id = new.id
      order by 1
    loop
      perform lock_schedule(person);
      if busy_on(person, new.id, new.start_date, new.end_date) is not null then
        raise exception 'Someone in this group is already on another trek on those dates.';
      end if;
    end loop;
  end if;
  return new;
end $$;
create trigger event_plan_members before update of start_date, end_date, women_only on public.events
  for each row execute function public.check_plan_members();

create or replace function public.invite_member(p_event text, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if p_user = e.host_id then raise exception 'You are already in the group'; end if;
  if not exists (select 1 from profiles where id = p_user and name <> '') then raise exception 'Person not found'; end if;
  if exists (select 1 from memberships where event_id = p_event and user_id = p_user and status = 'going') then
    raise exception 'This person is already in the group';
  end if;
  if exists (select 1 from memberships where event_id = p_event and user_id = p_user and status = 'removed')
     or (e.women_only and not exists (select 1 from profile_private where id = p_user and gender = 'woman')) then
    raise exception 'This person cannot be invited to this trek.';
  end if;
  -- Said the same way whoever blocked whom, and for an account that cannot join right now.
  if blocked_with(p_user) or standing(p_user) <> 'ok' then
    raise exception 'This person can''t be invited right now.';
  end if;
  if (select count(*) from member_invites where event_id = p_event) >= 20 then
    raise exception 'You have 20 invites waiting. Cancel one first.';
  end if;

  insert into member_invites (event_id, user_id, invited_by) values (p_event, p_user, auth.uid())
  on conflict do nothing;
  if found then
    perform notify(p_user, 'invited', p_event, left(first_name(auth.uid()) || ' invited you to ' || e.title, 200),
      'Open the trek to join the group. You do not need to wait for approval.');
  end if;
end $$;

create or replace function public.cancel_member_invite(p_event text, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_host(p_event) and p_user is distinct from auth.uid() then
    raise exception 'Only the host can do this';
  end if;
  perform 1 from events where id = p_event for update;
  delete from member_invites where event_id = p_event and user_id = p_user;
  if not found then raise exception 'This invite was already answered or cancelled.'; end if;
end $$;

create or replace function public.join_event(p_event text, p_note text DEFAULT ''::text, p_invite text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e events%rowtype;
  existing text;
  invited boolean;
  open_status text;
  pending_count int;
  new_status text;
  my_level text;
  my_gender text;
begin
  if auth.uid() is null then raise exception 'Sign in to join a trek'; end if;
  perform expire_stale_requests();

  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if e.host_id = auth.uid() then raise exception 'You are hosting this trek'; end if;
  if exists (select 1 from guide_assignments a join guides g on g.id = a.guide_id
             where a.event_id = p_event and g.profile_id = auth.uid()) then
    raise exception 'You are the guide on this trek';
  end if;

  select status into existing from memberships where event_id = p_event and user_id = auth.uid();
  if existing = 'going' then return 'going'; end if;
  if existing = 'removed' then raise exception 'The host removed you from this group'; end if;

  perform lock_schedule(auth.uid());
  perform 1 from member_invites where event_id = p_event and user_id = auth.uid() for update;
  invited := found;
  if standing(auth.uid()) <> 'ok' or blocked_with(e.host_id) then
    raise exception 'You cannot join this trek right now.';
  end if;
  select status into open_status from join_requests
  where event_id = p_event and user_id = auth.uid() and status in ('pending', 'waitlisted');
  if found and not invited then return open_status; end if;

  if not invited and exists (select 1 from join_requests
             where event_id = p_event and user_id = auth.uid() and status = 'declined') then
    raise exception 'The host declined your request';
  end if;

  if busy_on(auth.uid(), p_event, e.start_date, e.end_date) is not null then
    raise exception 'You are already going on "%" on these dates. Leave that trek first if you would rather join this one.',
      busy_on(auth.uid(), p_event, e.start_date, e.end_date);
  end if;

  -- Who may ask. Checked only when asking, so a host raising the minimum level
  -- later never affects people already in or waiting.
  if not has_emergency_contact() then
    raise exception 'Add an emergency contact to your profile before you ask to join.';
  end if;

  select experience into my_level from profiles where id = auth.uid();
  if level_rank(my_level) < level_rank(e.min_level) then
    raise exception 'The host asks for at least "%" experience on this trek. Your profile says "%".',
      level_label(e.min_level), level_label(my_level);
  end if;

  if e.women_only then
    select gender into my_gender from profile_private where id = auth.uid();
    if my_gender is null then
      raise exception 'This trek is for women only. Add your gender to your profile first.';
    elsif my_gender = 'non_binary' then
      if p_invite is null or not exists (
        select 1 from event_invites where token = p_invite and event_id = p_event and revoked_at is null
      ) then
        raise exception 'This trek is for women only. Ask the host for an invite link.';
      end if;
    elsif my_gender <> 'woman' then
      raise exception 'This trek is for women only.';
    end if;
  end if;

  if invited
     and (e.capacity is null or group_count(p_event) < e.capacity) then
    insert into memberships (event_id, user_id, status, reconfirm, reconfirm_reason, reconfirm_asked_at)
    values (p_event, auth.uid(), 'going',
            case when e.start_prompt_at is not null or e.start_date <= current_date + 3 then 'needed' end,
            case when e.start_prompt_at is not null or e.start_date <= current_date + 3 then 'starting_soon' end,
            case when e.start_prompt_at is not null or e.start_date <= current_date + 3 then now() end)
    on conflict (event_id, user_id) do update
      set status = 'going', created_at = now(), left_at = null,
          reconfirm = excluded.reconfirm, reconfirm_reason = excluded.reconfirm_reason,
          reconfirm_asked_at = excluded.reconfirm_asked_at, reconfirmed_at = null;
    delete from member_invites where event_id = p_event and user_id = auth.uid();
    update join_requests j set status = 'withdrawn', decided_at = now()
    from events o
    where j.user_id = auth.uid() and j.status in ('pending', 'waitlisted')
      and o.id = j.event_id and o.start_date <= e.end_date and o.end_date >= e.start_date;
    perform notify(e.host_id, 'request_approved', p_event,
      left(first_name(auth.uid()) || ' joined ' || e.title, 200), 'They took up your invite.');
    return 'going';
  end if;

  if open_status is not null then return open_status; end if;
  if e.capacity is not null and group_count(p_event) >= e.capacity then
    new_status := 'waitlisted';
  else
    select count(*) into pending_count from join_requests
    where user_id = auth.uid() and status = 'pending';
    if pending_count >= 3 then
      raise exception 'You already have 3 requests waiting for an answer. Withdraw one or wait for a reply.';
    end if;
    new_status := 'pending';
  end if;

  insert into join_requests (event_id, user_id, status, note, expires_at)
  values (p_event, auth.uid(), new_status, left(coalesce(p_note, ''), 500),
          case when new_status = 'pending' then now() + interval '72 hours' end);
  return new_status;
end $function$;
-- Accept from a named invitation only. A simultaneous cancellation must
-- never silently turn this action into a new application.
create function public.accept_member_invite(p_event text, p_invite text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from events where id = p_event for update;
  if not exists (select 1 from member_invites where event_id = p_event and user_id = auth.uid()) then
    raise exception 'This invite is no longer available. Refresh the trek.';
  end if;
  return join_event(p_event, '', p_invite);
end $$;
revoke execute on function public.accept_member_invite(text,text) from public, anon;
grant execute on function public.accept_member_invite(text,text) to authenticated;

create or replace function public.respond_to_request(p_request bigint, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  r join_requests%rowtype;
  e events%rowtype;
  soon boolean;
begin
  perform expire_stale_requests();

  select * into r from join_requests where id = p_request;
  if not found then raise exception 'Request not found'; end if;
  select * into e from events where id = r.event_id for update;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  -- Across events, lock the person before any request rows (approval
  -- also withdraws their other requests). Re-read after either wait.
  perform lock_schedule(r.user_id);
  select * into r from join_requests where id = p_request for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status = 'expired' or r.expires_at <= clock_timestamp() then raise exception 'This request ran out of time'; end if;
  if r.status not in ('pending', 'waitlisted') then raise exception 'This request was already answered'; end if;

  if p_approve is not true then
    update join_requests set status = 'declined', decided_at = now() where id = p_request;
    return;
  end if;

  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if standing(r.user_id) <> 'ok' or blocked_with(r.user_id) then
    raise exception 'This person can''t join treks right now. Decline the request instead.';
  end if;
  if not valid_contact_for(r.user_id) then raise exception 'This person needs to update their emergency contact.'; end if;
  if e.women_only and not exists (
    select 1 from profile_private where id = r.user_id and gender in ('woman','non_binary')
  ) then raise exception 'This person no longer meets the joining rules.'; end if;
  if busy_on(r.user_id, e.id, e.start_date, e.end_date) is not null then
    raise exception 'This person has since joined another trek on these dates. Decline the request instead.';
  end if;
  if e.capacity is not null and group_count(e.id) >= e.capacity then
    raise exception 'The group is full. Raise the group size or wait for someone to leave.';
  end if;

  -- The 3-day reconfirm ask has already gone out: ask this person now.
  soon := e.start_prompt_at is not null or e.start_date <= current_date + 3;
  insert into memberships (event_id, user_id, status, reconfirm, reconfirm_reason, reconfirm_asked_at)
  values (e.id, r.user_id, 'going',
          case when soon then 'needed' end, case when soon then 'starting_soon' end, case when soon then now() end)
  on conflict (event_id, user_id) do update
    set status = 'going', created_at = now(), left_at = null,
        reconfirm = excluded.reconfirm, reconfirm_reason = excluded.reconfirm_reason,
        reconfirm_asked_at = excluded.reconfirm_asked_at, reconfirmed_at = null;
  update join_requests set status = 'approved', decided_at = now() where id = p_request;

  delete from member_invites where event_id = e.id and user_id = r.user_id;
  if soon then
    perform notify(r.user_id, 'reconfirm', e.id, left('Still coming? ' || e.title, 200),
      'The trek starts on ' || to_char(e.start_date, 'FMDD Mon') || '. Reconfirm within 24 hours and before departure day in Nepal or your place is released. After you reconfirm, dropping out counts as a no-show.');
  end if;

  -- They are in, so their other requests for these dates fall away.
  update join_requests j set status = 'withdrawn', decided_at = now()
  from events o
  where j.user_id = r.user_id and j.status in ('pending', 'waitlisted') and j.id <> r.id
    and o.id = j.event_id and o.start_date <= e.end_date and o.end_date >= e.start_date;
end $$;

create or replace function public.withdraw_request(p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from events where id = p_event for update;
  update join_requests set status = 'withdrawn', decided_at = now()
  where event_id = p_event and user_id = auth.uid() and status in ('pending', 'waitlisted');
  if not found then raise exception 'This request was already answered or withdrawn.'; end if;
end $$;
