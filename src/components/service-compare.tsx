import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';

import { Pressable, ScrollView } from '@/components/analytics-controls';
import { SectionLabel, Tag } from '@/components/list-card';
import { DragSheet } from '@/components/drag-sheet';
import { RaisedActionButton } from '@/components/raised-action-button';
import { SelectionChip } from '@/components/selection-chip';
import { ThemedText } from '@/components/themed-text';
import { ControlStyles } from '@/constants/design-system';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { ADMISSION_MIDS, ADMISSION_SUB, SERVICE_MIDS, bestPrice, compareServices, lastSeason, priceLabel, dollars, seasonChange, serviceCounts, serviceItems, servicesIn, unitLabel, itemKey, type CityService, type ServicePrice, type ServiceSort } from '@/lib/city-services';
import { useInteractionFeedback } from '@/lib/interaction-feedback';

// 생활 서비스 (1.8.1, owner 2026-12-07): the map's price compare for service businesses. No business can pay for a place in it.
export const serviceMidOf = (sub: string) => [...SERVICE_MIDS, ...ADMISSION_MIDS].find(mid => mid.subs.some(value => value.id === sub));
/** The busiest sub of a mid (or of the whole city), where the compare opens. */
export function firstServiceSub(services: CityService[], mid?: string) {
  const counts = serviceCounts(services);
  return SERVICE_MIDS.filter(value => !mid || value.id === mid).flatMap(value => value.subs)
    .reduce<string | null>((best, sub) => (counts.get(sub.id) ?? 0) > (best ? counts.get(best) ?? 0 : 0) ? sub.id : best, null);
}
const monthDay = (value: string) => value.slice(5, 10);
export { ADMISSION_SUB };
export const isAdmission = (sub: string | null) => sub === ADMISSION_SUB;
const open = (url: string, warn: () => void) => { void openBrowserAsync(url).catch(warn); };

/** The row under the big chips: the kinds of service, or one kind's services behind a ‹ back chip. */
/** The 생활 서비스 sub-row's chips: its kinds, or one kind's subs behind a ‹ back chip. The map draws each one with its 3D chip, like the place sub-categories. */
export function ServiceRefineChips({ services, sub, onSub, chip }: { services: CityService[]; sub: string; onSub: (sub: string) => void;
  chip: (id: string, label: string, selected: boolean, onPress: () => void, accessibilityLabel: string) => ReactNode }) {
  const { tr, language } = useLanguage(), { play } = useInteractionFeedback();
  const [picking, setPicking] = useState(false);
  const counts = useMemo(() => serviceCounts(services), [services]);
  const mid = serviceMidOf(sub);
  const name = (value: { ko: string; en: string }) => language === 'en' ? value.en : value.ko;
  const tap = (onPress: () => void) => () => { play('selection'); onPress(); };
  return <>
    {picking || !mid
      ? SERVICE_MIDS.filter(value => counts.get(value.id)).map(value => chip(value.id, `${name(value)} ${counts.get(value.id)}`, value.id === mid?.id,
        tap(() => { setPicking(false); if (value.id !== mid?.id) onSub(firstServiceSub(services, value.id)!); }), tr('{0}, {1}곳', name(value), counts.get(value.id))))
      : [chip(mid.id, `‹ ${name(mid)}`, false, tap(() => setPicking(true)), tr('다른 서비스 종류 고르기, 지금 {0}', name(mid))),
        ...mid.subs.filter(value => counts.get(value.id)).map(value => chip(value.id, `${name(value)} ${counts.get(value.id)}`, value.id === sub,
          tap(() => onSub(value.id)), tr('{0}, {1}곳', name(value), counts.get(value.id))))]}
  </>;
}

