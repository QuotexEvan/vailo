import { Image } from 'expo-image';
import { Link, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { X } from '@/components/Icon';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, ErrorNote, Input, Loading, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { SIGN_IN, sendPasswordReset, signInWithGoogle } from '@/lib/signin';
import { supabase } from '@/lib/supabase';
import { radius, sans, shadow, space, useTheme, web } from '@/theme';
import { Enter, Tap } from '@/components/Motion';

/** Warm ink at part strength, laid over the page behind the dialog. */
const SCRIM = 'rgba(25,22,19,0.45)';
/** Web: cover the whole window, side rail included, not just the page area beside it. */
const OVER = web({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, zIndex: 50 });

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function SignIn() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { userId, needsProfile, ready } = useAuth();

  const { next } = useLocalSearchParams<{ next?: string }>();
  const dialog = useRef<ComponentRef<typeof View>>(null);
  const [opener] = useState(() => Platform.OS === 'web' && typeof document !== 'undefined' ? document.activeElement : null);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'web') return;
    const el = dialog.current as unknown as HTMLElement;
    if (!el) return;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    const controls = () => Array.from(el.querySelectorAll<HTMLElement>(
      'button, input, a[href], [tabindex="0"]',
    )).filter((n) => n.getClientRects().length && !n.matches(':disabled, [aria-disabled="true"]'));
    if (!el.contains(document.activeElement)) controls()[0]?.focus();
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const items = controls();
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (index < 0 || (e.shiftKey ? index === 0 : index === items.length - 1)) {
        e.preventDefault();
        items[e.shiftKey ? items.length - 1 : 0]?.focus();
      }
    };
    document.addEventListener('keydown', keydown, true);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [opener]));

  // Email, then the code. New people go on to /welcome (see Gate in _layout); everyone else goes back where they were.
  const done = ready && !!userId && !needsProfile;
  useEffect(() => {
    if (!done) return;
    if (next === 'create') router.replace('/create');
    else close();
  }, [done, next]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[{ flex: 1 }, OVER]}>
      {/* The page they came from stays visible, dimmed. */}
      <Enter fade style={[StyleSheet.absoluteFill, { backgroundColor: SCRIM }]}>{null}</Enter>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: space[4],
          paddingTop: insets.top + space[4],
          paddingBottom: insets.bottom + space[4],
        }}>
        {/* The dimmed page closes the dialog when pressed. */}
        <Pressable
          accessible={false}
          tabIndex={-1}
          onPress={close}
          style={[StyleSheet.absoluteFill, web({ cursor: 'default' })]}
        />
        {/* A modal arrives from the centre: it belongs to no control on the page. */}
        <Enter
          pop="center"
          style={[styles.card, { backgroundColor: t.card }, shadow]}>
          <View ref={dialog} accessibilityLabel="Sign in" accessibilityViewIsModal>
          <Tap
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            hitSlop={8}
            style={({ hovered }) => [styles.close, { backgroundColor: hovered ? t.pill : 'transparent' }]}>
            <X size={18} color={t.text2} />
          </Tap>
          {userId ? <Loading /> : <Steps host={next === 'create'} />}
          </View>
        </Enter>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** The top of each step: a heading and one line under it. */
function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: space[2] }}>
      <T v="h1" accessibilityRole="header" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T v="body" tone="text2" style={{ textAlign: 'center', maxWidth: 320 }}>
        {children}
      </T>
    </View>
  );
}

const GOOGLE_G =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  );

