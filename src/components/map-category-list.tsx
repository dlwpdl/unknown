import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Pressable, ScrollView } from '@/components/analytics-controls';
import { CategoryIcon } from '@/components/category-icon';
import { DragSheet } from '@/components/drag-sheet';
import { SectionLabel } from '@/components/list-card';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useInteractionFeedback } from '@/lib/interaction-feedback';

export type CategoryRow = { id: string; label: string; count?: number; selected: boolean; onPick: () => void };
export type CategoryGroup = { id: string; label: string; art: string; rows: CategoryRow[] };

/** The map's categories as a list, beside the chips (owner 2026-12-09): two panes on a wide screen, one grouped list on a phone. A pick does what its chip does. */
export function MapCategoryList({ visible, groups, onClose }: { visible: boolean; groups: CategoryGroup[]; onClose: () => void }) {
  const theme = useTheme(), { tr } = useLanguage(), { play } = useInteractionFeedback();
  const { width, height } = useWindowDimensions(), wide = width >= 600;
  const [openId, setOpenId] = useState<string | null>(null);
  const group = groups.find(value => value.id === openId) ?? groups.find(value => value.rows.some(row => row.selected)) ?? groups[0];
  const pick = (row: CategoryRow) => { play('selection'); row.onPick(); onClose(); };
  const row = (value: CategoryRow) => <Pressable key={value.id} analyticsId="discovery.subcategory" accessibilityRole="button" accessibilityState={{ selected: value.selected }}
    accessibilityLabel={value.count === undefined ? value.label : tr('{0}, {1}곳', value.label, value.count)} onPress={() => pick(value)}
    style={({ pressed }) => [styles.row, { borderBottomColor: theme.line }, pressed && { backgroundColor: theme.backgroundSelected }]}>
    <ThemedText type="smallBold" numberOfLines={1} style={[styles.flex, value.selected && { color: theme.accent }]}>{value.label}</ThemedText>
    {value.count !== undefined && <ThemedText type="small" themeColor="textSecondary">{tr('{0}곳', value.count)}</ThemedText>}
    {value.selected && <ThemedText type="smallBold" style={{ color: theme.accent }}>✓</ThemedText>}
  </Pressable>;
  return <DragSheet visible={visible} onClose={onClose} title={tr('카테고리 목록')}>
    {wide && group ? <View style={[styles.panes, { height: Math.min(height * 0.62, 560) }]}>
      <ScrollView analyticsId="discovery.filter" style={[styles.left, { borderRightColor: theme.line }]}>
        {groups.map(value => {
          const on = value.id === group.id;
          return <Pressable key={value.id} analyticsId="discovery.filter" accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={value.label}
            onPress={() => { play('selection'); setOpenId(value.id); }}
            style={({ pressed }) => [styles.mid, (on || pressed) && { backgroundColor: theme.backgroundSelected }]}>
            <CategoryIcon id={value.art} play={0} size={28} />
            <ThemedText type="smallBold" numberOfLines={1} style={[styles.flex, on && { color: theme.accent }]}>{value.label}</ThemedText>
          </Pressable>;
        })}
      </ScrollView>
      <ScrollView analyticsId="discovery.subcategory" style={styles.flex}>{group.rows.map(row)}</ScrollView>
    </View>
    : <ScrollView analyticsId="discovery.subcategory" style={{ maxHeight: height * 0.7 }}>
      {groups.map(value => <View key={value.id}><SectionLabel>{value.label}</SectionLabel>{value.rows.map(row)}</View>)}
    </ScrollView>}
  </DragSheet>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  panes: { flexDirection: 'row' },
  left: { flexGrow: 0, width: 220, borderRightWidth: StyleSheet.hairlineWidth },
  mid: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 10 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
