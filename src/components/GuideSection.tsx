import { Link } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { BadgeCheck } from '@/components/Icon';
import { Badge, Button, Card, Chip, ErrorNote, Field, Input, SectionTitle, T } from '@/components/ui';
import {
  useEventGuideOffers,
  useGuideMyEvent,
  useInviteGuide,
  useMyGuide,
  useOfferToGuide,
  useRemoveGuide,
  useRespondGuideOffer,
  useSetGuideRate,
  useVerifiedGuides,
  useWithdrawGuideOffer,
} from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { GUIDE_REMINDER } from '@/lib/catalog';
import { useRecordLine } from '@/components/Record';
import { eventState } from '@/lib/event';
import type { Event, Guide, GuideOffer } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

function dollars(n: number) {
  return `$${n.toLocaleString('en-US')}`;
}

/** Whole dollars from a text field, or null when empty. */
function parseRate(v: string) {
  const n = parseInt(v.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

export function LicenceBadge({ guide }: { guide: Guide }) {
  if (guide.suspended_at) return <Badge label="Guide suspended" tone="red" />;
  if (guide.licence_status === 'verified') return <Badge label="Licensed guide" tone="green" />;
  if (guide.licence_status === 'pending') return <Badge label="Licence being checked" tone="amber" />;
  return <Badge label="Licence not confirmed" tone="red" />;
}

/**
 * The guide on a trek: who it is, whether their licence is checked, what it
 * costs each, and the actions open to whoever is looking (host, guide, anyone).
 */
export function GuideSection({ event }: { event: Event }) {
  const t = useTheme();
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const myGuide = useMyGuide(userId);
  const me = myGuide.data ?? null;
  const replacing = !!event.guide_replacement_at && !s.isPast;
  const live = !s.isCancelled && (!s.hasStarted || replacing);
  // Offers are only readable by the host and the guide involved, so only ask then.
  const offers = useEventGuideOffers(event.id, live && (s.isHost || !!me));

  const sub =
    event.guide_slot === 'none'
      ? replacing ? 'The group needs a verified replacement guide.' : 'The host chose no guide for this trek.'
      : event.guide_slot === 'open'
        ? 'One place in the group is held for a guide.'
        : s.hostIsGuide
          ? 'The host is guiding this trek.'
          : undefined;

  return (
    <View>
      <SectionTitle sub={sub}>Guide</SectionTitle>
      <View style={{ gap: space[4] }}>
        {s.guide ? <AssignedGuide event={event} /> : null}
        {s.needsGuideReminder ? (
          <View style={{ backgroundColor: t.amberBg, borderRadius: radius.md, padding: space[4], flexDirection: 'row', gap: space[3] }}>
            <BadgeCheck size={20} color={t.amber} />
            <T v="small" tone="text2" style={{ flex: 1 }}>
              {GUIDE_REMINDER}
            </T>
          </View>
        ) : null}
        {live && s.isHost ? <HostGuideActions event={event} offers={offers.data ?? []} myGuide={me} /> : null}
        {live && !s.isHost && me ? <GuideViewerActions event={event} offers={offers.data ?? []} myGuide={me} /> : null}
      </View>
    </View>
  );
}

function AssignedGuide({ event }: { event: Event }) {
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const guide = s.guide!;
  const record = useRecordLine({ guideId: guide.id });
  const name = (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
        <T v="h3">{guide.name}</T>
        <LicenceBadge guide={guide} />
      </View>
      <T v="small" tone="text2">
        {s.guideRate == null
          ? 'Fee not set yet.'
          : s.hostIsGuide
            ? `Fee ${dollars(s.guideRate)} for the trek, about ${dollars(s.rateEach!)} each for the others going.`
            : `Fee ${dollars(s.guideRate)} for the trek, about ${dollars(s.rateEach!)} each split between ${Math.max(1, s.going.length)} people. The group pays the guide directly.`}
      </T>
      {record ? (
        <T v="small" tone="text3">
          As a guide: {record}
        </T>
      ) : null}
      {guide.licence_status === 'pending' ? (
        <T v="small" tone="text3">
          We are checking this licence. The badge shows once it is confirmed.
        </T>
      ) : null}
    </View>
  );

  return (
    <Card style={{ padding: space[4] }}>
      {guide.profile_id ? <Link href={`/u/${guide.profile_id}`}>{name}</Link> : name}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// host
// ---------------------------------------------------------------------------

function HostGuideActions({ event, offers, myGuide }: { event: Event; offers: GuideOffer[]; myGuide: Guide | null }) {
  const remove = useRemoveGuide(event.id);
  const self = useGuideMyEvent(event.id);
  const setFee = useSetGuideRate(event.id);
  const s = eventState(event, event.host_id);
  const [rate, setRate] = useState('');
  const [editingFee, setEditingFee] = useState(false);
  const others = s.going.length - 1;

  if (event.guide_slot === 'filled') {
    const current = s.guideRate;
    const next = parseRate(rate);
    const raising = next != null && next > (current ?? 0);
    return (
      <View style={{ gap: space[2] }}>
        {editingFee ? (
          <Card style={{ padding: space[4], gap: space[3] }}>
            <T v="strong">Guide fee for the whole trek</T>
            <RateInput value={rate} onChange={setRate} />
            {others > 0 && raising ? (
              <T v="small" tone="amber">
                Raising the fee is a big change: everyone in the group is asked to reconfirm.
              </T>
            ) : null}
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <Button
                label="Save fee"
                size="sm"
                loading={setFee.isPending}
                onPress={() => setFee.mutate(next, { onSuccess: () => setEditingFee(false) })}
              />
              <Button label="Never mind" size="sm" variant="ghost" onPress={() => setEditingFee(false)} />
            </View>
            <ErrorNote message={setFee.error?.message} />
          </Card>
        ) : (
          <Button
            label={current == null ? 'Set the guide fee' : 'Change the guide fee'}
            size="sm"
            variant="secondary"
            style={{ alignSelf: 'flex-start' }}
            onPress={() => {
              setRate(current == null ? '' : String(current));
              setEditingFee(true);
            }}
          />
        )}
        {others > 0 ? (
          <T v="small" tone="text3">
            Removing the guide gives you 2 days to find another at the same fee or less. After that, everyone is asked to reconfirm.
          </T>
        ) : null}
        <Button
          label={s.hostIsGuide ? 'Stop guiding this trek' : 'Remove the guide'}
          size="sm"
          variant="secondary"
          style={{ alignSelf: 'flex-start' }}
          onPress={() => remove.mutate()}
          loading={remove.isPending}
        />
        <ErrorNote message={remove.error?.message} />
      </View>
    );
  }

  if (event.guide_slot === 'none' && !event.guide_replacement_at) return null;

  const fromGuides = offers.filter((o) => o.direction === 'offer');
  const sent = offers.filter((o) => o.direction === 'invite');

  return (
    <View style={{ gap: space[5] }}>
      {fromGuides.length > 0 ? (
        <View style={{ gap: space[3] }}>
          <T v="label">{fromGuides.length === 1 ? 'A guide offered to take this trek' : `${fromGuides.length} guides offered`}</T>
          {fromGuides.map((o) => (
            <OfferCard key={o.id} offer={o} eventId={event.id} answer />
          ))}
        </View>
      ) : null}
      {sent.length > 0 ? (
        <View style={{ gap: space[3] }}>
          <T v="label">Invites you sent</T>
          {sent.map((o) => (
            <OfferCard key={o.id} offer={o} eventId={event.id} withdraw />
          ))}
        </View>
      ) : null}
      {!s.hasStarted && myGuide?.licence_status === 'verified' && !myGuide.suspended_at ? (
        <Card style={{ padding: space[4], gap: space[3] }}>
          <T v="strong">Guide it yourself</T>
          <T v="small" tone="text2">
            Your licence is checked, so you can be the guide. You count once in the group.
          </T>
          <RateInput value={rate} onChange={setRate} />
          <Button
            label="I will guide this trek"
            size="sm"
            style={{ alignSelf: 'flex-start' }}
            onPress={() => self.mutate(parseRate(rate))}
            loading={self.isPending}
          />
          <ErrorNote message={self.error?.message} />
        </Card>
      ) : null}
      <InviteGuide event={event} />
    </View>
  );
}

function InviteGuide({ event }: { event: Event }) {
  const invite = useInviteGuide(event.id);
  const [open, setOpen] = useState(false);
  const verified = useVerifiedGuides(open);
  const [licence, setLicence] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [rate, setRate] = useState('');
  const [gender, setGender] = useState<Guide['gender']>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!open) {
    return (
      <Button label="Invite a guide" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => setOpen(true)} />
    );
  }

  const picks = (verified.data ?? [])
    .filter((g) => g.profile_id !== event.host_id && (!event.female_guide_only || g.gender === 'woman'))
    .slice(0, 12);

  function send() {
    setDone(null);
    invite.mutate(
      { licence, name, phone, rate: parseRate(rate), gender },
      {
        onSuccess: (result) => {
          setDone(result === 'assigned' ? 'Guide added. We will check the licence.' : 'Invite sent. The guide needs to accept it.');
          setLicence('');
          setName('');
          setPhone('');
          setRate('');
          setGender(null);
        },
      },
    );
  }

  return (
    <Card style={{ padding: space[4], gap: space[4] }}>
      <View style={{ gap: 2 }}>
        <T v="strong">Invite a guide</T>
        <T v="small" tone="text2">
          Pick a guide on Synoh, or enter the licence of a guide you know. A guide with an account has to accept. One without an account is added
          straight away, and we check the licence.
        </T>
      </View>
      {picks.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {picks.map((g) => (
            <Chip
              key={g.id}
              label={g.name}
              selected={licence === g.licence_number}
              onPress={() => {
                setLicence(g.licence_number);
                setName(g.name);
              }}
            />
          ))}
        </View>
      ) : null}
      <Field label="Licence number">
        <Input accessibilityLabel="Licence number" value={licence} onChangeText={setLicence} autoCapitalize="characters" maxLength={40} />
      </Field>
      <Field label="Name" hint="Only needed for a guide we don't know yet">
        <Input accessibilityLabel="Guide's name" value={name} onChangeText={setName} maxLength={80} />
      </Field>
      <Field label="Phone" hint="Only you and our team see it">
        <Input accessibilityLabel="Guide's phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} />
      </Field>
      <Field
        label="Guide's gender"
        hint={event.female_guide_only ? 'This trek asks for a female guide.' : 'Only needed for a guide we don\'t know yet'}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {(['woman', 'man', 'other'] as const).map((g) => (
            <Chip key={g} label={g === 'woman' ? 'Woman' : g === 'man' ? 'Man' : 'Other'} selected={gender === g} onPress={() => setGender(g)} />
          ))}
        </View>
      </Field>
      <RateInput value={rate} onChange={setRate} />
      <ErrorNote message={invite.error?.message} />
      {done ? (
        <T v="small" tone="green">
          {done}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Send" size="sm" onPress={send} loading={invite.isPending} disabled={licence.trim().length < 3} />
        <Button label="Close" size="sm" variant="ghost" onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// a guide looking at someone else's trek
// ---------------------------------------------------------------------------

function GuideViewerActions({ event, offers, myGuide }: { event: Event; offers: GuideOffer[]; myGuide: Guide }) {
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const s = eventState(event, userId);
  const remove = useRemoveGuide(event.id);
  const offer = useOfferToGuide(event.id);
  const [rate, setRate] = useState('');
  const mine = offers.filter((o) => o.guide_id === myGuide.id);
  const invite = mine.find((o) => o.direction === 'invite');
  const sent = mine.find((o) => o.direction === 'offer');

  if (s.isGuide) {
    return (
      <View style={{ gap: space[2] }}>
        {event.guide_assignment?.reconfirm === 'done' ? (
          <T v="small" tone="red">You reconfirmed. Stepping down now adds a strike to your guide record.</T>
        ) : null}
        <Button
          label="Step down as guide"
          size="sm"
          variant="secondary"
          style={{ alignSelf: 'flex-start' }}
          onPress={() => remove.mutate()}
          loading={remove.isPending}
        />
        <ErrorNote message={remove.error?.message} />
      </View>
    );
  }
  if ((event.guide_slot !== 'open' && !event.guide_replacement_at) || s.isGoing || myGuide.suspended_at) return null;
  if (event.guide_replacement_at && myGuide.licence_status !== 'verified') return null;
  if (myGuide.licence_status === 'rejected') return null;

  if (invite) {
    return (
      <Box>
        <T v="label">{`${event.host.name.split(' ')[0]} invited you to guide this trek`}</T>
        <OfferCard offer={invite} eventId={event.id} answer hideGuide />
      </Box>
    );
  }
  if (sent) {
    return (
      <Box>
        <T v="label">You offered to guide this trek</T>
        <OfferCard offer={sent} eventId={event.id} withdraw hideGuide />
      </Box>
    );
  }

  return (
    <Card style={{ padding: space[4], gap: space[3] }}>
      <T v="strong">Offer to guide this trek</T>
      <T v="small" tone="text2">
        {myGuide.licence_status === 'pending'
          ? 'Your licence is still being checked. The host will see that.'
          : 'The host sees your offer and can accept it.'}
      </T>
      <RateInput value={rate} onChange={setRate} />
      <Button
        label="Send offer"
        size="sm"
        style={{ alignSelf: 'flex-start' }}
        onPress={() => requireAuth(() => offer.mutate(parseRate(rate)))}
        loading={offer.isPending}
      />
      <ErrorNote message={offer.error?.message} />
    </Card>
  );
}

// ---------------------------------------------------------------------------

function Box({ children }: { children: ReactNode }) {
  return <View style={{ gap: space[3] }}>{children}</View>;
}

function RateInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Guide fee for the whole trek (USD)" hint="Optional. The group pays the guide directly.">
      <Input
        accessibilityLabel="Guide fee for the whole trek in US dollars"
        placeholder="Optional"
        keyboardType="number-pad"
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, ''))}
        maxLength={5}
      />
    </Field>
  );
}

