import 'leaflet/dist/leaflet.css';

import { Link } from 'expo-router';
import type * as Leaflet from 'leaflet';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { region } from '@/lib/catalog';
import { compactRange, durationLabel, shortDate } from '@/lib/format';
import { groupByPlace, type PlaceGroup } from '@/lib/places';
import type { Event } from '@/lib/types';
import { SCALE, radius, shadow, space, useTheme, useWide } from '@/theme';

import { Cover } from './Cover';
import type { EventMapProps } from './EventMap';
import { X } from './Icon';
import { Enter, Tap } from './Motion';
import { T } from './ui';

// Leaflet touches `window` as soon as it loads, and the static web build renders pages in
// Node (ADR 0003). The map is only drawn in effects, so load Leaflet in the browser alone.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const L: typeof Leaflet = typeof window === 'undefined' ? (undefined as never) : require('leaflet');

export const hasMap: boolean = true;

// The map pictures come from Esri's World Topographic Map: place names in English, with
// hills, rivers and trails drawn in. It answers without an account, which is fine for
// trying things out. Before launch, sign up with a map provider (Esri, MapTiler and Stadia
// all have free tiers) and put their address in EXPO_PUBLIC_MAP_TILES.
const TILES = process.env.EXPO_PUBLIC_MAP_TILES || 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}';
const CREDIT = process.env.EXPO_PUBLIC_MAP_CREDIT || 'Map: Esri, and the sources listed <a href="https://www.arcgis.com/home/item.html?id=30e5fe3149c34df1ba922e6f5bbf808f" target="_blank" rel="noreferrer">here</a>';
const NEPAL: [number, number] = [28.3, 84.4];
// A little wider than Nepal, so nobody can drag the map off into the sea.
const EDGE: [[number, number], [number, number]] = [
  [25, 78.5],
  [32, 90],
];

/** One pin on the map: a starting point, or a few that sit too close together to draw apart. */
type Spot = { groups: PlaceGroup[]; events: Event[]; quiet: boolean; x: number; y: number; pin?: Leaflet.Marker };

const label = (s: Spot) => (s.events.length === 1 ? shortDate(s.events[0].start_date) : `${s.events.length} treks`);

/**
 * Starting points whose pins would overlap at this zoom share one pin that counts their treks.
 * Treks that match the search and treks that do not are never mixed, so a bold pin always
 * means "all of these match".
 */
function cluster(m: Leaflet.Map, groups: PlaceGroup[], matching: PlaceGroup[]): Spot[] {
  const spots: Spot[] = [];
  const ordered = [...groups].sort((a, b) => Number(matching.includes(b)) - Number(matching.includes(a)));
  for (const g of ordered) {
    const quiet = !matching.includes(g);
    const p = m.project([g.place.lat, g.place.lng], m.getZoom());
    const near = spots.find((s) => s.quiet === quiet && Math.abs(s.x - p.x) < 76 && Math.abs(s.y - p.y) < 36);
    if (near) {
      near.groups.push(g);
      near.events.push(...g.events);
    } else {
      spots.push({ groups: [g], events: [...g.events], quiet, x: p.x, y: p.y });
    }
  }
  return spots;
}

const middle = (s: Spot): [number, number] => [
  s.groups.reduce((n, g) => n + g.place.lat, 0) / s.groups.length,
  s.groups.reduce((n, g) => n + g.place.lng, 0) / s.groups.length,
];

/**
 * Every trek on a map of Nepal, one pin per starting point. A pin shows the start date,
 * or how many treks leave from there. Treks outside the current search stay on the map
 * as quieter pins, so you can see what else is close by. Pressing a pin opens a small
 * card with the treks that start there.
 */
