import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * Which ways of signing in are switched on, from EXPO_PUBLIC_SIGN_IN: any of "google", "password"
 * and "email", separated by commas. Defaults to "email".
 *   google    needs the provider set up in Supabase. Web only for now: the phone apps would need their own client IDs.
 *   password  email and password. Needs no email sender while email confirmation is off in Supabase.
 *   email     a 6-digit code by email. Needs an email sender.
 */
const wanted = (process.env.EXPO_PUBLIC_SIGN_IN || 'email').split(',').map((s) => s.trim());
const google = wanted.includes('google') && Platform.OS === 'web';
const password = wanted.includes('password');
export const SIGN_IN = {
  google,
  password,
  // Always leave one way in.
  email: wanted.includes('email') || (!google && !password),
};

// The page someone was on before the sign-in dialog, so Google can send them back to it.
let lastPage = '/';
export function rememberPage(path: string) {
  if (['/sign-in', '/welcome', '/terms', '/privacy'].includes(path)) return;
  // Keep what follows the "?" too, such as an invite link.
  lastPage = Platform.OS === 'web' ? window.location.pathname + window.location.search : path;
}

/** Leaves the site for Google's own sign-in page. Comes back signed in, on the page they were on. */
export async function signInWithGoogle(host = false) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}${host ? '/create' : lastPage}` },
  });
  if (error) throw error;
}

/**
 * Emails a link to /reset-password. Supabase says nothing about whether the address has an
 * account, so neither do we. The link only works on the device that asked (PKCE).
 */
export function sendPasswordReset(email: string) {
  const redirectTo = Platform.OS === 'web' ? `${window.location.origin}/reset-password` : Linking.createURL('/reset-password');
  return supabase.auth.resetPasswordForEmail(email, { redirectTo });
}