/** One guide offer or invite, with the buttons the viewer is allowed to press. */
export function OfferCard({
  offer,
  eventId,
  answer,
  withdraw,
  hideGuide,
  title,
}: {
  offer: GuideOffer;
  eventId?: string;
  answer?: boolean;
  withdraw?: boolean;
  hideGuide?: boolean;
  title?: ReactNode;
}) {
  const t = useTheme();
  const respond = useRespondGuideOffer(eventId ?? offer.event_id);
  const take = useWithdrawGuideOffer(eventId ?? offer.event_id);
  const busy = respond.isPending || take.isPending;

  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space[4], gap: space[3] }}>
      {title}
      {hideGuide ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
          <T v="strong">{offer.guide.name}</T>
          <LicenceBadge guide={offer.guide} />
        </View>
      )}
      <T v="small" tone="text2">
        {offer.rate_usd == null ? 'No fee proposed yet.' : `Proposed fee ${dollars(offer.rate_usd)} for the whole trek.`}
      </T>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        {answer ? (
          <>
            <Button label="Accept" size="sm" disabled={busy} onPress={() => respond.mutate({ offerId: offer.id, accept: true })} />
            <Button
              label="Decline"
              size="sm"
              variant="secondary"
              disabled={busy}
              onPress={() => respond.mutate({ offerId: offer.id, accept: false })}
            />
          </>
        ) : null}
        {withdraw ? <Button label="Withdraw" size="sm" variant="secondary" disabled={busy} onPress={() => take.mutate(offer.id)} /> : null}
      </View>
      <ErrorNote message={respond.error?.message ?? take.error?.message} />
    </View>
  );
}
