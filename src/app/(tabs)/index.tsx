import type { Metadata } from 'expo-router/server';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { regionPicture } from '@/components/Cover';
import { Grain } from '@/components/Grain';
import { BadgeCheck, Icon, CalendarDays, Gauge, Map as MapIcon, Mountain, Shuffle, Sparkles, Timer, Users, X } from '@/components/Icon';
import { FilterPill, Menu } from '@/components/Menu';
import { Page } from '@/components/Page';
import { setHoverId, useHoverId } from '@/lib/signals';
import { Heading, Shelf } from '@/components/Shelf';
import { SearchPill, TopBar } from '@/components/TopBar';
import { HintScroll } from '@/components/HintScroll';
import { EventCard } from '@/components/EventCard';
import { EventGrid } from '@/components/EventGrid';
import { EventMap, hasMap } from '@/components/EventMap';
import { Button, Empty, ErrorNote, T } from '@/components/ui';
import { useEvents } from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { DIFFICULTY, REGIONS, region as regionOf } from '@/lib/catalog';
import { type Tag, LENGTH, WHEN, clearFilters, isFiltering, matches, setFilters, useFilters } from '@/lib/filters';
import { eventState } from '@/lib/event';
import { nearest } from '@/lib/places';
import type { Difficulty, Region, Event } from '@/lib/types';
import { HEADER, SCALE, font, pstyle, radius, space, useLayoutWidth, useTheme, useWide, web } from '@/theme';
import { Enter, Skeleton, Tap, stagger } from '@/components/Motion';


const TAGS: { id: Tag; label: string; icon: typeof Users; test: (t: Event) => boolean }[] = [
  { id: 'all', label: 'All', icon: Sparkles, test: () => true },
  { id: 'guide', label: 'Looking for a guide', icon: Users, test: (t) => t.guide_slot === 'open' },
  { id: 'booked', label: 'Licensed guide', icon: BadgeCheck, test: (t) => eventState(t, null).guideVerified },
  { id: 'beginners', label: 'Open to beginners', icon: Sparkles, test: (t) => t.min_level === 'new' },
  { id: 'women', label: 'Women only', icon: Users, test: (t) => t.women_only },
  { id: 'high', label: '4,000 m+', icon: Mountain, test: (t) => (t.max_altitude_m ?? 0) >= 4000 },
  { id: 'flex', label: 'Flexible', icon: Shuffle, test: (t) => t.flexible_dates },
];

const LEVELS: { value: Difficulty | 'any'; label: string }[] = [
  { value: 'any', label: 'Any level' },
  ...(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({ value: d, label: DIFFICULTY[d].label })),
];

const CARD = 196;

/** The map beside the results. It alone follows the card under the pointer. */
function HoverMap(props: Omit<ComponentProps<typeof EventMap>, 'activeId'>) {
  return <EventMap {...props} activeId={useHoverId()} />;
}

export function generateMetadata(): Metadata {
  return {
    title: 'Synoh: find people to hike and trek with',
    description: 'Find people to hike and trek with. Join a group that is already going, or post your own dates and let others join you.',
  };
}

