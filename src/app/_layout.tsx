import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setMarketRelay } from '../data/config';
import { loadWatch } from '../state/watch';
import { loadRecent } from '../state/recent';
import { useTheme } from '../ui/theme';
import { Text, View } from 'react-native';
import { startTrade } from '../trade';
import { useToast } from '../trade/useTrade';

setMarketRelay((Constants.expoConfig?.extra as any)?.marketRelay);

export default function Layout() {
  const theme = useTheme();
  useEffect(() => { loadWatch(); loadRecent(); startTrade().catch(() => {}); }, []);
  const toast = useToast();
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="search" options={{ animation: 'fade_from_bottom' }} />
        </Stack>
        {toast && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 18, right: 18, bottom: 120, alignItems: 'center' }}>
            <Text style={{ backgroundColor: theme.contrastBg, color: theme.contrastInk, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, fontSize: 13.5, overflow: 'hidden' }}>{toast}</Text>
          </View>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
