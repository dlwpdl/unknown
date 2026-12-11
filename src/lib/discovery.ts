import { getLocale, tr } from '../i18n/index.ts';
import { exactListingAddress } from './neighborhoods.ts';
import { listingPin } from './listing-details.ts';
import { googleMapsPin, googlePinUrl, postMapBody, type PostPin } from './post-maps.ts';
import type { Post } from './types.ts';
import { EVENT_TIMEZONES, festivalLocalDay, type EventCity, type TicketmasterEvent } from '../../supabase/functions/_shared/ticketmaster.ts';
import { CITY_TOP25, type CityTop25Place } from './city-top25.ts';
import type { CityPlace } from './city-places.ts';
import { merchantMapsUrl } from './merchant-source.ts';
import { CITIES } from './mock.ts';

export const TOP25_GOLD = '#F4CA78';
// M1 (owner 2026-11-05): a place's state. The dot always comes with the word, so colour is never the only signal; a pin names the first that holds, in this order.
// 뜨는 중·인기 come from the server (members' activity, get_city_place_saves), or 뜨는 중 from a cited outside source (CityPlace.hot);
// 새로 생김 from the place data (CityPlace.opened); 친구가 저장 from the viewer's friends who share their saves.
// 로우키 (owner 2026-12-06): 2+ members keep it saved (가 봤어요 saves too), yet it is in neither the 뜨는 중 nor the 인기 list.
export const PLACE_STATUS = {
  new: { label: '새로 생김', empty: '새로 생긴 곳이 없어요', color: '#3FA34D' },
  trending: { label: '뜨는 중', empty: '지금 뜨는 곳이 없어요', color: '#E8743B' },
  popular: { label: '인기', empty: '인기 있는 곳이 없어요', color: '#E0559A' },
  lowkey: { label: '로우키', empty: '로우키인 곳이 없어요', color: '#7A6FB0' },
  friends: { label: '친구가 저장', empty: '친구가 저장한 곳이 없어요', color: '#4A7FE0' },
} as const;
export type MapPlaceStatus = keyof typeof PLACE_STATUS;
// A place opened in the last 90 days is new; an outside source's word that it is hot holds for 60 days.
const recentDay = (day: string | undefined, days: number, now: number) => { const at = Date.parse(`${day}T00:00:00Z`); return at <= now && now - at < (days + 1) * 86_400_000; };
export const placeHot = (place: Pick<CityPlace, 'hot'> | undefined, now: number) => place?.hot && recentDay(place.hot.since, 60, now) ? place.hot : null;
/** Every state a map place has, in PLACE_STATUS order. `saved` is the server's state and `savers` its saver count (get_city_place_saves); an older server gives none. */
export function placeStatuses(place: Pick<CityPlace, 'opened' | 'hot'> | undefined, saved: 'trending' | 'popular' | null | undefined, friendSaved: boolean, now: number, savers = 0): MapPlaceStatus[] {
  const trending = saved === 'trending' || !!placeHot(place, now);
  return (Object.keys(PLACE_STATUS) as MapPlaceStatus[]).filter(id => id === 'new' ? recentDay(place?.opened?.on, 90, now)
    : id === 'trending' ? trending : id === 'popular' ? saved === 'popular' : id === 'lowkey' ? savers >= 2 && !trending && saved !== 'popular' : friendSaved);
}

