-- A rejection on an ongoing trek opens a replacement process without
-- holding a member place or reopening general admissions.
alter table public.events add column guide_replacement_at timestamptz;

create or replace function public.guide_slot_open(e events) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.guide_replacement_at is not null and current_date between e.start_date and e.end_date
     and e.guide_slot = 'none' then return; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if e.guide_slot = 'filled' then raise exception 'This trek already has a guide'; end if;
  if e.guide_slot = 'none' then raise exception 'The host chose no guide for this trek'; end if;
end $$;

create or replace function public.sync_guide_slot() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  perform set_config('vailo.guide_internal', 'on', true);
  if tg_op = 'INSERT' then
    update events set guide_slot = 'filled', guide_replacement_at = null where id = new.event_id;
  else
    select * into e from events where id = old.event_id;
    if found then
      -- Back to holding a place, unless the group has no room for one (a host
      -- who guided their own trek and filled every place). Then: no guide.
      if e.status = 'open' and current_date between e.start_date and e.end_date then
        update events set guide_slot = 'none', guide_replacement_at = clock_timestamp(),
          guide_swap_since = null, guide_swap_rate = null where id = e.id;
        update guide_offers set status = 'lapsed', decided_at = now() where event_id = e.id and status = 'open';
        perform notify_group(e.id, 'guide_changed', 'Guide unavailable on ' || e.title,
          'Your guide is no longer assigned. The host can arrange a verified replacement. Check the new plan before continuing.');
      elsif e.capacity is null
         or e.capacity >= (select count(*) from memberships where event_id = e.id and status = 'going') + 1 then
        update events set guide_slot = 'open' where id = e.id;
      else
        update events set guide_slot = 'none' where id = e.id;
      end if;
    end if;
  end if;
  perform set_config('vailo.guide_internal', 'off', true);
  return null;
end $$;

create or replace function public.expire_stale_requests() returns void
language sql security definer set search_path = public as $$
  update join_requests set status = 'expired', decided_at = now()
  where status = 'pending' and expires_at <= now();
  update join_requests r set status = 'expired', decided_at = now()
  from events e
  where r.event_id = e.id and r.status = 'waitlisted' and e.start_date <= current_date;
  update guide_offers o set status = 'lapsed', decided_at = now()
  from events e
  where o.event_id = e.id and o.status = 'open' and e.start_date <= current_date
    and (e.guide_replacement_at is null or e.end_date < current_date);
$$;

-- Both new offers and assignments pass this guard. Recheck the locked
-- guide, including direct assignments of unlinked licence records.
create or replace function public.check_guide_active() returns trigger
language plpgsql security definer set search_path = public as $$
declare g guides%rowtype; e events%rowtype; person uuid;
begin
  if auth.uid() is null then return new; end if;
  select * into g from guides where id = new.guide_id for update;
  if not found or g.suspended_at is not null or g.licence_status = 'rejected' then
    raise exception 'This guide cannot take new treks right now.';
  end if;
  select * into e from events where id = new.event_id for update;
  if e.start_date <= current_date then
    if e.guide_replacement_at is null or e.end_date < current_date or e.status <> 'open'
       or g.profile_id is null or g.licence_status <> 'verified' or g.profile_id = e.host_id then
      raise exception 'Only a verified guide with an account can replace a guide during a trek.';
    end if;
    if tg_table_name = 'guide_assignments' and not exists (
      select 1 from guide_offers o where o.guide_id = g.id and o.event_id = e.id
        and o.status = 'accepted' and o.decided_at = now() and o.created_by <> auth.uid()
    ) then raise exception 'Agree to a new offer first.'; end if;
  end if;
  if tg_table_name = 'guide_assignments' then
    person := coalesce(g.profile_id, g.id);
    perform lock_schedule(person);
    if busy_on(person, e.id, e.start_date, e.end_date) is not null then
      raise exception 'This guide already has a trek on these dates.';
    end if;
  end if;
  return new;
end $$;

