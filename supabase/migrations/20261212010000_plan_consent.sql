-- Each person agrees to a specific version. Existing memberships predate
-- price tracking, so the price at migration is their first known baseline.
alter table public.memberships add column agreed_budget_usd int, add column pending_changes text;
alter table public.guide_assignments add column pending_changes text;
alter table public.events add column plan_version int not null default 0;
update public.memberships m set agreed_budget_usd = e.budget_usd,
  pending_changes = case when m.reconfirm = 'needed' then e.big_change_summary end
from public.events e where e.id = m.event_id;

create function public.member_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'going' and (tg_op = 'INSERT' or old.status <> 'going') then
    select budget_usd into new.agreed_budget_usd from events where id = new.event_id;
    new.pending_changes := null;
  end if;
  return new;
end $$;
create trigger membership_price before insert or update of status on public.memberships
  for each row execute function public.member_price();

create function public.request_plan_confirmation(p_event text, p_summary text, price_only boolean) returns void
language plpgsql security definer set search_path = public as $$
declare e events%rowtype;
begin
  update events set big_change_at = now(), big_change_summary = left(p_summary, 400),
    plan_version = plan_version + 1 where id = p_event returning * into e;
  if not found then return; end if;
  with asked as (
    update memberships set reconfirm = 'needed', reconfirm_reason = 'big_change',
      reconfirm_asked_at = now(), reconfirmed_at = null,
      pending_changes = concat_ws(' ', pending_changes, p_summary)
    where event_id = p_event and status = 'going' and user_id <> e.host_id
      and (not price_only or e.budget_usd * 10 > coalesce(agreed_budget_usd, 0) * 11)
    returning user_id
  )
  insert into notifications(user_id, kind, event_id, title, body)
  select user_id, 'big_change', p_event, 'Please reconfirm: ' || e.title,
    left(p_summary || ' Reconfirm within 24 hours and before departure day in Nepal or your place is released. No penalty for dropping out.', 1000)
  from asked;
  if not price_only then
    with asked as (
      update guide_assignments a set reconfirm = 'needed', reconfirm_asked_at = now(), reconfirmed_at = null,
        host_alerted_at = null, pending_changes = concat_ws(' ', a.pending_changes, p_summary)
      from guides g where a.event_id = p_event and g.id = a.guide_id and g.profile_id <> e.host_id
      returning g.profile_id
    )
    insert into notifications(user_id, kind, event_id, title, body)
    select profile_id, 'big_change', p_event, 'Please reconfirm: ' || e.title, left(p_summary, 1000) from asked;
  end if;
end $$;
revoke execute on function public.request_plan_confirmation(text,text,boolean) from public, anon, authenticated;
create or replace function public.apply_big_change(p_event text, p_summary text) returns void
language sql security definer set search_path = public as $$
  select request_plan_confirmation(p_event, p_summary, false)
$$;