export default function Explore() {
  const t = useTheme();
  const wide = useWide();
  const events = useEvents();
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const f = useFilters();
  const { tag } = f;
  // The map: on a wide screen it sits beside any search; on a phone it swaps with the list.
  const [mapOpen, setMapOpen] = useState(false);
  const width = useLayoutWidth();
  const { height } = useWindowDimensions();

  const all = useMemo(() => events.data ?? [], [events.data]);
  const filtering = isFiltering(f) || tag !== 'all';
  const showMap = hasMap && (wide ? filtering || mapOpen : mapOpen);
  const results = filtering || showMap;
  const host = () => requireAuth(() => router.push('/create'), 'create');

  const shown = useMemo(() => {
    const test = TAGS.find((k) => k.id === tag)!.test;
    return all.filter((event) => test(event) && matches(event, f, regionOf(event.region).name));
  }, [all, tag, f]);

  const filling = all
    .map((event) => ({ event, left: eventState(event, userId).spotsLeft }))
    .filter((x) => x.left != null && x.left > 0 && x.left <= 4)
    .sort((a, b) => a.left! - b.left!)
    .map((x) => x.event);
  const byRegion = REGIONS.map((r) => ({ r, n: all.filter((event) => event.region === r.id).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);

  // Treks the search left out, nearest first. They sit under the results and stay on the map,
  // so a search still shows what else is going on close by.
  const matchIds = useMemo(() => (filtering ? new Set(shown.map((e) => e.id)) : null), [filtering, shown]);
  const nearby = useMemo(() => (filtering ? nearest(shown, all.filter((e) => !matchIds?.has(e.id))) : []), [filtering, shown, all, matchIds]);

  const reset = () => {
    clearFilters();
    setMapOpen(false);
  };

  const list = (max?: number) => (
    <View style={{ gap: space[8] }}>
      {shown.length === 0 ? (
        <Empty
          title="Nothing like that yet"
          body="Nobody has posted a trek that matches. Loosen a filter, or post yours and others can ask to join."
          action={
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <Button label="Clear filters" variant="secondary" onPress={reset} />
              <Button label="Host" onPress={host} />
            </View>
          }
        />
      ) : (
        <EventGrid events={shown} max={max} onHover={setHoverId} />
      )}
      {nearby.length > 0 ? (
        <View style={{ gap: space[3] }}>
          <Heading sub={shown.length ? 'outside your search, nearest first' : undefined}>{shown.length ? 'Nearby treks' : 'Other treks coming up'}</Heading>
          <EventGrid events={nearby} max={max} onHover={setHoverId} />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <TopBar />
      {/* Changing any filter takes you back to the top, where the results start. */}
      <Page section="index" onRefresh={() => events.refetch()} resetKey={`${f.q}|${f.region}|${f.when}|${f.length}|${f.level}|${tag}`}>
        {wide ? null : (
          <View style={{ marginBottom: space[3] }}>
            <SearchPill />
          </View>
        )}

        {results ? null : <Banner onHost={host} />}

        {/* One line on desktop: if space runs out the tags scroll sideways and the dropdowns stay put. */}
        <View style={[styles.filterRow, { marginTop: results ? 0 : space[4], flexWrap: wide ? 'nowrap' : 'wrap' }]}>
          <HintScroll style={wide ? { flexGrow: 0, flexShrink: 1 } : { width: '100%' }}>
            {TAGS.map((k) => (
              <Tab key={k.id} label={k.label} on={tag === k.id} onPress={() => setFilters({ tag: k.id })} icon={<k.icon size={17} color={tag === k.id ? t.onPrimary : t.text} />} />
            ))}
          </HintScroll>
          {/* On a phone this row takes the full width so it can scroll; on desktop it stays put beside the tags. */}
          <HintScroll style={wide ? { flexGrow: 0, flexShrink: 0 } : { width: '100%' }}>
            {hasMap && !(wide && filtering) ? (
              <Tab
                label={mapOpen && !wide ? 'List' : 'Map'}
                on={mapOpen && wide}
                onPress={() => setMapOpen(!mapOpen)}
                icon={<MapIcon size={17} color={mapOpen && wide ? t.onPrimary : t.text} />}
              />
            ) : null}
            <Menu label="When" options={WHEN} value={f.when} onChange={(when) => setFilters({ when })}>
              {(open) => <FilterPill icon={<CalendarDays size={16} />} label={WHEN.find((w) => w.value === f.when)!.label} active={f.when !== 'any'} open={open} />}
            </Menu>
            <Menu label="Length" options={LENGTH} value={f.length} onChange={(length) => setFilters({ length })}>
              {(open) => <FilterPill icon={<Timer size={16} />} label={LENGTH.find((w) => w.value === f.length)!.label} active={f.length !== 'any'} open={open} />}
            </Menu>
            <Menu label="Difficulty" options={LEVELS} value={f.level} onChange={(level) => setFilters({ level })}>
              {(open) => <FilterPill icon={<Gauge size={16} />} label={LEVELS.find((w) => w.value === f.level)!.label} active={f.level !== 'any'} open={open} />}
            </Menu>
          </HintScroll>
        </View>

        <View style={{ marginTop: space[5] }}>
          {events.isLoading ? (
            <ShelfSkeleton />
          ) : events.error ? (
            <ErrorNote message={`Could not load treks. ${events.error.message}`} />
          ) : results ? (
            <View style={{ gap: space[4] }}>
              <Heading
                sub={f.q.trim() ? `matching “${f.q.trim()}”` : undefined}
                right={
                  !filtering ? undefined : <Pressable accessibilityRole="button" onPress={reset} style={pstyle(({ hovered }) => [styles.clear, { backgroundColor: hovered ? t.pillHover : t.pill }])}>
                    <X size={14} />
                    <T v="label">Clear</T>
                  </Pressable>
                }>
                {`${shown.length} ${shown.length === 1 ? 'trek' : 'treks'}${f.region !== 'all' ? ` in ${regionOf(f.region).short}` : ''}`}
              </Heading>
              {showMap && wide ? (
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[5] }}>
                  <View style={{ flex: 1, minWidth: 0 }}>{list(width >= 1500 ? 4 : width >= 1180 ? 3 : 2)}</View>
                  <HoverMap
                    events={all}
                    matchIds={matchIds}
                    style={[{ width: '42%', height: Math.max(360, height / SCALE - HEADER - 150) }, web({ position: 'sticky', top: HEADER + 12 })]}
                  />
                </View>
              ) : showMap ? (
                <EventMap events={all} matchIds={matchIds} style={{ height: Math.max(320, height - 390) }} />
              ) : (
                list()
              )}
            </View>
          ) : all.length === 0 ? (
            <Empty
              title="No treks yet"
              body="Nobody has posted a trek yet. Post yours and be the first."
              action={<Button label="Host" onPress={host} />}
            />
          ) : (
            <View style={{ gap: space[10] }}>
              <Shelf title="Leaving soon" adorn={<Icon name="stars" size={30} />}>
                {all.slice(0, 10).map((event, i) => (
                  <Enter key={event.id} delay={stagger(i)}>
                    <EventCard event={event} width={CARD} />
                  </Enter>
                ))}
              </Shelf>

              {filling.length > 0 ? (
                <Shelf title="A few spots left">
                  {filling.map((event) => (
                    <EventCard key={event.id} event={event} width={CARD} />
                  ))}
                </Shelf>
              ) : null}

              <View style={{ gap: space[3] }}>
                <Heading>Pick a region</Heading>
                <Regions regions={byRegion} />
              </View>

              <View style={{ gap: space[3] }}>
                <Heading>Everything coming up</Heading>
                <EventGrid events={all} />
              </View>
            </View>
          )}
        </View>
      </Page>
    </View>
  );
}

// ---------------------------------------------------------------------------

function Tab({ label, icon, on, onPress }: { label: string; icon: ReactNode; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Tap
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ hovered }) => [styles.tab, { backgroundColor: on ? t.primary : hovered ? t.pill : t.bg, borderColor: on ? t.primary : t.borderStrong }]}>
      {icon}
      <T v="label" tone={on ? 'onPrimary' : 'text'}>
        {label}
      </T>
    </Tap>
  );
}

