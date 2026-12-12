import { CalendarDays, Check, ImagePlus, Minus, Plus, Sparkles } from '@/components/Icon';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { Calendar } from '@/components/Calendar';
import { Image } from 'expo-image';

import { LIBRARY } from '@/components/Cover';
import { HintScroll } from '@/components/HintScroll';
import { POSTER_COLOURS, POSTER_STYLES, POSTER_TEXT_COLOURS, Poster, hasPosterColour, posterColours, posterStyleOf } from '@/components/Poster';
import { Sheet } from '@/components/Sheet';
import { Button, Card, Chip, Divider, ErrorNote, Input, Segmented, Stepper, T } from '@/components/ui';
import { uploadImage, useMyPrivate } from '@/lib/api';
import { DIFFICULTY, GUIDE_CHOICE, MIN_LEVEL, REGIONS, ROUTES, region as regionOf } from '@/lib/catalog';
import { addDays, durationLabel, rangeLabel, today } from '@/lib/format';
import { pickSquareImage } from '@/lib/pick';
import type { Difficulty, Event, Experience, MeetingPoint, NewEvent, PosterStyle, Region } from '@/lib/types';
import { font, pstyle, radius, space, useTheme, useWide, web } from '@/theme';

type GuideChoice = keyof typeof GUIDE_CHOICE;

const GUIDE_SHORT: Record<GuideChoice, string> = {
  open: 'Keep a place',
  none: 'No guide',
};

/**
 * The fields of a trek, shared by "Host a trek" and "Edit trek". In edit mode
 * the group size and the guide are left out: the host changes those on the
 * trek page, where the rules for a full group live.
 */
