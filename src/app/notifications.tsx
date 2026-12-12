import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Page } from '@/components/Page';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { Badge, Button, Chip, Empty, Loading, T } from '@/components/ui';
import { useMarkNotificationsRead, useNotifications } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import type { Notification } from '@/lib/types';
import { pstyle, radius, space, useTheme } from '@/theme';

type Group = 'requests' | 'place' | 'changes' | 'after' | 'account';
type Tone = 'amber' | 'green' | 'red' | 'blue' | 'neutral';

/** What each kind of notice is called, which filter it sits under, and what tapping it is for. */
const KINDS: Record<string, { label: string; group: Group; tone: Tone; todo?: string }> = {
  request_new: { label: 'Join request', group: 'requests', tone: 'amber', todo: 'Open the chat to answer' },
  place_free: { label: 'Place free', group: 'requests', tone: 'amber', todo: 'Open the trek to fill it' },
  member_left: { label: 'Someone left', group: 'requests', tone: 'neutral' },
  followed_hosts: { label: 'Someone you follow', group: 'place', tone: 'blue', todo: 'Open the trek to ask to join' },
  invited: { label: 'Invite', group: 'place', tone: 'blue', todo: 'Open the trek to join' },
  reconfirm: { label: 'Reconfirm', group: 'place', tone: 'amber', todo: 'Open the trek to answer' },
  request_approved: { label: 'You are in', group: 'place', tone: 'green' },
  request_declined: { label: 'Not this time', group: 'place', tone: 'neutral' },
  removed: { label: 'Removed', group: 'place', tone: 'red' },
  big_change: { label: 'Trek changed', group: 'changes', tone: 'amber' },
  small_change: { label: 'Trek changed', group: 'changes', tone: 'neutral' },
  cancelled: { label: 'Cancelled', group: 'changes', tone: 'red' },
  guide_reconfirm: { label: 'Guide', group: 'changes', tone: 'amber' },
  guide_silent: { label: 'Guide', group: 'changes', tone: 'amber' },
  guide_changed: { label: 'Guide', group: 'changes', tone: 'neutral' },
  attendance_due: { label: 'After the trek', group: 'after', tone: 'amber', todo: 'Open the trek to mark who came' },
  review_due: { label: 'Review', group: 'after', tone: 'amber', todo: 'Open the trek to write it' },
  review_received: { label: 'Review', group: 'after', tone: 'green' },
  strike: { label: 'Strike', group: 'account', tone: 'red' },
  sanction: { label: 'Account', group: 'account', tone: 'red' },
  sanction_lifted: { label: 'Account', group: 'account', tone: 'green' },
  appeal_decided: { label: 'Appeal', group: 'account', tone: 'neutral' },
  medical_released: { label: 'Medical info', group: 'account', tone: 'amber' },
  id_reviewed: { label: 'ID check', group: 'account', tone: 'neutral' },
};
const OTHER = { label: 'Account', group: 'account' as Group, tone: 'neutral' as Tone, todo: undefined };
const kindOf = (n: Notification) => KINDS[n.kind] ?? OTHER;

const FILTERS: { id: Group | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'requests', label: 'Treks you host' },
  { id: 'place', label: 'Your place' },
  { id: 'changes', label: 'Trek changes' },
  { id: 'after', label: 'After the trek' },
  { id: 'account', label: 'Account' },
];

function Row({ note }: { note: Notification }) {
  const t = useTheme();
  const k = kindOf(note);
  const unread = !note.read_at;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() =>
        // A Join Request opens a chat with the person who asked, where the Host can answer.
        router.push(note.kind === 'request_new' && note.actor_id ? `/chat/dm/${note.actor_id}` : note.event_id ? `/t/${note.event_id}` : '/profile')
      }
      style={pstyle(({ hovered }) => [styles.row, { backgroundColor: hovered ? t.soft : 'transparent' }])}>
      <View style={{ width: 10, paddingTop: 7 }}>
        {unread ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} /> : null}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
          <Badge label={k.label} tone={k.tone} />
          <T v="micro" tone="text3">
            {timeAgo(note.created_at)}
          </T>
        </View>
        <T v="strong">{note.title}</T>
        {note.body ? (
          <T v="small" tone="text2">
            {note.body}
          </T>
        ) : null}
        {k.todo && note.event_id ? (
          <T v="label" style={{ textDecorationLine: 'underline' }}>
            {k.todo}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Everything that happened on your treks and your account. Chats are under Messages. */
export default function Notifications() {
  const { userId, ready } = useAuth();
  const notes = useNotifications(userId);
  const markRead = useMarkNotificationsRead(userId);
  const [filter, setFilter] = useState<Group | 'all'>('all');
  const rows = notes.data?.pages.flat() ?? [];
  const unread = rows.some((n) => !n.read_at);

  useEffect(() => {
    // Leave the dots showing for this visit, but clear the badge.
    if (unread && !markRead.isPending) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  const used = new Set(rows.map((n) => kindOf(n).group));
  const filters = FILTERS.filter((f) => f.id === 'all' || used.has(f.id));
  const shown = filter === 'all' ? rows : rows.filter((n) => kindOf(n).group === filter);

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Notifications" />
      <Page maxWidth={720} onRefresh={userId ? () => notes.refetch() : undefined}>
        <T v="h1" accessibilityRole="header" style={{ marginBottom: space[4] }}>
          Notifications
        </T>
        {!ready || notes.isLoading ? (
          <Loading />
        ) : !userId ? (
          <SignedOut title="Nothing to show yet" body="Sign in to see news about your treks." />
        ) : rows.length === 0 ? (
          <Empty title="Nothing new" body="Join requests, answers from hosts and changes to your treks show up here." />
        ) : (
          <>
            {filters.length > 2 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: space[3] }}>
                {filters.map((f) => (
                  <Chip key={f.id} label={f.label} selected={filter === f.id} onPress={() => setFilter(f.id)} />
                ))}
              </View>
            ) : null}
            <View style={{ marginHorizontal: -space[3] }}>
              {shown.map((n) => (
                <Row key={n.id} note={n} />
              ))}
            </View>
            {notes.hasNextPage ? (
              <Button
                label="Show older"
                variant="secondary"
                onPress={() => void notes.fetchNextPage()}
                loading={notes.isFetchingNextPage}
                style={{ alignSelf: 'center', marginTop: space[4] }}
              />
            ) : null}
          </>
        )}
      </Page>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], padding: space[3], borderRadius: radius.lg },
});
