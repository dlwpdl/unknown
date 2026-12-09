import { StyleSheet, View } from 'react-native';
import Reanimated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { dollars } from '@/lib/city-services';

/** Where a price sits on the low–high bar, 0–100; one shared price sits in the middle. */
export const rangePercent = (value: number, low: number, high: number) => high > low ? (value - low) / (high - low) * 100 : 50;

/**
 * The price compare's spread (owner 2026-12-09 "최저가격부터 최고가격 범위 … 그래프로 중위값"): a low–high bar, one dot per business and a line at the median.
 * `prices` are one item's fresh prices in one unit, low to high.
 */
export function PriceRange({ prices, median }: { prices: number[]; median: number }) {
  const theme = useTheme(), { tr } = useLanguage(), reducedMotion = useReducedMotion();
  const low = prices[0], high = prices[prices.length - 1], at = (value: number) => `${rangePercent(value, low, high)}%` as const;
  const middle = dollars(Math.round(median));
  return <Reanimated.View entering={reducedMotion ? undefined : FadeInDown.duration(220)} accessible accessibilityLiveRegion="polite"
    accessibilityLabel={tr('가격 범위, 최저 {0}, 중간 {1}, 최고 {2}, {3}곳', dollars(low), middle, dollars(high), prices.length)}
    style={[styles.box, { backgroundColor: theme.card, borderColor: theme.line }]}>
    <View style={styles.top}>
      <ThemedText type="smallBold" style={styles.flex}>{tr('가격 범위 · {0}곳', prices.length)}</ThemedText>
      <ThemedText type="caption" themeColor="textSecondary">{tr('중간')} <ThemedText type="menu" style={{ color: theme.accent }}>{middle}</ThemedText></ThemedText>
    </View>
    <View style={styles.track}>
      <View style={[styles.bar, { backgroundColor: theme.backgroundElement }]} />
      <View style={[styles.median, { left: at(median), backgroundColor: theme.accent }]} />
      {prices.map((price, index) => <View key={index} style={[styles.dot, { left: at(price), backgroundColor: theme.card, borderColor: theme.textSecondary }]} />)}
    </View>
    <View style={styles.ends}>
      <ThemedText type="caption" themeColor="textSecondary">{tr('최저')} <ThemedText type="smallBold">{dollars(low)}</ThemedText></ThemedText>
      <ThemedText type="caption" themeColor="textSecondary">{tr('최고')} <ThemedText type="smallBold">{dollars(high)}</ThemedText></ThemedText>
    </View>
  </Reanimated.View>;
}

const DOT = 14;
const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 6 },
  top: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }, flex: { flex: 1, minWidth: 0 },
  // The dots' half width on each side keeps the end dots inside the card.
  track: { height: 24, marginHorizontal: DOT / 2, justifyContent: 'center' },
  bar: { position: 'absolute', left: -DOT / 2, right: -DOT / 2, height: 6, borderRadius: 3 },
  median: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1, borderRadius: 1 },
  dot: { position: 'absolute', width: DOT, height: DOT, marginLeft: -DOT / 2, borderRadius: DOT / 2, borderWidth: 2 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
});
