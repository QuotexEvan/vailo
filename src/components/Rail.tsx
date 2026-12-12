import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { IconName } from '@/lib/icons';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { pressSection, type Section } from '@/lib/signals';
import { RAIL, font, useTheme } from '@/theme';

import { Icon } from './Icon';
import { Tap } from './Motion';
import { Avatar, T } from './ui';

/** Side navigation for wide screens: icon with its name underneath. It never moves or covers the page. */
export function Rail() {
  const t = useTheme();
  const path = usePathname();
  const { userId, profile } = useAuth();
  const requireAuth = useRequireAuth();
  /** Go to a section, or if it is already in front, send it back to the top and reload it. */
  const go = (section: Section, href: string) => () => (path === href ? pressSection(section) : router.navigate(href as never));

  const item = (label: string, icon: IconName | ReactNode, active: boolean, onPress: () => void, badge = 0) => (
    <Tap
      key={label}
      accessibilityRole="link"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      scale={0.95}
      style={({ hovered }) => [styles.item, { backgroundColor: active ? t.pill : hovered ? t.soft : 'transparent' }]}>
      <View>
        {typeof icon === 'string' ? <Icon name={icon as IconName} size={26} /> : icon}
        {badge ? <View style={[styles.dot, { backgroundColor: t.accent, borderColor: t.bg }]} /> : null}
      </View>
      <T v="micro" tone={active ? 'text' : 'text2'} numberOfLines={1}>
        {label}
      </T>
    </Tap>
  );

  return (
    <View style={[styles.rail, { backgroundColor: t.bg, borderRightColor: t.border }]}>
      <Pressable accessibilityRole="link" accessibilityLabel="Synoh home" onPress={go('index', '/')} style={styles.brand}>
        <T style={[font.h2, { fontSize: 16, lineHeight: 22 }]}>synoh</T>
      </Pressable>
      <View style={{ gap: 4 }}>
        {item('Explore', 'globe', path === '/', go('index', '/'))}
        {userId ? item('Feed', 'camera', path === '/feed', go('feed', '/feed')) : null}
        {userId ? item('My treks', 'map', path.startsWith('/trips'), go('trips', '/trips')) : null}
        {item('Host', 'flag', path.startsWith('/create'), () => requireAuth(() => router.push('/create'), 'create'))}
        {userId ? item('Messages', 'chat', path.startsWith('/inbox') || path.startsWith('/chat'), go('inbox', '/inbox')) : null}
      </View>
      <View style={{ flex: 1 }} />
      {item(userId ? 'Profile' : 'Sign in', profile ? <Avatar person={profile} size={28} /> : 'user', path.startsWith('/profile'), () => (userId ? go('profile', '/profile')() : router.push('/sign-in')))}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: RAIL, paddingVertical: 10, paddingHorizontal: 6, borderRightWidth: 1 },
  brand: { height: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  item: { alignItems: 'center', justifyContent: 'center', gap: 3, height: 54, borderRadius: 12 },
});
