import { router, useFocusEffect, usePathname } from 'expo-router';
import { Bell, ChevronDown, ChevronLeft, Plus, Search, X } from '@/components/Icon';
import { useCallback, type ReactNode } from 'react';
import { Linking, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUnreadCount } from '@/lib/api';
import { signOutFailed, useAuth, useRequireAuth } from '@/lib/auth';
import { REGIONS } from '@/lib/catalog';
import { contactUrl } from '@/lib/contact';
import { setFilters, useFilters } from '@/lib/filters';
import { HEADER, font, sans, space, useTheme, useWide, web } from '@/theme';

import { Menu } from './Menu';
import { Avatar, Button, T } from './ui';
import { Tap } from './Motion';

/**
 * Search for the header: what you are looking for, and where. It filters the
 * explore page as you type, and takes you there if you are somewhere else.
 */
export function SearchPill() {
  const t = useTheme();
  const path = usePathname();
  const f = useFilters();
  const go = () => {
    if (path !== '/') router.navigate('/');
  };
  const where = [{ value: 'all' as const, label: 'Anywhere' }, ...REGIONS.map((r) => ({ value: r.id, label: r.name }))];

  return (
    <View style={[styles.search, { backgroundColor: t.bg, borderColor: t.text }]}>
      <TextInput
        accessibilityLabel="Search treks"
        placeholder="Search treks and hikes"
        placeholderTextColor={t.text3}
        value={f.q}
        // Filters live on the explore page; from anywhere else, Enter or the button takes you there.
        onChangeText={(q) => setFilters({ q })}
        onSubmitEditing={go}
        autoCorrect={false}
        returnKeyType="search"
        style={[{ flex: 1, minWidth: 0, height: 38, color: t.text, fontFamily: sans.regular, fontSize: 15 }, web({ outlineStyle: 'none' })]}
      />
      {f.q ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setFilters({ q: '' })} hitSlop={8} style={{ paddingHorizontal: 6 }}>
          <X size={17} color={t.text3} />
        </Pressable>
      ) : null}
      <View style={{ width: 1, height: 24, backgroundColor: t.border }} />
      <Menu
        label="Region"
        options={where}
        value={f.region}
        onChange={(region) => {
          setFilters({ region });
          go();
        }}>
        {() => (
          <View style={styles.where}>
            <T v="label" numberOfLines={1}>
              {where.find((w) => w.value === f.region)?.label}
            </T>
            <ChevronDown size={16} color={t.text2} />
          </View>
        )}
      </Menu>
      <Tap accessibilityRole="button" accessibilityLabel="Search" onPress={go} style={[styles.searchButton, { backgroundColor: t.primary }]}>
        <Search size={16} color={t.onPrimary} strokeWidth={2.6} />
      </Tap>
    </View>
  );
}

const ACCOUNT = [
  { value: 'profile', label: 'Your profile' },
  { value: 'trips', label: 'My treks' },
  { value: 'inbox', label: 'Messages' },
  { value: 'notifications', label: 'Notifications' },
  { value: 'about', label: 'How it works' },
  { value: 'feedback', label: 'Suggest a feature' },
  { value: 'problem', label: 'Report a problem' },
  { value: 'out', label: 'Sign out' },
];

/** Your photo in the header opens the account menu. */
function AccountMenu() {
  const { profile, signOut } = useAuth();
  if (!profile) return null;
  const pick = (v: string) => {
    if (v === 'out') signOut().then(() => router.navigate('/'), signOutFailed);
    else if (v === 'problem') Linking.openURL(contactUrl('Problem with Synoh'));
    else router.navigate(`/${v}` as never);
  };
  return (
    <Menu options={ACCOUNT} value="" onChange={pick} label="Your account" width={220}>
      {() => <Avatar person={profile} size={38} />}
    </Menu>
  );
}