// `art` is the 3D picture drawn in the category's map pin (src/lib/map-pin-art.ts); categories without their own share the nearest one.
export const DISCOVERY_CATEGORIES = [
  { id: 'housing', label: '부동산', short: '집', color: '#70BFAF', art: 'housing' },
  { id: 'used', label: '중고거래', short: '중고', color: '#E9B86C', art: 'used' },
  { id: 'festival', label: '페스티벌', short: '축제', color: '#CBB9FF', art: 'festival' },
  { id: 'exhibition', label: '전시', short: '전시', color: '#E7A5C0', art: 'events' },
  { id: 'event', label: '이벤트', short: '행사', color: '#5F7CF3', art: 'events' },
  { id: 'nature', label: '자연', short: '자연', color: '#A8C39B', art: 'places' },
  { id: 'cafe', label: '카페', short: '카페', color: '#D7BD92', art: 'cafe' },
  { id: 'dining', label: '다이닝', short: '맛집', color: '#D79681', art: 'dining' },
  { id: 'shopping', label: '쇼핑', short: '쇼핑', color: '#92C4C7', art: 'shopping' },
  { id: 'trip', label: '근교 여행', short: '여행', color: '#9BAED1', art: 'travel' },
  { id: 'activity', label: '액티비티', short: '활동', color: '#82ADF0', art: 'events' },
  { id: 'nightlife', label: '나이트라이프', short: '밤', color: '#DD737F', art: 'nightlife' },
  { id: 'library', label: '도서관', short: '책', color: '#B8A270', art: 'places' },
  { id: 'place', label: '장소', short: '장소', color: '#B6B9CC', art: 'places' },
] as const;
export type DiscoveryCategory = typeof DISCOVERY_CATEGORIES[number]['id'];
// 'bubble' and 'meetups' are the map's live layers (말풍선·근처 모임); chosen like any chip, they match no list item (owner 2026-12-06 "고른 것만").
export type DiscoveryFilter = 'all' | 'top25' | 'visited' | 'delivery' | 'nightlife' | 'festival' | 'cafe' | 'dining' | 'places' | 'events' | 'housing' | 'used' | 'bubble' | 'meetups';
export type DiscoveryDate = 'all' | 'today' | 'week' | 'weekend' | 'date';
// Owner 2026-11-04: sub-filters differ per map category. These ids are the catalog values in CityPlace.subcategories.
// Owner 2026-11-05 added the rest; scripts/map-subcategories.py fills them from each place's OSM tags. A place's pin names
// its first kind of place in this order (pinSubcategory), so the specific ones come before the general ones (칵테일 바 before 바).
export const PLACE_SUBCATEGORIES = [
  { id: 'breakfast', filter: 'dining', label: '아침' }, { id: 'lunch', filter: 'dining', label: '점심' }, { id: 'dinner', filter: 'dining', label: '저녁' },
  { id: 'late_night', filter: 'dining', label: '늦은 밤' }, { id: 'solo', filter: 'dining', label: '혼밥' }, { id: 'date', filter: 'dining', label: '데이트' },
  { id: 'korean', filter: 'dining', label: '한식' }, { id: 'japanese', filter: 'dining', label: '일식' }, { id: 'chinese', filter: 'dining', label: '중식' },
  { id: 'vietnamese', filter: 'dining', label: '베트남' }, { id: 'thai', filter: 'dining', label: '태국' }, { id: 'indian', filter: 'dining', label: '인도 음식' },
  { id: 'italian', filter: 'dining', label: '이탈리안' }, { id: 'mexican', filter: 'dining', label: '멕시칸' }, { id: 'burger', filter: 'dining', label: '버거' },
  { id: 'pizza', filter: 'dining', label: '피자' }, { id: 'seafood', filter: 'dining', label: '해산물' }, { id: 'vegan', filter: 'dining', label: '비건' },
  { id: 'izakaya', filter: 'nightlife', label: '이자카야' }, { id: 'pocha', filter: 'nightlife', label: '포차' }, { id: 'karaoke', filter: 'nightlife', label: '노래방' },
  { id: 'speakeasy', filter: 'nightlife', label: '스피크이지' }, { id: 'cocktail_bar', filter: 'nightlife', label: '칵테일 바' }, { id: 'wine_bar', filter: 'nightlife', label: '와인 바' },
  { id: 'sports_bar', filter: 'nightlife', label: '스포츠 바' }, { id: 'jazz', filter: 'nightlife', label: '재즈' }, { id: 'pub', filter: 'nightlife', label: '펍·술집' },
  { id: 'club', filter: 'nightlife', label: '클럽' }, { id: 'bar', filter: 'nightlife', label: '바' }, { id: 'brewery', filter: 'nightlife', label: '브루어리' },
  { id: 'live_music', filter: 'nightlife', label: '라이브 음악' }, { id: 'happy_hour', filter: 'nightlife', label: '해피아워' },
  { id: 'ice_cream', filter: 'cafe', label: '아이스크림' }, { id: 'dessert', filter: 'cafe', label: '디저트' }, { id: 'brunch', filter: 'cafe', label: '브런치' },
  { id: 'work_friendly', filter: 'cafe', label: '작업하기 좋은 곳' }, { id: 'bakery', filter: 'cafe', label: '베이커리' }, { id: 'bubble_tea', filter: 'cafe', label: '버블티' },
  { id: 'matcha', filter: 'cafe', label: '말차' }, { id: 'roastery', filter: 'cafe', label: '로스터리' },
  { id: 'park', filter: 'places', label: '공원' }, { id: 'beach', filter: 'places', label: '해변' }, { id: 'garden', filter: 'places', label: '정원' },
  { id: 'viewpoint', filter: 'places', label: '전망대' }, { id: 'trail', filter: 'places', label: '산책·하이킹' }, { id: 'museum', filter: 'places', label: '박물관' },
  { id: 'gallery', filter: 'places', label: '미술관·갤러리' }, { id: 'library', filter: 'places', label: '도서관' }, { id: 'zoo_aquarium', filter: 'places', label: '동물원·아쿠아리움' },
  { id: 'historic', filter: 'places', label: '역사 명소' }, { id: 'market', filter: 'places', label: '시장' }, { id: 'theatre', filter: 'places', label: '공연장' },
  { id: 'cinema', filter: 'places', label: '영화관' }, { id: 'bowling', filter: 'places', label: '볼링' }, { id: 'arcade', filter: 'places', label: '오락실' },
  { id: 'escape_room', filter: 'places', label: '방탈출' },
] as const;
// Owner 2026-11-10: these say when or with whom to go, not what the place is, so a pin's second line skips them (한식, not 점심).
export const SITUATION_SUBCATEGORIES: ReadonlySet<string> = new Set(['breakfast', 'lunch', 'dinner', 'late_night', 'solo', 'date', 'work_friendly', 'happy_hour']);
/** The sub-filter a map pin names: the first kind of place in list order, or none (the pin then names its category). */
export const pinSubcategory = (subcategories: readonly string[] | undefined) =>
  PLACE_SUBCATEGORIES.find(option => !SITUATION_SUBCATEGORIES.has(option.id) && subcategories?.includes(option.id));