/** Stands where the first shelf will be, at the same size, so the page does not jump when treks arrive. */
function ShelfSkeleton() {
  return (
    <View accessibilityLabel="Loading treks" style={{ gap: space[3] }}>
      <Skeleton style={{ width: 190, height: 32 }} />
      <View style={{ flexDirection: 'row', gap: space[4], overflow: 'hidden', paddingVertical: 4 }}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <View key={i} style={{ width: CARD, gap: 8 }}>
            <Skeleton style={{ width: CARD, height: CARD / 0.8, borderRadius: radius.sheet }} />
            <Skeleton style={{ width: CARD * 0.8, height: 16 }} />
            <Skeleton style={{ width: CARD * 0.55, height: 12 }} />
          </View>
        ))}
      </View>
    </View>
  );
}

// Soft blobs of warm colour that melt into each other, instead of one hard left-to-right ramp.
const MESH = [
  'radial-gradient(60% 120% at 0% 0%, #FFD98A 0%, rgba(255,217,138,0) 70%)',
  'radial-gradient(55% 130% at 38% 100%, #FFB199 0%, rgba(255,177,153,0) 70%)',
  'radial-gradient(50% 120% at 72% 0%, #FFC2D4 0%, rgba(255,194,212,0) 70%)',
  'radial-gradient(45% 130% at 100% 100%, #F7A8C8 0%, rgba(247,168,200,0) 70%)',
  'linear-gradient(#FFE9C9, #FFE9C9)',
].join(', ');

/** A short band of soft warm colour with fine grain, carrying the one line that says what this is. */
function Banner({ onHost }: { onHost: () => void }) {
  const wide = useWide();
  return (
    <View style={[styles.banner, { paddingVertical: wide ? space[8] : space[5], paddingHorizontal: wide ? space[8] : space[4] }]}>
      {Platform.OS === 'web' ? (
        <View style={[StyleSheet.absoluteFill, { backgroundImage: MESH } as object]} />
      ) : (
        <LinearGradient colors={['#FFD98A', '#FFB199', '#F7A8C8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      )}
      <Grain strength={0.45} />
      <View style={{ flex: 1, gap: 8, minWidth: 240 }}>
        <T accessibilityRole="header" style={[font.display, wide ? null : { fontSize: 28, lineHeight: 33 }]}>
          Find people to hike with
        </T>
        <T v="small" style={{ color: '#4A3F36' }}>
          Join a group that is already going, or post your own dates and let others join you.
        </T>
      </View>
      <Button label="Host" size={wide ? 'lg' : 'md'} onPress={onHost} />
    </View>
  );
}

/** One small tile per region with events in it. */
function Regions({ regions }: { regions: { r: (typeof REGIONS)[number]; n: number }[] }) {
  const wide = useWide();
  const open = (id: Region) => setFilters({ region: id });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[3] }}>
      {regions.map(({ r, n }) => (
        <Tap
          key={r.id}
          accessibilityRole="link"
          accessibilityLabel={`${r.name}, ${n} treks`}
          onPress={() => open(r.id)}
          scale={0.98}
          style={({ hovered }) => [styles.tile, { width: wide ? 210 : 160, opacity: hovered ? 0.9 : 1 }]}>
          <ExpoImage source={regionPicture(r.id)} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)']} style={StyleSheet.absoluteFill} />
          <T style={[font.h2, { color: '#FFFFFF' }]}>{r.short}</T>
          <T v="small" style={{ color: '#FFFFFF', opacity: 0.9 }}>
            {n === 1 ? '1 trek' : `${n} treks`}
          </T>
        </Tap>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[3] },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1.5 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 16 },
  banner: { borderRadius: radius.lg, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[4] },
  tile: { height: 120, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'flex-end', padding: space[3] },
});
