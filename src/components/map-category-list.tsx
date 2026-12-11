import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Pressable, ScrollView } from '@/components/analytics-controls';
import { CategoryIcon } from '@/components/category-icon';
import { DragSheet } from '@/components/drag-sheet';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/hooks/use-language';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { useInteractionFeedback } from '@/lib/interaction-feedback';

export type CategoryRow = { id: string; label: string; art?: string; count?: number; selected: boolean; onPick: () => void };
/** One kind in the left rail: `section` names the rail heading it sits under, `all` is its 전체 pill when it has one. */
export type CategoryGroup = { id: string; label: string; art: string; section: string; count?: number; all?: CategoryRow; rows: CategoryRow[] };

/** The map's categories in two panes on every screen (owner 2026-12-11): kinds with their 3D pictures on the left, the chosen kind's tiles on the right.
 *  A tile toggles and the sheet stays open, so several can be checked; a pick does what its chip does. */
export function MapCategoryList({ visible, groups, onClose }: { visible: boolean; groups: CategoryGroup[]; onClose: () => void }) {
  const theme = useTheme(), { tr } = useLanguage(), { play } = useInteractionFeedback(), reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const [openId, setOpenId] = useState<string | null>(null);
  const picked = (value: CategoryGroup) => !!value.all?.selected || value.rows.some(row => row.selected);
  const group = groups.find(value => value.id === openId) ?? groups.find(picked) ?? groups[0];
  const press = ({ pressed }: { pressed: boolean }) => pressed ? (reduced ? { opacity: 0.82 } : { transform: [{ scale: 0.96 }] }) : null;
  const tap = (row: CategoryRow) => () => { play('selection'); row.onPick(); };
  return <DragSheet visible={visible} onClose={onClose} title={tr('카테고리 목록')}>
    {group && <View style={[styles.panes, { height: Math.min(height * 0.66, 620), borderTopColor: theme.line }]}>
      <ScrollView analyticsId="discovery.filter" style={[styles.rail, { backgroundColor: theme.backgroundElement }]} contentContainerStyle={styles.railBody}>
        {groups.map((value, index) => {
          const on = value.id === group.id, heading = index === 0 || groups[index - 1].section !== value.section;
          return <View key={value.id}>
            {heading && <ThemedText type="micro" themeColor="textSecondary" style={styles.section}>{value.section}</ThemedText>}
            <Pressable analyticsId="discovery.filter" accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={picked(value) ? tr('{0}, 고른 항목 있음', value.label) : value.label} onPress={() => { play('selection'); setOpenId(value.id); }}
              style={state => [styles.kind, on && [styles.kindOn, { backgroundColor: theme.card }], press(state)]}>
              <CategoryIcon id={value.art} play={0} size={38} />
              <ThemedText type="micro" numberOfLines={2} style={[styles.kindName, { color: on ? theme.accent : theme.text }, on && styles.bold]}>{value.label}</ThemedText>
              {picked(value) && <View style={[styles.dot, { backgroundColor: theme.accent }]} />}
            </Pressable>
          </View>;
        })}
      </ScrollView>
      <ScrollView analyticsId="discovery.subcategory" style={styles.flex} contentContainerStyle={styles.body}>
        <View style={styles.head}>
          <CategoryIcon id={group.art} play={0} size={44} />
          <View style={styles.flex}>
            <ThemedText type="section" numberOfLines={1}>{group.label}</ThemedText>
            {group.count !== undefined && <ThemedText type="supporting" themeColor="textSecondary">{tr('비즈니스 {0}곳', group.count)}</ThemedText>}
          </View>
          {group.all && <Pressable analyticsId="discovery.subcategory" accessibilityRole="button" accessibilityState={{ selected: group.all.selected }}
            accessibilityLabel={group.all.label} onPress={tap(group.all)} hitSlop={4}
            style={state => [styles.pill, group.all!.selected ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: theme.line }, press(state)]}>
            <ThemedText type="label" style={{ color: group.all.selected ? theme.accentInk : theme.text }}>{tr('전체')}</ThemedText>
          </Pressable>}
        </View>
        <View style={styles.grid}>
          {group.rows.map(row => <View key={row.id} style={styles.cell}>
            <Pressable analyticsId="discovery.subcategory" accessibilityRole="checkbox" accessibilityState={{ checked: row.selected, selected: row.selected }}
              accessibilityLabel={row.count === undefined ? row.label : tr('{0}, {1}곳', row.label, row.count)} onPress={tap(row)}
              style={state => [styles.tile, row.selected && { backgroundColor: theme.backgroundSelected }, press(state)]}>
              <CategoryIcon id={row.art ?? group.art} play={0} size={46} />
              <ThemedText type="caption" numberOfLines={2} style={[styles.tileName, styles.bold, row.selected && { color: theme.accent }]}>{row.label}</ThemedText>
              {row.count !== undefined && <ThemedText type="caption" themeColor="textSecondary" style={styles.count}>{tr('{0}곳', row.count)}</ThemedText>}
              {row.selected && <View style={[styles.check, { backgroundColor: theme.accent }]}><ThemedText type="micro" style={[styles.bold, { color: theme.accentInk }]}>✓</ThemedText></View>}
            </Pressable>
          </View>)}
        </View>
      </ScrollView>
    </View>}
  </DragSheet>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '700' },
  panes: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  rail: { flexGrow: 0, width: 88 },
  railBody: { padding: 6, gap: 2, paddingBottom: 24 },
  section: { textAlign: 'center', paddingTop: 10, paddingBottom: 4 },
  kind: { minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: 2, borderRadius: 14 },
  kindOn: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  kindName: { textAlign: 'center', lineHeight: 14, fontSize: 11 },
  dot: { position: 'absolute', top: 6, right: 8, width: 7, height: 7, borderRadius: 4 },
  body: { paddingHorizontal: 12, paddingTop: 14, paddingBottom: 32 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  pill: { minHeight: 36, minWidth: 56, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 },
  cell: { width: '33.333%', padding: 3 },
  tile: { minHeight: 44, alignItems: 'center', gap: 2, paddingTop: 10, paddingHorizontal: 2, paddingBottom: 8, borderRadius: 14 },
  tileName: { textAlign: 'center', fontSize: 12, lineHeight: 16 },
  count: { fontVariant: ['tabular-nums'] },
  check: { position: 'absolute', top: 6, right: 6, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
