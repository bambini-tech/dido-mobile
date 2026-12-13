import React, { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setMarketRelay } from '../data/config';
import { loadWatch } from '../state/watch';
import { loadRecent } from '../state/recent';
import { useTheme } from '../ui/theme';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { installCrashCatcher, clearCrash, useCrash } from '../state/crash';
import { startTrade } from '../trade';
import { useToast, useWallet } from '../trade/useTrade';
import { joinWallets } from '../state/book';

installCrashCatcher();
setMarketRelay((Constants.expoConfig?.extra as any)?.marketRelay);

export default function Layout() {
  const theme = useTheme();
  useEffect(() => { loadWatch(); loadRecent(); startTrade().catch(() => {}); }, []);
  /* Every connected wallet joins the portfolio wherever it was connected
     (the trade sheet, the token page, the portfolio): an EVM wallet and the
     Solana one beside it read as one book. */
  const wallet = useWallet();
  useEffect(() => { if (wallet) joinWallets([wallet.address, wallet.sol]); }, [wallet && wallet.address, wallet && wallet.sol]);
  const toast = useToast();
  const crash = useCrash();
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
          <Stack.Screen name="field" options={{ animation: 'fade' }} />
          <Stack.Screen name="portfolio" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="history" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="wallet/[address]" options={{ animation: 'slide_from_right' }} />
        </Stack>
        {toast && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 18, right: 18, bottom: 120, alignItems: 'center' }}>
            <Text style={{ backgroundColor: theme.contrastBg, color: theme.contrastInk, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, fontSize: 13.5, overflow: 'hidden' }}>{toast}</Text>
          </View>
        )}
        {crash && (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(10,10,10,.94)', paddingTop: 70, paddingHorizontal: 20, paddingBottom: 40 }}>
            <Text style={{ color: theme.ink, fontSize: 17, fontWeight: '700' }}>{crash.earlier ? 'DiDo closed with an error last time' : 'Something in DiDo broke'}</Text>
            <Text style={{ color: theme.mute, fontSize: 13, marginTop: 6, lineHeight: 19 }}>A screenshot of this is the bug report. {new Date(crash.at).toLocaleString()}</Text>
            <ScrollView style={{ marginTop: 16, flexGrow: 0, maxHeight: 420 }}>
              <Text selectable style={{ color: theme.ink, fontFamily: theme.mono, fontSize: 13 }}>{crash.msg}</Text>
              {!!crash.stack && <Text selectable style={{ color: theme.faint, fontFamily: theme.mono, fontSize: 10, marginTop: 10 }}>{crash.stack}</Text>}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
              <Pressable onPress={() => { clearCrash(); try { router.dismissTo('/'); } catch {} }} style={{ borderRadius: 18, borderWidth: 1, borderColor: theme.hair, paddingHorizontal: 16, height: 36, justifyContent: 'center' }}>
                <Text style={{ color: theme.ink, fontSize: 14 }}>Go home</Text>
              </Pressable>
              <Pressable onPress={clearCrash} style={{ borderRadius: 18, borderWidth: 1, borderColor: theme.hair, paddingHorizontal: 16, height: 36, justifyContent: 'center' }}>
                <Text style={{ color: theme.ink, fontSize: 14 }}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
