import { today } from './format';
import type { Event, EventEdit, JoinRequest, NewEvent, RequestStatus } from './types';

/**
 * A request's status as it stands now. The database marks stale requests as
 * expired lazily, so a row can still say pending or waitlisted after its time
 * has run out.
 */
export function requestStatus(r: JoinRequest, event: Pick<Event, 'start_date'>): RequestStatus {
  if (r.status === 'pending' && r.expires_at && Date.parse(r.expires_at) <= Date.now()) return 'expired';
  if (r.status === 'waitlisted' && event.start_date <= today()) return 'expired';
  return r.status;
}

/** Hours left before a pending request runs out, rounded up. */
export function hoursLeft(r: JoinRequest) {
  if (!r.expires_at) return null;
  return Math.max(0, Math.ceil((new Date(r.expires_at).getTime() - Date.now()) / 3600000));
}

/** Hours left to reconfirm: 24 from the ask. Null when the ask time is unknown. */
export function reconfirmHoursLeft(askedAt: string | null | undefined, departure?: string) {
  if (!askedAt) return null;
  const start = departure ? Date.parse(departure + 'T00:00:00+05:45') : Infinity;
  const due = Math.min(Date.parse(askedAt) + 86_400_000, start);
  return Math.max(0, Math.ceil((due - Date.now()) / 3600000));
}

export function timeLeftLabel(hours: number) {
  if (hours <= 0) return 'Deadline passed';
  if (hours <= 1) return 'less than an hour';
  if (hours < 24) return `${hours} hours`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day' : `${days} days`;
}

/** Everything the UI needs to know about one person's relation to an event. */
export function eventState(event: Event, userId: string | null) {
  const going = event.memberships
    .filter((m) => m.status === 'going')
    .sort((a, b) => (a.user_id === event.host_id ? -1 : b.user_id === event.host_id ? 1 : a.created_at.localeCompare(b.created_at)));
  const requests = (event.join_requests ?? [])
    .map((r) => ({ ...r, status: requestStatus(r, event) }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const pending = requests.filter((r) => r.status === 'pending');
  const waitlist = requests.filter((r) => r.status === 'waitlisted');
  const mine = userId ? event.memberships.find((m) => m.user_id === userId) : undefined;
  // Latest request first, so an old expired one doesn't hide a new one.
  const myRequest = userId ? [...requests].reverse().find((r) => r.user_id === userId) : undefined;
  const assignment = event.guide_assignment ?? null;
  const guide = assignment?.guide ?? null;
  const hostIsGuide = !!guide && guide.profile_id === event.host_id;
  // Group size counts the host and the guide. A host who guides counts once.
  const guidePlace = event.guide_slot === 'none' || hostIsGuide ? 0 : 1;
  const spotsLeft = event.capacity == null ? null : Math.max(0, event.capacity - going.length - guidePlace);
  const isGoing = mine?.status === 'going';
  // Asked to reconfirm (after a big change, or 3 days before the start).
  const needsReconfirm = isGoing && mine?.reconfirm === 'needed';
  // Reconfirmed: dropping out now counts as a no-show.
  const reconfirmed = isGoing && mine?.reconfirm === 'done';
  // A suspended guide (3 strikes) loses the badge.
  const guideVerified = guide?.licence_status === 'verified' && !guide.suspended_at;
  // The signed-in person is the guide on this trek.
  const isGuide = !!userId && !!guide && guide.profile_id === userId;
  // People who split the guide's fee: everyone going except a host who guides.
  const payers = Math.max(1, going.length - (hostIsGuide ? 1 : 0));
  const rateEach = assignment?.rate_usd != null ? Math.ceil(assignment.rate_usd / payers) : null;

  return {
    going,
    pending,
    waitlist,
    myRequest: isGoing ? undefined : myRequest,
    spotsLeft,
    guide,
    guideRate: assignment?.rate_usd ?? null,
    rateEach,
    guidePlace,
    guideHeld: guidePlace === 1,
    guideVerified,
    hostIsGuide,
    isGuide,
    /** The guide has the group chat: verified licence, own account, assigned here. */
    guideInChat: isGuide && guideVerified,
    /** True while the trek has no guide with a checked licence, so we remind people. */
    needsGuideReminder: !guideVerified,
    isHost: !!userId && event.host_id === userId,
    isGoing,
    membership: mine,
    needsReconfirm,
    reconfirmed,
    /** The signed-in guide is asked to reconfirm. */
    guideNeedsReconfirm: isGuide && assignment?.reconfirm === 'needed',
    isPending: !isGoing && myRequest?.status === 'pending',
    isWaitlisted: !isGoing && myRequest?.status === 'waitlisted',
    isDeclined: !isGoing && myRequest?.status === 'declined',
    isFull: spotsLeft === 0,
    hasStarted: event.start_date <= today(),
    isPast: event.end_date < today(),
    isCancelled: event.status === 'cancelled',
  };
}

export function spotsLabel(spotsLeft: number | null) {
  if (spotsLeft == null) return null;
  if (spotsLeft === 0) return 'Full';
  return spotsLeft === 1 ? '1 spot left' : `${spotsLeft} spots left`;
}

const EDITABLE = [
  'title',
  'region',
  'route_key',
  'start_point',
  'start_date',
  'end_date',
  'flexible_dates',
  'difficulty',
  'max_altitude_m',
  'budget_usd',
  'description',
  'cover_url',
  'poster_style',
  'poster_color',
  'poster_text_color',
  'min_level',
  'women_only',
  'female_guide_only',
] as const satisfies readonly (keyof EventEdit)[];

/**
 * What an edit changes, and whether it is a big change. Mirrors edit_event()
 * in the database, which has the final say; this is only for the warning the
 * host sees before saving.
 */
export function describeEdit(event: Event, next: NewEvent) {
  const changes: EventEdit = {};
  for (const k of EDITABLE) {
    if (next[k] !== event[k]) (changes as Record<string, unknown>)[k] = next[k];
  }
  const big: string[] = [];
  if (next.start_date !== event.start_date || next.end_date !== event.end_date) big.push('the dates');
  if (next.region !== event.region || next.route_key !== event.route_key) big.push('the route');
  if (next.women_only !== event.women_only) big.push(next.women_only ? 'making it women only' : 'opening it to everyone');
  const members = event.memberships.filter((m) => m.status === 'going' && m.user_id !== event.host_id);
  const baselines = members.length ? members.map((m) => m.agreed_budget_usd ?? 0) : [event.budget_usd ?? 0];
  const price = next.budget_usd;
  if (price != null && price > (event.budget_usd ?? 0) && baselines.some((n) => price * 10 > n * 11)) {
    big.push('the rough cost going up by more than 10% from an agreed price');
  }
  return { changes, big, changed: Object.keys(changes).length > 0 };
}
