import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';

import { Pressable, ScrollView } from '@/components/analytics-controls';
import { SectionLabel, Tag } from '@/components/list-card';
import { RaisedActionButton } from '@/components/raised-action-button';
import { SelectionChip } from '@/components/selection-chip';
import { ServiceReceiptForm } from '@/components/service-receipt-form';
import { ThemedText } from '@/components/themed-text';
import { ControlStyles } from '@/constants/design-system';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { SERVICE_MIDS, compareServices, priceLabel, serviceCounts, serviceItems, servicesIn, unitLabel, itemKey, withReceiptPrices, type CityService, type ServicePrice, type ServiceReceipt, type ServiceSort } from '@/lib/city-services';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { loadServiceReceipts } from '@/lib/service-price-reports';
import { supabase } from '@/lib/supabase';

// 생활 서비스 (1.8.1, owner 2026-12-07): the map's price compare for service businesses. No business can pay for a place in it.
export const serviceMidOf = (sub: string) => SERVICE_MIDS.find(mid => mid.subs.some(value => value.id === sub));
/** The busiest sub of a mid (or of the whole city), where the compare opens. */
export function firstServiceSub(services: CityService[], mid?: string) {
  const counts = serviceCounts(services);
  return SERVICE_MIDS.filter(value => !mid || value.id === mid).flatMap(value => value.subs)
    .reduce<string | null>((best, sub) => (counts.get(sub.id) ?? 0) > (best ? counts.get(best) ?? 0 : 0) ? sub.id : best, null);
}
const monthDay = (value: string) => value.slice(5, 10);
const open = (url: string, warn: () => void) => { void openBrowserAsync(url).catch(warn); };

/** The row under the big chips: the kinds of service, or one kind's services behind a ‹ back chip. */
export function ServiceRefineRow({ services, sub, onSub }: { services: CityService[]; sub: string; onSub: (sub: string) => void }) {
  const theme = useTheme(), { tr, language } = useLanguage(), { play } = useInteractionFeedback();
  const [picking, setPicking] = useState(false);
  const counts = useMemo(() => serviceCounts(services), [services]);
  const mid = serviceMidOf(sub);
  const name = (value: { ko: string; en: string }) => language === 'en' ? value.en : value.ko;
  const chip = (id: string, label: string, selected: boolean, onPress: () => void, accessibilityLabel = label) =>
    <SelectionChip key={id} selected={selected} baseColor={theme.backgroundElement} analyticsId="discovery.subcategory" accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }} onPress={() => { play('selection'); onPress(); }} style={[styles.chip, { borderColor: selected ? theme.accent : theme.line }]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.accentInk : theme.text }}>{label}</ThemedText>
    </SelectionChip>;
  return <ScrollView horizontal analyticsId="discovery.subcategory" showsHorizontalScrollIndicator={false} style={styles.row} contentContainerStyle={styles.rowItems}>
    {picking || !mid
      ? SERVICE_MIDS.filter(value => counts.get(value.id)).map(value => chip(value.id, `${name(value)} ${counts.get(value.id)}`, value.id === mid?.id,
        () => { setPicking(false); if (value.id !== mid?.id) onSub(firstServiceSub(services, value.id)!); }, tr('{0}, {1}곳', name(value), counts.get(value.id))))
      : [chip('back', `‹ ${name(mid)}`, false, () => setPicking(true), tr('다른 서비스 종류 고르기, 지금 {0}', name(mid))),
        ...mid.subs.filter(value => counts.get(value.id)).map(value => chip(value.id, `${name(value)} ${counts.get(value.id)}`, value.id === sub,
          () => onSub(value.id), tr('{0}, {1}곳', name(value), counts.get(value.id))))]}
  </ScrollView>;
}

