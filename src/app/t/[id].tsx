import * as Clipboard from 'expo-clipboard';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Check, Link2, Map as MapIcon, MapPin, MessageCircle, Minus, Plus, Users } from '@/components/Icon';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Image } from 'expo-image';

import { EmergencyContactPrompt } from '@/components/AboutYou';
import { LIBRARY, coverSource } from '@/components/Cover';
import { Poster } from '@/components/Poster';
import { ReportBox } from '@/components/ReportBox';
import { Shelf } from '@/components/Shelf';
import { EventCard } from '@/components/EventCard';
import { AfterTrek } from '@/components/AfterTrek';
import { SafetySection } from '@/components/SafetySection';
import { ShareButton, ShareSheet } from '@/components/ShareSheet';
import { Sheet } from '@/components/Sheet';
import { AltitudeProfile, BeforeYouGo, SaveButton, Stats } from '@/components/EventDetails';
import { GuideSection } from '@/components/GuideSection';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { TripPhotos } from '@/components/TripPhotos';
import { Avatar, Badge, Button, Card, Divider, Empty, ErrorNote, Input, Loading, SectionTitle, Stepper, T, VerifiedTick } from '@/components/ui';
import {
  fileReport,
  hasEmergencyContact,
  useCancelEvent,
  useInviteToken,
  useMyPrivate,
  useResetInvite,
  useJoinEvent,
  useLeaveEvent,
  requestId,
  useReconfirm,
  useRemoveMember,
  useRespond,
  useSendEventMessage,
  useUpdateGroup,
  useWithdrawRequest,
  useEvent,
  useEvents,
  useMeetingPoint,
  useEventLive,
  useEventMessages,
  useOlderEventMessages,
} from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { DIFFICULTY, EXPERIENCE, MIN_LEVEL, region as regionOf, routeOf } from '@/lib/catalog';
import { clearFilters, setFilters } from '@/lib/filters';
import { countryName, flag } from '@/lib/countries';
import { siteUrl, daysBetween, durationLabel, metres, rangeLabel, timeAgo, today } from '@/lib/format';
import { InvitePeople } from '@/components/InvitePeople';
import { hoursLeft, reconfirmHoursLeft, spotsLabel, timeLeftLabel, eventState } from '@/lib/event';
import { canShare, markPromptedShare, rememberVia, shouldPromptShare } from '@/lib/share';
import type { JoinRequest, Membership, Event } from '@/lib/types';
import { radius, shadow, space, useTheme, useWide, web } from '@/theme';

export default function EventPage() {
  const { id, via } = useLocalSearchParams<{ id: string; via?: string }>();
  const wide = useWide();
  // Arrived through a shared link: keep it so a sign-up or request is credited.
  useEffect(() => {
    if (via && id) rememberVia(via, id);
  }, [via, id]);
  const { userId } = useAuth();
  const event = useEvent(id);
  const others = useEvents();
  useEventLive(id);

  if (event.isLoading) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back />
        <Loading />
      </View>
    );
  }

  if (!event.data) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back />
        <Page maxWidth={560}>
          <Empty
            title={event.isError ? 'Could not load the trek' : 'Trek not found'}
            body={event.isError ? 'Check your connection and try again.' : 'This link may be old, or the host removed the trek.'}
            action={event.isError ? <Button label="Retry" onPress={() => void event.refetch()} /> : <Button label="See all treks" onPress={() => router.replace('/')} />}
          />
        </Page>
      </View>
    );
  }

  const t = event.data;
  const s = eventState(t, userId);
  const r = regionOf(t.region);
  const route = routeOf(t.route_key);
  const nearby = (others.data ?? []).filter((o) => o.region === t.region && o.id !== t.id);
  // A cancelled trek points people at the closest dates in the same region.
  const similar = s.isCancelled
    ? (others.data ?? [])
        .filter((o) => o.id !== t.id && o.region === t.region && Math.abs(daysBetween(o.start_date, t.start_date)) <= 21)
        .sort((a, b) => Math.abs(daysBetween(a.start_date, t.start_date)) - Math.abs(daysBetween(b.start_date, t.start_date)))
    : [];
  // Three more pictures of the region, leaving out the one already on the poster.
  const onPoster = coverSource(t.region, t.cover_seed, t.cover_url);
  const photos = LIBRARY.filter((p) => p.region === t.region && p.source !== onPoster).slice(0, 3);

  const story = (
    <>
      {!s.isCancelled ? <Stats event={t} going={s.going.length} /> : null}
      <HostCard event={t} />
      <GuideSection event={t} />
      {t.description ? (
        <View>
          <SectionTitle>The plan</SectionTitle>
          <T v="lead">{t.description}</T>
        </View>
      ) : null}
      {route && route.stops.length > 1 ? (
        <View>
          <SectionTitle sub={`From ${metres(route.stops[0][1])} up to ${metres(route.max_altitude_m)}`}>Altitude along the way</SectionTitle>
          <AltitudeProfile route={route} event={t} />
        </View>
      ) : null}
      <Facts event={t} />
      <View>
        <SectionTitle>Before you go</SectionTitle>
        <BeforeYouGo event={t} route={route} />
      </View>
      <Going event={t} members={s.going} spotsLeft={s.spotsLeft} isHost={s.isHost} />
      <SafetySection event={t} />
      <AfterTrek event={t} />
      <TripPhotos eventId={t.id} />
      <Questions key={t.id + userId} event={t} />
      <EventActions event={t} isHost={s.isHost} />
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <TopBar back tabTitle={t.title} />
      <Page maxWidth={1120}>
        {wide ? (
          <View style={{ gap: space[5] }}>
            <Header event={t} />
            <View style={{ flexDirection: 'row', gap: space[2], height: 340 }}>
              <Poster event={t} style={{ height: 340, width: 272 }} />
              {photos[0] ? (
                <View style={{ flex: 1.3 }}>
                  <Image source={photos[0].source} style={{ flex: 1, borderRadius: 3 }} contentFit="cover" />
                </View>
              ) : null}
              <View style={{ flex: 1, gap: space[2] }}>
                {photos.slice(1).map((p) => (
                  <Image key={p.key} source={p.source} style={{ flex: 1, borderRadius: 3 }} contentFit="cover" />
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 48 }}>
              <View style={{ flex: 1, gap: space[8] }}>{story}</View>
              {/* Stays in view while the page scrolls. On a short window it scrolls inside itself, so the
                  buttons at its foot can always be reached. The page is zoomed 1.15 on desktop. */}
              <View
                style={[
                  { width: 360, alignSelf: 'flex-start' },
                  web({ position: 'sticky', top: 76, maxHeight: 'calc(100vh / 1.15 - 88px)', overflowY: 'auto', scrollbarWidth: 'none' }),
                ]}>
                <Ticket event={t} />
              </View>
            </View>
          </View>
        ) : (
          <View style={{ gap: space[6] }}>
            <View style={{ width: '70%', maxWidth: 300, alignSelf: 'center' }}>
              <Poster event={t} />
            </View>
            <Header event={t} />
            <Ticket event={t} />
            {story}
          </View>
        )}
        {similar.length > 0 ? (
          <View style={{ marginTop: space[12] }}>
            <Shelf title="Similar treks on nearby dates">
              {similar.map((o) => (
                <EventCard key={o.id} event={o} width={196} />
              ))}
            </Shelf>
          </View>
        ) : null}
        {nearby.length > 0 && similar.length === 0 ? (
          <View style={{ marginTop: space[16] }}>
            <Shelf title={`More in ${r.short}`}>
              {nearby.map((o) => (
                <EventCard key={o.id} event={o} width={196} />
              ))}
            </Shelf>
          </View>
        ) : null}
      </Page>
    </View>
  );
}

