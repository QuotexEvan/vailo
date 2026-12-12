export type Region =
  | 'everest'
  | 'annapurna'
  | 'langtang'
  | 'manaslu'
  | 'mustang'
  | 'kathmandu'
  | 'other';

export type Difficulty = 'easy' | 'moderate' | 'hard' | 'strenuous';
/** Experience level, worked out from multi-day treks and highest altitude. */
export type Experience = 'new' | 'some' | 'seasoned';
export type Gender = 'woman' | 'man' | 'non_binary' | 'prefer_not_to_say';
export type MemberStatus = 'going' | 'needs_reconfirm' | 'left' | 'removed' | 'completed' | 'no_show';
export type RequestStatus = 'waitlisted' | 'pending' | 'approved' | 'declined' | 'expired' | 'withdrawn';
/**
 * 'open' holds one place in the group for a guide who isn't chosen yet,
 * 'filled' means a guide is assigned, 'none' means the host chose no guide.
 */
export type GuideSlot = 'open' | 'none' | 'filled';
export type LicenceStatus = 'pending' | 'verified' | 'rejected';
export type GuideOfferStatus = 'open' | 'accepted' | 'declined' | 'withdrawn' | 'lapsed';
/** 'needed' while someone is asked to reconfirm, 'done' once they have. */
export type Reconfirm = 'needed' | 'done';

export type Profile = {
  id: string;
  name: string;
  country: string | null;
  bio: string;
  /** Derived by the database from multiday_treks and max_altitude_m. Read only. */
  experience: Experience;
  multiday_treks: number;
  max_altitude_m: number | null;
  /** Self-rated 1 to 5. Shown, but doesn't count toward the level. */
  fitness: number | null;
  phone_verified_at: string | null;
  id_verified_at: string | null;
  avatar_url: string | null;
  is_staff: boolean;
  created_at: string;
};

/** Details only the person and staff can see. */
export type ProfilePrivate = {
  id: string;
  gender: Gender | null;
  /** Local: a Nepali citizen. */
  is_local: boolean | null;
  emergency_name: string;
  emergency_relationship: string;
  emergency_email: string;
  emergency_phone: string;
  /** Trek emails (requests, approvals, changes, reminders). Safety and sign-in emails always go. */
  email_updates: boolean;
};

/** A licensed guide, identified by licence number, with or without an account. */
export type Guide = {
  id: string;
  licence_number: string;
  name: string;
  gender: 'woman' | 'man' | 'other' | null;
  profile_id: string | null;
  licence_status: LicenceStatus;
  /** Set after 3 Strikes in a year: no badge and no new treks. */
  suspended_at: string | null;
  created_at: string;
  /** In the Guide directory: the Guide opted in. Shown only with an account and a checked licence. */
  listed: boolean;
  regions: Region[];
  languages: string[];
  /** A few lines for the directory. */
  about: string;
};

/** One entry in the public Guide directory. */
export type DirectoryGuide = Pick<Guide, 'id' | 'name' | 'licence_number' | 'gender' | 'regions' | 'languages' | 'about'> & {
  profile_id: string;
  avatar_url: string | null;
  /** Events marked completed with this Guide. */
  completed: number;
  /** Public Reviews, and how many would trek with them again. */
  reviews: number;
  would_again: number;
};

/** The guide on one event. At most one per event. */
export type GuideAssignment = {
  event_id: string;
  guide_id: string;
  /** The whole guide fee for the trek, in US dollars. */
  rate_usd: number | null;
  attendance: 'completed' | 'no_show' | null;
  /** 'needed' while the guide is asked to reconfirm (3 days before, or after a big change). */
  reconfirm: Reconfirm | null;
  pending_changes: string | null;
  reconfirm_asked_at: string | null;
  reconfirmed_at: string | null;
  /** When the host was told the guide hadn't answered in 24 hours. */
  host_alerted_at: string | null;
  guide: Guide;
};

/** A proposal to fill an event's guide slot. 'invite' comes from the host, 'offer' from the guide. */
export type GuideOffer = {
  id: number;
  event_id: string;
  guide_id: string;
  direction: 'invite' | 'offer';
  rate_usd: number | null;
  status: GuideOfferStatus;
  created_at: string;
  guide: Guide;
  event?: { id: string; title: string; start_date: string; end_date: string; host_id: string; status: 'open' | 'cancelled' };
};

