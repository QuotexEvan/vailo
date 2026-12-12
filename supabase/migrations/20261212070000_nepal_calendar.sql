-- The schedule and every date check run in the trek's calendar, independent
-- of PostgREST, cron or a connection pool's default TimeZone. Durations stay absolute.
do $$
declare f regprocedure; def text;
begin
  def := pg_get_functiondef('public.run_reminders()'::regprocedure);
  execute replace(def, 'Reconfirm within 24 hours or your place is released.',
    'Reconfirm within 24 hours and before departure day in Nepal or your place is released.');
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.proname in (
      'attendance_marker', 'cancel_event', 'cancel_strike', 'check_guide_active',
      'check_in_window', 'contact_plan_changed', 'edit_event', 'event_starts_later',
      'expire_stale_requests', 'group_medical_info', 'guide_assigned_change', 'guide_my_event',
      'guide_record', 'guide_removed_change', 'guide_slot_open', 'invite_member',
      'join_event', 'join_trek', 'leave_event', 'profile_record',
      'queue_due_plans', 'refresh_contact_plan', 'release_unconfirmed', 'remove_guide',
      'remove_member', 'respond_to_request', 'review_guide_licence', 'review_is_public',
      'run_reminders', 'set_guide_rate', 'set_meeting_point', 'share_link',
      'status_by_token', 'sync_guide_slot', 'was_in_event', 'write_review'
    )
  loop
    execute format('alter function %s set timezone to %L', f, 'Asia/Kathmandu');
  end loop;
end $$;
