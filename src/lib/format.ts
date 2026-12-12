const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Parse YYYY-MM-DD as a local date (new Date('YYYY-MM-DD') would be UTC). */
export function parseDay(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toDay(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Trek days follow Nepal time even when the phone is abroad. Calendar-only
// values (parseDay/toDay) stay local so date arithmetic never shifts a day.
export const nepalDay = (date: Date) => new Date(date.getTime() + 345 * 60_000).toISOString().slice(0, 10);
export const today = () => nepalDay(new Date());

export function addDays(s: string, n: number) {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

export function daysBetween(a: string, b: string) {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000);
}

export const tripDays = (start: string, end: string) => daysBetween(start, end) + 1;

export function durationLabel(start: string, end: string) {
  const n = tripDays(start, end);
  return n === 1 ? 'Day hike' : `${n} days`;
}

export const monthShort = (s: string) => MONTHS[parseDay(s).getMonth()];
export const dayOfMonth = (s: string) => parseDay(s).getDate();
export const weekday = (s: string) => DAYS[parseDay(s).getDay()];

/** "Dec 8" */
export const shortDate = (s: string) => `${monthShort(s)} ${dayOfMonth(s)}`;

/** "Today" / "Tomorrow" / "Dec 8" for the timeline rail. */
export function railLabel(s: string) {
  const diff = daysBetween(today(), s);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return shortDate(s);
}

/** "Mon, Dec 8 to Fri, Dec 19" or "Saturday, Dec 5" */
export function rangeLabel(start: string, end: string) {
  if (start === end) return `${weekday(start)}, ${shortDate(start)}`;
  return `${weekday(start).slice(0, 3)}, ${shortDate(start)} to ${weekday(end).slice(0, 3)}, ${shortDate(end)}`;
}

/** "Dec 8 – 19" / "Dec 28 – Jan 3" */
export function compactRange(start: string, end: string) {
  if (start === end) return shortDate(start);
  if (monthShort(start) === monthShort(end)) return `${shortDate(start)} – ${dayOfMonth(end)}`;
  return `${shortDate(start)} – ${shortDate(end)}`;
}

export const metres = (m: number) => `${m.toLocaleString('en-US')} m`;

export function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  return shortDate(nepalDay(new Date(iso)));
}

export function clock(iso: string) {
  const d = new Date(Date.parse(iso) + 345 * 60_000);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Small deterministic PRNG so generated covers and avatar colors never change. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function siteUrl() {
  const origin = typeof window !== 'undefined' && window.location?.origin;
  return (process.env.EXPO_PUBLIC_SITE_URL || (origin && /^https?:/.test(origin) ? origin : 'https://synoh.app')).replace(/\/$/, '');
}
