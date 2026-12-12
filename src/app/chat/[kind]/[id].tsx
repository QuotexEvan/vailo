import { InvitePeople } from '@/components/InvitePeople';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';

import { Chat } from '@/components/Chat';
import { Cover } from '@/components/Cover';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Avatar, Button, Empty, Loading, T } from '@/components/ui';
import {
  useDirectMessages,
  useProfile,
  useSendDirectMessage,
  useSendEventMessage,
  useEvent,
  useEventMessages,
  useOlderDirectMessages,
  useOlderEventMessages,
  useBlocked,
  useRequestsBetween,
} from '@/lib/api';
import { RequestCard } from '@/components/RequestCard';
import { useAuth } from '@/lib/auth';
import { compactRange } from '@/lib/format';
import { eventState } from '@/lib/event';
import { HEADER, space, useTheme, useWide } from '@/theme';

export default function ChatScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const { userId, ready } = useAuth();

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in');
  }, [ready, userId]);

  if (!userId) return <Loading />;
  return kind === 'dm' ? <DirectChat key={userId + id} me={userId} other={id} /> : <GroupChat key={userId + id} me={userId} eventId={id} />;
}

function GroupChat({ me, eventId }: { me: string; eventId: string }) {
  const t = useTheme();
  const wide = useWide();
  const event = useEvent(eventId);
  const state = event.data ? eventState(event.data, me) : null;
  // People going, and a verified guide assigned to the trek.
  const member = !!state && (state.isGoing || state.guideInChat);
  const messages = useEventMessages(eventId, 'group', member);
  const older = useOlderEventMessages(eventId, 'group');
  const send = useSendEventMessage(eventId, 'group', me);

  if (event.isLoading) return <Loading />;

  if (!event.data || !member) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Group chat" />
        <Page>
          <Empty
            title="This chat is for the group"
            body="Join the trek first. Once you are in, the chat opens up."
            action={<Button label="View the trek" onPress={() => router.replace(`/t/${eventId}`)} />}
          />
        </Page>
      </View>
    );
  }

  const going = eventState(event.data, me).going;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: wide ? HEADER : 0 }}>
      <TopBar back title="Group chat" />
      <Link href={`/t/${eventId}`} asChild>
        <Pressable
          accessibilityRole="link"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            paddingHorizontal: space[4],
            paddingVertical: space[2],
            borderBottomWidth: 1,
            borderBottomColor: t.border,
          }}>
          <Cover region={event.data.region} seed={event.data.cover_seed} url={event.data.cover_url} radius={10} aspect={1} style={{ width: 44 }} />
          <View style={{ flex: 1 }}>
            <T v="label" numberOfLines={1}>
              {event.data.title}
            </T>
            <T v="small" tone="text2">
              {event.data.status === 'cancelled' ? 'Cancelled · Chat remains open' : `${compactRange(event.data.start_date, event.data.end_date)} · ${going.length} in the group`}
            </T>
          </View>
        </Pressable>
      </Link>
      {event.data.host_id === me && event.data.status === 'open' && !eventState(event.data, me).hasStarted ? (
        <View style={{ paddingHorizontal: space[4], paddingVertical: space[2], borderBottomWidth: 1, borderBottomColor: t.border, alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 420 }}>
            <InvitePeople event={event.data} />
          </View>
        </View>
      ) : null}
      <Chat
        me={me}
        showNames
        messages={messages.data}
        loading={messages.isLoading}
        older={older}
        onSend={(body) => send.mutateAsync(body)}
        error={send.error?.message}
        emptyText="This is the start of the group chat. Say hi and sort out where to meet."
      />
    </View>
  );
}

function DirectChat({ me, other }: { me: string; other: string }) {
  const t = useTheme();
  const wide = useWide();
  const person = useProfile(other);
  const messages = useDirectMessages(me, other);
  const older = useOlderDirectMessages(me, other);
  const send = useSendDirectMessage(me, other);
  const blocks = useBlocked(me);
  const iBlocked = !!blocks.data?.has(other);
  const requests = useRequestsBetween(me, other);

  if (person.isLoading) return <Loading />;

  if (!person.data || other === me) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Message" />
        <Page>
          <Empty title="Person not found" body="This profile does not exist any more." />
        </Page>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: wide ? HEADER : 0 }}>
      <TopBar back title="Message" />
      <Link href={`/u/${other}`} asChild>
        <Pressable
          accessibilityRole="link"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            paddingHorizontal: space[4],
            paddingVertical: space[2],
            borderBottomWidth: 1,
            borderBottomColor: t.border,
          }}>
          <Avatar person={person.data} size={36} />
          <View style={{ flex: 1 }}>
            <T v="label">{person.data.name}</T>
            <T v="small" tone="text2">
              View profile
            </T>
          </View>
        </Pressable>
      </Link>
      {requests.data?.length ? (
        // Join Requests between the two, with the note, before the messages.
        <View style={{ paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: 1, borderBottomColor: t.border, alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 560, gap: space[2] }}>
            {requests.data.slice(0, 2).map((r) => (
              <RequestCard key={r.id} request={r} me={me} />
            ))}
          </View>
        </View>
      ) : null}
      <Chat
        me={me}
        showNames={false}
        messages={messages.data}
        loading={messages.isLoading}
        older={older}
        onSend={(body) => send.mutateAsync(body)}
        error={send.error?.message}
        emptyText={`Start the conversation with ${person.data.name.split(' ')[0]}.`}
        blocked={
          iBlocked ? (
            <T tone="text2">You blocked {person.data.name.split(' ')[0]}. Unblock them from their profile to send a message.</T>
          ) : undefined
        }
      />
    </View>
  );
}