export type PlaceSubcategory = typeof PLACE_SUBCATEGORIES[number]['id'];
export const PRICE_LEVELS = [1, 2, 3, 4] as const;
export const priceSymbol = (level: number) => '$'.repeat(level);
/** '$–$$' for a run, '$ · $$$' for a gap, '' for none. */
export function priceLabel(levels: readonly number[]) {
  const sorted = [...new Set(levels)].filter(level => (PRICE_LEVELS as readonly number[]).includes(level)).sort((a, b) => a - b);
  if (sorted.length > 1 && sorted.at(-1)! - sorted[0] === sorted.length - 1) return `${priceSymbol(sorted[0])}–${priceSymbol(sorted.at(-1)!)}`;
  return sorted.map(priceSymbol).join(' · ');
}
/** Price and sub-filter choices: an item without the value is left out, never assumed to match. */
export function discoveryRefines(item: Pick<DiscoveryItem, 'place'>, priceLevels: readonly number[], subcategories: readonly string[]) {
  return (!priceLevels.length || priceLevels.includes(item.place?.priceLevel ?? 0))
    && (!subcategories.length || subcategories.some(id => item.place?.subcategories?.includes(id)));
}
export type DiscoveryItem = {
  id: string; source: 'post' | 'event' | 'place'; sourceId: string; cityId: string; title: string;
  category: DiscoveryCategory; label: string; latitude: number | null; longitude: number | null;
  price: number | null; imageUri?: string; post?: Post; event?: TicketmasterEvent;
  startsAt?: string | null; endsAt?: string | null; localDate?: string | null;
  top25?: CityTop25Place;
  place?: CityPlace;
  glingVisited?: { sourceUrl: string; line?: { ko: string; en: string } };
  delivery?: boolean;
  merchantId?: string;
  webshopDiscount?: number;
};

/** The member's tap on a map pin for the admin numbers (20261209150000_map_pin_events.sql): a catalog place, a 생활 서비스 business
 * (pin id svc:<service id>) or a home/used listing, with its kind and id. Other pins (events, meetups, bubbles) return null. */
