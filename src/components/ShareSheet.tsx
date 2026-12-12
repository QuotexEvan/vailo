import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';

import { Camera, Check, Link2, Send, Users, X } from '@/components/Icon';
import { Button, T } from '@/components/ui';
import { canShare, facebookShare, shareCode, shareLink, storyCard, type ShareChannel } from '@/lib/share';
import { cardHint, prepareCard, shareCard, type ReadyCard } from '@/lib/storyCard';
import type { Event } from '@/lib/types';
import { pstyle, radius, shadow, space, useTheme, useWide, web } from '@/theme';

type Codes = Record<ShareChannel, string>;
const CHANNELS: ShareChannel[] = ['ig_story', 'fb_story', 'fb_group', 'link', 'other'];
const canWebShare = Platform.OS !== 'web' || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

/** The Share button on a trek. Hidden once the trek is cancelled or has started. */
export function ShareButton({ event }: { event: Event }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  if (!canShare(event)) return null;
  return (
    <>
      <Button
        label="Share"
        variant="secondary"
        size="sm"
        icon={<Send size={16} color={t.text} />}
        onPress={() => setOpen(true)}
        style={{ flex: 1, alignSelf: 'auto' }}
      />
      <ShareSheet event={event} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * Share a trek: the Story Card to Instagram or Facebook stories, the link to a
 * Facebook group, or the link anywhere. Each option has its own short link so
 * Staff can see which ones bring people in.
 */
export function ShareSheet({
  event,
  visible,
  onClose,
  title = 'Share this trek',
  body,
}: {
  event: Event;
  visible: boolean;
  onClose: () => void;
  title?: string;
  body?: string;
}) {
  const t = useTheme();
  const wide = useWide();
  const [codes, setCodes] = useState<Codes | null>(null);
  const [cards, setCards] = useState<Partial<Record<'ig_story' | 'fb_story', ReadyCard>>>({});
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState<ShareChannel | null>(null);

  // Make the links and the two cards as soon as the sheet opens, so sharing is
  // instant (browsers only allow sharing straight after a tap).
  useEffect(() => {
    if (!visible || codes) return;
    let live = true;
    Promise.all(CHANNELS.map((c) => shareCode(event.id, c)))
      .then((list) => {
        if (live) setCodes(Object.fromEntries(CHANNELS.map((c, i) => [c, list[i]])) as Codes);
      })
      .catch((e: Error) => {
        if (live) setError(e.message || 'Could not get the share links. Try again.');
      });
    return () => {
      live = false;
    };
  }, [visible, codes, event.id]);

  // Once the links exist, fetch the two cards (each prints its own link).
  useEffect(() => {
    if (!codes) return;
    let live = true;
    Promise.all([
      prepareCard(storyCard(codes.ig_story), `synoh-${event.id}-instagram`),
      prepareCard(storyCard(codes.fb_story), `synoh-${event.id}-facebook`),
    ])
      .then(([ig, fb]) => {
        if (live) setCards({ ig_story: ig, fb_story: fb });
      })
      .catch((e: Error) => {
        if (live) setError(e.message || 'Could not make the card. Try again.');
      });
    return () => {
      live = false;
    };
  }, [codes, event.id]);

  const close = () => {
    setStatus(null);
    onClose();
  };

  async function story(channel: 'ig_story' | 'fb_story') {
    if (!codes) return;
    setBusy(channel);
    setStatus(null);
    setError(null);
    try {
      // Normally made when the sheet opened; if that failed, try again now.
      let card = cards[channel];
      if (!card) {
        card = await prepareCard(storyCard(codes[channel]), `synoh-${event.id}-${channel === 'ig_story' ? 'instagram' : 'facebook'}`);
        setCards((c) => ({ ...c, [channel]: card }));
      }
      const how = await shareCard(card, event.title);
      if (how === 'saved') setStatus('Card saved. Send it to your phone, then add it to your story.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function facebookGroup() {
    if (!codes) return;
    const url = facebookShare(codes.fb_group, event.id);
    setError(null);
    setStatus(null);
    try {
      if (Platform.OS === 'web') {
        const tab = window.open('about:blank', '_blank');
        if (!tab) throw new Error();
        tab.opener = null;
        tab.location.replace(url);
      } else await Linking.openURL(url);
    } catch {
      setError('Could not open Facebook. Allow pop-ups or copy the link instead.');
    }
  }

  async function copy() {
    if (!codes) return;
    setStatus(null);
    setError(null);
    try {
      if (!(await Clipboard.setStringAsync(shareLink(codes.link, event.id)))) throw new Error();
      setStatus('Link copied.');
    } catch {
      setError('Could not copy the link. Allow clipboard access and try again.');
    }
  }

  async function more() {
    if (!codes) return;
    const url = shareLink(codes.other, event.id);
    const message = `${event.title} on Synoh. Who's coming? ${url}`;
    try {
      if (Platform.OS === 'web') await navigator.share({ title: event.title, text: `${event.title} on Synoh. Who's coming?`, url });
      else await Share.share({ message });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setError('Sharing is unavailable. Try copying the link.');
    }
  }

  const ready = !!codes;
  // Still making the cards (and nothing went wrong): show a spinner.
  const making = ready && !error && !(cards.ig_story && cards.fb_story);
  const preview = codes ? storyCard(codes.ig_story) : null;

  const options = (
    <View style={{ gap: space[2] }}>
      <Option icon={<Camera size={22} color={t.text} />} label="Instagram story" hint={cardHint} onPress={() => story('ig_story')} disabled={!ready || making} busy={busy === 'ig_story' || making} />
      <Option icon={<Camera size={22} color={t.text} />} label="Facebook story" onPress={() => story('fb_story')} disabled={!ready || making} busy={busy === 'fb_story' || making} />
      <Option icon={<Users size={22} color={t.text} />} label="Facebook group" hint="Facebook asks where to post it. Pick a group." onPress={facebookGroup} disabled={!ready} />
      <Option icon={status === 'Link copied.' ? <Check size={22} color={t.green} /> : <Link2 size={22} color={t.text} />} label="Copy link" onPress={copy} disabled={!ready} />
      {canWebShare ? <Option icon={<Send size={22} color={t.text} />} label="More" onPress={more} disabled={!ready} /> : null}
      {status ? (
        <T v="small" tone="green" accessibilityLiveRegion="polite">
          {status}
        </T>
      ) : null}
      {error ? (
        <T v="small" tone="red" accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : null}
    </View>
  );

  const cardPreview = (height: number) => (
    <View style={{ height, aspectRatio: 9 / 16, borderRadius: radius.md, overflow: 'hidden', backgroundColor: t.pill, alignItems: 'center', justifyContent: 'center' }}>
      {preview ? (
        <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} accessibilityLabel="Your story card" />
      ) : (
        <ActivityIndicator color={t.text2} />
      )}
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(25,22,19,0.45)' }]} onPress={close} />
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: wide ? 'center' : 'flex-end', alignItems: 'center', padding: wide ? space[6] : 0 }}>
        <View
          accessibilityViewIsModal
          style={[
            {
              backgroundColor: t.bg,
              width: '100%',
              maxWidth: wide ? 760 : undefined,
              maxHeight: '92%',
              borderRadius: radius.lg,
              borderBottomLeftRadius: wide ? radius.lg : 0,
              borderBottomRightRadius: wide ? radius.lg : 0,
            },
            shadow,
          ]}>
          <ScrollView contentContainerStyle={{ padding: space[5], gap: space[4] }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[3] }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T v="lead">{title}</T>
                <T v="small" tone="text2">
                  {body ?? 'Your card shows the trek, not the people in it. The plan and the cost stay behind the link.'}
                </T>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10} style={pstyle(({ hovered }) => [{ padding: 6, borderRadius: radius.pill }, hovered && { backgroundColor: t.pill }])}>
                <X size={20} color={t.text} />
              </Pressable>
            </View>
            {wide ? (
              <View style={{ flexDirection: 'row', gap: space[6] }}>
                {cardPreview(420)}
                <View style={{ flex: 1 }}>{options}</View>
              </View>
            ) : (
              <>
                <View style={{ alignItems: 'center' }}>{cardPreview(300)}</View>
                {options}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Option({
  icon,
  label,
  hint,
  onPress,
  disabled,
  busy,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled}
      onPress={onPress}
      style={pstyle(({ hovered, pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[3],
          paddingVertical: space[3],
          paddingHorizontal: space[4],
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: t.border,
          backgroundColor: hovered ? t.soft : t.bg,
          opacity: disabled && !busy ? 0.45 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        web({ transitionProperty: 'background-color, transform', transitionDuration: '120ms' }),
      ])}>
      {icon}
      <View style={{ flex: 1, gap: 1 }}>
        <T v="strong">{label}</T>
        {hint ? (
          <T v="small" tone="text2">
            {hint}
          </T>
        ) : null}
      </View>
      {busy ? <ActivityIndicator size="small" color={t.text2} /> : null}
    </Pressable>
  );
}