/** Google first when it is on, then email codes when those are on. */
function Steps({ host }: { host: boolean }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Once a code has been sent the dialog is only about the code.
  const [codeStep, setCodeStep] = useState(false);

  async function google() {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle(host);
      // The browser is on its way to Google; leave the button busy.
    } catch {
      setBusy(false);
      setError('Google sign-in did not start. Try again.');
    }
  }

  // With a password there is no code step, and it comes before email codes when both are on.
  const Form = SIGN_IN.password ? PasswordStep : EmailStep;
  // The form alone: no Google, or a code is on its way. The form stays at the same place in
  // the tree either way, so it is not rebuilt (and emptied) when the Google part goes.
  const solo = !SIGN_IN.google || codeStep;
  const hasForm = SIGN_IN.password || SIGN_IN.email;

  return (
    <View style={{ gap: space[5] }}>
      {solo ? null : (
        <Head title="sign in or join">
          {SIGN_IN.password ? 'Use Google, or an email and password.' : SIGN_IN.email ? 'Use Google, or get a code by email.' : 'One tap with your Google account.'}
        </Head>
      )}
      {solo ? null : (
        <View style={{ gap: space[3] }}>
          <Tap
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            accessibilityState={{ busy }}
            disabled={busy}
            onPress={google}
            style={({ hovered }) => [styles.google, { borderColor: t.borderStrong, backgroundColor: hovered ? t.soft : t.card, opacity: busy ? 0.5 : 1 }]}>
            <Image source={{ uri: GOOGLE_G }} style={{ width: 18, height: 18 }} />
            <T style={{ fontFamily: sans.semibold, fontSize: 16 }}>Continue with Google</T>
          </Tap>
          <ErrorNote message={error} />
        </View>
      )}
      {solo || !hasForm ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
          <T v="small" tone="text3">
            or
          </T>
          <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
        </View>
      )}
      {hasForm ? <Form head={solo} onCode={setCodeStep} /> : <Agree />}
    </View>
  );
}


function Agree() {
  return (
    <T v="micro" tone="text3" style={{ textAlign: 'center' }}>
      By continuing you agree to the{' '}
      <Link href="/terms" style={{ textDecorationLine: 'underline' }}>
        terms of use
      </Link>{' '}
      and the{' '}
      <Link href="/privacy" style={{ textDecorationLine: 'underline' }}>
        privacy page
      </Link>
      .
    </T>
  );
}

type StepProps = { /** Show the heading (off when Google sits above it). */ head?: boolean; onCode: (on: boolean) => void };