// ---------------------------------------------------------------------------

function Header({ event }: { event: Event }) {
  const wide = useWide();
  const r = regionOf(event.region);

  return (
    <View style={{ gap: space[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Pressable accessibilityRole="link" onPress={() => { clearFilters(); router.navigate('/'); }}>
          <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
            Explore
          </T>
        </Pressable>
        <T v="small" tone="text3">
          /
        </T>
        <Pressable accessibilityRole="link" onPress={() => { clearFilters(); setFilters({ region: event.region }); router.navigate('/'); }}>
          <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
            {r.name}
          </T>
        </Pressable>
      </View>
      <T v={wide ? 'display' : 'h1'} accessibilityRole="header">
        {event.title}
      </T>
      {event.status === 'cancelled' ? <Badge label="Cancelled by the host" tone="red" /> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Ticket: the paper card that holds when, where, how many, and the one action.
// ---------------------------------------------------------------------------

const LEVEL_RANK = { new: 0, some: 1, seasoned: 2 } as const;

/** "4 going", and once people have been asked to reconfirm, how many have. The host counts as confirmed. */
function confirmedLabel(event: Event, going: { user_id: string; reconfirm: string | null }[]) {
  if (!going.some((m) => m.reconfirm)) return `${going.length} going`;
  const confirmed = going.filter((m) => m.reconfirm === 'done' || m.user_id === event.host_id).length;
  return `${going.length} going, ${confirmed} confirmed`;
}

function Ticket({ event }: { event: Event }) {
  const t = useTheme();
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const { userId, profile } = useAuth();
  const mine = useMyPrivate(userId);
  const requireAuth = useRequireAuth();
  const s = eventState(event, userId);
  const join = useJoinEvent(event.id);
  const leave = useLeaveEvent(event.id);
  const withdraw = useWithdrawRequest(event.id);
  const prompt = s.isGuide && !s.isHost ? event.guide_assignment : s.membership;
  const reconfirm = useReconfirm(event.id, event.plan_version, prompt?.reconfirm_asked_at ?? null);
  const left = reconfirmHoursLeft(prompt?.reconfirm_asked_at, event.start_date);
  const meeting = useMeetingPoint(event.id, s.isHost || s.isGoing || s.guideInChat);
  const [note, setNote] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const spots = spotsLabel(s.spotsLeft);
  const error = join.error?.message ?? leave.error?.message ?? withdraw.error?.message ?? reconfirm.error?.message;
  const hostName = event.host.name.split(' ')[0];

  const chatButton = (
    <Button
      label="Open group chat"
      size="lg"
      icon={<MessageCircle size={18} color={t.onPrimary} />}
      onPress={() => router.push(`/chat/trek/${event.id}`)}
      full
    />
  );

  const withdrawButton = (
    <Button label="Withdraw request" variant="secondary" onPress={() => withdraw.mutate()} loading={withdraw.isPending} full />
  );

  // What stops a signed-in person asking, worked out the same way as the
  // database does, so they see why before pressing the button.
  let blocked: ReactNode = null;
  if (userId && profile) {
    const gender = mine.data?.gender ?? null;
    if (LEVEL_RANK[profile.experience] < LEVEL_RANK[event.min_level]) {
      blocked = (
        <Note
          title={`${hostName} asks for ${MIN_LEVEL[event.min_level].label.toLowerCase()}`}
          body={`${MIN_LEVEL[event.min_level].detail} Your profile says ${EXPERIENCE[profile.experience].toLowerCase()}. If that is out of date, update it on your profile.`}
        />
      );
    } else if (event.women_only && gender !== 'woman' && !(gender === 'non_binary' && invite)) {
      blocked = (
        <Note
          title="This trek is for women only"
          body={
            gender == null
              ? 'Add your gender to your profile to ask to join.'
              : gender === 'non_binary'
                ? `Ask ${hostName} for an invite link.`
                : 'Have a look at the other treks coming up.'
          }
        />
      );
    }
  }
  const needsContact = !!userId && !mine.isLoading && !hasEmergencyContact(mine.data);

  // The ask form, shown when there is no open request. On a full group it puts
  // people on the waitlist instead.
  // The host invited this person: joining is one tap, no approval.
  const invited = !!userId && (event.member_invites ?? []).some((i) => i.user_id === userId);
  const askForm = (lead?: ReactNode) => (
    <>
      {lead ?? (invited && !s.isFull ? <Note tone="green" title={`${hostName} invited you`} body="Join now. You do not need to wait for approval." /> : null)}
      {blocked ?? (
        <>
          {needsContact ? <EmergencyContactPrompt /> : null}
      {!invited || s.isFull ? <Input
        multiline
        accessibilityLabel="Note to the host"
        placeholder={`Say hi to ${hostName}. Your pace, past treks, why this one.`}
        value={note}
        onChangeText={setNote}
        maxLength={500}
        style={{ minHeight: 84, backgroundColor: t.bg }}
      /> : null}
      <Button
        label={s.isFull ? 'Join the waitlist' : invited ? 'Join the group' : 'Request to join'}
        size="lg"
        onPress={() => requireAuth(() => join.mutate({ named: invited, note: note.trim(), invite: invite ?? null }))}
        loading={join.isPending}
        disabled={needsContact}
        full
      />
      <T v="small" tone="text3" style={{ textAlign: 'center' }}>
        {s.isFull
          ? `The group is full. If a place opens up, ${hostName} can let you in.`
          : invited
            ? 'Three days before the start you confirm you are coming, or your place is released.'
            : 'The host has 3 days to answer. Three days before the start you confirm you are coming, or your place is released.'}
      </T>
        </>
      )}
    </>
  );

  let action: ReactNode;
  if (s.isCancelled) {
    action = (
      <>
        <Note title="This trek was cancelled" body="The host is no longer running it." />
        {s.isGoing || s.guideInChat ? chatButton : null}
      </>
    );
  } else if (s.isPast) {
    action = <Note title="This trek has finished" body="Have a look at what else is coming up." />;
  } else if (s.isHost) {
    action = (
      <>
        {s.hasStarted ? null : (
          <Button label="Edit trek" variant="secondary" onPress={() => router.push(`/edit/${event.id}`)} full />
        )}
        <GuideSilentNote event={event} />
        <Requests event={event} pending={s.pending} waitlist={s.waitlist} isFull={s.isFull} />
        {event.women_only ? <InviteLink event={event} /> : null}
        <GroupSettings event={event} going={s.going.length} />
        {chatButton}
      </>
    );
  } else if (s.isGuide) {
    action = s.guideNeedsReconfirm ? (
      <>
        <Note
          tone="amber"
          title="Are you still guiding this trek?"
          body={left === 0 ? 'The confirmation deadline has passed. Contact the host.' : `${prompt?.pending_changes ?? ''} The group starts on ${rangeLabel(event.start_date, event.end_date)}. Let ${hostName} know you are still coming.`}
        />
        <Button label="Yes, I am still guiding" size="lg" disabled={left === 0} onPress={() => reconfirm.mutate()} loading={reconfirm.isPending} full />
        {s.guideInChat ? chatButton : null}
      </>
    ) : s.guideInChat ? (
      <>
        <Note tone="green" title="You are guiding this trek" body="Sort out the details with the group in the chat." />
        {chatButton}
      </>
    ) : (
      <Note
        tone="amber"
        title="You are guiding this trek"
        body="We are still checking your licence. The group chat opens once it is confirmed."
      />
    );
  } else if (s.isGoing && s.needsReconfirm) {
    const bigChange = s.membership?.reconfirm_reason === 'big_change';
    const deadline = left == null ? 'Answer within 24 hours' : `You have ${timeLeftLabel(left)} to answer`;
    action = (
      <>
        <Note
          tone="amber"
          title={bigChange ? 'The trek changed. Are you still in?' : 'Are you still coming?'}
          body={
            left === 0 ? 'The deadline has passed. Your place will be released without a penalty.' : bigChange
              ? `${prompt?.pending_changes ?? event.big_change_summary ?? `${hostName} made a big change.`} ${deadline}, or your place is released. Dropping out has no penalty.`
              : `The trek starts on ${rangeLabel(event.start_date, event.end_date)}. ${deadline}, or your place is released. Once you reconfirm, dropping out counts as a no-show.`
          }
        />
        <Button label="I am still in" size="lg" disabled={left === 0} onPress={() => reconfirm.mutate()} loading={reconfirm.isPending} full />
        <Button label="Drop out, no penalty" variant="secondary" onPress={() => leave.mutate()} loading={leave.isPending} full />
        {chatButton}
      </>
    );
  } else if (s.isGoing) {
    action = (
      <>
        <Note
          tone="green"
          title={`You are in, ${profile?.name.split(' ')[0] ?? ''}`}
          body={s.reconfirmed ? 'You reconfirmed. See you at the start.' : 'Sort out the details with the others in the group chat.'}
        />
        <TellPeople event={event} />
        {chatButton}
        {confirmLeave ? (
          <View style={{ gap: space[2] }}>
            <T v="small" tone="text2">
              {s.reconfirmed
                ? 'You reconfirmed, so leaving now counts as a no-show on your record. The host is told you left, but not why.'
                : 'You can leave with no penalty. The host is told you left, but not why.'}
            </T>
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <Button label="Leave the group" size="sm" variant={s.reconfirmed ? 'danger' : 'secondary'} onPress={() => leave.mutate()} loading={leave.isPending} />
              <Button label="Stay" size="sm" variant="ghost" onPress={() => setConfirmLeave(false)} />
            </View>
          </View>
        ) : (
          <Button label="Leave the group" variant="ghost" size="sm" style={{ alignSelf: 'center' }} onPress={() => setConfirmLeave(true)} />
        )}
      </>
    );
  } else if (s.membership?.status === 'removed') {
    action = (
      <Note
        title="The host took you out of this group"
        body="This is not a strike. If you think it was unfair, report the host from the bottom of this page."
      />
    );
  } else if (s.hasStarted) {
    action = <Note title="This trek has started" body="It is too late to join. Have a look at what else is coming up." />;
  } else if (invited && !s.isFull) {
    action = askForm();
  } else if (s.isPending && s.myRequest) {
    const hours = hoursLeft(s.myRequest);
    action = (
      <>
        <Note
          tone="amber"
          title="Request sent"
          body={`${hostName} has ${hours == null ? '3 days' : timeLeftLabel(hours)} to answer. The group chat opens once you are in.`}
        />
        {withdrawButton}
      </>
    );
  } else if (s.isWaitlisted) {
    action = (
      <>
        <Note
          tone="amber"
          title="You are on the waitlist"
          body={`The group is full. If a place opens up, ${hostName} can let you in. Your place on the list ends when the trek starts.`}
        />
        {withdrawButton}
      </>
    );
  } else if (s.isDeclined && !invited) {
    action = <Note title="The host declined your request" body="Other groups are heading out. Have a look around." />;
  } else if (s.myRequest?.status === 'expired') {
    action = askForm(<Note title="Your request ran out of time" body={`${hostName} did not answer within 3 days. You can ask again.`} />);
  } else {
    action = askForm();
  }

  return (
    <Card style={shadow}>
      <View style={{ padding: space[5], gap: space[4] }}>
        <Line icon={<CalendarDays size={20} color={t.text} />} title={rangeLabel(event.start_date, event.end_date)}>
          {durationLabel(event.start_date, event.end_date)}
          {event.flexible_dates ? ', dates can move a little' : ''}
        </Line>
        <Line icon={<MapPin size={20} color={t.text} />} title={`Starts at ${event.start_point}`}>
          {regionOf(event.region).name}, Nepal
        </Line>
        {s.isCancelled ? null : meeting.data && (s.isGoing || s.isHost || s.guideInChat) ? (
          <Line icon={<MapIcon size={20} color={t.text} />} title={`Meet at ${meeting.data.place}`}>
            {meeting.data.time_note ? `${meeting.data.time_note}. ` : ''}Only the group sees this.
          </Line>
        ) : s.isHost && !s.isPast ? (
          <Line icon={<MapIcon size={20} color={t.text3} />} title="No meeting point yet">
            Add one with Edit when you know where the group gathers.
          </Line>
        ) : null}
        <Line icon={<Users size={20} color={t.text} />} title={s.isCancelled ? 'Cancelled' : confirmedLabel(event, s.going)}>
          {s.isCancelled ? 'This group is closed to new members.' : event.capacity == null
            ? 'No limit on group size'
            : `${s.isFull ? 'The group is full' : spots}. Group of ${event.capacity}${
                event.guide_slot === 'open' ? ', one place kept for a guide' : s.guideHeld ? ', counting the guide' : ''
              }.`}
        </Line>
        {event.women_only || event.min_level !== 'new' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[1] }}>
            {event.women_only ? <Badge label={event.female_guide_only ? 'Women only, female guide' : 'Women only'} tone="accent" /> : null}
            {event.min_level !== 'new' ? <Badge label={`Needs ${MIN_LEVEL[event.min_level].label.toLowerCase()}`} tone="neutral" /> : null}
          </View>
        ) : null}
        <Divider />
        {action}
        <ErrorNote message={error} />
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          <SaveButton eventId={event.id} />
          <ShareButton event={event} />
          {s.isHost ? null : (
            <Button
              label="Message"
              variant="secondary"
              size="sm"
              style={{ flex: 1, alignSelf: 'auto' }}
              onPress={() => requireAuth(() => router.push(`/chat/dm/${event.host_id}`))}
            />
          )}
        </View>
      </View>
    </Card>
  );
}

/** Tells the host to call a guide who hasn't reconfirmed in a day. */
function GuideSilentNote({ event }: { event: Event }) {
  const a = event.guide_assignment;
  if (!a || a.reconfirm !== 'needed') return null;
  const first = a.guide.name.split(' ')[0];
  if (!a.host_alerted_at) {
    return <Note title={`Waiting for ${first} to reconfirm`} body="We asked the guide to confirm they are still coming." />;
  }
  return (
    <Note
      tone="amber"
      title={`${first} hasn't reconfirmed`}
      body={`It has been more than a day. Give ${first} a call to check they are still coming. Not answering is not a strike.`}
    />
  );
}

/** The host's invite link for a women-only trek: a non-binary friend can ask to join with it. */
function InviteLink({ event }: { event: Event }) {
  const t = useTheme();
  const token = useInviteToken(event.id, true);
  const reset = useResetInvite(event.id);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const link =
    token.data == null
      ? null
      : `${siteUrl()}/t/${event.id}?invite=${token.data}`;

  async function copy() {
    if (!link) return;
    setCopyError(undefined);
    try {
      if (!(await Clipboard.setStringAsync(link))) throw new Error();
    } catch {
      setCopyError('Could not copy the link. Allow clipboard access and try again.');
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <View style={{ gap: space[2] }}>
      <T v="strong">Invite link</T>
      <T v="small" tone="text2">
        This trek is for women only. Send this link to a non-binary friend so they can ask to join.
      </T>
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button
          label={copied ? 'Copied' : 'Copy invite link'}
          size="sm"
          variant="secondary"
          icon={copied ? <Check size={16} color={t.green} /> : <Link2 size={16} color={t.text} />}
          onPress={copy}
          disabled={!link}
        />
        <Button label="Make a new link" size="sm" variant="ghost" onPress={() => reset.mutate()} loading={reset.isPending} />
      </View>
      <ErrorNote message={copyError ?? token.error?.message ?? reset.error?.message} />
    </View>
  );
}

function Line({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <View style={styles.line}>
      <View style={{ width: 24, paddingTop: 2 }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <T v="strong">{title}</T>
        <T v="small" tone="text2">
          {children}
        </T>
      </View>
    </View>
  );
}

/**
 * Asked once per trek, the first time someone sees they are in: the moment
 * they most want to tell people.
 */
function TellPeople({ event }: { event: Event }) {
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!canShare(event)) return;
    let live = true;
    shouldPromptShare(event.id).then((yes) => {
      if (live && yes) setShow(true);
    });
    return () => {
      live = false;
    };
  }, [event]);

  if (!show) return null;
  const done = () => {
    setShow(false);
    markPromptedShare(event.id);
  };
  return (
    <>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Tell people you're going" size="sm" onPress={() => setOpen(true)} style={{ flex: 1, alignSelf: 'auto' }} />
        <Button label="Not now" size="sm" variant="ghost" onPress={done} />
      </View>
      <ShareSheet
        event={event}
        visible={open}
        onClose={() => {
          setOpen(false);
          done();
        }}
        title="You're in. Tell people?"
        body="Post your card to your story. Friends who tap the link can ask to join the group."
      />
    </>
  );
}

function Note({ title, body, tone }: { title: string; body: string; tone?: 'green' | 'amber' }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: tone ? t[`${tone}Bg`] : t.pill, borderRadius: radius.md, padding: space[4], gap: 2 }}>
      <T v="strong" tone={tone ?? 'text'}>
        {title}
      </T>
      <T v="small" tone="text2">
        {body}
      </T>
    </View>
  );
}