export function EventMap({ events, matchIds, activeId, style }: EventMapProps) {
  const t = useTheme();
  const wide = useWide();
  const box = useRef<ComponentRef<typeof View>>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const drawn = useRef<Spot[]>([]);
  // What the map's own event handlers need to see, kept current by the effects below.
  const now = useRef<Now>({ groups: [], matching: [], picked: null, activeId: null });
  // Where the map should look, and whether the person has moved it themselves yet.
  const spots = useRef<[number, number][]>([]);
  const moved = useRef(false);
  const [picked, setPicked] = useState<string | null>(null);

  const groups = useMemo(() => groupByPlace(events).map((group) => {
    const hits = matchIds && group.events.filter((e) => matchIds.has(e.id));
    return hits?.length ? { ...group, events: hits } : group;
  }), [events, matchIds]);
  const matching = useMemo(() => groups.filter((g) => !matchIds || g.events.some((e) => matchIds.has(e.id))), [groups, matchIds]);
  const open = groups.find((g) => g.place.key === picked) ?? null;
  // The map looks at the treks that match, plus the few places closest to them so the
  // neighbours are in view too. With no matches it looks at everything.
  const focus = useMemo(() => {
    if (matching.length === 0 || matching.length === groups.length) return groups;
    const lat = matching.reduce((n, g) => n + g.place.lat, 0) / matching.length;
    const lng = matching.reduce((n, g) => n + g.place.lng, 0) / matching.length;
    const far = (g: PlaceGroup) => (g.place.lat - lat) ** 2 + (g.place.lng - lng) ** 2;
    const others = groups.filter((g) => !matching.includes(g)).sort((x, y) => far(x) - far(y));
    return [...matching, ...others.slice(0, 3)];
  }, [groups, matching]);
  const shape = focus.map((g) => g.place.key).join('|');

  useEffect(() => {
    const el = box.current as unknown as HTMLElement;
    const m = L.map(el, { zoomControl: false, minZoom: 6, maxZoom: 15, maxBounds: EDGE, maxBoundsViscosity: 0.8, inertiaMaxSpeed: 1500, zoomSnap: 0.5 }).setView(NEPAL, 7);
    L.control.zoom({ position: 'topright' }).addTo(m);
    m.attributionControl.setPrefix(false);
    L.tileLayer(TILES, { attribution: CREDIT, maxZoom: 19 }).addTo(m);
    m.on('click', () => setPicked(null));
    // Pins that overlapped may come apart after a zoom, and the other way round.
    m.on('zoomend', () => {
      draw(m, now.current, drawn, moved, setPicked);
      paint(now.current, drawn.current);
    });
    map.current = m;
    const touch = () => (moved.current = true);
    for (const kind of ['pointerdown', 'wheel'] as const) el.addEventListener(kind, touch, { passive: true });
    // The map has to be told when its box changes size, or it leaves grey gaps.
    const watch = new ResizeObserver(() => {
      m.invalidateSize();
      // Until they move it, keep the pins in view as the box settles into its size.
      if (!moved.current) fit(m, spots.current);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  // These run after the effect above in the same pass, so the map is already there.
  useEffect(() => {
    now.current.groups = groups;
    now.current.matching = matching;
    if (map.current) draw(map.current, now.current, drawn, moved, setPicked);
    paint(now.current, drawn.current);
  }, [groups, matching]);

  useEffect(() => {
    const m = map.current;
    if (!m || !shape) return;
    spots.current = focus.map((g) => [g.place.lat, g.place.lng]);
    moved.current = false;
    fit(m, spots.current);
    // `focus` is left out on purpose: `shape` already changes whenever it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  useEffect(() => {
    now.current.picked = picked;
    now.current.activeId = activeId ?? null;
    paint(now.current, drawn.current);
  }, [picked, activeId]);

  return (
    <View style={[styles.frame, { backgroundColor: t.soft, borderColor: t.border }, style]}>
      {/* The desktop page is drawn 15% larger, which opens hairline gaps between map tiles.
          The map itself is drawn at true size inside a box that undoes that. */}
      <View style={[StyleSheet.absoluteFill, wide ? ({ zoom: 1 / SCALE } as object) : null]}>
        <View ref={box} accessibilityLabel="Map of treks" style={StyleSheet.absoluteFill} />
      </View>
      {open ? (
        // Keyed by place so the card arrives again when another pin is pressed.
        <Enter key={open.place.key} style={[styles.card, { backgroundColor: t.card }, shadow]}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <T v="label">{open.place.exact ? `From ${open.place.name}` : region(open.events[0].region).name}</T>
              {open.place.exact ? null : (
                <T v="small" tone="text2">
                  We do not know these starting points, so the pin marks the region.
                </T>
              )}
            </View>
            <Tap accessibilityRole="button" accessibilityLabel="Close" onPress={() => setPicked(null)} style={({ hovered }) => [styles.close, { backgroundColor: hovered ? t.pillHover : t.pill }]}>
              <X size={14} />
            </Tap>
          </View>
          <ScrollView style={{ maxHeight: 232 }} contentContainerStyle={{ gap: 2 }}>
            {open.events.map((event) => (
              <Row key={event.id} event={event} />
            ))}
          </ScrollView>
        </Enter>
      ) : null}
    </View>
  );
}

type Now = { groups: PlaceGroup[]; matching: PlaceGroup[]; picked: string | null; activeId: string | null };

/** Puts the pins on the map for the zoom it is at. */
function draw(m: Leaflet.Map, now: Now, drawn: { current: Spot[] }, moved: { current: boolean }, setPicked: (next: string | null | ((was: string | null) => string | null)) => void) {
  drawn.current.forEach((s) => s.pin?.remove());
  drawn.current = cluster(m, now.groups, now.matching);
  for (const s of drawn.current) {
    const icon = L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="vailo-pin${s.quiet ? ' quiet' : ''}">${label(s)}</div>` });
    const names = s.groups.map((g) => g.place.name).join(', ');
    s.pin = L.marker(middle(s), { icon, keyboard: true, title: `Treks from ${names}` }).addTo(m);
    s.pin.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      if (s.groups.length === 1) return setPicked((was) => (was === s.groups[0].place.key ? null : s.groups[0].place.key));
      // Several starting points under one pin: move in until they come apart.
      moved.current = true;
      setPicked(null);
      m.fitBounds(L.latLngBounds(s.groups.map((g) => [g.place.lat, g.place.lng] as [number, number])), { padding: [80, 80], maxZoom: 13 });
    });
  }
}

/** Darkens the pin that is picked, or whose card is under the pointer. */
function paint(now: Now, drawn: Spot[]) {
  for (const s of drawn) {
    const on = (!!now.picked && s.groups.some((g) => g.place.key === now.picked)) || (!!now.activeId && s.events.some((e) => e.id === now.activeId));
    s.pin?.getElement()?.firstElementChild?.classList.toggle('on', on);
    s.pin?.setZIndexOffset(on ? 1000 : s.quiet ? 0 : 500);
  }
}

/** Close enough to read place names around the pins, never so close that one pin fills the map. */
function fit(m: Leaflet.Map, pts: [number, number][]) {
  if (pts.length) m.fitBounds(L.latLngBounds(pts), { padding: [56, 56], maxZoom: 9, animate: false });
}

function Row({ event }: { event: Event }) {
  const t = useTheme();
  const [hovered, setHovered] = useState(false);
  const going = event.memberships.filter((m) => m.status === 'going').length;
  return (
    <Link href={`/t/${event.id}`} asChild>
      <Tap
        accessibilityRole="link"
        scale={0.985}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.row, { backgroundColor: hovered ? t.pill : 'transparent' }])}>
        <Cover region={event.region} seed={event.cover_seed} url={event.cover_url} radius={radius.sm} aspect={1} style={{ width: 52 }} />
        <View style={{ flex: 1, gap: 1 }}>
          <T v="h3" numberOfLines={1}>
            {event.title}
          </T>
          <T v="small" tone="text2" numberOfLines={1}>
            {compactRange(event.start_date, event.end_date)} · {durationLabel(event.start_date, event.end_date)} · {going} going
          </T>
        </View>
      </Tap>
    </Link>
  );
}

const styles = StyleSheet.create({
  // `isolation` keeps the map's own layers from climbing over the header.
  frame: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden', ...({ isolation: 'isolate' } as object) },
  card: { position: 'absolute', left: space[3], right: space[3], bottom: space[3], maxWidth: 380, borderRadius: radius.md, padding: space[2], zIndex: 1000 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2], paddingHorizontal: space[2], paddingTop: 4, paddingBottom: 6 },
  close: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[2], borderRadius: radius.sm },
});