export function EventForm({
  userId,
  initial,
  initialMeeting,
  submitLabel,
  pending,
  disabled,
  serverError,
  beforeSubmit,
  onSubmit,
}: {
  userId: string;
  /** The trek being edited. Leave out to host a new one. */
  initial?: Event;
  /** The trek's Meeting point when editing. */
  initialMeeting?: MeetingPoint | null;
  submitLabel: string;
  pending: boolean;
  disabled?: boolean;
  serverError?: string | null;
  /** Shown above the button, given what the form holds now. */
  beforeSubmit?: (values: NewEvent) => ReactNode;
  /** `meeting` is null when the Host left the Meeting point empty. */
  onSubmit: (values: NewEvent, meeting: MeetingPoint | null) => void;
}) {
  const t = useTheme();
  const wide = useWide();
  const { width: screenWidth } = useWindowDimensions();
  // "name your trek" in the heading face is about 8.6 times its font size wide; on a phone the
  // field spans the screen less the page's 16 px sides. Capped so a big phone doesn't shout.
  const nameSize = wide ? 48 : Math.max(34, Math.min(46, Math.floor((screenWidth - 32) / 8.9)));
  const editing = !!initial;
  const mine = useMyPrivate(userId);
  const isWoman = mine.data?.gender === 'woman';

  const [title, setTitle] = useState(initial?.title ?? '');
  const [region, setRegion] = useState<Region>(initial?.region ?? 'annapurna');
  const [startPoint, setStartPoint] = useState(initial?.start_point ?? '');
  const [meetPlace, setMeetPlace] = useState(initialMeeting?.place ?? '');
  const [meetTime, setMeetTime] = useState(initialMeeting?.time_note ?? '');
  const [start, setStart] = useState<string | null>(initial?.start_date ?? null);
  const [end, setEnd] = useState<string | null>(initial?.end_date ?? null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [flexible, setFlexible] = useState(initial?.flexible_dates ?? false);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? 'moderate');
  const [altitude, setAltitude] = useState(initial?.max_altitude_m != null ? String(initial.max_altitude_m) : '');
  const [budget, setBudget] = useState(initial?.budget_usd != null ? String(initial.budget_usd) : '');
  const [capacity, setCapacity] = useState(initial?.capacity ?? 6);
  const [guide, setGuide] = useState<GuideChoice>('open');
  const [minLevel, setMinLevel] = useState<Experience>(initial?.min_level ?? 'new');
  const [womenOnly, setWomenOnly] = useState(initial?.women_only ?? false);
  const [femaleGuide, setFemaleGuide] = useState(initial?.female_guide_only ?? false);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [seed] = useState(() => initial?.cover_seed ?? Math.floor(Math.random() * 100000));
  const initialArt = initial?.cover_url?.startsWith('art:') ? initial.cover_url.slice(4) : null;
  const [coverUrl, setCoverUrl] = useState<string | null>(initial?.cover_url && !initialArt ? initial.cover_url : null);
  const [pick, setPick] = useState<string | null>(initialArt);
  // New treks start as a plain photo poster; an older trek keeps the layout it already had.
  const [posterStyle, setPosterStyle] = useState<PosterStyle>(() => (initial ? posterStyleOf(initial) : 'photo'));
  // Null: the style's own colour.
  const [posterColor, setPosterColor] = useState<string | null>(initial?.poster_color ?? null);
  const [posterTextColor, setPosterTextColor] = useState<string | null>(initial?.poster_text_color ?? null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [routeKey, setRouteKey] = useState<string | null>(initial?.route_key ?? null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A host who is a woman can keep or change women-only; an existing women-only trek keeps showing it.
  const canWomenOnly = isWoman || !!initial?.women_only;

  function changeRegion(next: Region) {
    if (region === next) return;
    setRegion(next);
    if (!route) return;
    // Clear only preset values. Keep a custom title, dates and trailhead.
    setRouteKey(null);
    if (startPoint === route.start_point) setStartPoint('');
    if (altitude === String(route.max_altitude_m)) setAltitude('');
    if (title === route.name) setTitle('');
    if (difficulty === route.difficulty) setDifficulty('moderate');
    if (meetPlace === route.start_point) {
      setMeetPlace('');
      setMeetTime('');
    }
  }

  function applyRoute(r: (typeof ROUTES)[number]) {
    setTitle((cur) => !cur || cur === route?.name ? r.name : cur);
    setRouteKey(r.key);
    setRegion(r.region);
    setStartPoint(r.start_point);
    setDifficulty(r.difficulty);
    setAltitude(String(r.max_altitude_m));
    if (start) setEnd(addDays(start, r.days - 1));
  }

  async function addPhoto() {
    setPhotoError(null);
    try {
      const img = await pickSquareImage();
      if (!img) return;
      setUploading(true);
      setCoverUrl(await uploadImage('covers', userId, img.uri, img.mime));
    } catch (e) {
      // Shown in the poster sheet, where the button is.
      setPhotoError(`Could not upload the photo. ${(e as Error).message}`);
    } finally {
      setUploading(false);
    }
  }

  const shownUrl = coverUrl ?? (pick ? `art:${pick}` : null);
  const alt = altitude ? Number(altitude) : null;
  const cost = budget ? Number(budget) : null;
  const guideSlot = editing ? initial.guide_slot : guide;
  const values: NewEvent = {
    title: title.trim(),
    region,
    start_point: startPoint.trim(),
    start_date: start ?? '',
    end_date: end ?? '',
    flexible_dates: flexible,
    difficulty,
    max_altitude_m: alt,
    capacity: editing ? initial.capacity : capacity,
    // "Keep a place" holds one place in the group for the guide.
    guide_slot: guideSlot,
    min_level: minLevel,
    women_only: canWomenOnly && womenOnly,
    // Only meaningful while a guide place is held or filled.
    female_guide_only: canWomenOnly && womenOnly && guideSlot !== 'none' && femaleGuide,
    budget_usd: cost,
    description: description.trim(),
    cover_url: shownUrl,
    cover_seed: seed,
    poster_style: posterStyle,
    // A colour picked for one style means nothing in Photo, which has none.
    poster_color: hasPosterColour(posterStyle) ? posterColor : null,
    poster_text_color: posterTextColor,
    route_key: routeKey,
  };

  function submit() {
    if (title.trim().length < 3) return setError('Give your trek a name.');
    if (!start || !end) {
      setCalendarOpen(true);
      return setError('Pick the dates.');
    }
    if (start <= today()) return setError('Choose a start date after today in Nepal.');
    if (startPoint.trim().length < 2) return setError('Add the starting point, where the walking starts.');
    if (!meetPlace.trim() && meetTime.trim()) return setError('Add where the group meets, or clear the meeting time.');
    if (meetPlace.trim() && meetPlace.trim().length < 2) return setError('Add where the group meets.');
    if (!editing && guide !== 'none' && capacity < 3) return setError('With a guide, the group needs at least 3 places: you, the guide and one more.');
    if (alt != null && (!/^\d+$/.test(altitude) || !Number.isInteger(alt) || alt < 0 || alt > 8849)) return setError('Highest point should be in metres, up to 8,849.');
    if (cost != null && (!Number.isFinite(cost) || cost < 0 || cost > 20000)) return setError('Cost should be a number in US dollars.');
    setError(null);
    const place = meetPlace.trim();
    onSubmit(values, place ? { place, time_note: meetTime.trim() || null } : null);
  }

  // The region's own pictures first, then everything else.
  const library = [...LIBRARY.filter((p) => p.region === region), ...LIBRARY.filter((p) => p.region !== region)];

  const posterEvent = {
    title,
    region,
    start_date: start,
    end_date: end,
    cover_seed: seed,
    cover_url: shownUrl,
    poster_style: posterStyle,
    poster_color: posterColor,
    poster_text_color: posterTextColor,
    women_only: canWomenOnly && womenOnly,
  };

  // The colours the poster is drawn in now, with Auto worked out.
  const shownColours = posterColours(posterEvent, posterStyle);

  // The poster, with a button on it that opens everything about how it looks.
  const cover = (
    <View>
      <Poster event={posterEvent} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Edit the poster"
        onPress={() => setPosterOpen(true)}
        style={pstyle(({ hovered }) => [styles.editPoster, { backgroundColor: hovered ? '#FFFFFF' : 'rgba(255,252,245,0.92)' }])}>
        <Sparkles size={15} color="#191613" />
        <T v="label" style={{ color: '#191613' }}>
          Edit poster
        </T>
      </Pressable>
      <Sheet visible={posterOpen} onClose={() => setPosterOpen(false)} title="Edit the poster" maxWidth={640}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space[5] }} keyboardShouldPersistTaps="handled">
          <View style={{ width: wide ? 220 : 170, alignSelf: 'center' }}>
            <Poster event={posterEvent} />
          </View>

          {/* Colours right under the preview, so each pick shows without scrolling. A colour
              already used for the poster can't be the text colour, and the other way round. */}
          {hasPosterColour(posterStyle) ? (
            <Swatches
              label={posterStyle === 'framed' ? 'Frame colour' : posterStyle === 'block' ? 'Block colour' : 'Wash colour'}
              colours={POSTER_COLOURS}
              value={posterColor}
              onChange={(c) => {
                setPosterColor(c);
                if (c && c === posterTextColor) setPosterTextColor(null);
              }}
              blocked={shownColours.fg}
            />
          ) : null}
          <Swatches
            label="Text colour"
            colours={POSTER_TEXT_COLOURS}
            value={posterTextColor}
            onChange={(c) => {
              setPosterTextColor(c);
              // Picked while on Photo, which hides the poster colour: drop a poster colour it would match.
              if (c && c === posterColor) setPosterColor(null);
            }}
            blocked={hasPosterColour(posterStyle) ? shownColours.bg : null}
          />

          <View style={{ gap: space[2] }}>
            <T v="label">Style</T>
            <HintScroll gap={10}>
              {POSTER_STYLES.map((ps) => {
                const on = posterStyle === ps.key;
                return (
                  <Pressable
                    key={ps.key}
                    accessibilityRole="button"
                    accessibilityLabel={`Poster style: ${ps.label}`}
                    accessibilityState={{ selected: on }}
                    onPress={() => setPosterStyle(ps.key)}
                    style={{ width: 84, gap: 6, alignItems: 'center' }}>
                    <View style={{ width: 84, borderRadius: 8, borderWidth: 2.5, borderColor: on ? t.text : 'transparent', padding: 2 }}>
                      <Poster layout={ps.key} event={{ ...posterEvent, title: title || 'Your trek' }} />
                    </View>
                    <T v="micro" tone={on ? 'text' : 'text2'} numberOfLines={1}>
                      {ps.label}
                    </T>
                  </Pressable>
                );
              })}
            </HintScroll>
          </View>

          <View style={{ gap: space[2] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
              <T v="label">Picture</T>
              <Button
                label={coverUrl ? 'Remove my photo' : 'Upload a photo'}
                size="sm"
                variant="secondary"
                icon={<ImagePlus size={15} color={t.text} />}
                onPress={coverUrl ? () => setCoverUrl(null) : addPhoto}
                loading={uploading}
              />
            </View>
            <ErrorNote message={photoError} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {library.slice(0, 12).map((p) => {
                const on = !coverUrl && pick === p.key;
                return (
                  <Pressable
                    key={p.key}
                    accessibilityRole="button"
                    accessibilityLabel={`Cover ${p.key}`}
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setCoverUrl(null);
                      setPick(p.key);
                    }}
                    style={{ width: '23%', flexGrow: 1, borderRadius: 8, borderWidth: 2.5, borderColor: on ? t.text : 'transparent', padding: 2 }}>
                    <Image source={p.source} style={{ width: '100%', aspectRatio: 1, borderRadius: 5 }} contentFit="cover" />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button label="Done" size="lg" full onPress={() => setPosterOpen(false)} />
        </ScrollView>
      </Sheet>
    </View>
  );

  const route = ROUTES.find((r) => r.key === routeKey) ?? null;

  const nameStyle = { ...font.display, fontSize: nameSize, lineHeight: Math.round(nameSize * 1.16), letterSpacing: -nameSize * 0.02 };
  // The field sits over a copy of its own text, and that copy sets the height. A web text area never
  // reports getting shorter once it has a height, so growing from its content left empty lines
  // behind after deleting. Empty, the copy is the visible placeholder: iPhone Safari draws a text
  // area's own placeholder far smaller than its text.
  const nameInput = (
    <View>
      <Text
        aria-hidden
        pointerEvents="none"
        style={[nameStyle, { color: title ? 'transparent' : t.text3, minHeight: Math.round(nameSize * 1.16) }]}>
        {title ? title + '\u200b' : 'Name your trek'}
      </Text>
      <TextInput
        autoComplete="off"
        accessibilityLabel="Name your trek"
        // Opts out of the phone-wide 16 px field size in global.css: this one is far bigger.
        {...web({ dataSet: { bigText: 'true' } })}
        value={title}
        onChangeText={setTitle}
        maxLength={90}
        multiline
        rows={1}
        submitBehavior="blurAndSubmit"
        style={[
          // As big as fits: on a phone "name your trek" fills one line edge to edge.
          nameStyle,
          StyleSheet.absoluteFill,
          { color: t.text, padding: 0, margin: 0 },
          web({ outlineStyle: 'none', resize: 'none', overflow: 'hidden' }),
        ]}
      />
    </View>
  );

  const form = (
    <View style={{ gap: space[5] }}>
      {wide ? nameInput : null}

      <View style={{ gap: space[2] }}>
        <T v="eyebrow" tone="text3">
          Start from a well-known route
        </T>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -space[4], flexGrow: 0 }}
          contentContainerStyle={{ gap: space[2], paddingHorizontal: space[4] }}>
          {ROUTES.map((r) => (
            <Chip
              key={r.name}
              label={r.name}
              dot={routeKey === r.key ? undefined : regionOf(r.region).tint}
              selected={routeKey === r.key}
              onPress={() => (routeKey === r.key ? setRouteKey(null) : applyRoute(r))}
            />
          ))}
        </ScrollView>
      </View>

      <Card>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Pick dates"
          onPress={() => setCalendarOpen((v) => !v)}
          style={styles.line}>
          <CalendarDays size={20} color={t.text2} />
          <View style={{ flex: 1 }}>
            <T v={start ? 'strong' : 'body'} tone={start ? 'text' : 'text3'}>
              {start && end ? rangeLabel(start, end) : 'Set the dates'}
            </T>
            {start && end ? (
              <T v="small" tone="text2">
                {durationLabel(start, end)}
                {start === end ? '. Tap a later day to make it a multi-day trek.' : ''}
              </T>
            ) : null}
          </View>
          <T v="label" tone="text2">
            {calendarOpen ? 'Done' : start ? 'Change' : 'Pick'}
          </T>
        </Pressable>
        {calendarOpen ? (
          <View style={{ paddingHorizontal: space[4], paddingBottom: space[4], maxWidth: 360, alignSelf: 'center', width: '100%' }}>
            <Calendar
              start={start}
              end={end}
              onChange={(a, b) => {
                setStart(a);
                setEnd(b);
              }}
            />
          </View>
        ) : null}
        <Divider />
        <ToggleLine
          label="Dates can move a little"
          hint="Tell people you are open to shifting by a few days"
          value={flexible}
          onChange={setFlexible}
        />
      </Card>

      <Section title="Where">
        {route ? (
          // A Route already says which region it is in.
          <View style={[styles.between, { minHeight: 32 }]}>
            <T v="body" tone="text2" style={{ flex: 1 }}>
              {regionOf(route.region).name} · from the route
            </T>
            <Button label="Not this route" size="sm" variant="ghost" onPress={() => setRouteKey(null)} />
          </View>
        ) : (
          <View style={styles.wrap}>
            {REGIONS.map((r) => (
              <Chip key={r.id} label={r.short} dot={region === r.id ? undefined : r.tint} selected={region === r.id} onPress={() => changeRegion(r.id)} />
            ))}
          </View>
        )}
        <View style={{ gap: 6 }}>
          <T v="label">Starting point</T>
          <Input
            autoComplete="off"
            accessibilityLabel="Starting point, where the walking starts"
            placeholder="Where the walking starts, for example Lukla"
            value={startPoint}
            onChangeText={setStartPoint}
            maxLength={80}
          />
        </View>
        <View style={{ gap: 6 }}>
          <T v="label">Meeting point</T>
          <Input
            autoComplete="off"
            accessibilityLabel="Meeting point"
            placeholder="Where the group gathers, for example a guesthouse in Thamel"
            value={meetPlace}
            onChangeText={setMeetPlace}
            maxLength={120}
          />
          <Input
            autoComplete="off"
            accessibilityLabel="Meeting time"
            placeholder="When, for example 6:00 on day 1"
            value={meetTime}
            onChangeText={setMeetTime}
            maxLength={60}
          />
          <T v="small" tone="text3">
            Optional, and you can add it later. Only people in the group see it.
          </T>
        </View>
      </Section>

      <Section title="The walk">
        <Segmented
          value={difficulty}
          onChange={setDifficulty}
          options={(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({ value: d, label: DIFFICULTY[d].label }))}
        />
        <T v="small" tone="text2">
          {DIFFICULTY[difficulty].hint}
        </T>
        <View style={{ flexDirection: 'row', gap: space[3] }}>
          <View style={{ flex: 1, gap: 6 }}>
            <T v="label">Highest point (m)</T>
            <Input
              autoComplete="off"
              accessibilityLabel="Highest point in metres"
              placeholder="4130"
              keyboardType="number-pad"
              value={altitude}
              onChangeText={setAltitude}
              maxLength={4}
            />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <T v="label">Rough cost each (USD)</T>
            <Input
              autoComplete="off"
              accessibilityLabel="Rough cost per person in US dollars"
              placeholder="Optional"
              keyboardType="number-pad"
              value={budget}
              onChangeText={(v) => setBudget(v.replace(/\D/g, ''))}
              maxLength={5}
            />
          </View>
        </View>
      </Section>

      {editing ? null : (
        <Section title="The group">
          <View style={[styles.between, { minHeight: 40 }]}>
            <View>
              <T v="strong">Group size</T>
              <T v="small" tone="text2">
                {guide === 'none' ? 'Including you' : 'Including you and a guide'}
              </T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
              <Stepper label="Fewer people" disabled={capacity <= (guide === 'none' ? 2 : 3)} onPress={() => setCapacity((c) => c - 1)}>
                <Minus size={16} color={t.text} />
              </Stepper>
              <T v="h2" style={{ minWidth: 30, textAlign: 'center' }}>
                {capacity}
              </T>
              <Stepper label="More people" disabled={capacity >= 30} onPress={() => setCapacity((c) => c + 1)}>
                <Plus size={16} color={t.text} />
              </Stepper>
            </View>
          </View>
          <View style={{ marginHorizontal: -space[4] }}>
            <Divider />
          </View>
          <T v="label">Guide</T>
          <Segmented
            value={guide}
            onChange={setGuide}
            options={(Object.keys(GUIDE_CHOICE) as GuideChoice[]).map((g) => ({ value: g, label: GUIDE_SHORT[g] }))}
          />
          <T v="small" tone="text2">
            {GUIDE_CHOICE[guide].detail}
          </T>
        </Section>
      )}

      <Section title="Who can join">
        <T v="label">Experience</T>
        <Segmented
          value={minLevel}
          onChange={setMinLevel}
          options={(Object.keys(MIN_LEVEL) as Experience[]).map((k) => ({ value: k, label: MIN_LEVEL[k].label }))}
        />
        <T v="small" tone="text2">
          {MIN_LEVEL[minLevel].detail}
        </T>
        {canWomenOnly ? (
          <View style={{ marginHorizontal: -space[4] }}>
            <Divider />
            <ToggleLine
              label="Women only"
              hint="Only women can ask to join. You can send an invite link to a non-binary friend."
              value={womenOnly}
              onChange={setWomenOnly}
            />
            {womenOnly && guideSlot !== 'none' ? (
              <ToggleLine
                label="Female guide only"
                hint="Only women guides can offer or be invited."
                value={femaleGuide}
                onChange={setFemaleGuide}
              />
            ) : null}
          </View>
        ) : mine.data && !mine.data.gender ? (
          <T v="small" tone="text3">
            Women can host women-only treks. Add your gender to your profile to see the option.
          </T>
        ) : null}
      </Section>

      <Input
        autoComplete="off"
        multiline
        accessibilityLabel="Description"
        placeholder="The plan day by day, your pace, what the cost covers, who you would like to walk with."
        value={description}
        onChangeText={setDescription}
        maxLength={4000}
        style={{ minHeight: 140 }}
      />

      <ErrorNote message={error ?? serverError} />
      {beforeSubmit?.(values)}
      <Button label={submitLabel} size="lg" onPress={submit} loading={pending} disabled={uploading || disabled} full />
    </View>
  );

  return wide ? (
    <View style={{ flexDirection: 'row', gap: 64, justifyContent: 'center' }}>
      <View style={{ flex: 1 }}>{form}</View>
      {/* Not sticky: with the desktop zoom, a sticky poster jumped and stuck at the top while scrolling. */}
      <View style={{ width: 400, alignSelf: 'flex-start' }}>{cover}</View>
    </View>
  ) : (
    // On a phone the trek name comes first, above the poster. The poster stops at the desktop
    // column's width: in a half-width window or on a tablet, full width made it a screen and a half tall.
    <View style={{ gap: space[5] }}>
      {nameInput}
      <View style={{ width: '100%', maxWidth: 400, alignSelf: 'center' }}>{cover}</View>
      {form}
    </View>
  );
}


function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <View style={{ padding: space[5], gap: space[3] }}>
        <T v="h2">{title}</T>
        {children}
      </View>
    </Card>
  );
}