export function mapPinEvent(id: string, items: readonly Pick<DiscoveryItem, 'id' | 'source' | 'sourceId' | 'cityId' | 'category' | 'place'>[]) {
  type Pin = { kind: 'place_pin' | 'business_pin' | 'housing_pin' | 'used_pin'; targetId: string; cityId: string };
  if (id.startsWith('svc:')) {
    const targetId = id.slice('svc:'.length), cityId = /^svc:([a-z0-9-]{1,64}):[a-z0-9-]{1,80}$/.exec(targetId)?.[1];
    return cityId ? { kind: 'business_pin', targetId, cityId } satisfies Pin : null;
  }
  const item = items.find(value => value.id === id);
  if (item?.source === 'place' && item.place) return { kind: 'place_pin', targetId: item.place.id, cityId: item.place.cityId } satisfies Pin;
  if (item?.source === 'post' && (item.category === 'housing' || item.category === 'used')) return { kind: `${item.category}_pin`, targetId: item.sourceId, cityId: item.cityId } satisfies Pin;
  return null;
}

let placeMapRequestId = 0;
export function placeMapRoute(place: Pick<CityPlace, 'id' | 'cityId' | 'glingVisited'>) {
  return { pathname: '/map' as const, params: { cityId: place.cityId, placeId: place.id, category: place.glingVisited ? 'visited' : 'top25',
    placeRequest: Date.now().toString(36) + '-' + (++placeMapRequestId).toString(36) } };
}

/** The kind a card or pin names; a game in the festival row says 스포츠 so it never reads as a festival (QA C22-2). */
export const discoveryKind = (item: Pick<DiscoveryItem, 'category' | 'event'>) =>
  item.event?.segment === 'Sports' ? '스포츠' : DISCOVERY_CATEGORIES.find(value => value.id === item.category)!.label;

// Owner 2026-12-09: 페스티벌's sub-chips come from the events' own classification, so they change with the festival row; no hand-kept list.
export const EVENT_KINDS = { festival: '대형 페스티벌', music: '공연·콘서트', comedy: '코미디', theatre: '연극·공연예술', sports: '스포츠', film: '영화', other: '기타' } as const;
export type EventKind = keyof typeof EVENT_KINDS;
const GENRE_KINDS: Record<string, EventKind> = { festival: 'festival', 'fairs & festivals': 'festival', comedy: 'comedy', theatre: 'theatre' };
const SEGMENT_KINDS: Record<string, EventKind> = { music: 'music', 'arts & theatre': 'theatre', theatre: 'theatre', sports: 'sports', film: 'film' };
/** An event's kind: its genre when that names one, else its segment, else 기타. */
export const eventKind = (event: Pick<TicketmasterEvent, 'segment' | 'genre'> | undefined): EventKind =>
  GENRE_KINDS[event?.genre?.toLowerCase() ?? ''] ?? SEGMENT_KINDS[event?.segment?.toLowerCase() ?? ''] ?? 'other';
/** The festival sub-chips for these items, most items first and 기타 last; a city has only ~7 festivals, so a kind with one item still gets its chip. Fewer than two kinds means no row. */
export function eventKindOptions(items: readonly Pick<DiscoveryItem, 'category' | 'event'>[]): { id: EventKind; count: number }[] {
  const counts = new Map<EventKind, number>();
  for (const item of items) if (item.category === 'festival') counts.set(eventKind(item.event), (counts.get(eventKind(item.event)) ?? 0) + 1);
  const order = Object.keys(EVENT_KINDS);
  const options = [...counts].map(([id, count]) => ({ id, count }))
    .sort((a, b) => +(a.id === 'other') - +(b.id === 'other') || b.count - a.count || order.indexOf(a.id) - order.indexOf(b.id));
  return options.length > 1 ? options : [];
}
/** Whether a festival item falls under the chosen sub-chip; other categories always pass. A kind merged into 기타 counts as 기타. */
export function eventKindMatches(item: Pick<DiscoveryItem, 'category' | 'event'>, kind: EventKind | null, options: readonly { id: EventKind }[]) {
  if (!kind || item.category !== 'festival') return true;
  const own = eventKind(item.event);
  return (options.some(option => option.id === own) ? own : 'other') === kind;
}

/** The map category a place is filed under; the place screen names it the same way (owner 2026-11-11). */
export const placeCategory = (place: Pick<CityPlace, 'nightlife' | 'category'>) =>
  place.nightlife ? 'nightlife' : place.category === 'food' ? 'dining' : place.category === 'cafe' ? 'cafe' : 'place';

/** 웹샵 제휴 (owner 2026-11-12): a map restaurant or cafe that no business holds yet. `links` is null until the business links load. */
export const webshopApplicable = (place: Pick<CityPlace, 'id' | 'nightlife' | 'category'>, links: Record<string, string> | null) =>
  !!links && !links[place.id] && place.id.startsWith('osm:') && ['dining', 'cafe'].includes(placeCategory(place));

