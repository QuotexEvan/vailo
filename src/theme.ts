import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';

// White page, warm ink. Colour comes from the photographs and paintings, so the
// interface itself stays quiet: one vermilion accent and a highlighter yellow
// used only on the hand-made bits (torn labels, tape, doodles).
const light = {
  bg: '#FFFFFF',
  card: '#FFFFFF',
  soft: '#F7F4EF',
  border: '#ECE7DF',
  borderStrong: '#D6CFC3',
  text: '#191613',
  text2: '#6B635A',
  text3: '#A39B90',
  pill: '#F3EFE9',
  pillHover: '#E9E3DA',
  primary: '#191613',
  onPrimary: '#FFFFFF',
  accent: '#D9481F',
  accentBg: '#FDE9E1',
  sun: '#FFD84D',
  green: '#2F7A3B',
  greenBg: '#E3F1E0',
  amber: '#8A6100',
  amberBg: '#FBEFC6',
  red: '#B5352A',
  redBg: '#FBE2DD',
  blue: '#2B63AD',
  blueBg: '#DEEAF8',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return light;
}

/** Tablet and desktop: side rail, search in the header, carousels with arrows. */
const subscribe = () => () => {};
export function useWide() {
  const { width } = useWindowDimensions();
  // Match static HTML on the first client render, then use the actual viewport.
  return useSyncExternalStore(subscribe, () => width >= 900, () => false);
}

/** Desktop web is zoomed in global.css; this is that factor. */
export const SCALE = 1.15;

/** Window width in layout units: on zoomed desktop web there is less room than the window reports. */
export function useLayoutWidth() {
  const { width } = useWindowDimensions();
  const wide = useWide();
  return Platform.OS === 'web' && wide ? width / SCALE : width;
}

export const RAIL = 68;
export const HEADER = 60;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;
export const radius = { sheet: 4, sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const sans = {
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
  bold: 'InstrumentSans_700Bold',
};
const poster = 'DelaGothicOne_400Regular';

/**
 * Rough, slightly bled letter edges, like type printed with too much ink.
 * Web only: it points at the SVG filters added in app/_layout.tsx. Native
 * shows the clean letterforms.
 */
export const ink = (size: number) =>
  // Small letters stay clean: the rough edge eats them and reads as a smudge.
  (Platform.OS === 'web' && size >= 20 ? { filter: `url(#${size >= 28 ? 'ink' : 'ink-small'})` } : {}) as object;

// Dela Gothic One in lowercase is the heading voice (chosen by the owner as
// the stand-in for Partiful's proprietary heading face). It is always lowercase. Instrument Sans does
// all the reading and all the controls. Sizes are modest so that a screen
// shows events, not headings.
const low = (size: number, line: number) => ({
  fontFamily: poster,
  textTransform: 'lowercase' as const,
  fontSize: size,
  lineHeight: line,
  letterSpacing: -size * 0.02,
  ...ink(size),
});
export const font = {
  chunky: low(26, 32),
  display: low(36, 42),
  h1: low(30, 36),
  h2: low(18, 24),
  h3: { fontFamily: sans.semibold, fontSize: 16, lineHeight: 21 },
  lead: { fontFamily: sans.regular, fontSize: 17, lineHeight: 27 },
  body: { fontFamily: sans.regular, fontSize: 15, lineHeight: 22 },
  strong: { fontFamily: sans.semibold, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: sans.regular, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: sans.semibold, fontSize: 13, lineHeight: 18 },
  micro: { fontFamily: sans.medium, fontSize: 11, lineHeight: 14 },
  eyebrow: { fontFamily: sans.bold, fontSize: 11, lineHeight: 14, letterSpacing: 0.8, textTransform: 'uppercase' as const },
};
export const FAT = poster;

/**
 * Pressable style callback that also receives `hovered` (set by react-native-web,
 * missing from React Native's types).
 */
export const pstyle = (fn: (state: { pressed: boolean; hovered?: boolean }) => StyleProp<ViewStyle>) =>
  fn as unknown as (state: { pressed: boolean }) => StyleProp<ViewStyle>;

/** Web-only style helper. Native ignores these keys. */
export const web = (style: Record<string, unknown>) =>
  (Platform.OS === 'web' ? style : {}) as object;

/**
 * Motion tokens. Curves are the strong custom ones (the built-in CSS easings are too weak):
 * `out` for anything entering, leaving or answering a press, `inOut` for things moving
 * across the screen, `sheet` for sheets and drawers. Interface motion stays under 300ms.
 */
export const ease = {
  out: 'cubic-bezier(0.23, 1, 0.32, 1)',
  inOut: 'cubic-bezier(0.77, 0, 0.175, 1)',
  sheet: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const;
export const dur = { press: 120, hover: 160, pop: 170, move: 240, enter: 260 } as const;

export const shadow = web({ boxShadow: '0 2px 6px rgba(40,30,15,0.08), 0 16px 40px rgba(40,30,15,0.12)' });
export const lift = web({ boxShadow: '0 6px 16px rgba(40,30,15,0.22)' });
