import type { Message } from './types';

/** Messages per request, for the first load and each "Load earlier messages". */
export const MESSAGE_PAGE = 200;

/**
 * Fetches up to `limit` messages sent at or before `at` (or the newest, when `at` is null),
 * newest first. "At or before" rather than "before" so messages sharing the oldest timestamp
 * are never skipped; the helpers below drop the ones already shown.
 */
export type MessagePage = (at: string | null, limit: number) => Promise<Message[]>;

/** Oldest first: by time, then id for messages with the same timestamp. */
export function byTime(a: Message, b: Message) {
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id - b.id;
}

const settled = (rows: Message[] | undefined) => (rows ?? []).filter((m) => !m.pending);

/**
 * The newest page, oldest first. Older pages the person already loaded stay, as long as they
 * still join up with the new page; after a long gap only the newest page is kept.
 */
export async function latestMessages(page: MessagePage, cached: Message[] | undefined): Promise<Message[]> {
  const newest = (await page(null, MESSAGE_PAGE)).sort(byTime);
  if (newest.length < MESSAGE_PAGE) return newest;
  const oldest = newest[0];
  const before = settled(cached);
  const joins = before.some((m) => byTime(m, oldest) >= 0);
  if (!joins) return newest;
  const ids = new Set(newest.map((m) => m.id));
  return [...before.filter((m) => byTime(m, oldest) < 0 && !ids.has(m.id)), ...newest];
}

/** One more page before the oldest message shown. `more` is false once the start is reached. */
export async function olderMessages(page: MessagePage, cached: Message[] | undefined) {
  const shown = settled(cached);
  const oldest = shown[0];
  if (!oldest) return { messages: cached ?? [], more: false };
  // Ask for enough extra rows to step past every message that shares the oldest timestamp.
  const sameTime = shown.filter((m) => m.created_at === oldest.created_at).length;
  const rows = await page(oldest.created_at, MESSAGE_PAGE + sameTime);
  const ids = new Set(shown.map((m) => m.id));
  const added = rows.filter((m) => !ids.has(m.id));
  const pending = (cached ?? []).filter((m) => m.pending);
  return {
    messages: [...[...added, ...shown].sort(byTime), ...pending],
    more: rows.length === MESSAGE_PAGE + sameTime,
  };
}
