import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Linking, Platform, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';

import { FlatList, Pressable, ScrollView } from '@/components/analytics-controls';
import { SectionLabel, Tag } from '@/components/list-card';
import { DragSheet } from '@/components/drag-sheet';
import { FeedAd } from '@/components/feed-ad';
import { GlingRatingIcon } from '@/components/merchant-rating-bar';
import { PriceRange } from '@/components/price-range';
import { RaisedActionButton } from '@/components/raised-action-button';
import { SelectionChip } from '@/components/selection-chip';
import { SymbolView } from '@/components/symbol-view';
import { ServiceReceiptForm } from '@/components/service-receipt-form';
import { ThemedText } from '@/components/themed-text';
import { ControlStyles } from '@/constants/design-system';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { adsSupported } from '@/lib/ads';
import { useAuth } from '@/lib/auth';
import { contentAdPosition } from '@/lib/content-ad-placement';
import { discoveryDistanceKm, formatNearbyDistance } from '@/lib/discovery-sort';
import { mapAppUrl } from '@/lib/discovery';
import type { PostPin } from '@/lib/post-maps';
import { ADMISSION_MIDS, ADMISSION_SUB, SERVICE_MIDS, bestPrice, compareServices, lastSeason, seasonChange, pricesIn, priceLabel, dollars, serviceCounts, serviceItems, servicesIn, unitLabel, itemKey, reportedServices, withReceiptPrices, type CityService, type ServicePrice, type ServiceReceipt, type ServiceSort } from '@/lib/city-services';
import { meetupZone, zoneMonthDay } from '@/lib/chilling-date';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { loadServiceReviews } from '@/lib/merchant-reviews';
import { recordProductEvent } from '@/lib/product-analytics';
import { loadServiceReceipts } from '@/lib/service-price-reports';
import { supabase } from '@/lib/supabase';

// 생활 서비스 (1.8.1, owner 2026-12-07): the map's price compare for service businesses. No business can pay for a place in it.
export const serviceMidOf = (sub: string) => [...SERVICE_MIDS, ...ADMISSION_MIDS].find(mid => mid.subs.some(value => value.id === sub));
// A market's run is a calendar date, not a moment, so it is read as written (no time zone).
const runDay = (value: string) => value.slice(5, 10);
export { ADMISSION_SUB };
export const isAdmission = (sub: string | null) => sub === ADMISSION_SUB;
const open = (url: string, warn: () => void, done?: () => void) => { void openBrowserAsync(url).then(() => done?.(), warn); };
/** Per-business card opens and clicks for the admin 대상별 행동 table, guests included (20261209200000_business_reach_guests.sql); never blocks the tap. */
const track = (cityId: string, service: CityService, kind: 'business_card' | 'business_directions' | 'business_website') => {
  void recordProductEvent(supabase, { kind, targetId: service.id, cityId, platform: Platform.OS }).catch(() => {});
};
/** The in-sheet find field shows from this many businesses (owner 2026-12-09); fewer fit on a screen or two. */
export const FIND_FROM = 10;
/** A business matches the find text by its name, address or area, or one of its item names in either language. */
export const serviceFinds = (service: CityService, text: string) => {
  const needle = text.trim().toLocaleLowerCase();
  return !needle || [service.name, service.address, service.area, ...service.prices.flatMap(price => [price.item, price.itemKo])]
    .some(value => value?.toLocaleLowerCase().includes(needle));
};

