import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { DeviceEventEmitter, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScrollView } from '@/components/analytics-controls';
import { ClayBoxFill, useClayBox } from '@/components/clay';
import { RaisedActionButton } from '@/components/raised-action-button';
import { SymbolView } from '@/components/symbol-view';
import { ThemedText } from '@/components/themed-text';
import { Depth, Spacing } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { LOCATION_CONSENT_VERSION } from '@/lib/location';
import { NOTIFICATION_PREFERENCES_CHANGED, saveNotificationPreferences } from '@/lib/notification-preferences';
import { pushConfigured, pushPermissionGranted, pushPermissionUndetermined, registerPushDevice } from '@/lib/push-notifications';
import { signupPermissionRows } from '@/lib/signup-permissions';
import { supabase } from '@/lib/supabase';

// Right after the profile exists: one screen says why, then Continue opens the OS dialogs one after another.
// There is no skip button on purpose (App Review 5.1.1): declining happens in the OS dialog itself.
export function SignupPermissions({ userId, onDone }: { userId: string; onDone: () => void }) {
  const { t, tr } = useLanguage();
  const theme = useTheme();
  const clayBox = useClayBox();
  const { play } = useInteractionFeedback();
  const [rows, setRows] = useState<{ push: boolean; location: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useEffect(() => {
    let alive = true;
    const native = Platform.OS === 'ios' || Platform.OS === 'android';
    void Promise.all([
      pushConfigured ? pushPermissionGranted().catch(() => false) : false,
      pushConfigured ? pushPermissionUndetermined().catch(() => false) : false,
      native ? Location.getForegroundPermissionsAsync().catch(() => null) : null,
    ]).then(([pushGranted, pushUndetermined, location]) => {
      if (!alive) return;
      const next = signupPermissionRows({ pushConfigured, pushGranted, pushUndetermined, native: !!location,
        locationGranted: location?.granted ?? false, locationCanAskAgain: location?.canAskAgain ?? false });
      if (next.push || next.location) setRows(next);
      else done.current();
    });
    return () => { alive = false; };
  }, []);

  const proceed = async () => {
    if (!rows || busy) return;
    play('selection');
    setBusy(true);
    // Each half fails on its own: a missed permission never blocks getting into the app.
    if (rows.push) {
      try {
        if (await registerPushDevice(supabase, userId, true)) {
          const preferences = await saveNotificationPreferences(supabase, { push_enabled: true });
          DeviceEventEmitter.emit(NOTIFICATION_PREFERENCES_CHANGED, { userId, preferences });
        }
      } catch { /* Settings > Notifications can still turn it on. */ }
    }
    if (rows.location) {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.granted) await supabase.rpc('set_location_preference', { p_user_id: userId, p_enabled: true, p_version: LOCATION_CONSENT_VERSION });
      } catch { /* The nearby city card can still ask later. */ }
    }
    done.current();
  };

  if (!rows) return null;
  const title = rows.push && rows.location ? t.onboarding.permTitle.both : rows.push ? t.onboarding.permTitle.push : t.onboarding.permTitle.location;
  const card = [styles.card, clayBox ? styles.clayCard : [Depth.card, { backgroundColor: theme.card, borderColor: theme.line }]];
  return <SafeAreaView style={styles.safeArea}>
    <ScrollView analyticsId="components_signup-permissions.scrollview.1" contentContainerStyle={styles.content}>
      <ThemedText type="smallBold" style={{ color: theme.accent }}>{t.onboarding.permStep}</ThemedText>
      <View style={styles.copy}>
        <ThemedText type="title" style={styles.title}>{title}</ThemedText>
        <ThemedText themeColor="textSecondary">{t.onboarding.permBody}</ThemedText>
      </View>
      {rows.push && <View style={card}>
        {clayBox && <ClayBoxFill kind="tile" />}
        <View style={styles.heading}>
          <SymbolView name={{ ios: 'bell', android: 'notifications', web: 'notifications' }} size={24} tintColor={theme.accent} />
          <View style={styles.rowCopy}>
            <ThemedText style={styles.rowTitle}>{t.onboarding.permPushTitle}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t.onboarding.permPushBody}</ThemedText>
          </View>
        </View>
      </View>}
      {rows.location && <View style={card}>
        {clayBox && <ClayBoxFill kind="tile" />}
        <View style={styles.heading}>
          <SymbolView name={{ ios: 'location', android: 'near_me', web: 'near_me' }} size={24} tintColor={theme.accent} />
          <View style={styles.rowCopy}>
            <ThemedText style={styles.rowTitle}>{t.onboarding.permLocationTitle}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t.onboarding.permLocationBody}</ThemedText>
          </View>
        </View>
        {/* The consent text set_location_preference records (version LOCATION_CONSENT_VERSION), shown as reviewed. */}
        <ThemedText type="small" themeColor="textSecondary">{tr("동의하면 로그인과 글·모임 작성 때만 위치를 한 번 확인해요. 다른 회원에게는 선택한 도시만 공개돼요.")}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{tr("좌표·정확도·측정 시각은 안전하게 운영하려고 30일 동안 보관하고, 권한 있는 관리자만 볼 수 있어요. 설정에서 공유를 끄고 기록을 지울 수 있어요.")}</ThemedText>
      </View>}
      <View style={styles.actions}>
        <RaisedActionButton analyticsId="components_signup-permissions.continue" label={t.onboarding.permContinue} busy={busy} disabled={busy} onPress={() => void proceed()} />
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.four, paddingBottom: Spacing.five },
  copy: { gap: Spacing.two },
  title: { fontSize: 32, lineHeight: 39, fontWeight: 700 },
  card: { padding: Spacing.three, gap: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  clayCard: { borderColor: 'transparent', overflow: 'visible' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  rowCopy: { flex: 1, gap: Spacing.one },
  rowTitle: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  actions: { gap: Spacing.two },
});