function Requests({ event, pending, waitlist, isFull }: { event: Event; pending: JoinRequest[]; waitlist: JoinRequest[]; isFull: boolean }) {
  const respond = useRespond(event.id);

  const canInvite = event.status === 'open' && !eventState(event, null).hasStarted;
  if (pending.length === 0 && waitlist.length === 0) {
    return (
      <View style={{ gap: space[3] }}>
        <Note title="You are hosting this trek" body="No requests waiting. Share the link, or add people you know." />
        {canInvite ? <InvitePeople event={event} /> : null}
      </View>
    );
  }

  return (
    <View style={{ gap: space[3] }}>
      {pending.length > 0 ? (
        <>
          <T v="label">{pending.length === 1 ? '1 person wants to join' : `${pending.length} people want to join`}</T>
          {pending.map((r) => (
            <RequestCard key={r.id} request={r} respond={respond} isFull={isFull} />
          ))}
        </>
      ) : null}
      {waitlist.length > 0 ? (
        <>
          <T v="label">{`Waitlist, ${waitlist.length}`}</T>
          <T v="small" tone="text2">
            {isFull
              ? 'In the order they asked. To let someone in, make the group bigger or wait for someone to leave.'
              : 'In the order they asked. There is room now, so you can let someone in.'}
          </T>
          {waitlist.map((r) => (
            <RequestCard key={r.id} request={r} respond={respond} isFull={isFull} />
          ))}
        </>
      ) : null}
      <ErrorNote message={respond.error?.message} />
      {canInvite ? <InvitePeople event={event} /> : null}
    </View>
  );
}