/** The row under the big chips: the kinds of service, or one kind's services behind a ‹ back chip. */
/** The 생활 서비스 sub-row's chips: its kinds, or one kind's subs behind a ‹ back chip. The map draws each one with its 3D chip, like the place sub-categories. */
export function ServiceRefineChips({ services, sub, onSub, onPicking, chip }: { services: CityService[]; sub: string | null; onSub: (sub: string | null) => void;
  /** The ‹ back chip opened the kinds (true) or a kind was chosen (false), so the sheet below never shows a list the row has left. */
  onPicking?: (picking: boolean) => void;
  chip: (id: string, label: string, selected: boolean, onPress: () => void, accessibilityLabel: string) => ReactNode }) {
  const { tr, language } = useLanguage(), { play } = useInteractionFeedback();
  const [picking, setPicking] = useState(false), [chosenMid, setChosenMid] = useState<string | null>(null);
  const counts = useMemo(() => serviceCounts(services), [services]);
  // A kind opens its services with none picked, so nothing is chosen for the member (owner 2026-12-09).
  const mid = sub ? serviceMidOf(sub) : SERVICE_MIDS.find(value => value.id === chosenMid);
  const name = (value: { ko: string; en: string }) => language === 'en' ? value.en : value.ko;
  const tap = (onPress: () => void) => () => { play('selection'); onPress(); };
  return <>
    {picking || !mid
      ? SERVICE_MIDS.filter(value => counts.get(value.id)).map(value => chip(value.id, `${name(value)} ${counts.get(value.id)}`, value.id === mid?.id,
        tap(() => { setPicking(false); onPicking?.(false); if (value.id !== mid?.id) { setChosenMid(value.id); onSub(null); } }), tr('{0}, {1}곳', name(value), counts.get(value.id))))
      : [chip(mid.id, `‹ ${name(mid)}`, false, tap(() => { setPicking(true); onPicking?.(true); }), tr('다른 서비스 종류 고르기, 지금 {0}', name(mid))),
        ...mid.subs.filter(value => counts.get(value.id)).map(value => chip(value.id, `${name(value)} ${counts.get(value.id)}`, value.id === sub,
          tap(() => onSub(value.id)), tr('{0}, {1}곳', name(value), counts.get(value.id))))]}
  </>;
}

