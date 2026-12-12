import { DelaGothicOne_400Regular } from '@expo-google-fonts/dela-gothic-one';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider, router, useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '@/global.css';
import { Rail } from '@/components/Rail';
import { useNotificationsLive } from '@/lib/api';
import { AuthProvider, useAuth } from '@/lib/auth';
import { rememberPage } from '@/lib/signin';
import { useTheme, useWide } from '@/theme';

SplashScreen.preventAutoHideAsync();

/** One live channel for the signed-in person's notifications. */
function NotificationsLive() {
  const { userId } = useAuth();
  useNotificationsLive(userId);
  return null;
}

/** Pages a person can read before their profile is set up. Everything else sends them to /welcome. */
const OPEN = ['/welcome', '/terms', '/privacy', '/reset-password'];

/** Signed in but no profile yet: finish that first, on its own page. */
function Gate() {
  const { ready, needsProfile } = useAuth();
  const path = usePathname();
  const { next } = useGlobalSearchParams<{ next?: string }>();
  const go = ready && needsProfile && !OPEN.includes(path);
  useEffect(() => rememberPage(path), [path]);
  useEffect(() => {
    if (!go) return;
    // From the sign-in dialog, take its place so Back does not reopen it.
    if (path === '/sign-in') router.replace(next === 'create' ? '/welcome?next=create' : '/welcome');
    else router.push('/welcome');
  }, [go, path, next]);
  return null;
}

/** The side rail, on wide screens, except while setting up a profile. */
function Side() {
  const wide = useWide();
  const path = usePathname();
  return wide && path !== '/welcome' ? <Rail /> : null;
}

export default function RootLayout() {
  const t = useTheme();
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 20_000, retry: 1 } } }),
  );
  const [loaded, fontError] = useFonts({
    DelaGothicOne_400Regular,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
  });

  useEffect(() => {
    if (loaded || fontError) SplashScreen.hideAsync();
  }, [loaded, fontError]);

  // Web: the filters that give heading letters a soft, slightly uneven printed edge (see `ink` in theme.ts).
  // Slow noise and a gentle threshold: the edge wobbles a little but never turns jagged or grainy.
  useEffect(() => {
    if (Platform.OS !== 'web' || document.getElementById('ink-filters')) return;
    document.body.insertAdjacentHTML(
      'beforeend',
      `<svg id="ink-filters" width="0" height="0" style="position:absolute" aria-hidden="true">
        <filter id="ink" x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves="2" seed="4" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" xChannelSelector="R" yChannelSelector="G" result="d"/>
          <feGaussianBlur in="d" stdDeviation="0.4" result="b"/>
          <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 3 -1"/>
        </filter>
        <filter id="ink-small" x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="2" seed="7" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="0.8" xChannelSelector="R" yChannelSelector="G" result="d"/>
          <feGaussianBlur in="d" stdDeviation="0.3" result="b"/>
          <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 3 -1"/>
        </filter>
      </svg>`,
    );
  }, []);

  if (!loaded && !fontError) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <NotificationsLive />
          <Gate />
          <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: t.bg, card: t.bg } }}>
            <StatusBar style="dark" />
            <View style={{ flex: 1, flexDirection: 'row', backgroundColor: t.bg }}>
              <Side />
              <View style={{ flex: 1 }}>
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="sign-in" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
                </Stack>
              </View>
            </View>
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