/** A place in the group. Created only when the host approves a Join Request. */
export type Membership = {
  agreed_budget_usd: number | null;
  user_id: string;
  status: MemberStatus;
  created_at: string;
  reconfirm: Reconfirm | null;
  /** Why they were asked: a big change, or the trek starts in 3 days. */
  reconfirm_reason: 'big_change' | 'starting_soon' | null;
  /** They have 24 hours from here, then the place is released. */
  pending_changes: string | null;
  reconfirm_asked_at: string | null;
  reconfirmed_at: string | null;
  /** Marked by the host after the start (or the guide after 7 days). Null: not recorded. */
  attendance: 'completed' | 'no_show' | null;
  profile: Profile;
};

/** Someone asking to join. Only the person and the host can see it. */
export type JoinRequest = {
  id: number;
  user_id: string;
  status: RequestStatus;
  note: string;
  created_at: string;
  /** When a pending request runs out of time. */
  expires_at: string | null;
  profile: Profile;
};

export type Event = {
  id: string;
  host_id: string;
  title: string;
  region: Region;
  start_point: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;
  flexible_dates: boolean;
  difficulty: Difficulty;
  max_altitude_m: number | null;
  capacity: number | null;
  guide_slot: GuideSlot;
  /** The lowest Experience level the host accepts on new requests. */
  min_level: Experience;
  women_only: boolean;
  /** Only on women-only events: guide offers and assignments only for women. */
  female_guide_only: boolean;
  budget_usd: number | null;
  description: string;
  cover_url: string | null;
  cover_seed: number;
  /** How the Poster is laid out. Null: picked by cover_seed, as before styles existed. */
  poster_style: PosterStyle | null;
  /** The frame, block or wash colour, as #RRGGBB. Null: the style's default. */
  poster_color: string | null;
  /** The Poster's text colour, as #RRGGBB. Null: the style's default. */
  poster_text_color: string | null;
  route_key: string | null;
  status: 'open' | 'cancelled';
  created_at: string;
  cancelled_at: string | null;
  /** Cancelled within 24 hours of posting (Cancellation grace): no Strike, not on the profile. */
  cancelled_in_grace: boolean;
  /** The last big change, which asked everyone to reconfirm. */
  plan_version: number;
  guide_replacement_at: string | null;
  big_change_at: string | null;
  big_change_summary: string | null;
  /** Set while a removed guide may be swapped for another at the same fee (48 hours). */
  guide_swap_since: string | null;
  host: Profile;
  memberships: Membership[];
  join_requests: JoinRequest[];
  /** People the host invited who have not joined yet. Only the host and the invited person see these. */
  member_invites?: { user_id: string; created_at: string; profile: Profile }[];
  guide_assignment: GuideAssignment | null;
};

/** Where and when an Event's group first gathers. Only the group can read it. */
export type MeetingPoint = {
  place: string;
  /** Free text in local time, such as "6:00 on day 1". */
  time_note: string | null;
};

/** How a Poster is laid out; see Poster style in the glossary. */
export type PosterStyle = 'photo' | 'block' | 'wash' | 'framed';

export type NewEvent = Pick<
  Event,
  | 'title'
  | 'region'
  | 'start_point'
  | 'start_date'
  | 'end_date'
  | 'flexible_dates'
  | 'difficulty'
  | 'max_altitude_m'
  | 'capacity'
  | 'guide_slot'
  | 'min_level'
  | 'women_only'
  | 'female_guide_only'
  | 'budget_usd'
  | 'description'
  | 'cover_url'
  | 'cover_seed'
  | 'poster_style'
  | 'poster_color'
  | 'poster_text_color'
  | 'route_key'
>;

export type Message = {
  id: number;
  user_id: string;
  body: string;
  created_at: string;
  profile?: Profile;
  /** Shown already, still on its way to the server. */
  pending?: boolean;
};

export type InboxRow = {
  kind: 'event' | 'dm';
  id: string;
  title: string;
  region: Region | null;
  cover_seed: number | null;
  cover_url: string | null;
  avatar_url: string | null;
  last_body: string | null;
  last_sender: string | null;
  last_at: string;
};

