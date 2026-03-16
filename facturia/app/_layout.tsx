import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useAuthStore } from '../stores/authStore';
import { exchangeStripeCode } from '../lib/api';

SplashScreen.preventAutoHideAsync();

// Nécessaire pour fermer automatiquement le navigateur OAuth
WebBrowser.maybeCompleteAuthSession();

export default function RootLayout() {
  const { initialized, initialize, handleOAuthCallback, updateProfile } = useAuthStore();

  useEffect(() => {
    initialize().then(() => SplashScreen.hideAsync());
  }, []);

  // Écouter les deep links (retour après connexion Google/Apple)
  useEffect(() => {
    Linking.getInitialURL().then((url) => {
      if (url?.includes('auth/callback') || url?.includes('expo-auth-session')) handleOAuthCallback(url);
    });

    const subscription = Linking.addEventListener('url', async ({ url }) => {
      if (url?.includes('auth/callback') || url?.includes('expo-auth-session')) {
        handleOAuthCallback(url);
      } else if (url?.includes('stripe-connect')) {
        const parsed = Linking.parse(url);
        const code = parsed.queryParams?.code as string | undefined;
        if (code) {
          try {
            const { stripe_account_id } = await exchangeStripeCode(code);
            await updateProfile({ stripe_account_id } as any);
          } catch (e) {
            console.error('[stripe-connect] Erreur:', e);
          }
        }
      }
    });

    return () => subscription?.remove();
  }, []);

  if (!initialized) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(app)" />
      </Stack>
    </GestureHandlerRootView>
  );
}
