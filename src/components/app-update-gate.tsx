import { useLanguage } from '@/hooks/use-language';
import { createClient } from '@supabase/supabase-js';
import * as Application from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Image, Linking, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LaunchMoment } from '@/components/launch-moment';
import { RaisedActionButton } from '@/components/raised-action-button';
import { ThemedText } from '@/components/themed-text';
import { Typography } from '@/constants/design-system';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { requiresAppUpdate } from '@/lib/app-update';
import { noteTouch } from '@/lib/behavior-analytics';
import { markLaunchSettled } from '@/lib/launch-state';
import { useInteractionFeedback } from '@/lib/interaction-feedback';

// Public policy must not wait on a saved login session or token refresh.
const releasePolicyClient = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: { storageKey: 'gling-release-policy', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

// Debug binaries reload current source without changing their installed build number.
const build = __DEV__ || Constants.executionEnvironment === ExecutionEnvironment.StoreClient ? null : Application.nativeBuildVersion;
const storeUrl = Platform.OS === 'ios'
  ? 'https://apps.apple.com/app/id6809273242'
  : 'https://play.google.com/store/apps/details?id=com.dlwpdl.gling';
const storeName = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
const version = Application.nativeApplicationVersion;

export function AppUpdateGate({ children }: { children: ReactNode }) {
  const { tr } = useLanguage();
  const theme = useTheme();
  const { play } = useInteractionFeedback();
  const [status, setStatus] = useState<'checking' | 'allowed' | 'blocked'>(Platform.OS === 'web' || !build ? 'allowed' : 'checking');
  const [introDone, setIntroDone] = useState(Platform.OS === 'web');
  const [storeError, setStoreError] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => { if (status === 'blocked') void SplashScreen.hideAsync().catch(() => {}); }, [status]);
  useEffect(() => { if (introDone || status === 'blocked') markLaunchSettled(); }, [introDone, status]);

  const check = useCallback(async () => {
    if (Platform.OS === 'web' || !build) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const { data, error } = await releasePolicyClient.from('app_release_policy')
        .select('minimum_build').eq('platform', Platform.OS).abortSignal(controller.signal).maybeSingle();
      if (error || !data || !Number.isSafeInteger(data.minimum_build) || data.minimum_build < 0) throw error ?? new Error('Invalid release policy');
      if (request.current === controller) setStatus(requiresAppUpdate(build, data.minimum_build) ? 'blocked' : 'allowed');
    } catch {
      // Only an explicit published minimum blocks; an unreachable or malformed policy lets people in.
      if (request.current === controller) setStatus(current => current === 'blocked' ? current : 'allowed');
    } finally {
      clearTimeout(timeout);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !build) return;
    const initial = setTimeout(() => { void check(); }, 0);
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener('change', (next) => {
      // Keep the current screen visible during foreground revalidation.
      if (previous !== 'active' && next === 'active') void check();
      previous = next;
    });
    return () => { clearTimeout(initial); subscription.remove(); request.current?.abort(); request.current = null; };
  }, [check]);

  const intro = !introDone && status !== 'blocked';
  return <>
    <View style={styles.app} onTouchStart={() => noteTouch()} importantForAccessibility={intro ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={intro}>{children}</View>
    {intro && <LaunchMoment ready={status === 'allowed'} onComplete={() => setIntroDone(true)} />}
    <Modal visible={status === 'blocked'} animationType="fade" onRequestClose={() => {}}>
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        {/* Full screen, not a floating card: a card read as "loading" (owner pick A, 2026-12-07). */}
        <ScrollView contentContainerStyle={styles.top}>
          <Image source={require('@/assets/brand/gling-3d-app-icon.png')} style={styles.icon} accessible={false} importantForAccessibility="no" />
          <ThemedText accessibilityRole="header" style={Typography.screenTitle}>{tr("새 버전으로 업데이트해 주세요")}</ThemedText>
          <ThemedText themeColor="textSecondary">{tr("지금 쓰는 버전은 더 이상 지원하지 않아요. 업데이트하면 하던 그대로 이어서 쓸 수 있어요.")}</ThemedText>
        </ScrollView>
        <View style={styles.bottom}>
          {storeError && <View accessibilityLiveRegion="polite" style={[styles.error, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold">{tr("{0}를 열지 못했어요.", storeName)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{tr("한 번 더 눌러 보시고, 그래도 안 되면 {0}에서 '글링'을 검색해 주세요.", storeName)}</ThemedText>
          </View>}
          {/* Same id the old StateCard button sent, so the analytics server still accepts it. */}
          <RaisedActionButton analyticsId="components_state-card.pressable.1" label={tr("{0}에서 업데이트", storeName)} onPress={() => {
            play('selection');
            setStoreError(false);
            void Linking.openURL(storeUrl).catch(() => setStoreError(true));
          }} />
          {version && <ThemedText type="caption" themeColor="textSecondary" style={styles.version}>{tr("지금 버전 {0}", version)}</ThemedText>}
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  screen: { flex: 1 },
  top: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: Spacing.four, paddingTop: Spacing.six, gap: Spacing.three },
  icon: { width: 80, height: 80, borderRadius: 18 },
  bottom: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: Spacing.four, paddingBottom: Spacing.three, gap: Spacing.two },
  error: { borderRadius: 12, padding: Spacing.three, gap: Spacing.half },
  version: { textAlign: 'center' },
});
