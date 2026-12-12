import { routeOf } from './catalog';
import type { Event, Region } from './types';

// Where treks start, for the map. Events store their starting point as plain text,
// so this looks the name up in a short list of trailheads and towns. Coordinates are
// rounded to about a kilometre: good enough to place a pin, not to navigate by.
const PLACES: [name: string, lat: number, lng: number][] = [
  // Everest side
  ['Lukla', 27.687, 86.731],
  ['Namche', 27.807, 86.714],
  ['Phaplu', 27.515, 86.585],
  ['Salleri', 27.505, 86.585],
  ['Jiri', 27.63, 86.23],
  // Annapurna side
  ['Nayapul', 28.297, 83.773],
  ['Kande', 28.287, 83.828],
  ['Ghorepani', 28.4, 83.7],
  ['Ghandruk', 28.376, 83.807],
  ['Dhampus', 28.3, 83.85],
  ['Besisahar', 28.231, 84.376],
  ['Lakeside', 28.209, 83.959],
  ['Pokhara', 28.21, 83.986],
  // Mustang
  ['Jomsom', 28.78, 83.723],
  ['Kagbeni', 28.836, 83.783],
  ['Muktinath', 28.817, 83.871],
  ['Lo Manthang', 29.182, 83.956],
  // Manaslu
  ['Machha Khola', 28.233, 84.876],
  ['Arughat', 28.045, 84.812],
  // Langtang
  ['Syabrubesi', 28.162, 85.34],
  ['Dhunche', 28.111, 85.298],
  // Kathmandu Valley and its rim
  ['Sundarijal', 27.766, 85.427],
  ['Budhanilkantha', 27.778, 85.362],
  ['Pharping', 27.613, 85.263],
  ['Nagarkot', 27.715, 85.52],
  ['Dhulikhel', 27.622, 85.543],
  ['Godawari', 27.593, 85.378],
  ['Bhaktapur', 27.671, 85.43],
  ['Kathmandu', 27.717, 85.324],
  // Elsewhere
  ['Bandipur', 27.935, 84.408],
];

/** Roughly the middle of each region, used when the starting point is not a place we know. */
const REGION_CENTRE: Record<Region, [number, number]> = {
  everest: [27.8, 86.71],
  annapurna: [28.45, 83.95],
  langtang: [28.21, 85.52],
  manaslu: [28.45, 84.75],
  mustang: [28.95, 83.85],
  kathmandu: [27.7, 85.33],
  other: [28.2, 84.4],
};

export type Place = {
  /** Events with the same key share one pin. */
  key: string;
  name: string;
  lat: number;
  lng: number;
  /** False when we could only place it by region. */
  exact: boolean;
};

function lookup(text: string): Place | null {
  const s = text.toLowerCase();
  let best: { at: number; p: (typeof PLACES)[number] } | null = null;
  // "Kande, Pokhara" names two places; the one written first is the trailhead.
  for (const p of PLACES) {
    const at = s.indexOf(p[0].toLowerCase());
    if (at >= 0 && (!best || at < best.at)) best = { at, p };
  }
  return best ? { key: best.p[0], name: best.p[0], lat: best.p[1], lng: best.p[2], exact: true } : null;
}

/** Where to put an event on the map: its starting point if we know it, otherwise its region. */
export function placeOf(event: Pick<Event, 'start_point' | 'route_key' | 'region'>): Place {
  const found = lookup(event.start_point);
  if (found) return found;
  const route = lookup(routeOf(event.route_key)?.start_point ?? '');
  if (route) return { ...route, key: 'near:' + route.key, exact: false };
  const [lat, lng] = REGION_CENTRE[event.region] ?? REGION_CENTRE.other;
  return { key: `region:${event.region}`, name: event.start_point, lat, lng, exact: false };
}

export type PlaceGroup = { place: Place; events: Event[] };

/** One group per pin. */
export function groupByPlace(events: Event[]): PlaceGroup[] {
  const groups = new Map<string, PlaceGroup>();
  for (const event of events) {
    const place = placeOf(event);
    const g = groups.get(place.key);
    if (g) g.events.push(event);
    else groups.set(place.key, { place, events: [event] });
  }
  return [...groups.values()];
}

/** Rough distance in kilometres between two points. */
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6371;
}

/**
 * The other treks, nearest first, measured from the middle of the ones that matched.
 * With no matches there is no middle, so they stay in the order given.
 */
export function nearest(matched: Event[], others: Event[], limit = 8): Event[] {
  if (matched.length === 0) return others.slice(0, limit);
  const spots = matched.map(placeOf);
  const mid = { lat: spots.reduce((n, p) => n + p.lat, 0) / spots.length, lng: spots.reduce((n, p) => n + p.lng, 0) / spots.length };
  return others
    .map((event) => ({ event, d: km(mid, placeOf(event)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((x) => x.event);
}