create or replace function public.respond_to_guide_offer(p_offer bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  o guide_offers%rowtype;
  e events%rowtype;
  g guides%rowtype;
begin
  select * into o from guide_offers where id = p_offer;
  if not found then raise exception 'Offer not found'; end if;
  select * into g from guides where id = o.guide_id for update;
  select * into e from events where id = o.event_id for update;
  select * into o from guide_offers where id = p_offer for update;
  if not found then raise exception 'Offer not found'; end if;

  if o.direction = 'invite' and g.profile_id is distinct from auth.uid() then
    raise exception 'Only the guide can answer this invite';
  end if;
  if o.direction = 'offer' and e.host_id <> auth.uid() then
    raise exception 'Only the host can answer this offer';
  end if;
  if o.status <> 'open' then raise exception 'This offer was already answered'; end if;

  if p_accept is not true then
    update guide_offers set status = 'declined', decided_at = now() where id = p_offer;
    return;
  end if;

  perform guide_slot_open(e);
  if g.licence_status = 'rejected' then raise exception 'We could not confirm this guide''s licence.'; end if;
  perform guide_not_member(e.id, g.id);

  update guide_offers set status = 'accepted', decided_at = now() where id = p_offer;
  perform assign_guide(e.id, g.id, o.rate_usd);
  if e.guide_replacement_at is not null then
    perform notify_group(e.id, 'guide_changed', 'New guide on ' || e.title,
      g.name || ' agreed to guide this trek. Check the updated group details.');
  end if;
end $$;

create or replace function public.withdraw_guide_offer(p_offer bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  o guide_offers%rowtype;
begin
  select * into o from guide_offers where id = p_offer for update;
  if not found then raise exception 'Offer not found'; end if;
  if not (
    (o.direction = 'invite' and is_host(o.event_id))
    or (o.direction = 'offer' and coalesce(o.guide_id = my_guide_id(), false))
  ) then
    raise exception 'Only the person who made this offer can withdraw it';
  end if;
  if o.status <> 'open' then raise exception 'This offer was already answered'; end if;
  update guide_offers set status = 'withdrawn', decided_at = now() where id = p_offer;
end $$;

create or replace function public.remove_guide(p_event text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e events%rowtype;
  a guide_assignments%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  select * into a from guide_assignments where event_id = p_event;
  if not found then raise exception 'This trek has no guide'; end if;
  -- coalesce: with no guide record my_guide_id() is null, and a null here
  -- used to skip the check entirely.
  if not (coalesce(e.host_id = auth.uid(), false) or coalesce(a.guide_id = my_guide_id(), false)) then
    raise exception 'Only the host or the guide can do this';
  end if;
  if e.start_date <= current_date or e.status <> 'open' then
    raise exception 'The guide record is locked once the trek starts or is cancelled.';
  end if;
  if a.reconfirm = 'done' and a.guide_id = my_guide_id() and e.host_id <> auth.uid() then
    insert into strikes (guide_id, event_id, reason, created_by)
    values (a.guide_id, e.id, 'late_drop_out', auth.uid()) on conflict do nothing;
  end if;
  -- A host who guided their own trek freed a place. Taking it back must fit.
  if host_is_guide(p_event) and e.capacity is not null
     and e.capacity < (select count(*) from memberships where event_id = p_event and status = 'going') + 1 then
    raise exception 'The group is full. Make it bigger first, so there is room for another guide.';
  end if;
  delete from guide_assignments where event_id = p_event;
end $$;

create or replace function public.guide_assigned_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  gname text;
begin
  if auth.uid() is null then return null; end if;
  select * into e from events where id = new.event_id;
  if not found or e.status <> 'open' or e.start_date <= current_date then return null; end if;
  select name into gname from guides where id = new.guide_id;

  if e.guide_swap_since is not null then
    update events set guide_swap_since = null, guide_swap_rate = null where id = e.id;
    if clock_timestamp() < e.guide_swap_since + interval '48 hours'
       and new.rate_usd is not null and e.guide_swap_rate is not null and new.rate_usd <= e.guide_swap_rate then
      perform notify_group(e.id, 'guide_changed', 'New guide on ' || e.title,
        gname || ' is the new guide, at the same fee or less.', auth.uid());
      return null;
    end if;
    if has_joiners(e.id) then
      perform apply_big_change(e.id, gname || ' is the new guide. Review the timing and fee before reconfirming.');
    end if;
    return null;
  end if;

  if has_joiners(e.id) then
    perform apply_big_change(e.id, gname || ' was added as the guide. Your share of the guide fee changes.');
  end if;
  return null;
end $$;

create or replace function public.attendance_marker(p_event text) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  select * into e from events where id = p_event;
  if not found or e.status <> 'open' or current_date < e.start_date then return null; end if;
  if e.host_id = auth.uid() and current_date <= e.end_date + 7 then return 'host'; end if;
  if current_date > e.end_date + 7 and current_date <= e.end_date + 30 and exists (
    select 1 from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and g.profile_id = auth.uid() and g.licence_status = 'verified' and g.suspended_at is null
  ) then
    return 'guide';
  end if;
  return null;
end $$;

-- A review can name either a member or their guide record. Resolve both
-- sides to accounts before checking the reciprocal pair.
create or replace function public.review_is_public(p_review bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from reviews r join events e on e.id = r.event_id left join guides g on g.id = r.subject_guide
    where r.id = p_review and (current_date >= e.end_date + 14 or exists (
      select 1 from reviews b left join guides bg on bg.id = b.subject_guide
      where b.event_id = r.event_id and b.reviewer_id = coalesce(r.subject_user, g.profile_id)
        and coalesce(b.subject_user, bg.profile_id) = r.reviewer_id
    ))
  )
$$;
