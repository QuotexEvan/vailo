import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Platform } from 'react-native';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { creditShare } from './share';
import { supabase } from './supabase';
import type { Profile } from './types';

type AuthState = {
  /** False until we have read the stored session once. */
  ready: boolean;
  userId: string | null;
  email: string | null;
  /** The name Google gave us, to start the profile form with. */
  suggestedName: string;
  profile: Profile | null;
  /** Signed in but has not told us their name yet. */
  needsProfile: boolean;
  /** Staff checked the ID. This badge does not gate joining. */
  verified: boolean;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    let active = true;
    let viewer: string | null | undefined;
    const apply = (next: Session | null) => {
      if (!active) return;
      const id = next?.user.id ?? null;
      if (viewer !== id) {
        // Supabase also fires this in other tabs. Never reuse private records
        // across identities, even for disabled observers or an in-flight load.
        void qc.cancelQueries();
        qc.clear();
        const defaults = qc.getDefaultOptions();
        qc.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, meta: { viewer: id } } });
        viewer = id;
      }
      setSession(next);
      setReady(true);
    };
    const { data } = supabase.auth.onAuthStateChange((_event, next) => apply(next));
    void supabase.auth.getSession().then(({ data }) => {
      if (viewer === undefined) apply(data.session);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [qc]);

  const userId = session?.user.id ?? null;

  const profile = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId!).single();
      if (error) throw error;
      return data as Profile;
    },
  });

  // Signed up after following a shared link: credit the person who shared it.
  const createdAt = profile.data?.created_at;
  useEffect(() => {
    if (userId && createdAt) creditShare('signup', { accountCreatedAt: createdAt });
  }, [userId, createdAt]);

  const value: AuthState = {
    ready: ready && (!userId || !profile.isLoading),
    userId,
    email: session?.user.email ?? null,
    suggestedName: String(session?.user.user_metadata?.full_name ?? session?.user.user_metadata?.name ?? ''),
    profile: profile.data ?? null,
    needsProfile: !!userId && !!profile.data && profile.data.name.trim() === '',
    // Staff checked their ID by hand. A badge only: nothing needs it at launch.
    verified: !!profile.data?.id_verified_at,
    signOut: async () => {
      const result = await supabase.auth.signOut().catch((error: unknown) => ({ error }));
      if (result.error) {
        // In the installed SDK local scope clears persistence before revocation.
        const local = await supabase.auth.signOut({ scope: 'local' });
        const current = await supabase.auth.getSession();
        if (current.error || current.data.session) throw local.error ?? result.error;
      }
      qc.clear();
      setSession(null);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function signOutFailed() {
  const message = 'Could not sign out on this device. Please try again before sharing it.';
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert('Sign out failed', message);
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

/**
 * Returns a function that runs `action` if the person is signed in with a
 * finished profile, and otherwise sends them to sign in first.
 */
export function useRequireAuth() {
  const { userId, needsProfile } = useAuth();
  return (action: () => void, next?: 'create') => {
    if (!userId) router.push(next ? '/sign-in?next=create' : '/sign-in');
    else if (needsProfile) router.push(next ? '/welcome?next=create' : '/welcome');
    else action();
  };
}
