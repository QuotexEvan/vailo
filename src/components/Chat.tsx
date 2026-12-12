import { ArrowUp } from '@/components/Icon';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestId, type Outgoing } from '@/lib/api';
import { clock, parseDay, shortDate, nepalDay, today } from '@/lib/format';
import type { Message } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

import { Avatar, Button, ErrorNote, Input, Loading, T } from './ui';
import { Tap } from './Motion';

function dayLabel(iso: string) {
  const day = nepalDay(new Date(iso));
  if (day === today()) return 'Today';
  const diff = Math.round((parseDay(today()).getTime() - parseDay(day).getTime()) / 86400000);
  return diff === 1 ? 'Yesterday' : shortDate(day);
}

/**
 * Message list and composer, shared by event group chats and direct messages.
 * Messages from the same person within a few minutes are grouped.
 */
export function Chat({
  messages,
  loading,
  me,
  showNames,
  onSend,
  error,
  emptyText,
  blocked,
  older,
}: {
  messages: Message[] | undefined;
  loading: boolean;
  me: string;
  showNames: boolean;
  /** Rejects when the message wasn't saved, so the text can go back in the box. */
  onSend: (body: Outgoing) => Promise<unknown>;
  error?: string | null;
  emptyText: string;
  /** Shown instead of the message box, for people who can't send here. */
  blocked?: ReactNode;
  /** Earlier messages, a page at a time. Only the newest page loads at first. */
  older?: { hasOlder: boolean; loadOlder: () => void; loadingOlder: boolean; error?: string };
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [text, setText] = useState('');
  // Follow the conversation down only when a newer message arrives, not when earlier ones load above.
  const newestShown = useRef<number | null>(null);
  const newest = messages?.length ? messages[messages.length - 1].id : null;

  const [failed, setFailed] = useState<Outgoing[]>([]);

  async function deliver(message: Outgoing) {
    setFailed((rows) => rows.filter((row) => row.clientId !== message.clientId));
    try {
      await onSend(message);
    } catch {
      setFailed((rows) => [...rows.filter((row) => row.clientId !== message.clientId), message]);
    }
  }

  function submit() {
    const body = text.trim();
    if (!body) return;
    setText('');
    void deliver({ body, clientId: requestId() });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        onContentSizeChange={() => {
          if (newest === newestShown.current) return;
          newestShown.current = newest;
          scroll.current?.scrollToEnd({ animated: false });
        }}
        contentContainerStyle={{ padding: space[4], alignItems: 'center', flexGrow: 1, justifyContent: 'flex-end' }}>
        <View style={{ width: '100%', maxWidth: 720 }}>
          {loading ? <Loading /> : null}
          {!loading && older?.hasOlder ? (
            <View style={{ alignItems: 'center', gap: space[1], marginBottom: space[2] }}>
              <Button size="sm" variant="secondary" label="Load earlier messages" onPress={older.loadOlder} loading={older.loadingOlder} />
              <ErrorNote message={older.error} />
            </View>
          ) : null}
          {!loading && messages?.length === 0 ? (
            <T v="small" tone="text2" style={{ textAlign: 'center', padding: space[8] }}>
              {emptyText}
            </T>
          ) : null}
          {(messages ?? []).map((m, i) => {
            const prev = messages![i - 1];
            const newDay = !prev || nepalDay(new Date(prev.created_at)) !== nepalDay(new Date(m.created_at));
            const grouped =
              !newDay &&
              prev.user_id === m.user_id &&
              new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60000;
            const mine = m.user_id === me;

            return (
              <View key={m.id}>
                {newDay ? (
                  <T v="micro" tone="text3" style={{ textAlign: 'center', marginVertical: space[4] }}>
                    {dayLabel(m.created_at)}
                  </T>
                ) : null}
                <View style={[styles.line, { justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: grouped ? 3 : space[3] }]}>
                  {!mine && showNames ? (
                    <View style={{ width: 28 }}>{!grouped && m.profile ? <Avatar person={m.profile} size={28} /> : null}</View>
                  ) : null}
                  <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                    {!mine && showNames && !grouped ? (
                      <T v="micro" tone="text3" style={{ marginBottom: 3, marginLeft: 4 }}>
                        {m.profile?.name} · {clock(m.created_at)}
                      </T>
                    ) : null}
                    <View style={[styles.bubble, { backgroundColor: mine ? t.primary : t.card, borderWidth: 1, borderColor: mine ? t.primary : t.border, opacity: m.pending ? 0.6 : 1 }]}>
                      <T tone={mine ? 'onPrimary' : 'text'}>{m.body}</T>
                    </View>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.composer, { borderTopColor: t.border, backgroundColor: t.bg, paddingBottom: space[3] + insets.bottom }]}>
        <View style={{ width: '100%', maxWidth: 720, gap: 6 }}>
          {failed.map((message) => (
            <View key={message.clientId} style={{ flexDirection: 'row', alignItems: 'center', gap: space[1] }}>
              <T numberOfLines={2} style={{ flex: 1 }}>Unsent · {message.body}</T>
              <Button size="sm" label="Retry" onPress={() => void deliver(message)} />
              <Button size="sm" variant="ghost" label="Discard" onPress={() => setFailed((rows) => rows.filter((row) => row !== message))} />
            </View>
          ))}
          <ErrorNote message={error && failed.length ? error : undefined} />
          {blocked ?? (
          <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'flex-end' }}>
            <Input
              accessibilityLabel="Message"
              placeholder="Message"
              value={text}
              onChangeText={setText}
              onSubmitEditing={submit}
              submitBehavior="submit"
              maxLength={2000}
              style={{ flex: 1, borderRadius: 24, paddingHorizontal: 20 }}
            />
            <Tap
              accessibilityRole="button"
              accessibilityLabel="Send"
              disabled={!text.trim()}
              onPress={submit}
              style={[
                styles.send,
                { backgroundColor: t.primary, opacity: text.trim() ? 1 : 0.35 },
              ]}>
              <ArrowUp size={20} color={t.onPrimary} strokeWidth={2.4} />
            </Tap>
          </View>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  bubble: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: radius.lg + 4 },
  composer: { borderTopWidth: 1, paddingTop: space[3], paddingHorizontal: space[4], alignItems: 'center' },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