export function discoveryPlace(place: CityPlace): DiscoveryItem | null {
  if (!Number.isFinite(place.latitude) || Math.abs(place.latitude) > 90 || !Number.isFinite(place.longitude) || Math.abs(place.longitude) > 180) return null;
  const category = placeCategory(place);
  const pick = place.recommendation?.placeId === place.id ? place.recommendation : null;
  return { id: `place:${place.cityId}:${place.id}`, source: 'place', sourceId: place.id, cityId: place.cityId, title: place.name,
    category, label: place.address || place.name,
    latitude: place.latitude, longitude: place.longitude, price: null, imageUri: place.photo?.uri, place,
    ...(place.glingVisited ? { glingVisited: place.glingVisited } : {}),
    ...(pick ? { top25: { id: place.id, cityId: place.cityId, title: place.name, label: place.address || place.name,
      category, latitude: place.latitude, longitude: place.longitude, reason: pick.reason, reasonEn: pick.reasonEn,
      sourceUrl: pick.sourceUrl, postIds: [] } } : {}) };
}

export function mergeCityTop25(items: DiscoveryItem[], cityId: string, picks: readonly CityTop25Place[] = CITY_TOP25): DiscoveryItem[] {
  const ids = new Set<string>(), bindings = new Set<string>(), counts = new Map<string, number>();
  for (const pick of picks) {
    const key = `${pick.cityId}:${pick.id}`;
    let source: URL;
    try { source = new URL(pick.sourceUrl); } catch { throw new Error('INVALID_TOP25_SOURCE'); }
    if (source.protocol !== 'https:' || source.username || source.password
      || ![pick.id, pick.cityId, pick.title, pick.label, pick.reason].every(value => typeof value === 'string' && value.trim() && value.length <= 500)
      || pick.id.length > 80 || pick.cityId.length > 64 || /[\u0000-\u001f\u007f]/.test(pick.id + pick.cityId)
      || !Number.isFinite(pick.latitude) || Math.abs(pick.latitude) > 90 || !Number.isFinite(pick.longitude) || Math.abs(pick.longitude) > 180
      || !DISCOVERY_CATEGORIES.some(category => category.id === pick.category) || ['housing', 'used', 'event', 'festival'].includes(pick.category)
      || ids.has(key) || !Array.isArray(pick.postIds) || pick.postIds.some(id => typeof id !== 'string' || !id.trim() || id.length > 180)) throw new Error('INVALID_TOP25_PLACE');
    ids.add(key);
    const count = (counts.get(pick.cityId) ?? 0) + 1;
    if (count > 50) throw new Error('TOP25_CITY_LIMIT');
    counts.set(pick.cityId, count);
    for (const postId of pick.postIds) {
      const binding = `${pick.cityId}:${postId}`;
      if (bindings.has(binding)) throw new Error('AMBIGUOUS_TOP25_POST');
      bindings.add(binding);
    }
  }
  const visible = items.filter(item => item.cityId === cityId), merged = new Set<string>();
  const places = picks.filter(pick => pick.cityId === cityId).map(pick => {
    const catalog = visible.find(item => item.source === 'place' && item.place && item.sourceId === pick.id);
    if (catalog) merged.add(catalog.id);
    const recommendations = visible.filter(item => item.source === 'post' && item.post && item.post.kind !== 'listing'
      && !['housing', 'used', 'event', 'festival'].includes(item.category) && pick.postIds.includes(item.sourceId));
    recommendations.forEach(item => merged.add(item.id));
    const first = recommendations[0];
    return { id: `place:${cityId}:${pick.id}`, source: 'place' as const, sourceId: pick.id, cityId, title: pick.title,
      category: pick.category, label: pick.label, latitude: pick.latitude, longitude: pick.longitude,
      price: first?.price ?? null, imageUri: first?.imageUri ?? catalog?.imageUri, post: first?.post, top25: pick, place: catalog?.place,
      ...(catalog?.glingVisited ? { glingVisited: catalog.glingVisited } : {}) };
  });
  return [...places, ...visible.filter(item => !merged.has(item.id))];
}
const categoryFor = (post: Post): DiscoveryCategory => {
  if (post.tag.slug === 'housing' || post.tag.slug === 'used' || post.tag.slug === 'festival') return post.tag.slug;
  const tags = (post.hashtags ?? []).join(' ');
  for (const [pattern, category] of [
    [/전시|exhibition/i, 'exhibition'], [/도서관|library/i, 'library'], [/카페|cafe|café/i, 'cafe'],
    [/나이트라이프|클럽|nightlife/i, 'nightlife'], [/페스티벌|축제|festival/i, 'festival'],
    [/이벤트|event/i, 'event'], [/자연|하이킹|산책|nature/i, 'nature'], [/액티비티|activity/i, 'activity'],
  ] as const) if (pattern.test(tags)) return category;
  return ({ festival: 'festival', food: 'dining', travel: 'trip', shopping: 'shopping' } as Partial<Record<Post['tag']['slug'], DiscoveryCategory>>)[post.tag.slug] ?? 'place';
};
export function discoveryPost(post: Post, now = Date.now()): DiscoveryItem | null {
  if (!['housing', 'used', 'food', 'travel', 'festival', 'shopping'].includes(post.tag.slug)) return null;
  if (post.kind === 'listing' && (!['open', 'partial'].includes(post.listingStatus ?? '') || !(Date.parse(post.expiresAt ?? '') > now))) return null;
  const location = postMapBody(post.body), exact = location.url ? googleMapsPin(location.url) : null;
  // 부동산·중고거래 sit where the category map puts them (listingPin): a business's published address, else the post's 지역 field,
  // else the neighborhood around its map line; never a home or meeting point.
  const listing = post.tag.slug === 'housing' || post.tag.slug === 'used', business = listing && exactListingAddress(post);
  const listed = listing ? listingPin(post, getLocale() === 'en-CA' ? 'en' : 'ko') : null;
  if (!location.url && !listed) return null;
  const address = location.url ? new URL(location.url).searchParams.get('query') : null;
  const pin = listing ? listed : exact;
  const label = listing ? business && exact && location.label ? location.label : listed?.name ?? tr('이 근처') : location.label ?? (!pin && address ? address : tr('공개 위치'));
  return { id: `post:${post.id}`, source: 'post', sourceId: post.id, cityId: post.cityId, title: post.title,
    category: categoryFor(post), label, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null,
    price: typeof post.price === 'number' && Number.isFinite(post.price) ? post.price : null, imageUri: post.imageThumbs?.[0] ?? post.imageUris?.[0], post };
}
// festival: the event is in the festival row the app shows (owner 2026-11-11 "행사 화면과 똑같이"), not a name match.
export function discoveryEvent(event: TicketmasterEvent, cityId: string, now = Date.now(), festival = false): DiscoveryItem | null {
  if (['canceled', 'cancelled', 'postponed', 'unavailable'].includes(event.status)
    || (event.endsAt && Date.parse(event.endsAt) <= now)
    || (!event.endsAt && event.localDate && event.localDate < festivalLocalDay(cityId as EventCity, now))) return null;
  let pin: PostPin | null = null;
  try { if (event.location) { googlePinUrl(event.location); pin = event.location; } } catch { /* Missing venue coordinates stay in the list. */ }
  return { id: `event:${event.id}`, source: 'event', sourceId: event.id, cityId, title: event.name,
    category: festival ? 'festival' : 'event', label: event.venue || event.city,
    latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null, price: event.price?.min ?? null,
    imageUri: event.image ?? undefined, startsAt: event.startsAt, endsAt: event.endsAt, localDate: event.localDate, event };
}
// Owner 2026-11-09: the map's and the place screen's Apple Maps/Google Maps/Waze buttons open the place first; that app's own directions button starts navigation.
export function mapAppUrl(item: Pick<DiscoveryItem, 'cityId'> & { place?: Pick<CityPlace, 'name' | 'address'> } & PostPin, app: 'apple' | 'google' | 'waze' | 'parking', ios = false) {
  const pinUrl = googlePinUrl(item); // also rejects bad coordinates
  // Owner 2026-12-08 "주변 주차": the phone's map app searches parking around this spot; Gling keeps no parking data.
  if (app === 'parking') return ios
    ? `https://maps.apple.com/?${new URLSearchParams({ q: 'Parking', sll: `${item.latitude},${item.longitude}`, z: '16' })}`
    : `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `parking near ${item.latitude},${item.longitude}` })}`;
  if (app === 'waze') return `https://waze.com/ul?${new URLSearchParams({ ll: `${item.latitude},${item.longitude}` })}`;
  // Apple Maps drops a pin named after the place at its exact spot (q labels the pin when ll is given), not a route.
  if (app === 'apple') return `https://maps.apple.com/?${new URLSearchParams({ ...(item.place?.name ? { q: item.place.name } : {}), ll: `${item.latitude},${item.longitude}` })}`;
  // Google search has no location bias, so only a street address pins the right branch; anything else opens the exact pin.
  const place = item.place, city = CITIES.find(entry => entry.id === item.cityId);
  return place && city && /\d/.test(place.address)
    ? merchantMapsUrl([place.name, place.address, city.englishName, city.province, 'Canada'].join(', ')) ?? pinUrl : pinUrl;
}
export function discoveryDays(filter: DiscoveryDate, cityId: string, date = '', now = Date.now()): string[] {
  if (filter === 'all') return [];
  const timezone = EVENT_TIMEZONES[cityId as EventCity];
  if (!timezone) throw new Error('UNSUPPORTED_EVENT_CITY');
  const today = festivalLocalDay(cityId as EventCity, now);
  if (filter === 'today') return [today];
  if (filter === 'date') {
    const value = Date.parse(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(value) || new Date(value).toISOString().slice(0, 10) !== date) throw new Error('INVALID_MAP_DATE');
    return [date];
  }
  const day = new Date(`${today}T12:00:00Z`), weekday = day.getUTCDay();
  if (filter === 'week') return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(day); date.setUTCDate(date.getUTCDate() + offset); return date.toISOString().slice(0, 10);
  });
  if (weekday === 0) return [today];
  day.setUTCDate(day.getUTCDate() + (6 - weekday));
  const saturday = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() + 1);
  return [saturday, day.toISOString().slice(0, 10)];
}
export function discoveryEventOnDays(item: DiscoveryItem, days: readonly string[]): boolean {
  if (!days.length || item.source !== 'event') return true;
  if (!Object.hasOwn(EVENT_TIMEZONES, item.cityId)) return false;
  const startTime = Date.parse(item.startsAt ?? '');
  const start = Number.isFinite(startTime) ? festivalLocalDay(item.cityId as EventCity, startTime) : item.localDate;
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return false;
  const endTime = Date.parse(item.endsAt ?? '');
  if (Number.isFinite(endTime) && Number.isFinite(startTime) && endTime < startTime) return false;
  const end = Number.isFinite(endTime) ? festivalLocalDay(item.cityId as EventCity, endTime - 1) : start;
  return days.some(day => day >= start && day <= end);
}
// 배달 할인은 참여 가게 데이터가 붙기 전까지 항상 비어 있다(필터는 미리 노출).
export function discoveryMatches(item: DiscoveryItem, filters: DiscoveryFilter | readonly DiscoveryFilter[], query: string, top25Only = false) {
  const category = item.category, q = query.trim().toLocaleLowerCase();
  const selected = typeof filters === 'string' ? [filters] : filters;
  return (!top25Only || !!item.top25) && (!selected.length || selected.some(filter => filter === 'all'
    || (filter === 'top25' ? !!item.top25 : filter === 'visited' ? !!item.glingVisited : filter === 'delivery' ? !!item.delivery : filter === 'events' ? item.source !== 'place' && ['festival', 'exhibition', 'event'].includes(category)
      : filter === 'places' ? !['housing', 'used', 'festival', 'event', 'nightlife', 'cafe', 'dining'].includes(category) : category === filter)))
    // No query: skip building the search text (this runs per item, per category, on every pan and tap).
    && (!q || `${item.title} ${item.label} ${item.top25?.reason ?? ''} ${item.post?.business?.name ?? ''} ${item.post?.body ?? ''} ${(item.post?.hashtags ?? []).join(' ')} ${DISCOVERY_CATEGORIES.find(value => value.id === category)?.label}`.toLocaleLowerCase().includes(q)
    // A place's Korean search names (owner 2026-11-08 "영어를 한글로 쳐도 나오게하자"), spaces ignored; never shown.
    || (item.place?.searchNames ?? []).some(name => name.replace(/\s+/g, '').includes(query.replace(/\s+/g, '').toLocaleLowerCase())));
}
