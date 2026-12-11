import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/analytics-controls';
import { CategoryIcon } from '@/components/category-icon';
import { SymbolView } from '@/components/symbol-view';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/hooks/use-language';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { useInteractionFeedback } from '@/lib/interaction-feedback';

export type CategoryRow = { id: string; label: string; art?: string; count?: number; selected: boolean; onPick: () => void };
/** One kind: a `service` kind sits under 생활 서비스; a kind with no rows is checked straight from the top level through `all`. */
export type CategoryGroup = { id: string; label: string; art: string; service?: boolean; count?: number; all?: CategoryRow; rows: CategoryRow[] };

export const SERVICES_PATH = 'services';

/** The filter sheet's categories, one level at a time (owner 2026-12-11): 생활 서비스 → its kinds → services, a place kind → its tiles.
 *  `path` is the ids walked into; the sheet shows its conditions only at the top, so the sheet owns the path. */
/** `serviceTotal` counts each business once, though one can sit under several kinds. */
export function MapCategoryList({ groups, path, onPath, serviceTotal }: { groups: CategoryGroup[]; path: string[]; onPath: (path: string[]) => void; serviceTotal?: number }) {
  const theme = useTheme(), { tr } = useLanguage(), { play } = useInteractionFeedback(), reduced = useReducedMotion();
  const services = groups.filter(value => value.service), places = groups.filter(value => !value.service);
  const press = ({ pressed }: { pressed: boolean }) => pressed ? (reduced ? { opacity: 0.82 } : { transform: [{ scale: 0.97 }] }) : null;
  const go = (next: string[]) => { play('selection'); onPath(next); };
  const tap = (row: CategoryRow) => () => { play('selection'); row.onPick(); };
  // What is checked inside a kind stays visible on its row after stepping back out.
  const picked = (list: CategoryGroup[]) => list.flatMap(value => [...(value.all?.selected ? [value.all.label] : []), ...value.rows.filter(row => row.selected).map(row => row.label)]);

  const row = ({ id, label, art, count, kinds, chosen = [], onPress, checked }: { id: string; label: string; art: string; count?: number; kinds?: number; chosen?: string[]; onPress: () => void; checked?: boolean }) => {
    const leaf = checked !== undefined;
    const mark = chosen.length > 1 ? tr('{0} 외 {1}개', chosen[0], chosen.length - 1) : chosen[0] ?? '';
    const rest = [kinds ? tr('{0}종류', kinds) : '', count !== undefined ? tr('{0}곳', count) : ''].filter(Boolean).join(' · ');
    return <Pressable key={id} analyticsId="discovery.filter" accessibilityRole={leaf ? 'checkbox' : 'button'} accessibilityState={leaf ? { checked } : undefined}
      accessibilityLabel={[label, mark, rest].filter(Boolean).join(', ')} onPress={onPress} style={state => [styles.row, { borderBottomColor: theme.line }, press(state)]}>
      <CategoryIcon id={art} play={0} size={40} />
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={1} style={checked ? { color: theme.accent } : null}>{label}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
          {!!mark && <ThemedText type="caption" style={[styles.bold, { color: theme.accent }]}>{mark}{rest ? ' · ' : ''}</ThemedText>}{rest}
        </ThemedText>
      </View>
      {leaf ? <View style={[styles.box, checked ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: theme.line }]}>
        {checked && <ThemedText type="micro" style={[styles.bold, { color: theme.accentInk }]}>✓</ThemedText>}
      </View> : <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={14} tintColor={theme.textSecondary} />}
    </Pressable>;
  };
  const kindRow = (value: CategoryGroup, at: string[]) => value.rows.length
    ? row({ id: value.id, label: value.label, art: value.art, count: value.count, kinds: value.rows.length, chosen: picked([value]), onPress: () => go([...at, value.id]) })
    : row({ id: value.id, label: value.label, art: value.art, count: value.count, checked: !!value.all?.selected, onPress: () => value.all && tap(value.all)() });

  const back = (label: string, to: string[], here: string[]) => <View style={styles.back}>
    <Pressable analyticsId="discovery.filter" accessibilityRole="button" accessibilityLabel={tr('뒤로, {0}', label)} onPress={() => go(to)} hitSlop={6} style={state => [styles.backButton, press(state)]}>
      <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} size={16} tintColor={theme.accent} />
      <ThemedText type="smallBold" numberOfLines={1} style={{ color: theme.accent }}>{label}</ThemedText>
    </Pressable>
    <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1} style={[styles.flex, styles.crumb]}>{here.join(' › ')}</ThemedText>
  </View>;

  const [first, second] = path;
  if (first === SERVICES_PATH && !second) return <View>
    {back(tr('필터'), [], [tr('생활 서비스')])}
    {services.map(value => kindRow(value, [SERVICES_PATH]))}
  </View>;
  const group = groups.find(value => value.id === (first === SERVICES_PATH ? second : first));
  if (group) return <View>
    {first === SERVICES_PATH ? back(tr('생활 서비스'), [SERVICES_PATH], [tr('생활 서비스'), group.label]) : back(tr('필터'), [], [group.label])}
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
      {group.rows.map(value => <View key={value.id} style={styles.cell}>
        <Pressable analyticsId="discovery.subcategory" accessibilityRole="checkbox" accessibilityState={{ checked: value.selected, selected: value.selected }}
          accessibilityLabel={value.count === undefined ? value.label : tr('{0}, {1}곳', value.label, value.count)} onPress={tap(value)}
          style={state => [styles.tile, value.selected && { backgroundColor: theme.backgroundSelected }, press(state)]}>
          <CategoryIcon id={value.art ?? group.art} play={0} size={46} />
          <ThemedText type="caption" numberOfLines={2} style={[styles.tileName, styles.bold, value.selected && { color: theme.accent }]}>{value.label}</ThemedText>
          {value.count !== undefined && <ThemedText type="caption" themeColor="textSecondary" style={styles.count}>{tr('{0}곳', value.count)}</ThemedText>}
          {value.selected && <View style={[styles.check, { backgroundColor: theme.accent }]}><ThemedText type="micro" style={[styles.bold, { color: theme.accentInk }]}>✓</ThemedText></View>}
        </Pressable>
      </View>)}
    </View>
  </View>;
  return <View>
    <ThemedText type="caption" themeColor="textSecondary">{tr('카테고리')}</ThemedText>
    {services.length > 0 && row({ id: SERVICES_PATH, label: tr('생활 서비스'), art: SERVICES_PATH, count: serviceTotal,
      kinds: services.length, chosen: picked(services), onPress: () => go([SERVICES_PATH]) })}
    {places.map(value => kindRow(value, []))}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '700' },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  box: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginBottom: 4 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, maxWidth: 160 },
  crumb: { textAlign: 'right' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  pill: { minHeight: 36, minWidth: 56, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 },
  cell: { width: '33.333%', padding: 3 },
  tile: { minHeight: 44, alignItems: 'center', gap: 2, paddingTop: 10, paddingHorizontal: 2, paddingBottom: 8, borderRadius: 14 },
  tileName: { textAlign: 'center', fontSize: 12, lineHeight: 16 },
  count: { fontVariant: ['tabular-nums'] },
  check: { position: 'absolute', top: 6, right: 6, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