/** The sheet body: one item's prices across the businesses of a service, as cards or a table. */
export function ServiceCompare({ services, sub, bottomInset }: { services: CityService[]; sub: string; bottomInset: number }) {
  const theme = useTheme(), { tr, language } = useLanguage(), { play } = useInteractionFeedback();
  const items = useMemo(() => serviceItems(services, sub), [services, sub]);
  const [chosen, setChosen] = useState<string | null>(null), [sort, setSort] = useState<ServiceSort>('price');
  const [view, setView] = useState<'list' | 'table'>('list'), [openId, setOpenId] = useState<string | null>(null), [menu, setMenu] = useState(false);
  const key = chosen && items.some(item => item.key === chosen) ? chosen : items[0]?.key ?? null;
  const [now] = useState(() => Date.now());
  const result = useMemo(() => compareServices(services, sub, key, sort, now), [services, sub, key, sort, now]);
  const warn = () => play('warning');
  const checked = useMemo(() => servicesIn(services, sub).flatMap(service => service.prices.map(price => price.observedAt)).sort().at(-1), [services, sub]);
  const sameLabel = (label: string) => items.filter(item => item.label === label).length > 1;
  const choose = (next: string) => { play('selection'); setChosen(next); setOpenId(null); };
  const pill = (id: string, label: string, selected: boolean, analyticsId: string, onPress: () => void, accessibilityLabel = label) =>
    <SelectionChip key={id} selected={selected} baseColor={theme.backgroundElement} analyticsId={analyticsId} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }} hitSlop={6} onPress={onPress} style={[styles.pill, { borderColor: selected ? theme.accent : theme.line }]}>
      <ThemedText type="smallBold" style={[styles.pillText, { color: selected ? theme.accentInk : theme.text }]}>{label}</ThemedText>
    </SelectionChip>;
  const tags = (price: ServicePrice, stale: boolean) => <View style={styles.tags}>
    {price.type === 'from' && <Tag label={tr('시작가')} tone="quiet" />}
    {price.biweekly ? <Tag label={tr('2주 {0} 기준', dollars(price.biweekly))} tone="quiet" /> : null}
    {price.tax && <Tag label={price.tax === 'included' ? tr('세금 포함') : tr('+세금')} tone="quiet" />}
    {/* The business's own name for the item, so a compare of two different things shows at once. */}
    {price.itemKo && price.item !== price.itemKo && <Tag label={price.item} tone="quiet" />}
    <Tag label={tr(price.source === 'post' ? '{0} 비즈니스 글' : '{0} 홈페이지', monthDay(price.observedAt))} tone={stale ? 'danger' : 'quiet'} />
    {stale && <Tag label={tr('60일 넘은 가격')} tone="danger" />}
  </View>;
  const card = (service: CityService, price: ServicePrice | null, stale: boolean, cheapest: boolean) => {
    const expanded = openId === service.id, site = service.bookingUrl ?? service.website, was = price && lastSeason(service, price);
    return <View key={service.id} style={[styles.card, { backgroundColor: theme.card, borderColor: cheapest ? theme.accent : theme.line }]}>
      <Pressable analyticsId="discovery.detail" accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={[service.name, price ? `${priceLabel(price, tr('무료'))} ${price.price ? unitLabel(price.unit, language) : ''}`.trim() : '', was ? tr('작년 {0}, {1}', priceLabel(was, tr('무료')), seasonChange(price!, was, tr('같아요'))) : '', cheapest ? tr('가장 싸요') : ''].filter(Boolean).join(', ')}
        onPress={() => { play('selection'); setOpenId(expanded ? null : service.id); }} style={styles.cardBody}>
        <View style={styles.cardTop}>
          <View style={styles.flex}>
            <ThemedText type="smallBold" numberOfLines={2}>{service.name}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>{service.address ?? service.area ?? tr('주소 비공개')}</ThemedText>
          </View>
          {price && <View style={styles.price}>
            <ThemedText type="menu" style={{ color: stale ? theme.textSecondary : cheapest ? theme.accent : theme.text }}>{priceLabel(price, tr('무료'))}</ThemedText>
            {price.price > 0 && <ThemedText type="caption" themeColor="textSecondary">{unitLabel(price.unit, language)}</ThemedText>}
            {/* Last year's value under the price, only when the business has it (owner 2026-12-09). */}
            {was && <ThemedText type="caption" themeColor="textSecondary"><ThemedText type="caption" themeColor="textSecondary" style={styles.was}>{tr('작년 {0}', priceLabel(was, tr('무료')))}</ThemedText>
              {` `}<ThemedText type="caption" style={{ color: price.price > was.price ? theme.danger : price.price < was.price ? theme.accent : theme.textSecondary }}>{seasonChange(price, was, tr('같아요'))}</ThemedText></ThemedText>}
          </View>}
        </View>
        <View style={styles.tags}>
          {cheapest && <Tag label={tr('가장 싸요')} />}
          {service.korean && <Tag label={tr('한인')} />}
          {service.dates && <Tag label={`${monthDay(service.dates.from)} ~ ${monthDay(service.dates.until)}`} tone="quiet" />}
        </View>
        {price && tags(price, stale)}
      </Pressable>
      {expanded && (service.hours || service.freeTimes) && <View style={styles.notes}>
        {service.hours && <ThemedText type="caption" themeColor="textSecondary">{tr('시간 · {0}', service.hours)}</ThemedText>}
        {service.freeTimes && <ThemedText type="caption" themeColor="textSecondary">{tr('무료 · {0}', service.freeTimes)}</ThemedText>}
      </View>}
      {expanded && <View style={styles.actions}>
        {site && <RaisedActionButton compact tone="secondary" analyticsId="discovery.open" label={tr(service.bookingUrl ? '예약 ↗' : '홈페이지 ↗')} onPress={() => { play('selection'); open(site, warn); }} />}
        {price && price.sourceUrl !== site && <RaisedActionButton compact tone="secondary" analyticsId="discovery.open" label={tr('가격 출처 ↗')} onPress={() => { play('selection'); open(price.sourceUrl, warn); }} />}
        {service.address && <RaisedActionButton compact tone="secondary" analyticsId="discovery.google" label="Google Maps"
          onPress={() => { play('selection'); open(`https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${service.name} ${service.address}` })}`, warn); }} />}
      </View>}
    </View>;
  };
  const fresh = result.priced.filter(row => !row.stale);
  // 가장 싸요 marks a real low: the first fresh price under 가격순, when there is something to be cheaper than.
  const cheapestId = sort === 'price' && fresh.length > 1 && fresh[0].price.price < fresh[1].price.price ? fresh[0].service.id : null;
  const columns = items.slice(0, 4);
  const option = (id: string, label: string, hint: string, selected: boolean, onPress: () => void) =>
    <Pressable key={id} analyticsId="discovery.mode" accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`${label}, ${hint}`}
      onPress={() => { play('selection'); onPress(); setMenu(false); }}
      style={({ pressed }) => [styles.option, { borderBottomColor: theme.line }, pressed && { backgroundColor: theme.backgroundSelected }]}>
      <View style={styles.flex}><ThemedText type="smallBold" style={selected && { color: theme.accent }}>{label}</ThemedText><ThemedText type="caption" themeColor="textSecondary">{hint}</ThemedText></View>
      {selected && <ThemedText type="smallBold" style={{ color: theme.accent }}>✓</ThemedText>}
    </Pressable>;
  const table = () => {
    const rows = servicesIn(services, sub).map(service => ({ service, cells: columns.map(item => bestPrice(service.prices.filter(price => itemKey(price) === item.key && (!price.sub || price.sub === sub)))) }))
      .filter(row => row.cells.some(Boolean));
    const at = Math.max(0, columns.findIndex(item => item.key === key));
    rows.sort((a, b) => (a.cells[at]?.price ?? Infinity) - (b.cells[at]?.price ?? Infinity));
    const lows = columns.map((_, index) => Math.min(...rows.map(row => row.cells[index]?.price ?? Infinity)));
    return <ScrollView horizontal analyticsId="discovery.list" showsHorizontalScrollIndicator={false}>
      <View>
        <View style={[styles.tableRow, { borderColor: theme.line }]}>
          <View style={styles.nameCell}><ThemedText type="caption" themeColor="textSecondary">{tr('비즈니스')}</ThemedText></View>
          {columns.map((item, index) => <Pressable key={item.key} analyticsId="discovery.price" accessibilityRole="button" accessibilityState={{ selected: index === at }}
            accessibilityLabel={tr('{0} 값으로 줄 세우기', item.label)} onPress={() => choose(item.key)} style={styles.cell}>
            <ThemedText type="caption" numberOfLines={2} style={{ color: index === at ? theme.accent : theme.textSecondary, fontWeight: '700' }}>{item.label}</ThemedText>
            <ThemedText type="micro" themeColor="textSecondary" numberOfLines={1}>{unitLabel(item.unit, language)}</ThemedText>
          </Pressable>)}
        </View>
        {rows.map(row => <View key={row.service.id} style={[styles.tableRow, { borderColor: theme.line }]}>
          <View style={styles.nameCell}><ThemedText type="small" numberOfLines={2}>{row.service.name}</ThemedText></View>
          {row.cells.map((price, index) => <View key={columns[index].key} style={[styles.cell, price && price.price === lows[index] && rows.length > 1 && { backgroundColor: theme.backgroundSelected }]}>
            <ThemedText type="smallBold" style={{ color: !price ? theme.textSecondary : price.price === lows[index] && rows.length > 1 ? theme.accent : theme.text }}>{price ? priceLabel(price, tr('무료')) : '–'}</ThemedText>
          </View>)}
        </View>)}
      </View>
    </ScrollView>;
  };
  return <ScrollView analyticsId="discovery.list" contentContainerStyle={[styles.body, { paddingBottom: 24 + bottomInset }]}>
    {/* One 정렬·보기 button instead of four pills (owner 2026-12-08): it names both current choices and opens a small sheet. */}
    <View style={styles.controls}>
      <SelectionChip selected={false} baseColor={theme.backgroundElement} analyticsId="discovery.mode" accessibilityRole="button" hitSlop={6}
        accessibilityLabel={tr('정렬·보기, 지금 {0} · {1}', sort === 'price' ? tr('가격순') : tr('추천순'), view === 'list' ? tr('목록') : tr('표'))}
        onPress={() => { play('selection'); setMenu(true); }} style={[styles.pill, styles.menuButton, { borderColor: theme.line }]}>
        <ThemedText type="smallBold" style={[styles.pillText, { color: theme.text }]}>{`${sort === 'price' ? tr('가격순') : tr('추천순')} · ${view === 'list' ? tr('목록') : tr('표')} ▾`}</ThemedText>
      </SelectionChip>
    </View>
    <DragSheet visible={menu} onClose={() => setMenu(false)} title={tr('정렬·보기')}>
      <SectionLabel>{tr('정렬')}</SectionLabel>
      {option('price', tr('가격순'), tr('고른 항목 값이 싼 순서'), sort === 'price', () => setSort('price'))}
      {option('recommended', tr('추천순'), tr('가격·확정가·최근 확인을 섞은 순서'), sort === 'recommended', () => setSort('recommended'))}
      <SectionLabel>{tr('보기')}</SectionLabel>
      {option('list', tr('목록'), tr('비즈니스마다 카드로'), view === 'list', () => setView('list'))}
      {option('table', tr('표'), tr('항목별 값을 한눈에'), view === 'table', () => setView('table'))}
    </DragSheet>
    {/* The order's rule always shows under its chips, so 추천순 never reads as a paid placement. */}
    <ThemedText type="caption" themeColor="textSecondary">{sort === 'price' ? tr('고른 항목 값이 싼 순서예요 · 같으면 확정가가 먼저 · 광고 없음') : tr('가격·확정가·최근 확인을 60:25:15로 섞어요 · 광고 없음')}</ThemedText>
    {items.length > 0 && <ScrollView horizontal analyticsId="discovery.price" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.itemRow}>
      {items.map(item => pill(item.key, `${item.label}${sameLabel(item.label) ? ` (${unitLabel(item.unit, language)})` : ''} · ${tr('{0}곳', item.shops)}`, item.key === key, 'discovery.price',
        () => choose(item.key), tr('{0}, {1}, {2}곳 값 있음', item.label, unitLabel(item.unit, language), item.shops)))}
    </ScrollView>}
    {view === 'table' && columns.length ? table() : <>
      {fresh.length >= 3 && result.low !== undefined && <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
        {tr('최저 ${0} · 중간 ${1} · 최고 ${2}', result.low, Math.round(result.median!), result.high)}</ThemedText>}
      {result.priced.map(row => card(row.service, row.price, row.stale, row.service.id === cheapestId))}
      {result.none.length > 0 && <><SectionLabel>{tr('이 항목 값이 없는 곳 {0}', result.none.length)}</SectionLabel>{result.none.map(service => card(service, null, false, false))}</>}
      {result.quotes.length > 0 && <><SectionLabel>{tr(isAdmission(sub) ? '입장료 미표기 {0}' : '견적 문의 {0}', result.quotes.length)}</SectionLabel>{result.quotes.map(service => card(service, null, false, false))}</>}
    </>}
    {checked && <ThemedText type="caption" themeColor="textSecondary" style={styles.footer}>{tr(isAdmission(sub) ? '가격은 각 마켓 공식 홈페이지 기준이에요 · {0} 확인 · 실제와 다를 수 있어요' : '가격은 각 비즈니스 홈페이지 기준이에요 · {0} 확인 · 실제와 다를 수 있어요', monthDay(checked))}</ThemedText>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  // Map exception (docs/design-system.md): 32pt pills with 12pt text like the map's chip labels; hitSlop keeps the 44pt touch area.
  pill: { ...ControlStyles.pill, minHeight: 32, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12 }, pillText: { fontSize: 12, lineHeight: 16 },
  body: { paddingHorizontal: 16, gap: 10 },
  controls: { flexDirection: 'row', alignItems: 'center' }, menuButton: { alignSelf: 'flex-start' },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  itemRow: { gap: 8, paddingVertical: 2 },
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' }, cardBody: { padding: 12, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }, price: { alignItems: 'flex-end', maxWidth: '45%' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  was: { textDecorationLine: 'line-through' },
  notes: { paddingHorizontal: 12, paddingBottom: 8, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  tableRow: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: StyleSheet.hairlineWidth },
  nameCell: { width: 132, paddingVertical: 10, paddingRight: 8, justifyContent: 'center' },
  cell: { width: 92, minHeight: 44, paddingVertical: 8, paddingHorizontal: 6, justifyContent: 'center', alignItems: 'flex-end' },
  footer: { paddingTop: 8 },
});