function RequestCard({ request: r, respond, isFull }: { request: JoinRequest; respond: ReturnType<typeof useRespond>; isFull: boolean }) {
  const t = useTheme();
  const hours = r.status === 'pending' ? hoursLeft(r) : null;
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space[4], gap: space[3] }}>
      <Link href={`/u/${r.user_id}`}>
        <View style={styles.row}>
          <Avatar person={r.profile} size={40} />
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <T v="strong">
                {r.profile.name} {flag(r.profile.country)}
              </T>
              {r.profile.id_verified_at ? <VerifiedTick /> : null}
            </View>
            <T v="small" tone="text2">
              {EXPERIENCE[r.profile.experience]}
              {hours != null ? ` · answer within ${timeLeftLabel(hours)}` : ''}
            </T>
          </View>
        </View>
      </Link>
      {r.note ? (
        <T v="h3" style={{ fontSize: 19, lineHeight: 25 }}>
          “{r.note}”
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label="Approve"
          size="sm"
          onPress={() => respond.mutate({ requestId: r.id, approve: true })}
          disabled={respond.isPending || isFull}
        />
        <Button
          label="Decline"
          size="sm"
          variant="secondary"
          onPress={() => respond.mutate({ requestId: r.id, approve: false })}
          disabled={respond.isPending}
        />
      </View>
    </View>
  );
}

