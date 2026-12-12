import { useSyncExternalStore } from 'react';

import { addDays, parseDay, today, tripDays } from './format';
import type { Difficulty, Region, Event } from './types';

export type When = 'any' | 'week' | 'next' | 'month' | 'later';
export type Length = 'any' | 'day' | 'short' | 'long';

export type Tag = 'all' | 'guide' | 'booked' | 'beginners' | 'women' | 'high' | 'flex';

export type Filters = {
  q: string;
  tag: Tag;
  region: Region | 'all';
  when: When;
  length: Length;
  level: Difficulty | 'any';
};

const EMPTY: Filters = { tag: 'all', q: '', region: 'all', when: 'any', length: 'any', level: 'any' };

// One small store shared by the header search and the explore page, so typing
// in the header filters the list without touching the URL on every keystroke.
let state: Filters = EMPTY;
const listeners = new Set<() => void>();

export function setFilters(patch: Partial<Filters>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const clearFilters = () => setFilters(EMPTY);

export function useFilters() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export const isFiltering = (f: Filters) => !!f.q.trim() || f.region !== 'all' || f.when !== 'any' || f.length !== 'any' || f.level !== 'any';

export const WHEN: { value: When; label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'week', label: 'In the next 7 days' },
  { value: 'next', label: 'In 1 to 2 weeks' },
  { value: 'month', label: 'In the next 30 days' },
  { value: 'later', label: 'More than a month away' },
];

export const LENGTH: { value: Length; label: string }[] = [
  { value: 'any', label: 'Any length' },
  { value: 'day', label: 'Day hike' },
  { value: 'short', label: '2 to 5 days' },
  { value: 'long', label: '6 days or more' },
];

export function matches(t: Event, f: Filters, regionName: string) {
  const q = f.q.trim().toLowerCase();
  if (q && ![t.title, t.start_point, regionName, t.host.name, t.description].some((s) => s.toLowerCase().includes(q))) return false;
  if (f.region !== 'all' && t.region !== f.region) return false;
  if (f.level !== 'any' && t.difficulty !== f.level) return false;

  const days = tripDays(t.start_date, t.end_date);
  if (f.length === 'day' && days !== 1) return false;
  if (f.length === 'short' && (days < 2 || days > 5)) return false;
  if (f.length === 'long' && days < 6) return false;

  const now = today();
  // An event that has already started still counts as "this week".
  const start = t.start_date < now ? now : t.start_date;
  const until = (n: number) => parseDay(start) <= parseDay(addDays(now, n));
  if (f.when === 'week' && !until(7)) return false;
  if (f.when === 'next' && (until(7) || !until(14))) return false;
  if (f.when === 'month' && !until(30)) return false;
  if (f.when === 'later' && until(30)) return false;
  return true;
}