create or replace function public.edit_event(p_event text, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  n events%rowtype;
  big text[] := '{}';
  small text[] := '{}';
  who text;
  summary text;
  price_jump boolean;
  price_only boolean;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started, so it can''t be changed.'; end if;

  n := e;
  if p_changes ? 'title' then n.title := btrim(p_changes ->> 'title'); end if;
  if p_changes ? 'region' then n.region := p_changes ->> 'region'; end if;
  if p_changes ? 'route_key' then n.route_key := p_changes ->> 'route_key'; end if;
  if p_changes ? 'start_point' then n.start_point := btrim(p_changes ->> 'start_point'); end if;
  if p_changes ? 'start_date' then n.start_date := (p_changes ->> 'start_date')::date; end if;
  if p_changes ? 'end_date' then n.end_date := (p_changes ->> 'end_date')::date; end if;
  if p_changes ? 'flexible_dates' then n.flexible_dates := (p_changes ->> 'flexible_dates')::boolean; end if;
  if p_changes ? 'difficulty' then n.difficulty := p_changes ->> 'difficulty'; end if;
  if p_changes ? 'max_altitude_m' then n.max_altitude_m := (p_changes ->> 'max_altitude_m')::int; end if;
  if p_changes ? 'budget_usd' then n.budget_usd := (p_changes ->> 'budget_usd')::int; end if;
  if p_changes ? 'description' then n.description := btrim(p_changes ->> 'description'); end if;
  if p_changes ? 'cover_url' then n.cover_url := p_changes ->> 'cover_url'; end if;
  if p_changes ? 'poster_style' then n.poster_style := nullif(p_changes ->> 'poster_style', ''); end if;
  if p_changes ? 'poster_color' then n.poster_color := nullif(p_changes ->> 'poster_color', ''); end if;
  if p_changes ? 'poster_text_color' then n.poster_text_color := nullif(p_changes ->> 'poster_text_color', ''); end if;
  if p_changes ? 'min_level' then n.min_level := p_changes ->> 'min_level'; end if;
  if p_changes ? 'women_only' then n.women_only := (p_changes ->> 'women_only')::boolean; end if;
  if p_changes ? 'female_guide_only' then n.female_guide_only := (p_changes ->> 'female_guide_only')::boolean; end if;
  if not n.women_only then n.female_guide_only := false; end if;

  if n.start_date <= current_date then raise exception 'The new start date has to be after today.'; end if;

  -- Big: what a member pays, where, when, or who with.
  if (n.start_date, n.end_date) is distinct from (e.start_date, e.end_date) then
    big := big || ('the dates moved to ' || day_range(n.start_date, n.end_date));
  end if;
  if (n.region, n.route_key) is distinct from (e.region, e.route_key) then
    big := big || 'the route changed'::text;
  end if;
  if n.women_only is distinct from e.women_only then
    big := big || case when n.women_only then 'it is now for women only' else 'it is no longer women only' end;
  end if;
  price_jump := n.budget_usd is not null and n.budget_usd > coalesce(e.budget_usd, 0) and (
    exists (select 1 from memberships where event_id = e.id and user_id <> e.host_id and status = 'going'
            and n.budget_usd * 10 > coalesce(agreed_budget_usd, 0) * 11)
    or (not has_joiners(e.id) and n.budget_usd * 10 > coalesce(e.budget_usd, 0) * 11));
  price_only := price_jump and cardinality(big) = 0;
  if price_jump then
    big := big || ('the rough cost went up to $' || n.budget_usd || ' each');
  end if;

  -- Small: everything else members would want to know about.
  if n.title is distinct from e.title then small := small || 'the name'::text; end if;
  if n.start_point is distinct from e.start_point then small := small || ('the starting point (now ' || n.start_point || ')'); end if;
  if n.description is distinct from e.description then small := small || 'the plan'::text; end if;
  if n.cover_url is distinct from e.cover_url then small := small || 'the cover picture'::text; end if;
  if n.difficulty is distinct from e.difficulty then small := small || 'how hard it is'::text; end if;
  if n.max_altitude_m is distinct from e.max_altitude_m then small := small || 'the highest point'::text; end if;
  if n.flexible_dates is distinct from e.flexible_dates then small := small || 'whether the dates can move'::text; end if;
  if n.budget_usd is distinct from e.budget_usd and not price_jump then
    small := small || 'the rough cost'::text;
  end if;
  -- Minimum level and female guide only don't change anything for people
  -- already in, so they are saved without telling anyone.

  update events set
    -- A stale screen must reload even if only a detail of a pending plan changed.
    plan_version = plan_version + case when cardinality(big) = 0 and p_changes <> '{}'::jsonb then 1 else 0 end,
    title = n.title, region = n.region, route_key = n.route_key, start_point = n.start_point,
    start_date = n.start_date, end_date = n.end_date, flexible_dates = n.flexible_dates,
    difficulty = n.difficulty, max_altitude_m = n.max_altitude_m, budget_usd = n.budget_usd,
    description = n.description, cover_url = n.cover_url,
    poster_style = n.poster_style, poster_color = n.poster_color, poster_text_color = n.poster_text_color, min_level = n.min_level,
    women_only = n.women_only, female_guide_only = n.female_guide_only,
    -- New dates mean a new 3-day prompt.
    start_prompt_at = case when n.start_date <> e.start_date then null else start_prompt_at end
  where id = p_event;

  who := first_name(auth.uid());
  if array_length(big, 1) > 0 then
    summary := who || ' changed the trek: ' || array_to_string(big, ', ') || '.';
    if has_joiners(p_event) then perform request_plan_confirmation(p_event, summary, price_only); end if;
    return jsonb_build_object('kind', 'big', 'changes', to_jsonb(big || small));
  elsif array_length(small, 1) > 0 then
    perform notify_group(p_event, 'small_change', e.title || ' was updated',
      who || ' changed ' || array_to_string(small, ', ') || '.', auth.uid());
    return jsonb_build_object('kind', 'small', 'changes', to_jsonb(small));
  end if;
  return jsonb_build_object('kind', 'none', 'changes', '[]'::jsonb);
end $$;

create function public.confirmation_due(asked timestamptz, departure date) returns timestamptz
language sql stable as $$
  select least(asked + interval '24 hours', departure::timestamp at time zone 'Asia/Kathmandu')
$$;

-- Old clients cannot silently agree to a newer version.
drop function public.reconfirm_event(text);
create function public.reconfirm_event(p_event text, p_version int, p_asked timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare e events%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found or e.status <> 'open' or e.plan_version is distinct from p_version then
    raise exception 'The plan changed. Refresh the trek and review the latest details.';
  end if;
  if p_asked is null or clock_timestamp() >= confirmation_due(p_asked, e.start_date) then
    raise exception 'The reconfirmation deadline has passed.';
  end if;
  update memberships set reconfirm = 'done', reconfirmed_at = now(), agreed_budget_usd = e.budget_usd, pending_changes = null
  where event_id = p_event and user_id = auth.uid() and status = 'going'
    and reconfirm = 'needed' and reconfirm_asked_at = p_asked;
  if found then return; end if;
  update guide_assignments a set reconfirm = 'done', reconfirmed_at = now(), pending_changes = null
  from guides g where a.event_id = p_event and a.guide_id = g.id and g.profile_id = auth.uid()
    and a.reconfirm = 'needed' and a.reconfirm_asked_at = p_asked
    and g.licence_status = 'verified' and g.suspended_at is null;
  if not found then raise exception 'This request is no longer current. Refresh the trek.'; end if;
end $$;
revoke execute on function public.reconfirm_event(text,int,timestamptz) from public, anon;
grant execute on function public.reconfirm_event(text,int,timestamptz) to authenticated;

create or replace function public.release_unconfirmed() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  waiting int;
begin
  for r in
    select m.event_id, m.user_id, e.title, e.host_id
    from memberships m join events e on e.id = m.event_id
    where m.status = 'going' and m.reconfirm = 'needed'
      and confirmation_due(m.reconfirm_asked_at, e.start_date) <= clock_timestamp()
      and m.user_id <> e.host_id
      and e.status = 'open'
    order by e.id, m.user_id for update of e, m skip locked
  loop
    update memberships set status = 'left', left_at = now()
    where event_id = r.event_id and user_id = r.user_id;
    perform notify(r.user_id, 'reconfirm', r.event_id, left('Your place on ' || r.title || ' was released', 200),
      'The reconfirmation deadline passed. This is not a strike. If you still want to come, ask to join again.');
    perform notify(r.host_id, 'member_left', r.event_id,
      left(first_name(r.user_id) || ' did not reconfirm ' || r.title, 200), 'Their place is free again.');
    select count(*) into waiting from join_requests where event_id = r.event_id and status = 'waitlisted';
    if waiting > 0 then
      perform notify(r.host_id, 'place_free', r.event_id, left('A place opened up on ' || r.title, 200),
        case when waiting = 1 then '1 person is on the waitlist.' else waiting || ' people are on the waitlist.' end);
    end if;
  end loop;
end $$;