function ToggleLine({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.line, styles.between]}>
      <View style={{ flex: 1 }}>
        <T v="strong">{label}</T>
        <T v="small" tone="text2">
          {hint}
        </T>
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: t.text, false: t.borderStrong }}
        thumbColor="#FFFCF5"
        {...web({ activeThumbColor: '#FFFCF5' })}
      />
    </View>
  );
}


/** A row of colour dots, with "Auto" first for the style's own colour. */
function Swatches({
  label,
  colours,
  value,
  onChange,
  blocked,
}: {
  label: string;
  colours: string[];
  value: string | null;
  onChange: (c: string | null) => void;
  /** A colour that can't be picked here because the other row already uses it. */
  blocked?: string | null;
}) {
  const t = useTheme();
  const dot = (c: string | null) => {
    const on = value === c;
    const off = !!c && c === blocked && !on;
    return (
      <Pressable
        key={c ?? 'auto'}
        accessibilityRole="button"
        accessibilityLabel={c ? `${label} ${c}${off ? ', not available: same as the other colour' : ''}` : `${label}: automatic`}
        accessibilityState={{ selected: on, disabled: off }}
        disabled={off}
        onPress={() => onChange(c)}
        style={{ padding: 2, borderRadius: 20, borderWidth: 2, borderColor: on ? t.text : 'transparent', opacity: off ? 0.25 : 1 }}>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            backgroundColor: c ?? t.card,
            borderWidth: 1,
            borderColor: t.borderStrong,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {c ? (on ? <Check size={14} color={c === '#FFFFFF' || c === '#F6F1E7' || c === '#F5B81E' ? '#191613' : '#FFFFFF'} /> : null) : <T v="micro">Auto</T>}
        </View>
      </Pressable>
    );
  };
  return (
    <View style={{ gap: space[2] }}>
      <T v="label">{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {dot(null)}
        {colours.map(dot)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  editPoster: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4] },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3] },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
