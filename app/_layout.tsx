// app/_layout.tsx
import { useEffect, useState } from 'react';
import { Slot, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Silkscreen_400Regular,
  Silkscreen_700Bold,
} from '@expo-google-fonts/silkscreen';
import { AuthProvider, useAuth } from '../src/AuthContext';
import { BootScreen } from '../src/components/boot-screen';
import { LevelUpModal } from '../src/components/level-up-modal';

// Keep the native splash up until the JS boot screen is ready to take over.
SplashScreen.preventAutoHideAsync();

// Minimum time the branded boot screen stays visible so its loading log is
// readable even when auth resolves instantly.
const MIN_BOOT_MS = 2200;

function RootNavigation() {
  const { user, initializing } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), MIN_BOOT_MS);
    return () => clearTimeout(t);
  }, []);

  const booting = initializing || !minElapsed;

  useEffect(() => {
    if (booting) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!user && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (user && inAuthGroup) {
      router.replace('/(tabs)/map');
    }
  }, [user, booting, segments]);

  if (booting) return <BootScreen />;
  return (
    <>
      <Slot />
      <LevelUpModal />
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Silkscreen_400Regular, Silkscreen_700Bold });

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync();
  }, [fontsLoaded]);

  if (!fontsLoaded) return null; // native splash remains visible

  return (
    <AuthProvider>
      <RootNavigation />
    </AuthProvider>
  );
}