/** Email and password. One form for both: "Sign in" for people who have an account, "Create account" for new ones. */
function PasswordStep({ head }: StepProps) {
  const t = useTheme();
  const [creating, setCreating] = useState(false);
  // Forgot password: the same email box, and a reset link instead of a password.
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const address = email.trim().toLowerCase();

  async function sendReset() {
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    const { error } = await sendPasswordReset(address);
    setBusy(false);
    if (error) return setError(/rate limit|security purposes/i.test(error.message) ? 'We just sent one. Wait a minute, then try again.' : error.message);
    setResetSent(true);
  }

  if (forgot) {
    return (
      <View style={{ gap: space[5] }}>
        <Head title={resetSent ? 'check your email' : 'forgot your password?'}>
          {resetSent ? (
            <>
              If <T v="strong">{address}</T> has an account, we sent it a link to choose a new password. Open it on this device.
            </>
          ) : (
            'We email you a link to choose a new one.'
          )}
        </Head>
        {resetSent ? null : (
          <View style={{ gap: space[3] }}>
            <Input
              autoFocus
              accessibilityLabel="Email"
              placeholder="you@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={sendReset}
              returnKeyType="send"
              style={styles.big}
            />
            <ErrorNote message={error} />
            <Button label="Send reset link" size="lg" onPress={sendReset} loading={busy} full />
          </View>
        )}
        <View style={styles.links}>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              setForgot(false);
              setResetSent(false);
              setError(null);
            }}>
            <T v="label" style={{ color: t.accent }}>
              Back to sign in
            </T>
          </Pressable>
        </View>
      </View>
    );
  }

  async function submit() {
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError('Enter a valid email address.');
    if (creating && password.length < 8) return setError('Use a password of at least 8 characters.');
    if (!password) return setError('Enter your password.');
    setBusy(true);
    setError(null);
    const { data, error } = creating
      ? await supabase.auth.signUp({ email: address, password })
      : await supabase.auth.signInWithPassword({ email: address, password });
    setBusy(false);
    // Signed up but not signed in: the address has to be confirmed first.
    if (!error && !data.session) return setError('Check your email to confirm your address, then sign in.');
    if (!error) return; // The auth listener takes it from here.
    if (/already registered/i.test(error.message)) setError('That email already has an account. Sign in instead.');
    else if (/invalid login/i.test(error.message)) setError('That email and password do not match. New here? Create an account.');
    else setError(error.message);
  }

  return (
    <View style={{ gap: space[5] }}>
      {head ? <Head title={creating ? 'create an account' : 'sign in'}>Your email and a password.</Head> : null}
      <View style={{ gap: space[3] }}>
        <Input
          autoFocus={head}
          accessibilityLabel="Email"
          placeholder="you@email.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          value={email}
          onChangeText={setEmail}
          style={styles.big}
        />
        <Input
          accessibilityLabel="Password"
          placeholder={creating ? 'Password, 8 characters or more' : 'Password'}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={creating ? 'new-password' : 'current-password'}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
          returnKeyType="go"
          style={styles.big}
        />
        <ErrorNote message={error} />
        <Button label={creating ? 'Create account' : 'Sign in'} size="lg" onPress={submit} loading={busy} full />
      </View>
      <View style={styles.links}>
        <T v="small" tone="text2">
          {creating ? 'Have an account?' : 'New here?'}
        </T>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            setCreating(!creating);
            setError(null);
          }}>
          <T v="label" style={{ color: t.accent }}>
            {creating ? 'Sign in' : 'Create an account'}
          </T>
        </Pressable>
      </View>
      {creating ? (
        <Agree />
      ) : (
        <View style={[styles.links, { marginTop: -space[2] }]}>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              setForgot(true);
              setError(null);
            }}>
            <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
              Forgot your password?
            </T>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function EmailStep({ head, onCode }: StepProps) {
  const t = useTheme();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The code field takes the cursor as soon as it appears.
  const codeField = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (sent) codeField.current?.focus();
    onCode(sent);
  }, [sent, onCode]);

  const address = email.trim().toLowerCase();
  const validEmail = /^\S+@\S+\.\S+$/.test(address);

  async function send() {
    if (!validEmail) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) return setError(error.message);
    // The second time round, say so: the screen does not change otherwise.
    setAgain(sent);
    setSent(true);
  }

  async function verify(value: string) {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: address, token: value, type: 'email' });
    setBusy(false);
    if (error) {
      setError('That code did not work. Check it and try again.');
      setCode('');
    }
    // On success the auth listener moves this screen to the next step.
  }

  if (!sent) {
    return (
      <View style={{ gap: space[5] }}>
        {head ? <Head title="sign in or join">We email you a code. No password needed.</Head> : null}
        <View style={{ gap: space[3] }}>
          <Input
            autoFocus={head}
            accessibilityLabel="Email"
            placeholder="you@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={send}
            returnKeyType="go"
            style={styles.big}
          />
          <ErrorNote message={error} />
          <Button label="Continue with email" size="lg" onPress={send} loading={busy} full />
        </View>
        <Agree />
      </View>
    );
  }

  return (
    <View style={{ gap: space[5] }}>
      <Head title="check your email">
        We sent a 6-digit code to <T v="strong">{address}</T>.
      </Head>
      <View style={{ gap: space[3] }}>
        <Input
          ref={codeField}
          autoFocus
          accessibilityLabel="6-digit code"
          placeholder="000000"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={16}
          value={code}
          onChangeText={(v) => {
            const digits = v.replace(/\D/g, '').slice(0, 6);
            setCode(digits);
            if (digits.length === 6) verify(digits);
          }}
          style={[styles.big, { fontSize: 26, letterSpacing: 8, height: 60, textAlign: 'center', fontFamily: sans.semibold }]}
        />
        <ErrorNote message={error} />
        <Button label="Verify" size="lg" onPress={() => verify(code)} loading={busy} disabled={code.length !== 6} full />
      </View>
      <View style={styles.links}>
        <T v="small" tone="text2">
          {again ? 'Sent a new code.' : 'No email yet?'}
        </T>
        <Pressable accessibilityRole="button" disabled={busy} onPress={send} hitSlop={8}>
          <T v="label" style={{ color: t.accent }}>
            {again ? 'Send another' : 'Send a new code'}
          </T>
        </Pressable>
      </View>
      <View style={[styles.links, { marginTop: -space[3] }]}>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            setSent(false);
            setAgain(false);
            setCode('');
            setError(null);
          }}>
          <T v="label" style={{ textDecorationLine: 'underline' }}>
            Use a different email
          </T>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 400, borderRadius: radius.lg, padding: space[8], paddingTop: space[10] },
  close: {
    position: 'absolute',
    top: space[3],
    right: space[3],
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  google: {
    height: 50,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  big: { height: 50, fontSize: 16, borderRadius: radius.md, paddingHorizontal: space[4] },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 6, rowGap: 4 },
});
