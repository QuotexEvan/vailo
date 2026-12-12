import AsyncStorage from '@react-native-async-storage/async-storage';

import { siteUrl, today } from './format';
import { supabase } from './supabase';
import type { Event } from './types';

/**
 * Sharing an Event (slice 10). Links and Story Cards are served by the `share`
 * edge function. EXPO_PUBLIC_SHARE_URL is where its /s/ links live once there
 * is a domain; until then it is the function's own address.
 */
const BASE = (
  process.env.EXPO_PUBLIC_SHARE_URL || `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/share`
).replace(/\/$/, '');

export type ShareChannel = 'ig_story' | 'fb_story' | 'fb_group' | 'link' | 'other';

/**
 * The link people pass around. With a share domain set it is the short /s/ link, which also
 * gives a preview card. Without one it goes straight to the trek on this website: the
 * function's own address cannot show a page, so its link would open as plain text.
 */
export function shareLink(code: string, eventId: string) {
  if (process.env.EXPO_PUBLIC_SHARE_URL) return `${BASE}/s/${code}`;
  return `${siteUrl()}/t/${eventId}?via=${code}`;
}
export const storyCard = (code: string) => `${BASE}/card/${code}.png`;
export const facebookShare = (code: string, eventId: string) =>
  `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareLink(code, eventId))}`;

/** Only upcoming treks that are still running can be shared. */
export const canShare = (event: Pick<Event, 'status' | 'start_date'>) => event.status === 'open' && event.start_date > today();

/** The signed-in (or signed-out) person's link code for an Event on a channel. */
export async function shareCode(eventId: string, channel: ShareChannel) {
  const { data, error } = await supabase.rpc('share_link', { p_event: eventId, p_channel: channel });
  if (error) throw new Error(error.message);
  return data as string;
}

// ---------------------------------------------------------------------------
// Where someone came from. The link page sends people to /t/<event>?via=<code>;
// we keep the code for a week so a sign-up or Join Request can be credited.
// ---------------------------------------------------------------------------

const VIA_KEY = 'vailo.share.via';
const WEEK = 7 * 24 * 3600 * 1000;

type Via = { code: string; eventId: string; at: number; sent: ('signup' | 'join_request')[] };

async function readVia(): Promise<Via | null> {
  try {
    const raw = await AsyncStorage.getItem(VIA_KEY);
    const via = raw ? (JSON.parse(raw) as Via) : null;
    return via && Date.now() - via.at < WEEK ? via : null;
  } catch {
    return null;
  }
}

export async function rememberVia(code: string, eventId: string) {
  if (!/^[a-z0-9]{7}$/.test(code)) return;
  const old = await readVia();
  if (old?.code === code) return;
  try {
    await AsyncStorage.setItem(VIA_KEY, JSON.stringify({ code, eventId, at: Date.now(), sent: [] } satisfies Via));
  } catch {
    // Not worth bothering anyone over.
  }
}

/**
 * Credit the shared link the person arrived through. A Join Request only
 * counts for that link's Event. The database checks the rest (new account,
 * real request, not your own link), so calling this too often is harmless.
 */
export async function creditShare(kind: 'signup' | 'join_request', opts: { eventId?: string; accountCreatedAt?: string } = {}) {
  const via = await readVia();
  if (!via || via.sent.includes(kind)) return;
  if (kind === 'join_request' && via.eventId !== opts.eventId) return;
  // Only an account made after following the link was signed up by it.
  if (kind === 'signup' && (!opts.accountCreatedAt || Date.parse(opts.accountCreatedAt) < via.at - 60_000)) return;
  const { error } = await supabase.rpc('record_share_hit', { p_kind: kind, p_code: via.code });
  if (error) return;
  try {
    await AsyncStorage.setItem(VIA_KEY, JSON.stringify({ ...via, sent: [...via.sent, kind] }));
  } catch {
    // Ignore.
  }
}

// ---------------------------------------------------------------------------
// The one-time "You're in, tell people" prompt.
// ---------------------------------------------------------------------------

const promptKey = (eventId: string) => `vailo.share.prompted.${eventId}`;

export async function shouldPromptShare(eventId: string) {
  try {
    return (await AsyncStorage.getItem(promptKey(eventId))) == null;
  } catch {
    return false;
  }
}

export async function markPromptedShare(eventId: string) {
  try {
    await AsyncStorage.setItem(promptKey(eventId), '1');
  } catch {
    // Ignore.
  }
}