/** Host controls for the group: its size, and whether a place is kept for a guide. */
function GroupSettings({ event, going }: { event: Event; going: number }) {
  const t = useTheme();
  const update = useUpdateGroup(event.id);
  if (event.capacity == null) return null;
  const held = eventState(event, event.host_id).guidePlace;
  const minSize = Math.max(2, going + held);
  const capacity = event.capacity;

  return (
    <View style={{ gap: space[3] }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <T v="strong">Group size</T>
          <T v="small" tone="text2">
            Counting you{held ? ' and the guide' : ''}
          </T>
        </View>
        <View style={styles.row}>
          <Stepper
            label="Make the group smaller"
            disabled={capacity <= minSize || update.isPending}
            onPress={() => update.mutate({ capacity: capacity - 1 })}>
            <Minus size={16} color={t.text} />
          </Stepper>
          <T v="h2" style={{ minWidth: 30, textAlign: 'center' }}>
            {capacity}
          </T>
          <Stepper
            label="Make the group bigger"
            disabled={capacity >= 30 || update.isPending}
            onPress={() => update.mutate({ capacity: capacity + 1 })}>
            <Plus size={16} color={t.text} />
          </Stepper>
        </View>
      </View>
      {event.guide_slot === 'filled' ? null : (
        <Button
          label={event.guide_slot === 'open' ? 'No guide on this trek' : 'Keep a place for a guide'}
          size="sm"
          variant="ghost"
          style={{ alignSelf: 'flex-start' }}
          disabled={update.isPending}
          onPress={() => update.mutate({ guide_slot: event.guide_slot === 'open' ? 'none' : 'open' })}
        />
      )}
      <ErrorNote message={update.error?.message} />
    </View>
  );
}

// ---------------------------------------------------------------------------

function HostCard({ event }: { event: Event }) {
  const host = event.host;
  return (
    <Link href={`/u/${host.id}`}>
      <View style={[styles.row, { alignItems: 'flex-start', gap: space[4] }]}>
        <Avatar person={host} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="eyebrow" tone="text3">
            Hosted by
          </T>
          <T v="h2">{host.name}</T>
          <T v="small" tone="text2">
            {[`${flag(host.country)} ${countryName(host.country)}`.trim(), EXPERIENCE[host.experience]].filter(Boolean).join(' · ')}
          </T>
          {host.bio ? (
            <T tone="text2" style={{ marginTop: space[2] }}>
              {host.bio}
            </T>
          ) : null}
        </View>
      </View>
    </Link>
  );
}

/** The four or five things people ask first, each as its own small card. */
function Facts({ event }: { event: Event }) {
  const facts: { label: string; value: string; hint?: string }[] = [
    { label: 'How hard', value: DIFFICULTY[event.difficulty].label, hint: DIFFICULTY[event.difficulty].hint },
  ];
  facts.push(guideFact(event));
  if (event.max_altitude_m && event.max_altitude_m >= 3000) {
    facts.push({ label: 'Altitude', value: 'Above 3,000 m', hint: 'Plan rest days and go down if you feel unwell.' });
  }
  facts.push({ label: 'Joining', value: 'By request', hint: 'The host approves each person.' });

  return (
    <View style={styles.facts}>
      {facts.map((f) => (
        <Card key={f.label} style={styles.fact}>
          <T v="eyebrow" tone="text3">
            {f.label}
          </T>
          <T v="h2">{f.value}</T>
          {f.hint ? (
            <T v="small" tone="text2">
              {f.hint}
            </T>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

function guideFact(event: Event): { label: string; value: string; hint?: string } {
  const guide = event.guide_assignment?.guide;
  if (guide?.licence_status === 'verified') return { label: 'Guide', value: 'Licensed guide', hint: guide.name };
  if (guide) return { label: 'Guide', value: 'Licence being checked', hint: guide.name };
  if (event.guide_slot === 'open') return { label: 'Guide', value: 'Looking for a guide', hint: 'One place is held for a guide.' };
  return { label: 'Guide', value: 'No guide', hint: 'The host chose not to take a guide.' };
}

function Going({ event, members, spotsLeft, isHost }: { event: Event; members: Membership[]; spotsLeft: number | null; isHost: boolean }) {
  const spots = spotsLabel(spotsLeft);
  const [removing, setRemoving] = useState<Membership | null>(null);
  const canRemove = isHost && event.status === 'open' && event.start_date > today();
  return (
    <View>
      {event.status === 'cancelled' ? <SectionTitle>Former group</SectionTitle> : (
        <SectionTitle sub={`${members.length} going${spots ? `, ${spots.toLowerCase()}` : ''}`}>Who is going</SectionTitle>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[4] }}>
        {members.map((m) => (
          <View key={m.user_id} style={{ width: 84, alignItems: 'center', gap: 6 }}>
            <Link href={`/u/${m.user_id}`}>
              <View style={{ width: 84, alignItems: 'center', gap: 6 }}>
                <Avatar person={m.profile} size={52} />
                <T v="label" numberOfLines={1}>
                  {m.profile.name.split(' ')[0]} {flag(m.profile.country)}
                </T>
                <T v="micro" tone="text2" numberOfLines={1} style={{ marginTop: -4 }}>
                  {EXPERIENCE[m.profile.experience]}
                </T>
              </View>
            </Link>
            {/* Only the host sees who has answered the reconfirm prompt. */}
            {isHost && m.reconfirm ? (
              <Badge label={m.reconfirm === 'done' ? 'Reconfirmed' : 'Not yet'} tone={m.reconfirm === 'done' ? 'green' : 'amber'} />
            ) : null}
            {canRemove && m.user_id !== event.host_id ? (
              <Pressable accessibilityRole="button" onPress={() => setRemoving(m)} hitSlop={6}>
                <T v="micro" tone="text3" style={{ textDecorationLine: 'underline' }}>
                  Remove
                </T>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
      {removing ? <RemoveMember event={event} member={removing} onClose={() => setRemoving(null)} /> : null}
    </View>
  );
}

/** Before the start only. The reason goes to our team, not to the person. */
function RemoveMember({ event, member, onClose }: { event: Event; member: Membership; onClose: () => void }) {
  const remove = useRemoveMember(event.id);
  const [reason, setReason] = useState('');
  const first = member.profile.name.split(' ')[0];
  return (
    <Card style={{ padding: space[4], gap: space[3], marginTop: space[4] }}>
      <T v="strong">Remove {first} from the group?</T>
      <T v="small" tone="text2">
        {first} is told they were removed, but not why. Your reason is only for our team. It is not a strike for {first}, and they can report you if
        they think it was unfair.
      </T>
      <Input
        multiline
        autoFocus
        accessibilityLabel="Why are you removing them?"
        placeholder="Why? Only our team sees this."
        value={reason}
        onChangeText={setReason}
        maxLength={1000}
        style={{ minHeight: 72 }}
      />
      <ErrorNote message={remove.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label={`Remove ${first}`}
          size="sm"
          variant="danger"
          disabled={reason.trim().length < 3}
          loading={remove.isPending}
          onPress={() => remove.mutate({ userId: member.user_id, reason: reason.trim() }, { onSuccess: onClose })}
        />
        <Button label="Never mind" size="sm" variant="ghost" onPress={onClose} />
      </View>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Public questions. Anyone signed in can ask, everyone can read.
// ---------------------------------------------------------------------------

function Questions({ event }: { event: Event }) {
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const messages = useEventMessages(event.id, 'public');
  const older = useOlderEventMessages(event.id, 'public');
  const send = useSendEventMessage(event.id, 'public', userId);
  const [clientId, setClientId] = useState(requestId);
  const [text, setText] = useState('');
  const [reporting, setReporting] = useState<number | null>(null);
  // The host answers; everyone else asks. The host only gets a box once someone has asked.
  const isHost = !!userId && userId === event.host_id;
  const asked = (messages.data ?? []).some((m) => m.user_id !== event.host_id);

  function submit() {
    const body = text.trim();
    if (!body) return;
    requireAuth(() => send.mutate({ body, clientId }, { onSuccess: () => {
      setText((current) => current.trim() === body ? '' : current);
      setClientId(requestId());
    } }));
  }

  return (
    <View>
      <SectionTitle sub={isHost ? 'People ask before they join. Your answers are visible to everyone.' : 'Anyone can ask. Answers are visible to everyone.'}>
        Questions
      </SectionTitle>
      <View style={{ gap: space[5] }}>
        {older.hasOlder ? (
          <View style={{ alignItems: 'flex-start', gap: space[1] }}>
            <Button size="sm" variant="secondary" label="Show earlier questions" onPress={older.loadOlder} loading={older.loadingOlder} />
            <ErrorNote message={older.error} />
          </View>
        ) : null}
        {(messages.data ?? []).map((m) =>
          m.profile ? (
            <View key={m.id} style={[styles.row, { alignItems: 'flex-start' }]}>
              <Avatar person={m.profile} size={40} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <T v="strong">{m.profile.name}</T>
                  {m.user_id === event.host_id ? <Badge label="Host" tone="accent" /> : null}
                  <T v="small" tone="text3">
                    {timeAgo(m.created_at)}
                  </T>
                </View>
                <T style={{ marginTop: 2 }}>{m.body}</T>
                {userId && m.user_id !== userId ? (
                  reporting === m.id ? (
                    <View style={{ marginTop: space[2] }}>
                      <ReportBox type="message" targetId={String(m.id)} question="What is wrong with this message?" onClose={() => setReporting(null)} />
                    </View>
                  ) : (
                    <Pressable accessibilityRole="button" onPress={() => setReporting(m.id)} hitSlop={6} style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                      <T v="micro" tone="text3" style={{ textDecorationLine: 'underline' }}>
                        Report
                      </T>
                    </Pressable>
                  )
                ) : null}
              </View>
            </View>
          ) : null,
        )}
        {messages.data?.length === 0 ? (
          <T tone="text2">{isHost ? 'Nobody has asked anything yet. Questions show up here for you to answer.' : 'Nobody has asked anything yet.'}</T>
        ) : null}
        {!isHost || asked ? (
          <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
            <Input
              accessibilityLabel={isHost ? 'Answer the questions' : 'Ask a question'}
              placeholder={isHost ? 'Write an answer' : 'Ask the host a question'}
              value={text}
              onChangeText={(next) => { setText(next); setClientId(requestId()); }}
              onSubmitEditing={submit}
              maxLength={2000}
              style={{ flex: 1, borderRadius: 24, paddingHorizontal: 20 }}
            />
            <Button label={isHost ? 'Answer' : 'Ask'} variant="secondary" onPress={submit} loading={send.isPending} disabled={!text.trim()} />
          </View>
        ) : null}
        <ErrorNote message={send.error?.message} />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------

function EventActions({ event, isHost }: { event: Event; isHost: boolean }) {
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const cancel = useCancelEvent(event.id);
  const [mode, setMode] = useState<'idle' | 'report' | 'confirmCancel' | 'reported'>('idle');
  const lateCancel =
    daysBetween(today(), event.start_date) <= 7 && event.memberships.some((m) => m.status === 'going' && m.user_id !== event.host_id);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Cancellation grace: within 24 hours of posting, cancelling costs nothing. Read once, when the page opens.
  const [inGrace] = useState(() => Date.now() - new Date(event.created_at).getTime() < 24 * 60 * 60 * 1000);

  if (isHost) {
    if (event.status === 'cancelled') return null;
    const others = event.memberships.filter((m) => m.status === 'going' && m.user_id !== event.host_id).length;
    return (
      <>
        <Button label="Cancel this trek" variant="destructive" size="lg" full onPress={() => setMode('confirmCancel')} />
        <Sheet
          visible={mode === 'confirmCancel'}
          onClose={() => setMode('idle')}
          title="Cancel this trek?"
          body="This can't be undone. The trek closes and can't be joined again.">
          <View style={{ gap: space[3] }}>
            <View style={{ gap: space[2] }}>
              <T tone="text2">
                {others > 0
                  ? `${others === 1 ? 'The 1 person' : `All ${others} people`} in the group and anyone waiting for an answer will be told straight away.`
                  : 'Anyone waiting for an answer will be told straight away.'}
              </T>
              <T tone={inGrace ? 'text2' : 'red'}>
                {inGrace
                  ? 'You posted it less than 24 hours ago, so this is not shown on your profile and is not a strike.'
                  : lateCancel
                    ? 'People have joined and it starts within 7 days, so cancelling now is a strike. It also shows on your profile.'
                    : 'Cancelled treks show on your profile.'}
              </T>
            </View>
            <ErrorNote message={cancel.error?.message} />
            <Button
              label="Yes, cancel the trek"
              variant="destructive"
              size="lg"
              full
              loading={cancel.isPending}
              onPress={() => cancel.mutate(undefined, { onSuccess: () => setMode('idle') })}
            />
            <Button label="Keep it" variant="ghost" size="lg" full onPress={() => setMode('idle')} />
          </View>
        </Sheet>
      </>
    );
  }

  if (mode === 'reported') return <T tone="text2">Thanks. We will take a look.</T>;

  if (mode === 'report') {
    return (
      <View style={{ gap: space[2] }}>
        <Input
          autoFocus
          multiline
          accessibilityLabel="What is wrong with this trek?"
          placeholder="What is wrong with this trek?"
          value={reason}
          onChangeText={setReason}
          maxLength={1000}
          style={{ minHeight: 80 }}
        />
        <ErrorNote message={error} />
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button
            label="Send report"
            size="sm"
            variant="secondary"
            disabled={reason.trim().length < 3}
            onPress={async () => {
              try {
                await fileReport(userId!, 'event', event.id, reason.trim());
                setMode('reported');
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
          <Button label="Never mind" size="sm" variant="ghost" onPress={() => setMode('idle')} />
        </View>
      </View>
    );
  }

  return <TextLink label="Report this trek" onPress={() => requireAuth(() => setMode('report'))} />;
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
      <T v="small" tone="text3" style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  fact: { flexGrow: 1, flexBasis: 180, padding: space[4], gap: 4 },
});
