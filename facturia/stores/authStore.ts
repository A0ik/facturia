import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { Profile } from '../types';
import { useDataStore } from './dataStore';
import * as AuthSession from 'expo-auth-session';

interface AuthState {
  user: any | null;
  profile: Profile | null;
  loading: boolean;
  initialized: boolean;

  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ userId: string }>;
  signInWithOAuth: (provider: 'google' | 'apple') => Promise<{ url: string } | null>;
  handleOAuthCallback: (url: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (data: Partial<Profile>) => Promise<void>;
  fetchProfile: (userId: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  profile: null,
  loading: false,
  initialized: false,

  initialize: async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        set({ user: session.user });
        await get().fetchProfile(session.user.id);
      }
    } catch (e) {
      console.error('[authStore] Initialize error:', e);
    } finally {
      set({ initialized: true });
    }

    supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        set({ user: session.user });
        await get().fetchProfile(session.user.id);
      } else {
        set({ user: null, profile: null });
      }
    });
  },

  signIn: async (email, password) => {
    set({ loading: true });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (data.user) {
        set({ user: data.user });
        await get().fetchProfile(data.user.id);
      }
    } finally {
      set({ loading: false });
    }
  },

  signUp: async (email, password) => {
    set({ loading: true });
    try {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error('Erreur lors de la création du compte');
      set({ user: data.user });
      return { userId: data.user.id };
    } finally {
      set({ loading: false });
    }
  },

  // Retourne l'URL OAuth à ouvrir dans le navigateur
  signInWithOAuth: async (provider) => {
    set({ loading: true });
    try {
      const redirectUrl = AuthSession.makeRedirectUri({
        scheme: 'facturia',
        path: 'auth/callback',
      });

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;
      return data; // { url, provider }
    } catch (e) {
      throw e;
    } finally {
      set({ loading: false });
    }
  },

  // Appeler quand l'app reçoit le deep link après OAuth
  handleOAuthCallback: async (url: string) => {
    try {
      // Extraire les tokens du fragment (#access_token=...&refresh_token=...)
      const fragment = url.includes('#') ? url.split('#')[1] : url.split('?')[1] || '';
      const params = new URLSearchParams(fragment);
      const access_token = params.get('access_token');
      const refresh_token = params.get('refresh_token');

      if (access_token && refresh_token) {
        const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (error) throw error;
        if (data.user) {
          set({ user: data.user });
          await get().fetchProfile(data.user.id);
        }
      }
    } catch (e) {
      console.error('[authStore] handleOAuthCallback error:', e);
    }
  },

  signOut: async () => {
    await supabase.auth.signOut();
    set({ user: null, profile: null });
    useDataStore.getState().clearData();
  },

  fetchProfile: async (userId) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error && error.code !== 'PGRST116') {
      console.error('[authStore] fetchProfile error:', error);
      return;
    }
    if (data) set({ profile: data });
  },

  updateProfile: async (updates) => {
    const { user } = get();
    if (!user) throw new Error('Non authentifié');

    const { data, error } = await supabase
      .from('profiles')
      .upsert({ id: user.id, email: user.email, ...updates, updated_at: new Date().toISOString() })
      .select()
      .single();

    if (error) throw error;
    if (data) set({ profile: data });
  },
}));
