-- Report target ids are user-supplied text. Compare canonical ids as text
-- instead of converting arbitrary input to bigint/uuid.
create or replace function public.staff_content_reports()
returns table (
  report_id bigint,
  target_type text,
  target_id bigint,
  reason text,
  reported_at timestamptz,
  reporter_name text,
  author_id uuid,
  author_name text,
  body text,
  image_url text,
  post_id bigint,
  content_created_at timestamptz,
  removed_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  return query
    select r.id, r.target_type, p.id, r.reason, r.created_at, rp.name,
           p.user_id, ap.name, p.caption, p.image_url, p.id, p.created_at, p.removed_at
    from reports r
    join posts p on r.target_type = 'post' and p.id::text = r.target_id
    join profiles ap on ap.id = p.user_id
    join profiles rp on rp.id = r.reporter_id
    where r.status = 'open'
    union all
    select r.id, r.target_type, c.id, r.reason, r.created_at, rp.name,
           c.user_id, ap.name, c.body, null, c.post_id, c.created_at, c.removed_at
    from reports r
    join post_comments c on r.target_type = 'comment' and c.id::text = r.target_id
    join profiles ap on ap.id = c.user_id
    join profiles rp on rp.id = r.reporter_id
    where r.status = 'open'
    order by 5;
end $$;

create or replace function public.staff_other_reports()
returns table (
  report_id bigint, target_type text, target_id text, reason text, reported_at timestamptz,
  reporter_name text, subject_id uuid, subject_name text, event_id text, event_title text, body text
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_staff();
  return query
    select r.id, r.target_type, r.target_id, r.reason, r.created_at, rp.name,
      p.id, p.name, e.id, e.title,
      case r.target_type when 'user' then p.bio when 'event' then e.description else m.body end
    from reports r
    left join profiles rp on rp.id = r.reporter_id
    left join messages m on r.target_type = 'message' and m.id::text = r.target_id
    left join events e on e.id = case when r.target_type = 'event' then r.target_id else m.event_id end
    left join profiles p on p.id::text = case r.target_type
      when 'user' then lower(r.target_id) when 'event' then e.host_id::text else m.user_id::text end
    where r.status = 'open'
      and not (r.target_type = 'post' and exists (select 1 from posts z where z.id::text = r.target_id))
      and not (r.target_type = 'comment' and exists (select 1 from post_comments z where z.id::text = r.target_id))
    order by r.created_at, r.id;
end $$;

-- Only one resolution of an open report may win. Lock in a consistent order
-- for several reports on one target, preserving direct removal of unreported content.
create function public.lock_open_reports(p_type text, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from reports where target_type = p_type and target_id = p_id::text and status = 'open'
    order by id for update;
  if not found and exists (select 1 from reports where target_type = p_type and target_id = p_id::text) then
    raise exception 'This report has already been handled. Refresh the queue.';
  end if;
end $$;
revoke execute on function public.lock_open_reports(text,bigint) from public, anon, authenticated;

create or replace function public.staff_remove_content(p_type text, p_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  if p_type not in ('post', 'comment') then raise exception 'Unknown content type'; end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then raise exception 'Give a reason for the log.'; end if;

  perform lock_open_reports(p_type, p_id);
  if p_type = 'post' then
    update posts set removed_at = now(), removed_by = auth.uid(), removed_reason = left(trim(p_reason), 1000)
    where id = p_id and removed_at is null;
  else
    update post_comments set removed_at = now(), removed_by = auth.uid(), removed_reason = left(trim(p_reason), 1000)
    where id = p_id and removed_at is null;
  end if;
  if not found then raise exception 'Not found, or already removed'; end if;

  update reports set status = 'actioned', handled_by = auth.uid(), handled_at = now()
  where target_type = p_type and target_id = p_id::text and status = 'open';

  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), p_type || '_removed', p_type, p_id::text, left(trim(p_reason), 1000));
end $$;

create or replace function public.staff_remove_message(p_message bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  m messages%rowtype;
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason for the log.'; end if;
  perform lock_open_reports('message', p_message);
  delete from messages where id = p_message returning * into m;
  if not found then raise exception 'Message not found, or already removed'; end if;
  update reports set status = 'actioned', handled_by = auth.uid(), handled_at = now()
  where target_type = 'message' and target_id = p_message::text and status = 'open';
  -- Keep what it said, for appeals.
  perform log_staff('message_removed', 'message', p_message::text,
    btrim(p_reason) || ' | by ' || m.user_id || ' on ' || m.event_id || ': ' || left(m.body, 400));
end $$;

create or replace function public.feedback_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || new.user_id::text, 0));
  if (select count(*) from feedback where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'That is a lot of notes for one day. Try again tomorrow.';
  end if;
  return new;
end $$;

-- Lock the sanction first for every path that decides an appeal.
create or replace function public.file_appeal(p_sanction bigint, p_body text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  s sanctions%rowtype;
  mine uuid := my_guide_id();
begin
  select * into s from sanctions where id = p_sanction for update;
  if not found or not coalesce(s.user_id = auth.uid() or (mine is not null and s.guide_id = mine), false) then
    raise exception 'Decision not found';
  end if;
  if s.lifted_at is not null then raise exception 'This decision was already lifted.'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 10 then
    raise exception 'Tell us a bit more, at least a sentence.';
  end if;
  if exists (select 1 from appeals where sanction_id = p_sanction) then
    raise exception 'You already appealed this decision. Each decision can be appealed once.';
  end if;
  insert into appeals (sanction_id, user_id, body) values (p_sanction, auth.uid(), btrim(p_body));
end $$;

create or replace function public.staff_decide_appeal(p_appeal bigint, p_overturn boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  a appeals%rowtype;
  s sanctions%rowtype;
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Give a note. The person sees it.'; end if;
  select * into s from sanctions where id = (select sanction_id from appeals where id = p_appeal) for update;
  if not found or s.lifted_at is not null then raise exception 'This decision no longer applies.'; end if;
  update appeals set status = case when p_overturn then 'overturned' else 'upheld' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = left(btrim(p_note), 1000)
  where id = p_appeal and status = 'open'
  returning * into a;
  if not found then raise exception 'Appeal not found, or already decided'; end if;

  if p_overturn then
    if s.strike_id is not null then
      perform void_strike(s.strike_id, 'Appeal overturned: ' || btrim(p_note));
    end if;
    update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = 'Appeal overturned: ' || left(btrim(p_note), 900)
    where id = s.id and lifted_at is null;
    if s.kind = 'guide_suspended' then update guides set suspended_at = null where id = s.guide_id; end if;
  end if;

  perform log_staff(case when p_overturn then 'appeal_overturned' else 'appeal_upheld' end, 'appeal', p_appeal::text, p_note);
  perform notify(a.user_id, 'appeal_decided', null,
    case when p_overturn then 'Your appeal was accepted' else 'Your appeal was turned down' end, left(btrim(p_note), 500));
end $$;

-- A correction or a manual lift also settles the pending appeal. An explicit
-- appeal decision already notifies the person with its own decision note.
create function public.resolve_lifted_appeal() returns trigger
language plpgsql security definer set search_path = public as $$
declare recipient uuid;
begin
  if exists (select 1 from appeals where sanction_id = new.id and status = 'overturned') then
    return new;
  end if;
  update appeals set status = 'overturned', decided_at = now(), decided_by = new.lifted_by,
    decision_note = 'The underlying decision was lifted.'
    where sanction_id = new.id and status = 'open';
  recipient := coalesce(new.user_id, (select profile_id from guides where id = new.guide_id));
  if recipient is not null then
    perform notify(recipient, 'sanction_lifted', null, 'A restriction on your account was lifted',
      'This decision no longer applies. Any open appeal for it has been closed.');
  end if;
  return new;
end $$;
create trigger lifted_appeal after update of lifted_at on public.sanctions
  for each row when (old.lifted_at is null and new.lifted_at is not null)
  execute function public.resolve_lifted_appeal();

create or replace function public.staff_lift_sanction(p_sanction bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s sanctions%rowtype;
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Give a note for the log.'; end if;
  update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = left(btrim(p_note), 1000)
  where id = p_sanction and lifted_at is null
  returning * into s;
  if not found then raise exception 'Not found, or already lifted'; end if;
  if s.kind = 'guide_suspended' then update guides set suspended_at = null where id = s.guide_id; end if;
  perform log_staff('sanction_lifted', 'sanction', p_sanction::text, p_note);

end $$;

update public.appeals a set status = 'overturned', decided_at = s.lifted_at, decided_by = s.lifted_by,
  decision_note = 'The underlying decision was lifted.'
from public.sanctions s where s.id = a.sanction_id and s.lifted_at is not null and a.status = 'open';

-- Owners can clean up a refused upload but cannot read or remove a pending card.
create function public.unsubmitted_card(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_path, '/', 1) = auth.uid()::text and not exists (
    select 1 from id_reviews where image_path = p_path
  );
$$;
revoke execute on function public.unsubmitted_card(text) from public, anon;
grant execute on function public.unsubmitted_card(text) to authenticated;
create policy "owner finds refused card" on storage.objects for select to authenticated
  using (bucket_id = 'id-cards' and public.unsubmitted_card(name));
create policy "owner deletes refused card" on storage.objects for delete to authenticated
  using (bucket_id = 'id-cards' and public.unsubmitted_card(name));
alter policy "staff delete id cards" on storage.objects using (
  bucket_id = 'id-cards' and public.is_staff()
  and not exists (select 1 from public.id_reviews r where r.image_path = name and r.status = 'pending')
);

create or replace function public.submit_id_card(p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if coalesce((select is_local from profile_private where id = auth.uid()), false) is not true then
    raise exception 'Citizenship cards are for Nepali citizens. Set "Nepali citizen" on your profile first.';
  end if;
  if (select id_verified_at from profiles where id = auth.uid()) is not null then
    raise exception 'Your ID is already verified.';
  end if;
  if split_part(p_path, '/', 1) <> auth.uid()::text then raise exception 'Upload the photo to your own folder.'; end if;
  perform 1 from storage.objects where bucket_id = 'id-cards' and name = p_path for update;
  if not found or exists (select 1 from id_reviews where image_path = p_path) then
    raise exception 'The photo did not upload. Try again.';
  end if;
  if exists (select 1 from id_reviews where user_id = auth.uid() and status = 'pending') then
    raise exception 'We are already checking a card for you.';
  end if;
  insert into id_reviews (user_id, image_path) values (auth.uid(), p_path);
end $$;

create or replace function public.staff_review_id(p_review bigint, p_approve boolean, p_partial text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare
  r id_reviews%rowtype;
begin
  perform require_staff();
  select * into r from id_reviews where id = p_review for update;
  if not found or r.status <> 'pending' then raise exception 'Not found, or already reviewed'; end if;
  if r.user_id = auth.uid() then raise exception 'Someone else on the team has to check your own card.'; end if;
  if p_approve and coalesce(btrim(p_partial), '') !~ '^[0-9A-Za-z/-]{4}$' then
    raise exception 'Enter the last 4 characters of the citizenship number.';
  end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'Say why, so the person knows what to fix.';
  end if;

  update id_reviews set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(),
         id_partial = case when p_approve then btrim(p_partial) end, note = left(coalesce(btrim(p_note), ''), 1000)
  where id = p_review;
  if p_approve then
    update profiles set id_verified_at = now() where id = r.user_id;
  end if;

  perform log_staff(case when p_approve then 'id_approved' else 'id_rejected' end, 'user', r.user_id::text, p_note);
  perform notify(r.user_id, 'id_reviewed', null,
    case when p_approve then 'Your ID is verified' else 'We could not verify your card' end,
    case when p_approve then 'We will notify you when your card photo is deleted.'
         else left(btrim(p_note), 300) || ' You can upload a new card. We will confirm deletion separately.' end);
  return r.image_path;
end $$;

create or replace function public.staff_id_image_deleted(p_review bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r id_reviews%rowtype;
begin
  perform require_staff();
  select * into r from id_reviews where id = p_review for update;
  if not found or r.status = 'pending' or r.image_path is null then return; end if;
  if exists (select 1 from storage.objects where bucket_id = 'id-cards' and name = r.image_path) then
    raise exception 'The photo is still stored. Retry deletion.';
  end if;
  perform notify(r.user_id, 'id_reviewed', null, 'Your citizenship card photo has been deleted',
    'The review is complete and the uploaded file has been removed.');
  update id_reviews set image_path = null, image_deleted_at = now()
  where id = p_review and status <> 'pending' and image_path is not null;
end $$;
