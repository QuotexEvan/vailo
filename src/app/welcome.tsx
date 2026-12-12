import { Link, router, useLocalSearchParams, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExperienceFields, GenderField, LocalField, parseAltitude, type ExperienceAnswers } from '@/components/AboutYou';
import { AvatarEditor } from '@/components/AvatarEditor';
import { CountryPicker } from '@/components/CountryPicker';
import { Check } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { Button, Card, ErrorNote, Field, Input, Loading, T } from '@/components/ui';
import { useAcceptTerms, useUpdatePrivate, useUpdateProfile } from '@/lib/api';
import { signOutFailed, useAuth } from '@/lib/auth';
import type { Gender } from '@/lib/types';
import { font, sans, space, useTheme, web } from '@/theme';

/** Where a new person lands after their first sign-in: a page of its own for setting up a profile. */
export default function Welcome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { userId, profile, needsProfile, ready, email, suggestedName, signOut } = useAuth();

  // Nothing to set up: signed out, or the profile is already done.
  const leave = ready && path === '/welcome' && (!userId || !needsProfile);
  useEffect(() => {
    if (!leave) return;
    if (userId && next === 'create') router.replace('/create');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [leave, next, userId]);

  useEffect(() => {
    if (Platform.OS === 'web') document.title = 'Set up your profile · Synoh';
  }, []);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ alignItems: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + space[16] }}>
      <View style={{ width: '100%', maxWidth: 1360, paddingHorizontal: space[5], height: 60, flexDirection: 'row', alignItems: 'center' }}>
        <T style={[font.h2, { fontSize: 24, lineHeight: 28 }]}>synoh</T>
        <View style={{ flex: 1 }} />
        <Button label="Sign out" size="sm" variant="ghost" style={{ alignSelf: 'center' }} onPress={() => signOut().catch(signOutFailed)} />
      </View>
      {!ready || !profile || !needsProfile ? (
        <Loading />
      ) : (
        <Enter style={{ width: '100%', maxWidth: 520, paddingHorizontal: space[5], paddingTop: space[6] }}>
          <Form profile={profile} email={email} suggestedName={suggestedName} />
        </Enter>
      )}
    </ScrollView>
  );
}

function Form({
  profile,
  email,
  suggestedName,
}: {
  profile: NonNullable<ReturnType<typeof useAuth>['profile']>;
  email: string | null;
  suggestedName: string;
}) {
  const t = useTheme();
  const update = useUpdateProfile(profile.id);
  const updatePrivate = useUpdatePrivate(profile.id);
  const acceptTerms = useAcceptTerms();
  const [agreed, setAgreed] = useState(false);
  const [name, setName] = useState(suggestedName.slice(0, 60));
  const [country, setCountry] = useState<string | null>(null);
  const [experience, setExperience] = useState<ExperienceAnswers>({ treks: 0, altitude: '', fitness: null });
  const [gender, setGender] = useState<Gender | null>(null);
  const [local, setLocal] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || updatePrivate.isPending || acceptTerms.isPending;

  async function save() {
    if (name.trim().length < 2) return setError('Add the name you go by.');
    if (!country) return setError('Pick your country from the list.');
    const altitude = parseAltitude(experience.altitude);
    if (altitude === 'bad') return setError('Highest altitude should be in metres, up to 8,849.');
    if (!experience.fitness) return setError('Pick how fit you are.');
    if (!gender) return setError('Pick a gender, or "Prefer not to say".');
    if (local == null) return setError('Tell us whether you are a Nepali citizen.');
    if (!agreed) return setError('Tick the box to confirm you are 18 or older and agree to the terms.');
    setError(null);
    try {
      // Terms and private details first: saving the name finishes sign-up and leaves this page.
      await acceptTerms.mutateAsync();
      await updatePrivate.mutateAsync({ gender, is_local: local });
      await update.mutateAsync({
        name: name.trim(),
        country,
        multiday_treks: experience.treks,
        max_altitude_m: altitude,
        fitness: experience.fitness,
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <View style={{ gap: space[6] }}>
      <View style={{ alignItems: 'center', gap: space[2] }}>
        <T v="h1" accessibilityRole="header" style={{ textAlign: 'center' }}>
          set up your profile
        </T>
        <T tone="text2" style={{ textAlign: 'center' }}>
          Hosts see this when you ask to join.
        </T>
      </View>

      <View style={{ alignItems: 'center', gap: space[3] }}>
        <AvatarEditor profile={profile} size={112} />
        <Input
          autoFocus
          accessibilityLabel="Name"
          placeholder="Your name"
          autoComplete="name"
          value={name}
          onChangeText={setName}
          maxLength={60}
          style={{ alignSelf: 'stretch', height: 56, textAlign: 'center', fontSize: 22, fontFamily: sans.semibold }}
        />
        <T v="micro" tone="text3">
          A photo is optional. You can add one later.
        </T>
      </View>

      <Field label="Where are you from?">
        <CountryPicker value={country} onChange={setCountry} />
      </Field>
      <ExperienceFields value={experience} onChange={setExperience} />

      <Card style={{ padding: space[5], gap: space[4] }}>
        <View style={{ gap: 2 }}>
          <T v="h3">Only visible to you</T>
          <T v="small" tone="text2">
            Never shown on your profile.
          </T>
        </View>
        {email ? (
          <View style={{ gap: 2 }}>
            <T v="label">Email</T>
            <T tone="text2">{email}</T>
          </View>
        ) : null}
        <GenderField value={gender} onChange={setGender} />
        <LocalField value={local} onChange={setLocal} />
      </Card>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        accessibilityLabel="I'm 18 or older and agree to the terms of use and the privacy page"
        onPress={() => setAgreed(!agreed)}
        style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-start' }}>
        <View
          style={[
            {
              width: 22,
              height: 22,
              borderRadius: 6,
              borderWidth: 1.5,
              borderColor: agreed ? t.text : t.borderStrong,
              backgroundColor: agreed ? t.text : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: 1,
            },
            web({ cursor: 'pointer' }),
          ]}>
          {agreed ? <Check size={14} color={t.bg} /> : null}
        </View>
        <T v="small" tone="text2" style={{ flex: 1 }}>
          I&apos;m 18 or older and agree to the{' '}
          <Link href="/terms" style={{ textDecorationLine: 'underline' }}>
            terms of use
          </Link>{' '}
          and the{' '}
          <Link href="/privacy" style={{ textDecorationLine: 'underline' }}>
            privacy page
          </Link>
          .
        </T>
      </Pressable>

      <ErrorNote message={error} />
      <Button label="Finish" size="lg" onPress={save} loading={busy} full />
    </View>
  );
}
