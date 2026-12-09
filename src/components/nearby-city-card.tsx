import { useLanguage } from '@/hooks/use-language';
import { Pressable } from '@/components/analytics-controls';
import { Linking, StyleSheet, View } from 'react-native';
import { ConfirmSheet } from '@/components/confirm-sheet';
import { useEffect, useRef, useState } from 'react';
import { SymbolView } from '@/components/symbol-view';
import { ClayBoxFill, ClayPillFill, useClay, useClayBox } from '@/components/clay';
import { ThemedText } from '@/components/themed-text';
import { Depth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { type LocationFix } from '@/lib/location';
import { useCommunityLocation } from '@/lib/location-provider';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { CITIES } from '@/lib/mock';
import { animateLayout } from '@/components/disclosure';
import { useReducedMotion } from 'react-native-reanimated';

export function NearbyCityCard({ onSelect, onChooseCity, onFix, settings = false }: {
  onSelect?: (id: string) => void;
  onChooseCity?: () => void;
  onFix?: (fix: (LocationFix & { userId: string }) | null) => void;
  settings?: boolean;
}) {
  const { tr } = useLanguage();
  const theme = useTheme(), clay = useClay(), clayBox = useClayBox();
  const { play } = useInteractionFeedback();
  const reducedMotion = useReducedMotion();
  const location = useCommunityLocation();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const recommended = CITIES.find((city) => city.id === location.cityId);
  const disabled = location.busy || !location.ready;
  return <View style={[styles.card, clayBox ? styles.clayCard : [Depth.card, { backgroundColor: theme.card, borderColor: theme.line }]]}>
    {clayBox && <ClayBoxFill kind="tile" />}
    <View style={styles.heading}>
      <SymbolView name={{ ios: 'location', android: 'near_me', web: 'near_me' }} size={24} tintColor={theme.accent} />
      <View style={styles.copy}>
        <ThemedText style={styles.title}>{tr("내 주변 소식")}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{tr("GPS로 가까운 도시와 주변 동네를 찾아요.")}</ThemedText>
      </View>
      <Pressable analyticsId="components_nearby-city-card.pressable.1" accessibilityRole="button" accessibilityLabel={tr("위치 이용 안내")} accessibilityState={{ expanded: detailsOpen }} aria-expanded={detailsOpen}
        onPress={() => { play('selection'); animateLayout(reducedMotion); setDetailsOpen(value => !value); }} style={({ pressed }) => [styles.disclosure, pressed && styles.pressed]}>
        <SymbolView name={{ ios: detailsOpen ? 'chevron.up' : 'info.circle', android: detailsOpen ? 'expand_less' : 'info', web: detailsOpen ? 'expand_less' : 'info' }} size={20} tintColor={theme.textSecondary} />
      </Pressable>
    </View>
    {detailsOpen && <View style={[styles.details, { borderColor: theme.line }]}>
      <ThemedText type="small" themeColor="textSecondary">{tr("직접 골라 저장한 지역을 먼저 보여 드려요. 위치 공유를 켜지 않아도 도시는 직접 고를 수 있어요.")}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">{tr("동의하면 로그인과 글·모임 작성 때만 위치를 한 번 확인해요. 다른 회원에게는 선택한 도시만 공개돼요.")}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">{tr("좌표·정확도·측정 시각은 안전하게 운영하려고 30일 동안 보관하고, 권한 있는 관리자만 볼 수 있어요. 설정에서 공유를 끄고 기록을 지울 수 있어요.")}</ThemedText>
    </View>}
    {!!location.message && <ThemedText type="small" accessibilityLiveRegion="polite">{tr(location.message)}</ThemedText>}
    {recommended && onSelect && <Pressable analyticsId="components_nearby-city-card.pressable.2" accessibilityRole="button" onPress={() => { play('selection'); onSelect(recommended.id); }} style={({ pressed }) => [styles.button, clay && styles.clayButton, pressed && styles.pressed]}>
      {clay && <ClayPillFill kind="white" />}
      <ThemedText type="smallBold" style={{ color: clay ? theme.text : theme.accent }}>{tr('{0} 소식 보기', tr(recommended.name))}</ThemedText>
    </Pressable>}
    <View style={styles.actions}>
      <Pressable analyticsId="components_nearby-city-card.pressable.3" accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled, busy: location.busy }}
        onPress={() => {
          play('selection');
          if (location.permissionOff) { void Linking.openSettings().catch(() => {}); return; }
          if (!location.enabled && !detailsOpen) { animateLayout(reducedMotion); setDetailsOpen(true); return; }
          void location.capture(true).then((fix) => { if (active.current) onFix?.(fix); });
        }}
        style={({ pressed }) => [styles.primary, clay && styles.clayButton, { backgroundColor: clay ? 'transparent' : theme.backgroundElement, opacity: disabled ? 0.5 : 1 }, pressed && styles.pressed]}>
        {clay && <ClayPillFill kind="cta" />}
        <ThemedText type="smallBold" style={{ color: clay ? theme.accentInk : theme.accent }}>{location.busy ? tr("위치 확인 중…") : location.permissionOff ? tr("기기 설정 열기") : location.enabled ? tr("위치 다시 확인") : detailsOpen ? tr("동의하고 찾기") : tr("내 위치로 찾기")}</ThemedText>
      </Pressable>
      {onChooseCity && <Pressable analyticsId="components_nearby-city-card.pressable.4" accessibilityRole="button" onPress={() => { play('selection'); onChooseCity(); }} style={({ pressed }) => [styles.button, clay && styles.clayButton, pressed && styles.pressed]}>
        {clay && <ClayPillFill kind="white" />}
        <ThemedText type="smallBold" themeColor={clay ? undefined : 'textSecondary'}>{tr("직접 선택")}</ThemedText>
      </Pressable>}
    </View>
    {/* Deleting the history cannot be undone, so it reads as a danger action and asks first (QA A-set-02). */}
    {settings && location.enabled && <Pressable analyticsId="components_nearby-city-card.pressable.5" accessibilityRole="button" disabled={location.busy} accessibilityState={{ disabled: location.busy }}
      onPress={() => { play('selection'); setConfirmOff(true); }} style={({ pressed }) => [styles.button, styles.dangerButton, pressed && styles.pressed]}>
      <ThemedText type="smallBold" style={{ color: theme.danger }}>{tr("위치 공유 끄고 기록 삭제")}</ThemedText>
    </Pressable>}
    {settings && <ConfirmSheet visible={confirmOff} onClose={() => setConfirmOff(false)} title={tr("위치 공유를 끄고 기록을 지울까요?")}
      body={tr("저장된 위치 기록을 지우면 되돌릴 수 없어요. 도시는 계속 직접 고를 수 있어요.")}
      confirmId="components_nearby-city-card.pressable.5" confirmLabel={tr("끄고 지우기")} busy={location.busy}
      onConfirm={() => { play('warning'); void location.disable().finally(() => { if (active.current) setConfirmOff(false); }); }} />}
  </View>;
}
const styles = StyleSheet.create({
  clayCard: { borderColor: 'transparent', overflow: 'visible' },
  card: { padding: Spacing.three, gap: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  copy: { flex: 1, gap: Spacing.one }, title: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  disclosure: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  details: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, gap: Spacing.two },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.three },
  primary: { minHeight: 44, borderRadius: 8, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, justifyContent: 'center' },
  clayButton: { overflow: 'visible', paddingHorizontal: 18 }, button: { minHeight: 44, justifyContent: 'center' }, pressed: { opacity: 0.65 },
  dangerButton: { alignSelf: 'flex-start' },
});
