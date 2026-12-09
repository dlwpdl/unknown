import { useLanguage } from '@/hooks/use-language';
import { Pressable } from '@/components/analytics-controls';
import { SymbolView } from '@/components/symbol-view';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ClayBoxFill, useClayBox } from '@/components/clay';
import { Depth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { MEMBERSHIP_LIMITS, type MembershipSnapshot } from '@/lib/membership';

type Kind = 'meetup' | 'conversation';
const tierNames = { free: '베이직', plus: '플러스', pro: '프로', premium: '프리미엄', admin: '관리자' };
// 서버 한도가 바뀌면 여기서 같이 따라간다. 표에 없는 값은 숫자를 지어내지 않고 '확인 필요'로 둔다.
const knownLimits = (kind: Kind): number[] => (['free', 'plus', 'pro', 'premium'] as const)
  .map((tier) => MEMBERSHIP_LIMITS[tier][kind === 'meetup' ? 'meetups' : 'conversations'])
  .filter((limit) => limit !== null);

export function relationshipSlotData(membership: MembershipSnapshot | null, kind: Kind) {
  if (!membership) return null;
  const [active, locked, available, limit, unlocks] = kind === 'meetup'
    ? [membership.meetupsUsed, membership.meetupSlotsLocked, membership.meetupSlotsAvailable, membership.meetupLimit, membership.meetupUnlocksAt] as const
    : [membership.conversationsUsed, membership.conversationSlotsLocked, membership.conversationSlotsAvailable, membership.conversationLimit, membership.conversationUnlocksAt] as const;
  if (typeof available !== 'number' || typeof limit !== 'number'
    || ![active, locked, available, limit].every((value) => Number.isInteger(value) && value >= 0)
    || !(knownLimits(kind).includes(limit) || (kind === 'meetup' && membership.billingPolicyVersion !== 2 && [2, 4, 7].includes(limit)))
    || available !== Math.max(0, limit - active - locked)) return null;
  const unlockAt = locked > 0 ? unlocks?.filter((value) => Number.isFinite(Date.parse(value))).sort((a, b) => Date.parse(a) - Date.parse(b))[0] : undefined;
  return { active, locked, available, limit, unlockAt, overLimit: active + locked > limit };
}

export function RelationshipSlotCard({ kind, membership, loading = false, onMembershipPress }: {
  kind: Kind; membership: MembershipSnapshot | null; loading?: boolean; onMembershipPress?: () => void;
}) {
  const { tr, t } = useLanguage();
  const theme = useTheme(), clayBox = useClayBox();
  const data = relationshipSlotData(membership, kind);
  const title = tr(kind === 'meetup' ? '모임 자리' : '1:1 대화 자리');
  const unknown = tr(loading ? '자리를 확인하고 있어요' : '자리 정보를 다시 확인해 주세요');
  const showLock = kind === 'conversation' || !!data?.locked;
  const summary = data
    ? tr('{0}, 전체 {1}개 중 남은 자리 {2}개, 사용 중 {3}개{4}.{5}', title, data.limit, data.available, data.active, showLock ? tr(', 24시간 잠금 {0}개', data.locked) : '', data.unlockAt ? ` ${t.chat.slotUnlock(data.unlockAt)}` : '')
    : tr('{0}, {1}', title, unknown);
  const colors = { active: theme.accent, locked: theme.navy };

  return <View style={[styles.card, clayBox ? styles.clayCard : [Depth.card, { backgroundColor: theme.card, borderColor: theme.line }]]}>
    {clayBox && <ClayBoxFill kind="tile" />}
    <View style={styles.content}>
      <View style={styles.header}>
        <ThemedText type="smallBold">{title}</ThemedText>
        {membership && <View style={[styles.tier, { backgroundColor: theme.backgroundElement }]}><ThemedText type="small" themeColor="textSecondary">{tr(tierNames[membership.tier])}</ThemedText></View>}
      </View>
      <View accessible accessibilityRole="image" accessibilityLabel={summary} accessibilityState={{ busy: loading && !data }} accessibilityLiveRegion="polite">
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
          <View style={styles.remaining}>
            <View style={styles.numberRow}><ThemedText style={[styles.number, { color: data?.available ? theme.accent : theme.text }]}>{data ? data.available : '—'}</ThemedText><ThemedText type="smallBold">{tr("자리 남음")}</ThemedText></View>
            <ThemedText type="small" themeColor="textSecondary">{data ? tr("전체 {0}자리", (data.limit)) : loading ? tr("확인 중") : tr("확인 필요")}</ThemedText>
          </View>
          <View style={[styles.track, { backgroundColor: theme.line }]}>
            {data && <>
              <View style={{ width: `${Math.min(data.active, data.limit) / data.limit * 100}%`, backgroundColor: theme.accent }} />
              <View style={{ width: `${Math.min(data.locked, Math.max(0, data.limit - data.active)) / data.limit * 100}%`, backgroundColor: theme.navy }} />
            </>}
          </View>
          {data ? <View style={styles.legend}>
            {([['active', tr("사용 중"), data.active], ['locked', tr("24h 잠금"), data.locked]] as const).filter(([state]) => state !== 'locked' || showLock).map(([state, label, count]) => <View key={state} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: colors[state] }]} /><ThemedText type="small" themeColor="textSecondary">{label}</ThemedText><ThemedText type="smallBold" style={styles.tabular}>{count}</ThemedText>
            </View>)}
          </View> : <ThemedText type="small" themeColor="textSecondary">{unknown}</ThemedText>}
          {data?.unlockAt && <View style={styles.unlock}><SymbolView name={{ ios: 'clock', android: 'schedule', web: 'schedule' }} size={14} tintColor={theme.navy} /><ThemedText type="small" themeColor="navy" style={styles.flex}>{t.chat.slotUnlock(data.unlockAt)}</ThemedText></View>}
        </View>
      </View>
      {data?.overLimit && <ThemedText type="small" themeColor="textSecondary">{tr("지금 한도보다 자리를 더 쓰고 있어요. 이미 맺은 관계는 그대로예요.")}</ThemedText>}
    </View>
    {onMembershipPress && (clayBox ? <View style={styles.clayFoot}><View style={[styles.clayLine, { backgroundColor: theme.line }]} /><Pressable analyticsId="components_relationship-slot-card.pressable.1" accessibilityRole="button" onPress={onMembershipPress} style={({ pressed }) => [styles.action, clayBox ? { borderTopWidth: 0, backgroundColor: 'transparent' } : { borderTopColor: theme.line, backgroundColor: theme.background }, { opacity: pressed ? 0.65 : 1 }]}>
      <ThemedText type="smallBold" themeColor="accent" style={styles.flex}>{tr("멤버십과 모임 자리 보기")}</ThemedText><View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden><SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={16} tintColor={theme.accent} /></View>
    </Pressable></View> : <Pressable analyticsId="components_relationship-slot-card.pressable.1" accessibilityRole="button" onPress={onMembershipPress} style={({ pressed }) => [styles.action, clayBox ? { borderTopWidth: 0, backgroundColor: 'transparent' } : { borderTopColor: theme.line, backgroundColor: theme.background }, { opacity: pressed ? 0.65 : 1 }]}>
      <ThemedText type="smallBold" themeColor="accent" style={styles.flex}>{tr("멤버십과 모임 자리 보기")}</ThemedText><View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden><SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={16} tintColor={theme.accent} /></View>
    </Pressable>)}
  </View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12 },
  clayCard: { backgroundColor: 'transparent', borderColor: 'transparent', overflow: 'visible' },
  clayFoot: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16, overflow: 'hidden' },
  clayLine: { height: StyleSheet.hairlineWidth, marginHorizontal: Spacing.three },
  content: { padding: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  tier: { borderRadius: 6, paddingHorizontal: Spacing.two, paddingVertical: Spacing.half },
  remaining: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, marginBottom: Spacing.two },
  numberRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: Spacing.two },
  number: { fontSize: 24, lineHeight: 32, fontWeight: 700, fontVariant: ['tabular-nums'] },
  track: { flexDirection: 'row', height: Spacing.two, borderRadius: Spacing.one, overflow: 'hidden', marginBottom: Spacing.two },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.one },
  legendItem: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.one },
  dot: { width: Spacing.one, height: Spacing.one, borderRadius: Spacing.half },
  tabular: { fontVariant: ['tabular-nums'] },
  unlock: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, marginTop: Spacing.two },
  flex: { flexShrink: 1 },
  action: { minHeight: 44, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderTopWidth: 1, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
});