/** The bell: opens notifications and shows a dot when something is new. */
function BellButton() {
  const t = useTheme();
  const { userId, profile } = useAuth();
  const unread = useUnreadCount(userId);
  if (!userId || !profile) return null;
  return (
    <Tap
      accessibilityRole="link"
      accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}
      onPress={() => router.push('/notifications')}
      hitSlop={6}
      style={({ hovered }) => [styles.bell, { backgroundColor: hovered ? t.pill : 'transparent' }]}>
      <Bell size={22} />
      {unread ? <View style={[styles.bellDot, { backgroundColor: t.accent, borderColor: t.bg }]} /> : null}
    </Tap>
  );
}

/**
 * Header for every screen.
 * Wide: search on the left, host and account on the right (the rail has the sections).
 * Phones: wordmark and host on tab screens, back and title on pushed screens.
 */
export function TopBar({ title, tabTitle, back, right }: { title?: string; /** Browser tab name when the header itself shows no title. */ tabTitle?: string; back?: boolean; right?: ReactNode }) {
  // Web: name the browser tab after the screen in front, so history and bookmarks make sense.
  const name = tabTitle ?? title;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') document.title = name ? `${name} · Synoh` : 'Synoh: find people to hike and trek with';
    }, [name]),
  );
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const { userId, profile, ready } = useAuth();
  const requireAuth = useRequireAuth();
  const host = () => requireAuth(() => router.push('/create'), 'create');

  if (wide) {
    // Floats over the top of the page. Only the controls take the pointer, so
    // the wheel still scrolls the page when it is over the empty parts.
    return (
      <View pointerEvents="box-none" style={[styles.wide, { backgroundColor: t.bg, borderBottomColor: t.border }]}>
        <View style={{ flex: 1, minWidth: 0, maxWidth: 520, marginRight: 'auto' }}>
          <SearchPill />
        </View>
        {right}
        <BellButton />
        {path.startsWith('/create') ? null : <Button label="Host" icon={<Plus size={16} color={t.onPrimary} strokeWidth={2.6} />} onPress={host} />}
        {!ready ? null : userId && profile ? (
          <AccountMenu />
        ) : (
          <Button label="Sign in" variant="secondary" onPress={() => router.push('/sign-in')} />
        )}
      </View>
    );
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ paddingTop: insets.top, backgroundColor: t.bg }}>
      <View style={styles.inner}>
        {back ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} hitSlop={10} style={{ marginLeft: -6 }}>
            <ChevronLeft size={26} color={t.text} />
          </Pressable>
        ) : (
          <Pressable accessibilityRole="link" accessibilityLabel="Synoh home" onPress={() => router.navigate('/')} style={styles.brand}>
            <T style={[font.h2, { fontSize: 26, lineHeight: 30 }]}>synoh</T>
          </Pressable>
        )}
        {back && title ? (
          <T v="strong" numberOfLines={1} style={{ flex: 1 }}>
            {title}
          </T>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {right}
        {back ? null : <BellButton />}
        {back ? null : ready && !userId ? <Button label="Sign in" size="sm" variant="secondary" style={{ alignSelf: 'center' }} onPress={() => router.push('/sign-in')} /> : null}
        {back ? null : <Button label="Host" size="sm" style={{ alignSelf: 'center' }} icon={<Plus size={16} color={t.onPrimary} strokeWidth={2.4} />} onPress={host} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wide: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: HEADER,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[6],
    gap: space[3],
    zIndex: 10,
    borderBottomWidth: 1,
  },
  search: { flexDirection: 'row', alignItems: 'center', height: 42, borderRadius: 21, borderWidth: 1.5, paddingLeft: 18, paddingRight: 4, gap: 4 },
  where: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 38, paddingHorizontal: 10, maxWidth: 170 },
  searchButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  hostPill: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 46, paddingHorizontal: 20, borderRadius: 23 },
  bell: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  bellDot: { position: 'absolute', top: 6, right: 7, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  inner: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[4], gap: space[2] },
  brand: { flexDirection: 'row', alignItems: 'flex-start', gap: 2 },
});
