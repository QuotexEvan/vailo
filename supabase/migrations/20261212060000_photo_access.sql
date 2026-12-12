-- Unreferenced uploads must remain removable after a rejected post. Look up
-- references outside the viewer's posts RLS so a hidden post is never an orphan.
create index posts_image_path on public.posts (image_url);
create function public.own_unused_photo(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_path, '/', 1) = auth.uid()::text
    and not exists (select 1 from posts p where p.image_url = p_path);
$$;
revoke execute on function public.own_unused_photo(text) from public, anon;
grant execute on function public.own_unused_photo(text) to authenticated;

alter policy "members view post photos" on storage.objects using (
  bucket_id = 'posts' and (
    public.own_unused_photo(name) or exists (
      select 1 from public.posts p where p.image_url = storage.objects.name
        and p.removed_at is null and not public.blocked_with(p.user_id)
    )
  )
);
alter policy "delete own post photos" on storage.objects using (
  bucket_id = 'posts' and public.own_unused_photo(name)
);
-- Keep the reference throughout the appeal. The same path cannot be posted
-- under another account or republished while a staff decision is in effect.
alter policy "delete own post" on public.posts using (auth.uid() = user_id and removed_at is null);
create function public.check_post_photo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or left(new.image_url, 4) = 'art:' then return new; end if;
  perform 1 from storage.objects where bucket_id = 'posts' and name = new.image_url for update;
  if not found or not own_unused_photo(new.image_url) then
    raise exception 'Upload a new photo to your own folder first.';
  end if;
  return new;
end $$;
create trigger verify_post_photo before insert or update of image_url on public.posts
  for each row execute function public.check_post_photo();

-- The edge job removes file bytes via Storage. A missing file drops out of
-- this query, so an interrupted batch can be retried without deleting audit rows.
create function public.expired_post_photos() returns table (path text)
language sql stable security definer set search_path = public as $$
  select o.name from storage.objects o join posts p on p.image_url = o.name
    where o.bucket_id = 'posts' and p.removed_at <= now() - interval '14 days'
      and split_part(o.name, '/', 1) = p.user_id::text
      and not exists (select 1 from posts p2 where p2.image_url = o.name
        and (p2.removed_at is null or p2.removed_at > now() - interval '14 days'))
    order by p.removed_at, p.id limit 100
$$;
revoke execute on function public.expired_post_photos() from public, anon, authenticated;
grant execute on function public.expired_post_photos() to service_role;

-- No app credentials in cron.job. Configure the project URL and a dedicated
-- secret in Vault when deploying the cleanup function. Local resets stay offline.
create function public.schedule_photo_cleanup() returns void
language plpgsql security definer set search_path = public as $$
declare project text; secret text;
begin
  select decrypted_secret into project from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'photo_cleanup_secret';
  if project is null or project !~ '^https://[a-z0-9]+[.]supabase[.]co$' or coalesce(length(secret),0) < 32 then return; end if;
  if not exists (select 1 from expired_post_photos()) then return; end if;
  perform net.http_post(url := project || '/functions/v1/cleanup-post-photos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
end $$;
revoke execute on function public.schedule_photo_cleanup() from public, anon, authenticated;
select cron.schedule('synoh-photo-cleanup', '15 * * * *', 'select public.schedule_photo_cleanup();');