/** The sheet body: one item's prices across the businesses of a service, as cards or a table. */
export function ServiceCompare({ cityId, services: listed, sub, bottomInset, origin = null, onFocus }: { cityId: string; services: CityService[]; sub: string; bottomInset: number; origin?: PostPin | null; onFocus?: (service: CityService) => void }) {
  const theme = useTheme(), { tr, language } = useLanguage(), { play } = useInteractionFeedback(), { isAuthed, promptLogin } = useAuth();
  // Members' receipt prices (approved for everyone, the caller's own pending/rejected ones only for them).
  const [receipts, setReceipts] = useState<ServiceReceipt[]>([]), [receiptRevision, setReceiptRevision] = useState(0);
  // A listed business to correct, or 'new' for one that is not on the list.
  const [reporting, setReporting] = useState<CityService | 'new' | null>(null);
  useEffect(() => {
    if (!isAuthed) return;
    let active = true;
    loadServiceReceipts(supabase, cityId).then(value => { if (active) setReceipts(value); }, () => {});
    return () => { active = false; };
  }, [cityId, isAuthed, receiptRevision]);
  const services = useMemo(() => isAuthed ? [...withReceiptPrices(listed, receipts), ...reportedServices(receipts)] : listed, [listed, receipts, isAuthed]);
  // A price checked on a Vancouver evening is already the next day in UTC (QA svc-date-utc), so the day follows the city's clock.
  const monthDay = (value: string) => zoneMonthDay(value, meetupZone(null, cityId));
  const items = useMemo(() => serviceItems(services, sub, language), [services, sub, language]);
  const [chosen, setChosen] = useState<string | null>(null), [picked, setSort] = useState<ServiceSort | null>(null);
  // With the phone's position known the nearest business leads, until the member picks another order.
  const sort: ServiceSort = picked ?? (origin ? 'near' : 'price');
  const km = (service: CityService) => service.lat === undefined || service.lng === undefined ? null : discoveryDistanceKm({ latitude: service.lat, longitude: service.lng }, origin);
  const [view, setView] = useState<'list' | 'table'>('list'), [openId, setOpenId] = useState<string | null>(null), [menu, setMenu] = useState(false);
  const key = chosen && items.some(item => item.key === chosen) ? chosen : items[0]?.key ?? null;
  const [now] = useState(() => Date.now());
  // Unfolded screens lay the cards two to a row (owner 2026-12-09 Fold).
  const wide = useWindowDimensions().width >= 600;
  const [find, setFind] = useState(''), findShown = servicesIn(listed, sub).length >= FIND_FROM, finding = findShown ? find : '';
  const sorted = useMemo(() => compareServices(services, sub, key, sort, now, km), [services, sub, key, sort, now, origin]); // eslint-disable-line react-hooks/exhaustive-deps
  const result = useMemo(() => finding.trim() ? { ...sorted, priced: sorted.priced.filter(row => serviceFinds(row.service, finding)), none: sorted.none.filter(service => serviceFinds(service, finding)), quotes: sorted.quotes.filter(service => serviceFinds(service, finding)) } : sorted, [sorted, finding]);
  const grid = (cards: ReactNode[]) => wide ? <View style={styles.grid}>{cards}</View> : cards;
  const warn = () => play('warning');
  const sortName = sort === 'near' ? tr('가까운 순') : sort === 'price' ? tr('가격순') : tr('추천순');
  const checked = useMemo(() => servicesIn(listed, sub).flatMap(service => service.prices.map(price => price.observedAt)).sort().at(-1), [listed, sub]);
  const anyReceipt = servicesIn(services, sub).some(service => service.prices.some(price => price.source === 'receipt'));
  const repeated = useMemo(() => {
    const seen = new Set<string>(), twice = new Set<string>();
    for (const item of items) (seen.has(item.label) ? twice : seen).add(item.label);
    return twice;
  }, [items]);
  const choose = (next: string) => { play('selection'); setChosen(next); setOpenId(null); };
  const pill = (id: string, label: string, selected: boolean, analyticsId: string, onPress: () => void, accessibilityLabel = label) =>
    <SelectionChip key={id} selected={selected} baseColor={theme.backgroundElement} analyticsId={analyticsId} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }} hitSlop={6} onPress={onPress} style={[styles.pill, { borderColor: selected ? theme.accent : theme.line }]}>
      <ThemedText type="smallBold" style={[styles.pillText, { color: selected ? theme.accentInk : theme.text }]}>{label}</ThemedText>
    </SelectionChip>;
  const tags = (price: ServicePrice, stale: boolean) => <>
    {price.type === 'from' && <Tag label={tr('시작가')} tone="quiet" />}
    {price.biweekly ? <Tag label={tr('2주 {0} 기준', dollars(price.biweekly))} tone="quiet" /> : null}
    {price.weekly ? <Tag label={tr('주 {0} 기준', dollars(price.weekly))} tone="quiet" /> : null}
    {price.tax && <Tag label={price.tax === 'included' ? tr('세금 포함') : tr('+세금')} tone="quiet" />}
    {/* The business's own name for the item, so a compare of two different things shows at once. */}
    {language !== 'en' && price.itemKo && price.item !== price.itemKo && <Tag label={price.item} tone="quiet" />}
    {/* Website and business-post dates are not shown on each card (owner 2026-12-12); receipts keep theirs. */}
    {price.source === 'receipt' && <Tag label={tr('회원 영수증 · {0}', monthDay(price.observedAt))} tone={stale ? 'danger' : 'accent'} />}
    {price.was && <Tag label={tr('홈페이지 값 ${0} · {1}', price.was.price, monthDay(price.was.observedAt))} tone="quiet" />}
    {stale && <Tag label={tr('60일 넘은 가격')} tone="danger" />}
  </>;
  const card = (service: CityService, price: ServicePrice | null, stale: boolean, cheapest: boolean) => {
    const expanded = openId === service.id, site = service.bookingUrl ?? service.website, was = price && lastSeason(service, price);
    // The sender's newest unapproved receipt for this business, only on their own phone.
    const mine = receipts.find(r => r.mine && r.status !== 'approved' && r.serviceId === service.id && r.sub === sub);
    return <View key={service.id} style={[styles.card, wide && styles.half, { backgroundColor: theme.card, borderColor: cheapest ? theme.accent : theme.line }]}>
      <Pressable analyticsId="service.card" accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={[service.name, price ? `${priceLabel(price, tr('무료'))} ${price.price ? unitLabel(price.unit, language) : ''}`.trim() : '', was ? tr('작년 {0}, {1}', priceLabel(was, tr('무료')), seasonChange(price!, was, tr('같아요'))) : '', cheapest ? tr('가장 싸요') : ''].filter(Boolean).join(', ')}
        onPress={() => { play('selection'); if (!expanded) { track(cityId, service, 'business_card'); onFocus?.(service); } setOpenId(expanded ? null : service.id); }} style={styles.cardBody}>
        <View style={styles.cardTop}>
          <View style={styles.flex}>
            <ThemedText type="smallBold" numberOfLines={2}>{service.name}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>{[formatNearbyDistance(km(service), tr), service.address ?? service.area ?? tr('주소 비공개')].filter(Boolean).join(' · ')}</ThemedText>
          </View>
          {price && <View style={styles.price}>
            <ThemedText type="menu" style={{ color: stale ? theme.textSecondary : cheapest ? theme.accent : theme.text }}>{priceLabel(price, tr('무료'))}
              {price.price > 0 && <ThemedText type="caption" themeColor="textSecondary">{` ${unitLabel(price.unit, language)}`}</ThemedText>}</ThemedText>
            {/* Last year's value under the price, only when the business has it (owner 2026-12-09). */}
            {was && <ThemedText type="caption" themeColor="textSecondary"><ThemedText type="caption" themeColor="textSecondary" style={styles.was}>{tr('작년 {0}', priceLabel(was, tr('무료')))}</ThemedText>
              {` `}<ThemedText type="caption" style={{ color: price.price > was.price ? theme.danger : price.price < was.price ? theme.accent : theme.textSecondary }}>{seasonChange(price, was, tr('같아요'))}</ThemedText></ThemedText>}
          </View>}
        </View>
        {/* One wrapping row for every tag, so a card is as short as its tags allow (owner 2026-12-09 "많이볼수잇게"). */}
        {(cheapest || service.korean || service.dates || price || mine?.status === 'pending') && <View style={styles.tags}>
          {cheapest && <Tag label={tr('가장 싸요')} />}
          {service.korean && <Tag label={tr('한인')} />}
          {service.dates && <Tag label={`${runDay(service.dates.from)} ~ ${runDay(service.dates.until)}`} tone="quiet" />}
          {price && tags(price, stale)}
          {mine?.status === 'pending' && <Tag label={tr('확인 중 · 내가 보낸 ${0}', mine.price)} />}
        </View>}
        {mine && mine.status !== 'pending' && (<ThemedText type="caption" themeColor="textSecondary">{tr('이번 영수증은 반영하지 못했어요 · {0} · 다시 보낼 수 있어요', tr(mine.note ?? ''))}</ThemedText>)}
      </Pressable>
      {expanded && (service.hours || service.freeTimes || price) && <View style={styles.notes}>
        {/* Instead of a source date on every card, one note when the card opens (owner 2026-12-12). */}
        {price && <ThemedText type="caption" themeColor="textSecondary">{tr('표시된 가격과 실제 가격이 다를 수 있어요')}</ThemedText>}
        {service.hours && <ThemedText type="caption" themeColor="textSecondary">{tr('시간 · {0}', service.hours)}</ThemedText>}
        {service.freeTimes && <ThemedText type="caption" themeColor="textSecondary">{tr('무료 · {0}', service.freeTimes)}</ThemedText>}
      </View>}
      {/* Small pills sized to the card text, 44pt to touch through hitSlop (owner 2026-12-13 "버튼들사이즈가 큰거같은데 글 사이즈에비해"). */}
      {expanded && <View style={styles.actions}>
        {site && pill('site', tr(service.bookingUrl ? '예약 ↗' : '홈페이지 ↗'), false, 'service.website', () => { play('selection'); open(site, warn, () => track(cityId, service, 'business_website')); })}
        {price && price.source !== 'receipt' && price.sourceUrl !== site && pill('source', tr('가격 출처 ↗'), false, 'service.price-source', () => { play('selection'); open(price.sourceUrl, warn); })}
        {service.address && pill('maps', 'Google Maps', false, 'service.maps',
          () => { play('selection'); open(`https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${service.name} ${service.address}` })}`, warn, () => track(cityId, service, 'business_directions')); })}
        {!service.id.startsWith('report:') && pill('receipt', tr('가격이 달라요 · 영수증으로 알려 주기'), false, 'service.receipt.open',
          () => { play('selection'); if (isAuthed) setReporting(service); else promptLogin(tr('영수증으로 가격을 알려 주려면 로그인해 주세요.')); })}
      </View>}
    </View>;
  };
  // The range and 가장 싸요 stay over the whole list, so finding one business never calls it the cheapest.
  const fresh = sorted.priced.filter(row => !row.stale);
  // 가장 싸요 marks a real low: the first fresh price under 가격순, when there is something to be cheaper than.
  const cheapestId = sort === 'price' && fresh.length > 1 && fresh[0].price.price < fresh[1].price.price ? fresh[0].service.id : null;
  // Three columns fit a large phone: a fourth sat off screen, so a row priced only there read as all '–' (QA svc-table-dashes).
  const columns = items.slice(0, 3);
  const option = (id: string, label: string, hint: string, selected: boolean, onPress: () => void) =>
    <Pressable key={id} analyticsId="discovery.mode" accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`${label}, ${hint}`}
      onPress={() => { play('selection'); onPress(); setMenu(false); }}
      style={({ pressed }) => [styles.option, { borderBottomColor: theme.line }, pressed && { backgroundColor: theme.backgroundSelected }]}>
      <View style={styles.flex}><ThemedText type="smallBold" style={selected && { color: theme.accent }}>{label}</ThemedText><ThemedText type="caption" themeColor="textSecondary">{hint}</ThemedText></View>
      {selected && <ThemedText type="smallBold" style={{ color: theme.accent }}>✓</ThemedText>}
    </Pressable>;
  const table = () => {
    const rows = servicesIn(services, sub).filter(service => serviceFinds(service, finding)).map(service => ({ service, cells: columns.map(item => bestPrice(service.prices.filter(price => itemKey(price) === item.key && (!price.sub || price.sub === sub)))) }))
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
        accessibilityLabel={tr('정렬·보기, 지금 {0} · {1}', sortName, view === 'list' ? tr('목록') : tr('표'))}
        onPress={() => { play('selection'); setMenu(true); }} style={[styles.pill, styles.menuButton, { borderColor: theme.line }]}>
        <ThemedText type="smallBold" style={[styles.pillText, { color: theme.text }]}>{`${sortName} · ${view === 'list' ? tr('목록') : tr('표')} ▾`}</ThemedText>
      </SelectionChip>
    </View>
    <DragSheet visible={menu} onClose={() => setMenu(false)} title={tr('정렬·보기')}>
      <SectionLabel>{tr('정렬')}</SectionLabel>
      {origin && option('near', tr('가까운 순'), tr('내 위치에서 가까운 곳부터'), sort === 'near', () => setSort('near'))}
      {option('price', tr('가격순'), tr('고른 항목 값이 싼 순서'), sort === 'price', () => setSort('price'))}
      {option('recommended', tr('추천순'), tr('가격·확정가·최근 확인을 섞은 순서'), sort === 'recommended', () => setSort('recommended'))}
      <SectionLabel>{tr('보기')}</SectionLabel>
      {option('list', tr('목록'), tr('비즈니스마다 카드로'), view === 'list', () => setView('list'))}
      {option('table', tr('표'), tr('항목별 값을 한눈에'), view === 'table', () => setView('table'))}
    </DragSheet>
    {/* The order's rule always shows under its chips, so 추천순 never reads as a paid placement. */}
    <ThemedText type="caption" themeColor="textSecondary">{sort === 'near' ? tr('내 위치에서 가까운 순서예요 · 위치 없는 곳은 맨 뒤 · 광고 없음') : sort === 'price' ? tr('고른 항목 값이 싼 순서예요 · 같으면 확정가가 먼저 · 광고 없음') : tr('가격, 확정 가격인지, 최근에 확인했는지 함께 봐요 · 광고 없음')}</ThemedText>
    {findShown && <View style={[styles.find, { backgroundColor: theme.backgroundElement, borderColor: theme.line }]}>
      <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={17} tintColor={theme.textSecondary} />
      <TextInput value={find} onChangeText={setFind} onFocus={() => play('selection')} placeholder={tr('이름·지역·항목으로 찾기')} accessibilityLabel={tr('이 목록에서 이름·지역·항목으로 찾기')}
        placeholderTextColor={theme.textSecondary} maxLength={60} returnKeyType="search" style={[styles.findInput, { color: theme.text }]} />
      {!!find && <Pressable analyticsId="discovery.search" accessibilityRole="button" accessibilityLabel={tr('검색어 지우기')} hitSlop={10} onPress={() => { play('selection'); setFind(''); }}>
        <SymbolView name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }} size={18} tintColor={theme.textSecondary} /></Pressable>}
    </View>}
    {/* Only the chips near the screen are drawn: Toronto women's hair had 989 items and drawing them all froze the sheet (owner 2026-12-27). */}
    {items.length > 0 && <FlatList horizontal analyticsId="discovery.price" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.itemRow}
      data={items} keyExtractor={item => item.key} initialNumToRender={12} windowSize={5}
      renderItem={({ item }) => pill(item.key, `${item.label}${repeated.has(item.label) ? ` (${unitLabel(item.unit, language)})` : ''} · ${tr('{0}곳', item.shops)}`, item.key === key, 'discovery.price',
        () => choose(item.key), tr('{0}, {1}, {2}곳 값 있음', item.label, unitLabel(item.unit, language), item.shops))} />}
    {view === 'table' && columns.length ? table() : <>
      {fresh.length >= 3 && result.median !== undefined && <PriceRange key={key} prices={fresh.map(row => row.price.price).sort((a, b) => a - b)} median={result.median} />}
      {/* One ad after the fourth priced card, the place list's spacing (owner 2026-12-10: earn without crowding the compare); never in the table. */}
      {(cards => adsSupported && contentAdPosition(3, cards.length) ? <>{grid(cards.slice(0, 4))}<FeedAd surface="map" />{grid(cards.slice(4))}</> : grid(cards))(result.priced.map(row => card(row.service, row.price, row.stale, row.service.id === cheapestId)))}
      {result.none.length > 0 && <><SectionLabel>{tr('이 항목 값이 없는 곳 {0}', result.none.length)}</SectionLabel>{grid(result.none.map(service => card(service, null, false, false)))}</>}
      {result.quotes.length > 0 && <><SectionLabel>{tr(isAdmission(sub) ? '입장료 미표기 {0}' : '견적 문의 {0}', result.quotes.length)}</SectionLabel>{grid(result.quotes.map(service => card(service, null, false, false)))}</>}
      {finding.trim() && !result.priced.length && !result.none.length && !result.quotes.length && <ThemedText type="small" themeColor="textSecondary">{tr('‘{0}’에 맞는 비즈니스가 없어요', finding.trim())}</ThemedText>}
    </>}
    <RaisedActionButton compact tone="secondary" analyticsId="service.business.open" label={tr('여기 없는 비즈니스 알려 주기')}
      onPress={() => { play('selection'); if (isAuthed) setReporting('new'); else promptLogin(tr('비즈니스를 알려 주려면 로그인해 주세요.')); }} />
    {checked && <ThemedText type="caption" themeColor="textSecondary" style={styles.footer}>{anyReceipt
      ? tr('가격은 각 비즈니스 홈페이지와 회원 영수증 기준이에요 · 실제와 다를 수 있어요')
      : tr(isAdmission(sub) ? '가격은 각 마켓 공식 홈페이지 기준이에요 · {0} 확인 · 실제와 다를 수 있어요' : '가격은 각 비즈니스 홈페이지 기준이에요 · {0} 확인 · 실제와 다를 수 있어요', monthDay(checked))}</ThemedText>}
    {reporting && <ServiceReceiptForm cityId={cityId} service={reporting === 'new' ? null : reporting} sub={sub} onClose={() => setReporting(null)} onSent={() => setReceiptRevision(value => value + 1)} />}
  </ScrollView>;
}

/** The card a service pin opens on the map, like a place card: where it is, a few of this sub's prices, and the way to the full compare. */
export function ServiceMapCard({ service, sub, cityId, distance, onCompare, onProfile, onClose }: { service: CityService; sub: string; cityId: string; distance: number | null; onCompare: () => void; onProfile: () => void; onClose: () => void }) {
  const theme = useTheme(), { tr, language, locale } = useLanguage(), { play } = useInteractionFeedback();
  // Receipt-verified reviews only; no line until there is at least one (board 2026-12-09).
  const [rating, setRating] = useState<{ id: string; average: number; count: number } | null>(null);
  useEffect(() => {
    let active = true;
    void loadServiceReviews(supabase, { cityId, serviceId: service.id }).then(page => {
      if (active && page && page.review_count > 0 && page.rating_average != null) setRating({ id: service.id, average: page.rating_average, count: page.review_count });
    }).catch(() => {});
    return () => { active = false; };
  }, [cityId, service.id]);
  const shown = rating?.id === service.id ? rating : null;
  const warn = () => play('warning');
  const prices = pricesIn(service, sub).slice().sort((a, b) => a.price - b.price);
  const site = service.bookingUrl ?? service.website;
  // Owner 2026-12-09: open the business's own Google Maps listing, like restaurants, not a bare pin.
  const maps = mapAppUrl({ cityId, latitude: service.lat!, longitude: service.lng!, place: service.address ? { name: service.name, address: service.address } : undefined }, 'google');
  // Owner 2026-12-09 "주변파킹도 넣고": same map-app parking search as the place card.
  const parking = () => void Linking.openURL(mapAppUrl({ cityId, latitude: service.lat!, longitude: service.lng! }, 'parking', Platform.OS === 'ios')).catch(warn);
  const button = (label: string, analyticsId: string, onPress: () => void, filled = false, role: 'button' | 'link' = 'link') => <Pressable key={label} analyticsId={analyticsId} accessibilityRole={role} onPress={() => { play('selection'); onPress(); }} hitSlop={4}
    style={[mapCard.button, filled ? { backgroundColor: theme.accent } : { backgroundColor: theme.backgroundElement, borderColor: theme.line, borderWidth: StyleSheet.hairlineWidth }]}>
    <ThemedText type="smallBold" numberOfLines={1} style={filled ? { color: theme.accentInk } : undefined}>{label}</ThemedText></Pressable>;
  return <View style={mapCard.body}>
    <View style={styles.cardTop}>
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={2}>{service.name}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={2}>{[formatNearbyDistance(distance, tr), service.address ?? service.area].filter(Boolean).join(' · ')}</ThemedText>
      </View>
      <Pressable analyticsId="service.map.close" accessibilityRole="button" accessibilityLabel={tr('카드 닫기')} onPress={() => { play('selection'); onClose(); }} hitSlop={12}>
        <ThemedText type="smallBold" themeColor="textSecondary">✕</ThemedText>
      </Pressable>
    </View>
    {shown && <View style={mapCard.rating} accessible accessibilityLabel={tr('평균 {0}점, 10점 만점, 글링 {1}개 평가', shown.average.toFixed(1), shown.count)}>
      <ThemedText type="smallBold"><GlingRatingIcon score={shown.average} />{' '}{shown.average.toFixed(1)}<ThemedText type="small" themeColor="textSecondary"> /10</ThemedText></ThemedText>
      <ThemedText type="small" themeColor="textSecondary">{tr('글링 {0}개 평가', shown.count.toLocaleString(locale))}</ThemedText>
    </View>}
    {prices.length ? prices.slice(0, 3).map((price, index) => <View key={index} style={mapCard.priceRow}>
      <ThemedText type="small" numberOfLines={1} style={styles.flex}>{language === 'en' ? price.item : price.itemKo ?? price.item}</ThemedText>
      <ThemedText type="smallBold">{`${priceLabel(price)} ${unitLabel(price.unit, language)}`}</ThemedText>
    </View>)
    : <ThemedText type="small" themeColor="textSecondary">{service.quoteOnly ? tr('가격은 문의해야 알 수 있어요') : tr('공개된 가격이 없어요')}</ThemedText>}
    {prices.length > 3 && <ThemedText type="caption" themeColor="textSecondary">{tr('가격 {0}개 더 있어요', prices.length - 3)}</ThemedText>}
    <View style={mapCard.buttons}>
      {button(tr('가격 비교'), 'service.map.compare', onCompare, true, 'button')}
      {site && button(tr('웹사이트 ↗'), 'service.map.website', () => open(site, warn, () => track(cityId, service, 'business_website')))}
      {button('Google Maps ↗', 'service.map.maps', () => open(maps, warn, () => track(cityId, service, 'business_directions')))}
      {button(tr('주차') + ' ↗', 'discovery.parking', parking)}
    </View>
    {button(tr('프로필 보기'), 'service.map.profile', onProfile, false, 'button')}
  </View>;
}
const mapCard = StyleSheet.create({
  body: { gap: 8 }, rating: { flexDirection: 'row', alignItems: 'baseline', gap: 8 }, priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // Two buttons a row so "Google Maps ↗" never breaks mid-label (owner 2026-12-10).
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 }, button: { flex: 1, minWidth: '40%', minHeight: 37, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  // Map exception (docs/design-system.md): 32pt pills with 12pt text like the map's chip labels; hitSlop keeps the 44pt touch area.
  pill: { ...ControlStyles.pill, minHeight: 32, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12 }, pillText: { fontSize: 12, lineHeight: 16 },
  body: { paddingHorizontal: 16, gap: 10 },
  controls: { flexDirection: 'row', alignItems: 'center' }, menuButton: { alignSelf: 'flex-start' },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  itemRow: { gap: 8, paddingVertical: 2 },
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }, half: { width: '49%' },
  find: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  findInput: { flex: 1, minWidth: 0, fontSize: 15, paddingVertical: 8 }, cardBody: { paddingHorizontal: 12, paddingVertical: 10, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }, price: { alignItems: 'flex-end', maxWidth: '45%' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  was: { textDecorationLine: 'line-through' },
  notes: { paddingHorizontal: 12, paddingBottom: 8, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingBottom: 10 },
  tableRow: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: StyleSheet.hairlineWidth },
  nameCell: { width: 132, paddingVertical: 10, paddingRight: 8, justifyContent: 'center' },
  cell: { width: 92, minHeight: 44, paddingVertical: 8, paddingHorizontal: 6, justifyContent: 'center', alignItems: 'flex-end' },
  footer: { paddingTop: 8 },
});