export type NotificationKind =
  | 'big_change'
  | 'small_change'
  | 'reconfirm'
  | 'guide_reconfirm'
  | 'guide_silent'
  | 'guide_changed'
  | 'removed'
  | 'cancelled'
  | 'member_left'
  | 'place_free'
  | 'request_new'
  | 'request_approved'
  | 'request_declined'
  | 'attendance_due'
  | 'review_due'
  | 'review_received'
  | 'strike'
  | 'sanction'
  | 'appeal_decided'
  | 'sanction_lifted'
  | 'medical_released'
  | 'id_reviewed'
  | 'invited'
  | 'followed_hosts';

/** An in-app notification. Push, email and SMS come later. */
export type Notification = {
  id: number;
  kind: NotificationKind;
  event_id: string | null;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  /** Who caused it, when that matters: the person who asked, for a Join Request. */
  actor_id: string | null;
};

/** A Join Request with the Event it is for, as the inbox and a Direct message thread show it. */
export type RequestWithEvent = Omit<JoinRequest, 'expires_at'> & {
  event: Pick<Event, 'id' | 'title' | 'host_id' | 'start_date' | 'end_date' | 'status' | 'region' | 'cover_seed' | 'cover_url' | 'poster_style' | 'poster_color' | 'poster_text_color'>;
};

/** A Member Invite waiting on the signed-in person. */
export type InviteWithEvent = {
  event_id: string;
  created_at: string;
  event: RequestWithEvent['event'] & { host: Profile };
};

/** Fields a host can change with edit_event(). Group size and the guide are changed on the trek page. */
export type EventEdit = Partial<
  Pick<
    Event,
    | 'title'
    | 'region'
    | 'route_key'
    | 'start_point'
    | 'start_date'
    | 'end_date'
    | 'flexible_dates'
    | 'difficulty'
    | 'max_altitude_m'
    | 'budget_usd'
    | 'description'
    | 'cover_url'
    | 'poster_style'
    | 'poster_color'
    | 'poster_text_color'
    | 'min_level'
    | 'women_only'
    | 'female_guide_only'
  >
>;

/** A reliability failure: a no-show, leaving after reconfirming, or a late cancellation by the host. */
export type Strike = {
  id: number;
  event_id: string | null;
  reason: 'no_show' | 'late_drop_out' | 'late_cancel';
  created_at: string;
  voided_at: string | null;
  event?: { id: string; title: string } | null;
};

/** What a Strike (or Staff) decided. Each can be appealed once. */
export type Sanction = {
  id: number;
  user_id: string | null;
  guide_id: string | null;
  kind: 'warning' | 'block' | 'ban' | 'guide_suspended';
  cause: 'reliability' | 'safety' | 'fraud';
  note: string;
  starts_at: string;
  ends_at: string | null;
  created_at: string;
  lifted_at: string | null;
  appeal: Appeal | null;
};

export type Appeal = {
  id: number;
  sanction_id: number;
  body: string;
  status: 'open' | 'upheld' | 'overturned';
  decision_note: string | null;
  created_at: string;
};

export type Review = {
  id: number;
  event_id: string;
  reviewer_id: string;
  subject_user: string | null;
  subject_guide: string | null;
  would_again: boolean;
  tags: string[];
  body: string;
  created_at: string;
  reviewer?: Profile;
  event?: { id: string; title: string; end_date: string } | null;
};

/** Public numbers on a profile or guide record. */
/** drop_outs: places given up before the start (left, or released for not reconfirming). */
export type TrekRecord = { treks: number; no_shows: number; drop_outs?: number; reviews: number; yes: number };

/** "I'm OK" at a moment, made by the person or by the host or guide for the group. */
export type CheckIn = {
  id: number;
  event_id: string;
  user_id: string;
  by_user: string | null;
  by_role: 'self' | 'host' | 'guide';
  note: string;
  created_at: string;
};

/** What the status link shows an Emergency Contact. */
export type StatusView = {
  left_group?: false;
  first_name: string;
  title: string;
  start_date: string;
  end_date: string;
  start_point: string;
  region: Region;
  status: 'open' | 'cancelled';
  check_ins: { at: string; by_role: CheckIn['by_role']; by_name: string | null; note: string }[];
} | { left_group: true; first_name: string; title: string };

export type MedicalInfo = { user_id: string; notes: string; hide_from_host: boolean; updated_at: string };