/** The sheet body: one item's prices across the businesses of a service, as cards or a table. */
export function ServiceCompare({ cityId, services: listed, sub, bottomInset }: { cityId: string; services: CityService[]; sub: string; bottomInset: number }) {
  const theme = useTheme(), { tr, language } = useLanguage(), { play } = useInteractionFeedback(), { isAuthed, promptLogin } = useAuth();
  // Members' receipt prices (approved for everyone, the caller's own pending/rejected ones only for them).
  const [receipts, setReceipts] = useState<ServiceReceipt[]>([]), [receiptRevision, setReceiptRevision] = useState(0);
  const [reporting, setReporting] = useState<CityService | null>(null);
  useEffect(() => {
    if (!isAuthed) return;
    let active = true;
    loadServiceReceipts(supabase, cityId).then(value => { if (active) setReceipts(value); }, () => {});
    return () => { active = false; };
  }, [cityId, isAuthed, receiptRevision]);
  const services = useMemo(() => withReceiptPrices(listed, isAuthed ? receipts : []), [listed, receipts, isAuthed]);
  const items = useMemo(() => serviceItems(services, sub), [services, sub]);
  const [chosen, setChosen] = useState<string | null>(null), [sort, setSort] = useState<ServiceSort>('price');
  const [view, setView] = useState<'list' | 'table'>('list'), [openId, setOpenId] = useState<string | null>(null);
  const key = chosen && items.some(item => item.key === chosen) ? chosen : items[0]?.key ?? null;
  const [now] = useState(() => Date.now());
  const result = useMemo(() => compareServices(services, sub, key, sort, now), [services, sub, key, sort, now]);
  const warn = () => play('warning');
  const checked = useMemo(() => servicesIn(listed, sub).flatMap(service => service.prices.map(price => price.observedAt)).sort().at(-1), [listed, sub]);
  const anyReceipt = servicesIn(services, sub).some(service => service.prices.some(price => price.source === 'receipt'));
  const sameLabel = (label: string) => items.filter(item => item.label === label).length > 1;
  const choose = (next: string) => { play('selection'); setChosen(next); setOpenId(null); };
  const pill = (id: string, label: string, selected: boolean, analyticsId: string, onPress: () => void, accessibilityLabel = label) =>
    <SelectionChip key={id} selected={selected} baseColor={theme.backgroundElement} analyticsId={analyticsId} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }} onPress={onPress} style={[styles.pill, { borderColor: selected ? theme.accent : theme.line }]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.accentInk : theme.text }}>{label}</ThemedText>
    </SelectionChip>;
  const tags = (price: ServicePrice, stale: boolean) => <View style={styles.tags}>
    {price.type === 'from' && <Tag label={tr('시작가')} tone="quiet" />}
    {price.tax && <Tag label={price.tax === 'included' ? tr('세금 포함') : tr('+세금')} tone="quiet" />}
    {/* The business's own name for the item, so a compare of two different things shows at once. */}
    {price.itemKo && price.item !== price.itemKo && <Tag label={price.item} tone="quiet" />}
    <Tag label={price.source === 'receipt' ? tr('회원 영수증 · {0}', monthDay(price.observedAt)) : tr(price.source === 'post' ? '{0} 비즈니스 글' : '{0} 홈페이지', monthDay(price.observedAt))} tone={stale ? 'danger' : price.source === 'receipt' ? 'accent' : 'quiet'} />
    {price.was && <Tag label={tr('홈페이지 값 ${0} · {1}', price.was.price, monthDay(price.was.observedAt))} tone="quiet" />}
    {stale && <Tag label={tr('60일 넘은 가격')} tone="danger" />}
  </View>;
  const card = (service: CityService, price: ServicePrice | null, stale: boolean, cheapest: boolean) => {
    const expanded = openId === service.id, site = service.bookingUrl ?? service.website;
    // The sender's newest unapproved receipt for this business, only on their own phone.
    const mine = receipts.find(r => r.mine && r.status !== 'approved' && r.serviceId === service.id && r.sub === sub);
    return <View key={service.id} style={[styles.card, { backgroundColor: theme.card, borderColor: cheapest ? theme.accent : theme.line }]}>
      <Pressable analyticsId="discovery.detail" accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={[service.name, price ? `${priceLabel(price)} ${unitLabel(price.unit, language)}` : '', cheapest ? tr('가장 싸요') : ''].filter(Boolean).join(', ')}
        onPress={() => { play('selection'); setOpenId(expanded ? null : service.id); }} style={styles.cardBody}>
        <View style={styles.cardTop}>
          <View style={styles.flex}>
            <ThemedText type="smallBold" numberOfLines={2}>{service.name}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>{service.address ?? service.area ?? tr('주소 비공개')}</ThemedText>
          </View>
          {price && <View style={styles.price}>
            <ThemedText type="section" style={{ color: stale ? theme.textSecondary : cheapest ? theme.accent : theme.text }}>{priceLabel(price)}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">{unitLabel(price.unit, language)}</ThemedText>
          </View>}
        </View>
        <View style={styles.tags}>
          {cheapest && <Tag label={tr('가장 싸요')} />}
          {service.korean && <Tag label={tr('한인')} />}
        </View>
        {price && tags(price, stale)}
        {mine && (mine.status === 'pending'
          ? <View style={styles.tags}><Tag label={tr('확인 중 · 내가 보낸 ${0}', mine.price)} /></View>
          : <ThemedText type="caption" themeColor="textSecondary">{tr('이번 영수증은 반영하지 못했어요 · {0} · 다시 보낼 수 있어요', tr(mine.note ?? ''))}</ThemedText>)}
      </Pressable>
      {expanded && <View style={styles.actions}>
        {site && <RaisedActionButton compact tone="secondary" analyticsId="discovery.open" label={tr(service.bookingUrl ? '예약 ↗' : '홈페이지 ↗')} onPress={() => { play('selection'); open(site, warn); }} />}
        {price && price.source !== 'receipt' && price.sourceUrl !== site && <RaisedActionButton compact tone="secondary" analyticsId="discovery.open" label={tr('가격 출처 ↗')} onPress={() => { play('selection'); open(price.sourceUrl, warn); }} />}
        {service.address && <RaisedActionButton compact tone="secondary" analyticsId="discovery.google" label="Google Maps"
          onPress={() => { play('selection'); open(`https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${service.name} ${service.address}` })}`, warn); }} />}
        <RaisedActionButton compact tone="secondary" analyticsId="service.receipt.open" label={tr('가격이 달라요 · 영수증으로 알려 주기')}
          onPress={() => { play('selection'); if (isAuthed) setReporting(service); else promptLogin(tr('영수증으로 가격을 알려 주려면 로그인해 주세요.')); }} />
      </View>}
    </View>;
  };
  const fresh = result.priced.filter(row => !row.stale);
  // 가장 싸요 marks a real low: the first fresh price under 가격순, when there is something to be cheaper than.
  const cheapestId = sort === 'price' && fresh.length > 1 && fresh[0].price.price < fresh[1].price.price ? fresh[0].service.id : null;
  const columns = items.slice(0, 4);
  const table = () => {
    const rows = servicesIn(services, sub).map(service => ({ service, cells: columns.map(item => service.prices.filter(price => itemKey(price) === item.key && (!price.sub || price.sub === sub)).sort((a, b) => a.price - b.price)[0]) }))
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
            <ThemedText type="smallBold" style={{ color: !price ? theme.textSecondary : price.price === lows[index] && rows.length > 1 ? theme.accent : theme.text }}>{price ? priceLabel(price) : '–'}</ThemedText>
          </View>)}
        </View>)}
      </View>
    </ScrollView>;
  };
  return <ScrollView analyticsId="discovery.list" contentContainerStyle={[styles.body, { paddingBottom: 24 + bottomInset }]}>
    <View style={styles.controls}>
      {pill('list', tr('목록'), view === 'list', 'discovery.mode', () => { play('selection'); setView('list'); })}
      {pill('table', tr('표'), view === 'table', 'discovery.mode', () => { play('selection'); setView('table'); })}
      <View style={[styles.divider, { backgroundColor: theme.line }]} />
      {pill('price', tr('가격순'), sort === 'price', 'discovery.current', () => { play('selection'); setSort('price'); })}
      {pill('recommended', tr('추천순'), sort === 'recommended', 'discovery.current', () => { play('selection'); setSort('recommended'); })}
    </View>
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
      {result.quotes.length > 0 && <><SectionLabel>{tr('견적 문의 {0}', result.quotes.length)}</SectionLabel>{result.quotes.map(service => card(service, null, false, false))}</>}
    </>}
    {checked && <ThemedText type="caption" themeColor="textSecondary" style={styles.footer}>{anyReceipt
      ? tr('가격은 각 비즈니스 홈페이지와 회원 영수증 기준이에요 · 실제와 다를 수 있어요')
      : tr('가격은 각 비즈니스 홈페이지 기준이에요 · {0} 확인 · 실제와 다를 수 있어요', monthDay(checked))}</ThemedText>}
    {reporting && <ServiceReceiptForm cityId={cityId} service={reporting} sub={sub} onClose={() => setReporting(null)} onSent={() => setReceiptRevision(value => value + 1)} />}
  </ScrollView>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexGrow: 0, flexShrink: 0, maxHeight: 58 }, rowItems: { paddingHorizontal: 16, gap: 8, paddingBottom: 8, alignItems: 'center' },
  chip: { minHeight: 44, paddingHorizontal: 13, borderRadius: 24, borderWidth: 1, flexDirection: 'row', alignItems: 'center' },
  pill: { ...ControlStyles.pill, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12 },
  body: { paddingHorizontal: 16, gap: 10 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }, divider: { width: StyleSheet.hairlineWidth, height: 24 },
  itemRow: { gap: 8, paddingVertical: 2 },
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' }, cardBody: { padding: 12, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }, price: { alignItems: 'flex-end', maxWidth: '45%' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  tableRow: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: StyleSheet.hairlineWidth },
  nameCell: { width: 132, paddingVertical: 10, paddingRight: 8, justifyContent: 'center' },
  cell: { width: 92, minHeight: 44, paddingVertical: 8, paddingHorizontal: 6, justifyContent: 'center', alignItems: 'flex-end' },
  footer: { paddingTop: 8 },
});
