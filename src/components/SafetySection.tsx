import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';

import { Check, Link2 } from '@/components/Icon';
import { Avatar, Button, Card, ErrorNote, Input, SectionTitle, T } from '@/components/ui';
import { useCheckIn, useCheckIns, useGroupMedical, useMyStatusToken } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eventState } from '@/lib/event';
import { siteUrl, addDays, clock, timeAgo, today } from '@/lib/format';
import type { CheckIn, Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

export const NO_SIGNAL_NOTE = 'Days without signal are normal on the trail. A quiet day or two is not by itself a reason to worry.';

/** "just now", "3h ago". */
export function ago(iso: string) {
  const s = timeAgo(iso);
  return s === 'now' ? 'just now' : `${s} ago`;
}

export function statusUrl(token: string) {
  return `${siteUrl()}/status/${token}`;
}

/** "checked in by Pasang (guide)" or "checked in themselves". */
export function byLine(c: { by_role: CheckIn['by_role']; by_name?: string | null }) {
  if (c.by_role === 'self') return 'checked in themselves';
  return `checked in by ${c.by_name ?? `the ${c.by_role}`} (${c.by_role})`;
}

/**
 * Safety tools for people on a trek: "I'm OK" check-ins from the first day
 * to the day after the end, the status link for an Emergency
 * Contact, and the group's Medical Info for the host and guide.
 */
export function SafetySection({ event }: { event: Event }) {
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const onTrek = s.isHost || s.isGoing || s.guideInChat;
  const day = today();
  const checkInsOpen = day >= event.start_date && day <= addDays(event.end_date, 1);
  const medicalOpen = day >= addDays(event.start_date, -3) && day <= event.end_date;
  // The status link matters once the plan is close: from 3 days before the start.
  const linkOpen = medicalOpen;
  if (!userId || !onTrek || s.isCancelled || (!checkInsOpen && !linkOpen)) return null;

  return (
    <View>
      <SectionTitle sub={NO_SIGNAL_NOTE}>Safety</SectionTitle>
      <View style={{ gap: space[4] }}>
        {checkInsOpen ? <CheckIns event={event} /> : null}
        {linkOpen && !s.isGuide ? <StatusLink eventId={event.id} /> : null}
        {medicalOpen && (s.isHost || s.guideInChat) ? <GroupMedical key={userId + event.id} eventId={event.id} /> : null}
      </View>
    </View>
  );
}

function CheckIns({ event }: { event: Event }) {
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const list = useCheckIns(event.id, true);
  const checkIn = useCheckIn(event.id);
  const [note, setNote] = useState('');
  const canGroup = s.isHost || s.guideInChat;

  // Latest check-in for each person in the group.
  const latest = new Map<string, CheckIn>();
  for (const c of list.data ?? []) if (!latest.has(c.user_id)) latest.set(c.user_id, c);
  const people: { user_id: string; profile: { id: string; name: string; avatar_url: string | null } }[] = [...s.going];
  const guide = event.guide_assignment?.guide;
  if (guide?.profile_id && guide.licence_status === 'verified' && !guide.suspended_at &&
      !people.some((p) => p.user_id === guide.profile_id)) {
    people.push({ user_id: guide.profile_id, profile: { id: guide.profile_id, name: guide.name, avatar_url: null } });
  }
  const names = new Map(people.map((m) => [m.user_id, m.profile.name.split(' ')[0]]));
  const mine = userId ? latest.get(userId) : undefined;

  return (
    <Card style={{ padding: space[4], gap: space[3] }}>
      <T v="strong">Check in</T>
      <T v="small" tone="text2">
        {mine ? `Your last check-in was ${ago(mine.created_at)}.` : 'Let your group and your emergency contact know you are OK.'}
      </T>
      <Input accessibilityLabel="Short note, optional" placeholder="Short note, optional (for example: at Deurali)" value={note} onChangeText={setNote} maxLength={200} />
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button
          label="I'm OK"
          size="sm"
          loading={checkIn.isPending && !checkIn.variables?.group}
          onPress={() => checkIn.mutate({ note: note.trim(), group: false }, { onSuccess: () => setNote('') })}
        />
        {canGroup ? (
          <Button
            label="Check in the whole group"
            size="sm"
            variant="secondary"
            loading={checkIn.isPending && !!checkIn.variables?.group}
            onPress={() => checkIn.mutate({ note: note.trim(), group: true }, { onSuccess: () => setNote('') })}
          />
        ) : null}
      </View>
      <ErrorNote message={checkIn.error?.message} />
      {people.length > 1 ? (
        <View style={{ gap: space[2], marginTop: space[2] }}>
          {people.map((m) => {
            const c = latest.get(m.user_id);
            return (
              <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                <Avatar person={m.profile} size={28} />
                <T v="small" style={{ flex: 1 }}>
                  <T v="small" tone="text">
                    {names.get(m.user_id)}
                  </T>{' '}
                  <T v="small" tone="text2">
                    {c
                      ? `${ago(c.created_at)}, ${clock(c.created_at)} · ${c.by_role === 'self' ? 'themselves' : `by the ${c.by_role}`}${c.note ? ` · ${c.note}` : ''}`
                      : 'no check-in yet'}
                  </T>
                </T>
              </View>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
}

function StatusLink({ eventId }: { eventId: string }) {
  const t = useTheme();
  const token = useMyStatusToken(eventId, true);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const link = token.data ? statusUrl(token.data) : null;

  return (
    <Card style={{ padding: space[4], gap: space[2] }}>
      <T v="strong">Your status link</T>
      <T v="small" tone="text2">
        We email it to your emergency contact with the plan. It shows your latest check-in, and never your phone number. Anyone with the link can see it until you leave or the day after the trek ends.
      </T>
      <Button
        label={copied ? 'Copied' : 'Copy status link'}
        size="sm"
        variant="secondary"
        style={{ alignSelf: 'flex-start' }}
        icon={copied ? <Check size={16} color={t.green} /> : <Link2 size={16} color={t.text} />}
        disabled={!link}
        onPress={async () => {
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
        }}
      />
      <ErrorNote message={copyError ?? token.error?.message} />
    </Card>
  );
}

function GroupMedical({ eventId }: { eventId: string }) {
  const t = useTheme();
  const medical = useGroupMedical(eventId);
  return (
    <Card style={{ padding: space[4], gap: space[3] }}>
      <T v="strong">Medical info</T>
      <T v="small" tone="text2">
        Shared with the host and guide from 3 days before the start until the end. Each time you open it, the person can see it was read.
      </T>
      {medical.data ? (
        medical.data.length === 0 ? (
          <T v="small" tone="text2">
            Nobody in the group has shared medical info with you.
          </T>
        ) : (
          medical.data.map((m) => (
            <View key={m.user_id} style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space[3], gap: 2 }}>
              <T v="strong">{m.name}</T>
              <T v="small">{m.notes}</T>
            </View>
          ))
        )
      ) : (
        <Button label="Show medical info" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} loading={medical.isPending} onPress={() => medical.mutate()} />
      )}
      <ErrorNote message={medical.error?.message} />
    </Card>
  );
}
