import { Colors } from '@/constants/theme';
import { ControlMotion, ControlStyles, IconSize, controlPresentation } from '@/constants/design-system';
import { useLanguage } from '@/hooks/use-language';
import { PageHeader } from '@/components/page-header';
import { PostAdLabel } from '@/components/post-ad-label';
import { hasAdLabel } from '@/lib/hashtags';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, AppState, KeyboardAvoidingView, Linking, Modal, Platform, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { SymbolView } from '@/components/symbol-view';
import { ClayBoxFill, ClayIcon, ClayPillFill, useClay, useClayBox } from '@/components/clay';
import { openBrowserAsync } from 'expo-web-browser';
import { safeTicketUrl } from '../../supabase/functions/_shared/ticketmaster';
import * as Location from 'expo-location';
import Reanimated, { SlideInDown, SlideOutDown, useReducedMotion } from 'react-native-reanimated';
import { FlatList, Pressable, ScrollView, SwitchMark } from '@/components/analytics-controls';
import { animateLayout, Disclosure } from '@/components/disclosure';
import { ChillingDateInput } from '@/components/chilling-date-input';
import { localDay, parseLocalDay } from '@/lib/chilling-date';
import { DiscoveryMap } from '@/components/discovery-map';
import { LiveDock, LiveSheets, useKeepClearOfNotice, useLive, useLiveMarkers, useMeetupMarkers, meetupMarkersPending, type LiveOpen } from '@/components/live-bubbles';
import { MapListSheet, type SheetSnap } from '@/components/map-list-sheet';
import { FriendSavedLine, MapScopeSheet } from '@/components/map-scope';
import { PlaceHours } from '@/components/place-hours';
import { ReservationButton } from '@/components/reservation-button';
import { WebshopComparisonSheet, WebshopOrderButton } from '@/components/business-webshop';
import { CategoryIcon } from '@/components/category-icon';
import { usePlaceCompose } from '@/hooks/use-place-compose';
import { CityPicker } from '@/components/city-picker';
import { SavedEntryButton, useSavedEntry } from '@/components/saved-entry';
import { CityPlacePhoto } from '@/components/city-place-photo';
import { GlingVisitedBadge as VisitedBadge, Top50Badge } from '@/components/place-badges';
import { FeedAd } from '@/components/feed-ad';
import { SelectionChip } from '@/components/selection-chip';
import { DragSheet } from '@/components/drag-sheet';
import { Tag } from '@/components/list-card';
import { RaisedActionButton } from '@/components/raised-action-button';
import { adsSupported } from '@/lib/ads';
import { contentAdPosition } from '@/lib/content-ad-placement';
import { GlingLoader } from '@/components/gling-loader';
import { StateCard } from '@/components/state-card';
import { TranslationControl } from '@/components/content-translation';
import { useContentTranslation, useTranslationVisibleIds } from '@/hooks/use-content-translation';
import { CONTENT_TRANSLATION_VIEWABILITY } from '@/lib/content-translation';
import { visibleTranslationSource } from '@/lib/translation-source';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useRevealChip } from '@/hooks/use-reveal-chip';
import { useContentVisibility } from '@/hooks/use-content-visibility';
import { useAuth } from '@/lib/auth';
import { useCommunityCity } from '@/lib/community-city';
import { bindBusinessPlaces, loadCityBusinessLinks, loadCityBusinessMapPhotos, loadCityWebshops, type BusinessMapPhotos, type Webshop } from '@/lib/webshops';
import { DELIVERY_PARTNERS, deliveryPartnerPlace } from '@/lib/delivery-partners';
import { discoveryDistanceKm, nearbyZoom, otherCityAt, sortDiscoveryItems } from '@/lib/discovery-sort';
import { DISCOVERY_CATEGORIES, PLACE_STATUS, PLACE_SUBCATEGORIES, PRICE_LEVELS, TOP25_GOLD, discoveryDays, discoveryEvent, mapPinEvent, discoveryKind, discoveryEventOnDays, discoveryMatches, discoveryPlace, discoveryRefines, EVENT_KINDS, eventKindMatches, eventKindOptions, mapAppUrl, mergeCityTop25, pinSubcategory, placeHot, placeStatuses, priceSymbol, type DiscoveryDate, type DiscoveryFilter, type DiscoveryItem, type EventKind, type MapPlaceStatus } from '@/lib/discovery';
import type { DiscoveryBounds } from '@/lib/discovery-map-html';
import { inBounds } from '@/lib/listing-details';
import { cityClock, openState } from '@/lib/opening-hours';
import { getCityPlaces, getCityDiscoveryPlaces, getCityServices } from '@/lib/city-places';
import { MapCategoryList, SERVICES_PATH, type CategoryGroup } from '@/components/map-category-list';
import { SERVICE_MIDS, serviceCounts } from '@/lib/city-services';
import { ADMISSION_SUB, ServiceCompare, ServiceMapCard, ServiceRefineChips, isAdmission, serviceMidOf } from '@/components/service-compare';
import { CITIES } from '@/lib/mock';
import { useCityPlacesRevision } from '@/hooks/use-city-places';
import { loadDiscoveryListings, loadDiscoveryPosts } from '@/lib/discovery-data';
import { getPostImageSource, type FeedCursor } from '@/lib/feed-data';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { isFreshLocation, type LocationFix } from '@/lib/location';
import { loadLiveMap } from '@/lib/live-bubbles';
import { mapCityCenter } from '@/lib/post-map-html';
import { postPublicAddress, type PostPin } from '@/lib/post-maps';
import { loadCityPlaceSaves, loadMapScope, type CityPlaceSave, type FriendSavedPlace, type MapScope, type MapScopePlaces } from '@/lib/profile-friends';
import { recordProductEvent } from '@/lib/product-analytics';
import { supabase } from '@/lib/supabase';
import { safeMerchantSourceUrl } from '@/lib/merchant-source';
import { PUBLIC_SITE, publicCompanyUrl } from '@/lib/public-seo';
import { EVENT_CITIES, eventPriceLabel, eventTime, loadTicketmasterEvents, type EventCity, type TicketmasterEvent } from '@/lib/ticketmaster';
import { loadPublicFestivals } from '@/lib/public-web';

const filters: { id: DiscoveryFilter; label: string }[] = [
  // Visited's picture already carries the gling logo (owner pick 2026-11-04), so its name, shown and read aloud, is just 다녀온 곳 / Visited (QA C15-1).
  { id: 'all', label: '전체' }, { id: 'visited', label: '다녀온 곳' },
  { id: 'top25', label: 'TOP 50' }, { id: 'delivery', label: '배달 할인' },
  { id: 'dining', label: '레스토랑' }, { id: 'cafe', label: '카페' },
  { id: 'festival', label: '페스티벌' }, { id: 'nightlife', label: '나이트라이프' },
  { id: 'places', label: '가볼 만한 곳' },
  { id: 'housing', label: '부동산' }, { id: 'used', label: '중고거래' },
  { id: 'events', label: '행사 전체' },
];
// The place categories after 전체 and 생활 서비스, in the chip row's order; the row, the filter sheet and the category list all read it.
const MAP_CATEGORIES = ['visited', 'top25', 'delivery', 'dining', 'cafe', 'festival', 'nightlife', 'places', 'housing', 'used'] as const;
type Result = { key: string; page: number; items: DiscoveryItem[]; cursor: FeedCursor | null; postMore: boolean; eventMore: boolean; errors: string[]; limited: boolean; festivalIds?: string[] };
const freshMapFix = (fix: LocationFix) => isFreshLocation(fix) && fix.accuracy! <= 250 && Date.now() - fix.measuredAt <= 120000;
const located = (item: DiscoveryItem): item is DiscoveryItem & PostPin => item.latitude !== null && item.longitude !== null;
// The embedded map's far stage, where city pills replace places; searching an area makes no sense there.
const FAR_ZOOM = 8;
const LOCATION_OFF = "위치 권한이 꺼져 있어요. 선택한 도시의 지도는 계속 볼 수 있어요.";
type Registry = { links: Record<string, string>; shops: Webshop[]; photos: BusinessMapPhotos; failed: boolean; ready: boolean };
// One shared empty value each, so a screen without them still hands the memoized list below the same object every render.
const NO_REGISTRY: Registry = { links: {}, shops: [], photos: {}, failed: false, ready: false };
const NO_SAVED_PLACES = new Map<string, FriendSavedPlace | null>();
const placeKey = (item: DiscoveryItem) => item.place?.id ?? item.sourceId;

export default function MapScreen({ onClose, initialFilter, tab = false }: { onClose?: () => void; initialFilter?: DiscoveryFilter; tab?: boolean } = {}) {
  const { city: selectedCity } = useCommunityCity();
  const { cityId, placeId } = useLocalSearchParams<{ cityId?: string; placeId?: string }>();
  const city = (!onClose && CITIES.find(value => value.id === cityId)) || selectedCity;
  const { isAuthed, me } = useAuth();
  const theme = useTheme(), [slot] = useState(mapSlot);
  // The map page lives outside the per-city screen below, so a city change moves it instead of starting a new one (owner 2026-12-09: 4.7–6.6s per city).
  return <View style={[styles.screen, { backgroundColor: theme.background }]}>
    <MapHost slot={slot} />
    <CityMap key={`${city.id}:${isAuthed ? me.id : 'guest'}`} city={city} placeId={onClose ? undefined : placeId} onClose={onClose} initialFilter={initialFilter} tab={tab} slot={slot} />
  </View>;
}
type MapFrame = { left: number; top: number; width: number; height: number };
type MapSlot = ReturnType<typeof mapSlot>;
function mapSlot() {
  let value: { map: ReactElement | null; frame: MapFrame | null } = { map: null, frame: null };
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    set: (next: Partial<typeof value>) => { value = { ...value, ...next }; listeners.forEach(listener => listener()); },
  };
}
function MapHost({ slot }: { slot: MapSlot }) {
  const { map, frame } = useSyncExternalStore(slot.subscribe, slot.get);
  if (!map || !frame) return null;
  return <View style={[styles.mapHost, frame]}>{map}</View>;
}
// Hands the city screen's map to MapHost instead of drawing it here.
function MapPortal({ slot, children }: { slot: MapSlot; children: ReactElement }) {
  useLayoutEffect(() => { slot.set({ map: children }); });
  return null;
}
// Going back to the map from a place or post within a minute shows what it already loaded instead of asking the server again
// (owner 2026-12-08 back-button lag). Only a load that succeeded is remembered, so a failed one is asked again on return.
type Loaded = Record<string, { key: string; at: number }>;
const loadedRecently = (loaded: Loaded, kind: string, key: string) => loaded[kind]?.key === key && Date.now() - loaded[kind].at < 60_000;
function CityMap({ city, placeId, onClose, initialFilter, tab, slot }: { city: (typeof CITIES)[number]; placeId?: string; onClose?: () => void; initialFilter?: DiscoveryFilter; tab: boolean; slot: MapSlot }) {
  const { tr, language } = useLanguage();
  const searchLabel = language === 'en' ? 'Search businesses, places and people' : '비즈니스·장소·사람·이야기 검색';
  const theme = useTheme(), router = useRouter(), reduced = useReducedMotion();
  const clay = useClay(), clayBox = useClayBox();
  const top25Ink = theme === Colors.light ? '#68543A' : TOP25_GOLD;
  const { isAuthed, me, promptLogin } = useAuth(), hidden = useContentVisibility();
  const isFocused = useIsFocused(), targetFocusRef = useRef<string | null>(null);
  const { play } = useInteractionFeedback();
  const { category, placeRequest, cityId: routeCityId, bubbleRequest, only } = useLocalSearchParams<{ category?: string; placeRequest?: string; cityId?: string; bubbleRequest?: string; only?: string }>();
  const { selectCity } = useCommunityCity();
  const initialCategory = initialFilter ?? (onClose ? 'all' : category);
  // A comma list opens with the same union the chips make (home 'Rent·used map' sends housing,used).
  const [selectedFilters, setSelectedFilters] = useState<DiscoveryFilter[]>(() => (initialCategory ?? '').split(',')
    .filter((id): id is DiscoveryFilter => id !== 'all' && filters.some(value => value.id === id)));
  // Chip taps filter the loaded city here, without a new request (owner 2026-12-06 "필터건드니까 렉"); only 페스티벌 alone loads differently.
  const festivalOnly = selectedFilters.length === 1 && selectedFilters[0] === 'festival';
  // The chip just turned on (here or in the filter sheet) scrolls into the row when it sits off screen or cut at the edge (QA Q07).
  // Turning a chip off leaves the row where it is, so the next chip is still under the finger.
  const [revealedFilter, setRevealedFilter] = useState<string>(selectedFilters.at(-1) ?? 'all');
  const filterRow = useRevealChip(revealedFilter, !reduced);
  const top25Only = selectedFilters.length === 1 && selectedFilters[0] === 'top25';
  const deliveryOnly = selectedFilters.length === 1 && selectedFilters[0] === 'delivery';
  const visitedOnly = selectedFilters.length === 1 && selectedFilters[0] === 'visited';
  const eventCategory = selectedFilters.some(value => value === 'festival' || value === 'events');
  const [sheet, setSheet] = useState<SheetSnap>('closed'), [query, setQuery] = useState(''), [search, setSearch] = useState('');
  const [chosenDateFilter, setDateFilter] = useState<DiscoveryDate | null>(null), [date, setDate] = useState('');
  const dateFilter: DiscoveryDate = eventCategory ? chosenDateFilter ?? (selectedFilters.includes('festival') ? 'week' : 'today') : 'all';
  const [dateOpen, setDateOpen] = useState(false), [dateDraft, setDateDraft] = useState(''), [dateError, setDateError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false), [cityOpen, setCityOpen] = useState(false), [categoryPath, setCategoryPath] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null), [center, setCenter] = useState<(PostPin & { requestId: number; zoom?: number }) | null>(null);
  const [sortBy, setSortBy] = useState<'near' | 'discount' | 'saves'>('near');
  const [openNow, setOpenNow] = useState(false), [showUnknown, setShowUnknown] = useState(false);
  // The list's 정렬 sheet and the one row unfolded at a time (owner 2026-12-10 A안).
  const [sortMenu, setSortMenu] = useState(false), [openRow, setOpenRow] = useState<string | null>(null);
  // 보여 줄 곳 (owner 2026-11-04): 모두, or only the places I or my friends saved. Saved data loads only while one is chosen.
  const [scope, setScope] = useState<MapScope>('all'), [scopeOpen, setScopeOpen] = useState(false);
  const [scopeResult, setScopeResult] = useState<{ key: string; value: MapScopePlaces | null } | null>(null);
  const [priceLevels, setPriceLevels] = useState<number[]>([]), [subcategories, setSubcategories] = useState<string[]>([]), [eventKindPick, setEventKindPick] = useState<EventKind | null>(null);
  const [statusFilter, setStatusFilter] = useState<MapPlaceStatus | null>(null);
  // 생활 서비스 (1.8.1): the service whose prices the sheet compares; null while the map shows places.
  const [servicesOpen, setServicesOpen] = useState(false), [serviceSub, setServiceSub] = useState<string | null>(null), [serviceId, setServiceId] = useState<string | null>(null);
  // The chosen service chip may sit past the screen edge when a kind opens on its busiest sub (QA svc-chip-offscreen).
  const serviceRow = useRevealChip(`svc_${serviceSub}`, !reduced);
  // The last pressed category chip and a press count, so its icon plays its gesture once per press.
  const [bump, setBump] = useState({ id: '', n: 0 });
  const [moved, setMoved] = useState<{ bounds: DiscoveryBounds; zoom?: number } | null>(null), [region, setRegion] = useState<DiscoveryBounds | null>(null);
  const [contentHeight, setContentHeight] = useState(0);
  const viewerScope = isAuthed ? me.id : 'guest', registryKey = `${city.id}:${viewerScope}`;
  const [registrySnapshot, setRegistry] = useState<Registry & { key: string }>({ key: '', ...NO_REGISTRY });
  const registry = registrySnapshot.key === registryKey ? registrySnapshot : NO_REGISTRY;

  const [closedCardId, setClosedCardId] = useState<string | null | undefined>(undefined);
  const cardOpen = closedCardId !== selectedId;
  const [userLocation, setUserLocation] = useState<PostPin | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  // Stays mounted after closing so iOS can open the webshop once the sheet has dismissed.
  const [webshopOrder, setWebshopOrder] = useState<{ shop: Webshop; name: string; open: boolean } | null>(null);
  const [mapFiltersHeight, setMapFiltersHeight] = useState(0);
  const [visibleResultIds, setVisibleResultIds] = useTranslationVisibleIds();
  const trackTranslationResults = useCallback(({ viewableItems }: { viewableItems: { item: DiscoveryItem }[] }) =>
    setVisibleResultIds(viewableItems.map(({ item }) => item.id)), [setVisibleResultIds]);
  const [locating, setLocating] = useState(false), [locationError, setLocationError] = useState('');
  const [attempt, setAttempt] = useState(0), [now, setNow] = useState(() => Date.now());
  const [result, setResult] = useState<Result | null>(null), [pendingKey, setPendingKey] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null), locationRevision = useRef(0), morePending = useRef(false), loaded = useRef<Loaded>({});
  useEffect(() => {
    const loadedKey = `${registryKey}:${attempt}`;
    if (!isFocused || loadedRecently(loaded.current, 'registry', loadedKey)) return;
    const controller = new AbortController();
    void Promise.allSettled([loadCityBusinessLinks(supabase, city.id, controller.signal), loadCityWebshops(supabase, city.id, controller.signal), loadCityBusinessMapPhotos(supabase, city.id, controller.signal)]).then(([links, shops, photos]) => {
      if (controller.signal.aborted) return;
      if (links.status === 'fulfilled' && shops.status === 'fulfilled' && photos.status === 'fulfilled') loaded.current.registry = { key: loadedKey, at: Date.now() };
      setRegistry({ key: registryKey, links: links.status === 'fulfilled' ? links.value : {}, shops: shops.status === 'fulfilled' ? shops.value : [], photos: photos.status === 'fulfilled' ? photos.value : {}, failed: links.status === 'rejected' || shops.status === 'rejected', ready: true });
    });
    return () => controller.abort();
  }, [city.id, attempt, isFocused, registryKey]);
  // The minute clock moves the day list only at midnight; one array per list keeps the place filter from re-running every minute.
  const daysKey = discoveryDays(dateFilter, city.id, date, now).join(',');
  const days = useMemo(() => daysKey ? daysKey.split(',') : [], [daysKey]);
  const key = `${city.id}:${viewerScope}:${festivalOnly ? 'festival' : 'all'}:${search}:${daysKey}:${attempt}`;
  const current = result?.key === key ? result : null;
  const deliveryUnavailable = selectedFilters.includes('delivery') && registry.failed;
  const scopeKey = `${city.id}:${viewerScope}:${scope}:${attempt}`, scopeData = scopeResult?.key === scopeKey ? scopeResult : null;
  useEffect(() => {
    if (scope === 'all' || !isAuthed || !isFocused || loadedRecently(loaded.current, 'scope', scopeKey)) return;
    let active = true;
    void loadMapScope(supabase, scope, city.id, me.id).then(value => { if (active) { loaded.current.scope = { key: scopeKey, at: Date.now() }; setScopeResult({ key: scopeKey, value }); } }, () => { if (active) setScopeResult({ key: scopeKey, value: null }); });
    return () => { active = false; };
  }, [scope, isAuthed, isFocused, scopeKey, city.id, me.id]);
  // M5 (owner 2026-11-05): my own saves get a small mark on their pins in every scope; 내가 저장한 곳 already holds that list, and a failed read just leaves pins plain.
  const [mineResult, setMineResult] = useState<{ key: string; places: MapScopePlaces['places'] } | null>(null);
  const [savedNow, setSavedNow] = useState<Record<string, boolean>>({});
  const mineKey = `${city.id}:${viewerScope}:${attempt}`, mineScope = scope === 'mine';
  useEffect(() => {
    if (mineScope || !isAuthed || !isFocused || loadedRecently(loaded.current, 'mine', mineKey)) return;
    let active = true;
    void loadMapScope(supabase, 'mine', city.id, me.id).then(value => { if (active) { loaded.current.mine = { key: mineKey, at: Date.now() }; setMineResult({ key: mineKey, places: value.places }); } }, () => {});
    return () => { active = false; };
  }, [mineScope, isAuthed, isFocused, mineKey, city.id, me.id]);
  // 친구가 저장 (M1, owner 2026-11-13): friends' shared saves mark their places in every scope; 친구가 저장한 곳 already holds that list, and a failed read just leaves pins plain.
  const [friendsResult, setFriendsResult] = useState<{ key: string; places: MapScopePlaces['places'] } | null>(null);
  const friendsScope = scope === 'friends';
  useEffect(() => {
    if (friendsScope || !isAuthed || !isFocused || loadedRecently(loaded.current, 'friends', mineKey)) return;
    let active = true;
    void loadMapScope(supabase, 'friends', city.id, me.id).then(value => { if (active) { loaded.current.friends = { key: mineKey, at: Date.now() }; setFriendsResult({ key: mineKey, places: value.places }); } }, () => {});
    return () => { active = false; };
  }, [friendsScope, isAuthed, isFocused, mineKey, city.id, me.id]);
  // M3 (owner 2026-11-05): saver totals for this city (CityMap remounts per city). An older server answers null and a failed read keeps what we had, so the map still works without them.
  const [placeSaves, setPlaceSaves] = useState<Map<string, CityPlaceSave> | null>(null);
  useEffect(() => {
    const savesKey = `${city.id}:${attempt}`;
    if (!isFocused || loadedRecently(loaded.current, 'saves', savesKey)) return;
    let active = true;
    void loadCityPlaceSaves(supabase, city.id).then(value => { if (active) { loaded.current.saves = { key: savesKey, at: Date.now() }; setPlaceSaves(value); } }, () => {});
    return () => { active = false; };
  }, [isFocused, city.id, attempt]);
  // M7 (owner 2026-11-05): the compass runs only while this map is on screen after a location fix (that fix already asked for permission).
  // The map component owns the readings, so a turn redraws only the map, not this screen (map lag 2026-11-11).
  const compass = isFocused && !!userLocation;
  // 동네 말풍선 지도 (owner 2026-11-05): bubbles and nearby meetups on this map, its own chips, a card under the map and its sheets.
  // Not in the chat sheet's map (onClose), and only for members; the bubble parts only while the live map loaded (server, or the dev example).
  const live = useLive(), liveOn = !onClose && isAuthed && live.status === 'ready' && !!live.map, meetupsOn = !onClose && isAuthed;
  // 말풍선·근처 모임 are chips like the categories: nothing chosen shows everything, a choice shows only what is chosen (owner 2026-12-06).
  const showBubbles = !selectedFilters.length || selectedFilters.includes('bubble'), showMeetups = !selectedFilters.length || selectedFilters.includes('meetups');
  const layersOnly = selectedFilters.length > 0 && selectedFilters.every(id => id === 'bubble' || id === 'meetups');
  // From the meetups tab the map opens on meetups alone; its one chip brings everything back (owner 2026-11-14 '모임만 보기 만들기').
  const [meetupsOnlyAsked, setMeetupsOnly] = useState(only === 'meetups'), meetupsOnly = meetupsOn && meetupsOnlyAsked;
  const [liveOpen, setLiveOpen] = useState<LiveOpen | null>(null), [dockHeight, setDockHeight] = useState(0), [openedRequest, setOpenedRequest] = useState<string | null>(null);
  const [cityLongitude, cityLatitude] = mapCityCenter(city.englishName);
  const listClear = useKeepClearOfNotice(); // a live notice sits above the list pill too, now that it shares the row over the dock
  useEffect(() => {
    if (!isFocused || !isAuthed || onClose) return;
    const load = () => void loadLiveMap(supabase, me.id, city.id, { latitude: cityLatitude, longitude: cityLongitude }).catch(() => {});
    load();
    const timer = setInterval(() => { if (AppState.currentState === 'active') load(); }, 45000);
    return () => clearInterval(timer);
  }, [isFocused, isAuthed, onClose, me.id, city.id, cityLatitude, cityLongitude]);
  // A request notification opens /discover?bubbleRequest=<id>: show that request once it is in the loaded map.
  if (bubbleRequest && openedRequest !== bubbleRequest && live.map?.received.some(request => request.id === bubbleRequest)) { setOpenedRequest(bubbleRequest); setLiveOpen({ kind: 'received', requestId: bubbleRequest }); }
  // Only a view with nothing to show yet covers the map; coming back to the map refreshes the same results quietly (owner 2026-11-12).
  const waiting = !current || selectedFilters.includes('delivery') && !registry.ready || scope !== 'all' && isAuthed && !scopeData;
  const loading = waiting || pendingKey === key;
  const refresh = () => { morePending.current = false; setAttempt(value => value + 1); setNow(Date.now()); setRegion(null); setMoved(null); };

  useEffect(() => { const timer = setTimeout(() => setSearch(query.trim()), 300); return () => clearTimeout(timer); }, [query]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'background') { locationRevision.current++; setLocating(false); }
      else if (state === 'active') setNow(Date.now());
    });
    const revision = locationRevision;
    return () => { listener.remove(); revision.current++; };
  }, []);
  // The minute clock re-sorts every place (up to 5,000 a city), so it ticks only while the map is on screen (the next tick catches up).
  useEffect(() => {
    if (!isFocused) return;
    const timer = setInterval(() => { if (AppState.currentState === 'active') setNow(Date.now()); }, 60000);
    return () => clearInterval(timer);
  }, [isFocused]);
  const loadPage = useCallback((previous: Result | null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const page = previous ? previous.page + 1 : 0, days = daysKey ? daysKey.split(',') : [];
    setPendingKey(key);
    const showPosts = isAuthed && (!previous || previous.postMore);
    const showEvents = Object.hasOwn(EVENT_CITIES, city.id) && (!previous || previous.eventMore);
    const posts = showPosts ? loadDiscoveryPosts(supabase, city.id, 'all', search, previous?.cursor ?? null, viewerScope, controller.signal)
      : Promise.resolve({ items: [], cursor: previous?.cursor ?? null, hasMore: false });
    const events = showEvents ? (async () => {
      const pages: { events: TicketmasterEvent[]; hasMore: boolean }[] = [];
      let warning = '', festivalIds = previous?.festivalIds ?? [];
      // One day at a time: the shared Ticketmaster turn lets one call through per 510ms, and seven days at once came back partly refused (QA C22-1).
      // 페스티벌 alone asks for no day pages; it shows only the festival row below.
      if (!festivalOnly) for (const day of days.length ? days : [undefined]) {
        if (controller.signal.aborted) break;
        try { pages.push(await loadTicketmasterEvents({ cityId: city.id as EventCity, category: 'all', page, ...(day ? { date: day } : {}) })); }
        catch { warning = "일부 행사 정보를 불러오지 못했어요."; }
      }
      // 페스티벌 is exactly the festival row the events screens show (owner 2026-11-11 "행사 화면과 똑같이"), read the same way they read it; later pages keep that row.
      if (page === 0 && !controller.signal.aborted) {
        try { const festival = await loadPublicFestivals(supabase, city.id); pages.push({ events: festival.events, hasMore: false }); festivalIds = festival.events.map(event => event.id); }
        catch { warning ||= "일부 페스티벌 정보를 불러오지 못했어요."; }
      }
      if (!pages.length) throw new Error('EVENTS_UNAVAILABLE');
      return { items: pages.flatMap(value => value.events.map(event => discoveryEvent(event, city.id, Date.now(), festivalIds.includes(event.id))).filter(item => item !== null)), hasMore: pages.some(value => value.hasMore) && page < 19, warning, festivalIds };
    })() : Promise.resolve({ items: [], hasMore: false, warning: '', festivalIds: previous?.festivalIds });
    void Promise.allSettled([posts, events]).then(([postResult, eventResult]) => {
      if (controller.signal.aborted || request.current !== controller) return;
      if (postResult.status === 'fulfilled' && eventResult.status === 'fulfilled' && !eventResult.value.warning && !previous?.errors?.length) loaded.current.page = { key, at: Date.now() };
      else delete loaded.current.page;
      const added = [...(postResult.status === 'fulfilled' ? postResult.value.items : []), ...(eventResult.status === 'fulfilled' ? eventResult.value.items : [])];
      const unique = [...new Map([...(previous?.items ?? []), ...added].map(item => [item.id, item])).values()];
      setResult({ key, page, items: unique.slice(0, 500), limited: unique.length > 500 || (unique.length === 500 && (postResult.status === 'fulfilled' && postResult.value.hasMore || eventResult.status === 'fulfilled' && eventResult.value.hasMore)),
        cursor: postResult.status === 'fulfilled' ? postResult.value.cursor : previous?.cursor ?? null,
        postMore: postResult.status === 'fulfilled' && postResult.value.hasMore,
        eventMore: eventResult.status === 'fulfilled' && eventResult.value.hasMore,
        festivalIds: eventResult.status === 'fulfilled' ? eventResult.value.festivalIds : previous?.festivalIds,
        errors: [...new Set([...(previous?.errors ?? []), postResult.status === 'rejected' ? "게시물 위치를 불러오지 못했어요." : '', eventResult.status === 'rejected' ? "행사 정보를 불러오지 못했어요." : eventResult.value.warning].filter(Boolean))] });
      morePending.current = false;
      setPendingKey(null);
    });
  }, [key, isAuthed, festivalOnly, city.id, search, viewerScope, daysKey]);
  // 부동산·중고거래 read in full on their own, after the first map page, so a city with many listings neither waits nor hits the 500 cap.
  const listingKey = `${city.id}:${viewerScope}:${search}:${attempt}`;
  const [listings, setListings] = useState<{ key: string; items: DiscoveryItem[] }>({ key: '', items: [] });
  useEffect(() => {
    if (!isFocused || !isAuthed || listings.key === listingKey) return;
    const controller = new AbortController();
    // A failed listing read leaves the rest of the map as it was.
    void loadDiscoveryListings(supabase, city.id, search, viewerScope, controller.signal).then(items => { if (!controller.signal.aborted) setListings({ key: listingKey, items }); }, () => {});
    return () => controller.abort();
  }, [isFocused, isAuthed, listingKey, listings.key, city.id, search, viewerScope]);
  useFocusEffect(useCallback(() => {
    if (!loadedRecently(loaded.current, 'page', key)) loadPage(null);
    // A next page cut off by leaving is not left spinning when the kept results come back.
    return () => { request.current?.abort(); request.current = null; morePending.current = false; locationRevision.current++; setLocating(false); setPendingKey(null); };
  }, [key, loadPage]));

  // Map lag 2026-11-11 (owner "화면 통째로 다시 계산"): the places, list and pins below are rebuilt only when something they show changes,
  // not on a pan, a layout pass or a live-map refresh. A new place catalog comes in as a new revision.
  const placesRevision = useCityPlacesRevision(city.id);
  const services = useMemo(() => { void placesRevision; return getCityServices(city.id); }, [city.id, placesRevision]);
  const { catalogItems, targetItem } = useMemo(() => {
    void placesRevision;
    const catalogPlaces = getCityDiscoveryPlaces(city.id);
    const targetPlace = placeId ? getCityPlaces(city.id).find(place => place.id === placeId) ?? deliveryPartnerPlace(city.id, placeId) : undefined;
    const targetItem = targetPlace ? discoveryPlace(targetPlace) : null;
    const catalogItems = catalogPlaces.map(discoveryPlace).filter(item => item !== null);
    for (const partner of DELIVERY_PARTNERS.filter(value => value.cityId === city.id)) {
      const place = deliveryPartnerPlace(city.id, `partner:${partner.id}`);
      const item = place ? discoveryPlace(place) : null;
      if (item && !catalogItems.some(value => value.id === item.id)) catalogItems.push(item);
    }
    if (targetItem && !catalogItems.some(item => item.id === targetItem.id)) catalogItems.push(targetItem);
    return { catalogItems, targetItem };
  }, [city.id, placeId, placesRevision]);
  const targetId = targetItem?.id, targetLatitude = targetItem?.latitude, targetLongitude = targetItem?.longitude, targetRecommended = !!targetItem?.top25, targetVisited = !!targetItem?.glingVisited;
  useEffect(() => {
    if (!isFocused || !targetId || targetLatitude == null || targetLongitude == null) return;
    const requestKey = targetId + ':' + (placeRequest ?? '');
    if (targetFocusRef.current === requestKey) return;
    targetFocusRef.current = requestKey;
    locationRevision.current++; setLocating(false); setLocationError('');
    setSelectedFilters(targetVisited ? ['visited'] : targetRecommended ? ['top25'] : []); setRevealedFilter(targetVisited ? 'visited' : targetRecommended ? 'top25' : 'all');
    setQuery(''); setSearch(''); setSheet('closed');
    setSelectedId(targetId);
    setCenter({ latitude: targetLatitude, longitude: targetLongitude, requestId: locationRevision.current });
  }, [isFocused, targetId, targetLatitude, targetLongitude, targetRecommended, targetVisited, placeRequest]);
  const publicItems = useMemo(() => {
    const paged = current?.items ?? [], seen = new Set(paged.map(item => item.id));
    const extra = listings.key === listingKey ? listings.items.filter(item => !seen.has(item.id)) : [];
    return [...catalogItems, ...paged, ...extra].filter(item => (item.source !== 'post' || !!item.post && item.post.kind === 'listing' && ['housing', 'used'].includes(item.category))
    && (!item.post || (!hidden('post', item.post.id, item.post.author.id) && (item.post.kind !== 'listing' || (['open', 'partial'].includes(item.post.listingStatus ?? '') && Date.parse(item.post.expiresAt ?? '') > now))))
    && (!item.event || discoveryEvent(item.event, item.cityId, now) !== null));
  }, [catalogItems, current?.items, listings, listingKey, hidden, now]);
  const cityItems = useMemo(() => bindBusinessPlaces(mergeCityTop25(publicItems, city.id), registry.links, registry.shops, registry.photos), [publicItems, city.id, registry.links, registry.shops, registry.photos]);
  const top25Ready = cityItems.some(item => item.top25);
  const visitedReady = cityItems.some(item => item.glingVisited);
  // A saved scope keeps only catalog places whose key someone saved; categories, open-now, price and sub-filters still apply inside it.
  const scopePlaces = scope === 'all' ? null : scopeData?.value?.places ?? NO_SAVED_PLACES;
  const savesOf = useCallback((item: DiscoveryItem) => item.source === 'place' ? placeSaves?.get(placeKey(item)) : undefined, [placeSaves]);
  const friendSaved = friendsScope ? scopePlaces : friendsResult?.key === mineKey ? friendsResult.places : null;
  const friendsOf = useCallback((item: DiscoveryItem) => item.source === 'place' ? friendSaved?.get(placeKey(item)) ?? undefined : undefined, [friendSaved]);
  // Statuses count whole UTC days, so they move only at midnight: the minute clock re-filters and redraws none of the city's places.
  // Each place's statuses are worked out once per day and saves, though the chips, filter, pins and cards all ask.
  const statusDay = Math.floor(now / 86_400_000) * 86_400_000;
  const statusMap = useMemo(() => new Map(cityItems.filter(item => item.source === 'place').map(item => [item, placeStatuses(item.place, savesOf(item)?.status, !!friendsOf(item), statusDay, savesOf(item)?.saverCount)])), [cityItems, savesOf, friendsOf, statusDay]);
  const statusesOf = useCallback((item: DiscoveryItem) => statusMap.get(item) ?? [], [statusMap]);
  // Only 지금 영업 중 reads the clock below; with it off a minute tick leaves the list as it is.
  const hoursNow = openNow ? now : 0;
  const { scopedItems, priceReady, subcategoryOptions, eventKinds, activeEventKind, activePrices, activeSubcategories, statusOptions, activeStatus, shown, discountOrder, savesReady, savesOrder, order, items, unknownItems } = useMemo(() => {
    const scopedItems = scopePlaces ? cityItems.filter(item => item.source === 'place' && scopePlaces.has(placeKey(item))) : cityItems;
    // Filters on the 300ms-settled search, like the server lists, so typing never re-sorts up to 5,000 places per key.
    const matches = scopedItems.filter(item => discoveryMatches(item, selectedFilters, search) && discoveryEventOnDays(item, days));
    // Price choices and sub-filter chips show only when some place here has the value, and a choice only counts while it shows.
    // Price needs no category first (owner 2026-11-13 "장소찾을떄도 필터할수잇게? ... 가격별").
    const priceReady = matches.some(item => !!item.place?.priceLevel);
    const subcategoryOptions = PLACE_SUBCATEGORIES.filter(option => selectedFilters.includes(option.filter) && matches.some(item => item.place?.subcategories?.includes(option.id)));
    // 페스티벌's sub-chips are counted from the festival row already loaded here; a choice counts only while its chip shows.
    const eventKinds = selectedFilters.includes('festival') ? eventKindOptions(matches) : [];
    const activeEventKind = eventKinds.some(option => option.id === eventKindPick) ? eventKindPick : null;
    const activePrices = priceReady ? priceLevels : [], activeSubcategories = subcategories.filter(id => subcategoryOptions.some(option => option.id === id));
    // M1 (owner 2026-11-05): states follow the same rule; with no state anywhere (an older server, no data yet) there are no chips.
    const statusOptions = (Object.keys(PLACE_STATUS) as MapPlaceStatus[]).filter(id => matches.some(item => statusesOf(item).includes(id)));
    const activeStatus = statusFilter && statusOptions.includes(statusFilter) ? statusFilter : null;
    // Price, state and 지금 영업 중 hold for places only; posts and events stay (owner 2026-12-06 "장소에만 걸려요").
    const place = (item: DiscoveryItem) => item.source === 'place';
    const refined = matches.filter(item => discoveryRefines(item, place(item) ? activePrices : [], activeSubcategories) && eventKindMatches(item, activeEventKind, eventKinds) && (!activeStatus || !place(item) || statusesOf(item).includes(activeStatus)) && (!region || located(item) && inBounds(region, item)));
    // 지금 영업 중 uses the city's own clock: closed places leave and places with unknown hours wait in the list's last row.
    const clock = cityClock(city.id, hoursNow), hours = (item: DiscoveryItem) => item.place ? openState(item.place.openingHours, clock) : 'unknown';
    const shown = openNow ? refined.filter(item => !place(item) || hours(item) === 'open') : refined;
    const discountOrder = deliveryOnly && sortBy === 'discount';
    // 저장 많은 순 exists only while some place here has a saver; without any (older server, nothing saved yet) the list stays nearest first.
    // Without a location 가까운 순 cannot sort, so the list shows 저장 많은 순 until one arrives (QA H42-3).
    const savesReady = shown.some(item => !!savesOf(item)?.saverCount), savesOrder = savesReady && (sortBy === 'saves' || sortBy === 'near' && !userLocation);
    const order = discountOrder ? 'discount' : savesOrder ? 'saves' : 'near';
    const items = sortDiscoveryItems(shown, userLocation, order, item => savesOf(item)?.saverCount ?? 0).slice(0, 5000);
    const unknownItems = openNow ? sortDiscoveryItems(refined.filter(item => item.source === 'place' && hours(item) === 'unknown'), userLocation, 'near').slice(0, 5000) : [];
    return { scopedItems, priceReady, subcategoryOptions, eventKinds, activeEventKind, activePrices, activeSubcategories, statusOptions, activeStatus, shown, discountOrder, savesReady, savesOrder, order, items, unknownItems };
  }, [cityItems, scopePlaces, selectedFilters, search, days, priceLevels, subcategories, eventKindPick, statusFilter, savesOf, statusesOf, region, city.id, hoursNow, openNow, deliveryOnly, sortBy, userLocation]);
  const limited = !!current?.limited || shown.length > 5000;
  // The list holds a city's 5,000 places (owner 2026-12-09); the map draws the first 500 in list order (nearest first) to stay fast.
  const pins = useMemo(() => items.filter(located).slice(0, 500), [items]);
  const listedCount = items.length;
  const listData = useMemo(() => { const rows = showUnknown && unknownItems.length ? [...items, ...unknownItems] : items; return rows; }, [showUnknown, unknownItems, items]);
  const hasVerifiedDiscount = items.some(item => Number.isFinite(item.webshopDiscount) && item.webshopDiscount! > 0 && item.webshopDiscount! <= 100);
  // Owner 2026-11-11 (A안): a business with a published webshop gets the order button on its card; the registry already holds the shop.
  const orderButton = useCallback((item: DiscoveryItem) => {
    const shop = item.merchantId ? registry.shops.find(value => value.merchantId === item.merchantId && value.cityId === item.cityId) : undefined;
    return shop ? <WebshopOrderButton shop={shop} notice={false} onPress={() => setWebshopOrder({ shop, name: item.title, open: true })} /> : null;
  }, [registry.shops]);
  // Only show the detail card for a pin the user actually picked; the map stays clear otherwise.
  const selected = useMemo(() => items.find(item => item.id === selectedId) ?? null, [items, selectedId]);
  const mySaved = mineScope ? scopePlaces : mineResult?.key === mineKey ? mineResult.places : null;
  const markers = useMemo(() => pins.map(item => {
    const category = DISCOVERY_CATEGORIES.find(value => value.id === item.category)!;
    // The second line leads with the place's state when it has one (M1), then the first kind of place or the category.
    const subcategory = pinSubcategory(item.place?.subcategories);
    const state = statusesOf(item)[0], status = state ? PLACE_STATUS[state] : null;
    return { id: item.id, latitude: item.latitude, longitude: item.longitude, color: category.color,
      label: `${hasAdLabel(item.post?.hashtags) ? 'AD · ' : ''}${item.title}`.slice(0,80), sublabel: `${status ? `${tr(status.label)} · ` : ''}${tr(subcategory?.label ?? discoveryKind(item))}`.slice(0, 40), icon: category.art,
      ...(item.top25 || item.glingVisited ? { featured: true } : {}), ...(item.top25 ? { top25: true } : {}), ...(item.webshopDiscount ? { discount: item.webshopDiscount } : {}), ...(status ? { statusColor: status.color } : {}),
      ...(item.source === 'place' && (savedNow[`${viewerScope}:${placeKey(item)}`] ?? !!mySaved?.has(placeKey(item))) ? { saved: true } : {}) };
  }), [pins, statusesOf, tr, savedNow, viewerScope, mySaved]);
  const liveMarkers = useLiveMarkers(liveOn ? live.map : null, now, showBubbles, city.id);
  const meetupMarkers = useMeetupMarkers(city.id, viewerScope, now, meetupsOn && (showMeetups || meetupsOnly) && isFocused);
  // The map takes at most 500 pins; bubbles and meetups come first so a full city never pushes them out.
  // The price compare shows only its own sub's businesses that have coordinates (visit-only ones have none); every other pin steps back.
  const serviceSubName = serviceSub ? serviceMidOf(serviceSub)?.subs.find(value => value.id === serviceSub)?.[language === 'en' ? 'en' : 'ko'] : undefined;
  const serviceMarkers = useMemo(() => !serviceSub ? [] : services.filter(value => value.subs.includes(serviceSub) && value.lat !== undefined && value.lng !== undefined).map(value => ({ id: `svc:${value.id}`, latitude: value.lat!, longitude: value.lng!, color: theme.accent, label: value.name.slice(0, 80), sublabel: (serviceSubName ?? '').slice(0, 40) })), [serviceSub, services, theme.accent, serviceSubName]);
  const mapMarkers = useMemo(() => servicesOpen ? serviceMarkers : meetupsOnly ? meetupMarkers : [...liveMarkers, ...meetupMarkers, ...markers].slice(0, 500), [servicesOpen, serviceMarkers, meetupsOnly, liveMarkers, meetupMarkers, markers]);
  const more = scope === 'all' && current && !limited && (!top25Only || top25Ready) && (current.postMore || current.eventMore);
  const open = useCallback((item: DiscoveryItem) => {
    play('selection');
    if (item.merchantId && !onClose) { router.push({ pathname: '/company/[id]', params: { id: item.merchantId } }); return; }
    if (onClose) {
      const source = (item.merchantId ? publicCompanyUrl(item.merchantId) : null) ?? item.place?.sourceUrl ?? (item.event ? safeTicketUrl(item.event.ticketUrl) : null) ?? item.top25?.sourceUrl
        ?? (item.post && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.post.id) ? `${PUBLIC_SITE}/post?id=${encodeURIComponent(item.post.id)}` : '');
      const url = safeMerchantSourceUrl(source);
      if (url) void openBrowserAsync(url).catch(() => { play('warning'); Alert.alert(tr("장소 정보를 열지 못했어요"), tr("인터넷 연결을 확인하고 다시 시도해 주세요.")); });
      else { play('warning'); Alert.alert(tr("장소 정보를 열지 못했어요"), tr("인터넷 연결을 확인하고 다시 시도해 주세요.")); }
      return;
    }
    if (item.source === 'place' && !item.post) {
      if (item.place) router.push({ pathname: '/places/[id]', params: { id: item.place.id, cityId: item.place.cityId } });
      else if (item.glingVisited?.sourceUrl) void Linking.openURL(item.glingVisited.sourceUrl).catch(() => { play('warning'); Alert.alert(tr("장소 정보를 열지 못했어요"), tr("인터넷 연결을 확인하고 다시 시도해 주세요.")); });
      else if (item.top25) void Linking.openURL(item.top25.sourceUrl).catch(() => { play('warning'); Alert.alert(tr("장소 정보를 열지 못했어요"), tr("인터넷 연결을 확인하고 다시 시도해 주세요.")); });
      else Alert.alert(tr('장소 정보 준비 중'), tr('이 장소의 상세 정보를 준비하고 있어요.'));
    } else if (item.source === 'event') router.push({ pathname: '/events/[id]', params: { id: item.sourceId, cityId: city.id } });
    else router.push({ pathname: '/post/[id]', params: { id: item.post?.id ?? item.sourceId } });
  }, [play, onClose, router, tr, city.id]);
  const selectPin = (id: string) => {
    // Guests count business pins only (20261209200000_business_reach_guests.sql).
    const pin = mapPinEvent(id, items);
    if (pin && (isAuthed || pin.kind === 'business_pin')) void recordProductEvent(supabase, { ...pin, platform: Platform.OS }).catch(() => {});
    if (id.startsWith('bubble:')) { const bubbleId = id.slice('bubble:'.length); play('selection'); setLiveOpen(live.map?.mine?.id === bubbleId ? { kind: 'compose', session: Date.now() } : { kind: 'request', bubbleId }); return; }
    // A service pin opens its business card like a place pin (owner 2026-12-09 "다른 식당처럼").
    if (id.startsWith('svc:')) { play('selection'); setServiceId(id.slice('svc:'.length)); setSheet('closed'); return; }
    if (id.startsWith('meetup:')) { play('selection'); router.push({ pathname: '/post/[id]', params: { id: id.slice('meetup:'.length) } }); return; }
    locationRevision.current++; setLocating(false); setLocationError(''); setSelectedId(id); setCenter(null); setSheet('closed');
  };
  const chooseCity = (id: string) => {
    const next = CITIES.find(value => value.id === id && value.state === 'open');
    if (!next) return;
    if (routeCityId && !onClose) router.setParams({ cityId: next.id }); else void selectCity(next);
  };
  // A pan that ends where it started (or a re-sent moveend) keeps the old state, so nothing downstream recomputes.
  const onMoved = useCallback((bounds: DiscoveryBounds, zoom?: number) => setMoved(prev => prev && prev.zoom === zoom && JSON.stringify(prev.bounds) === JSON.stringify(bounds) ? prev : { bounds, zoom }), []);
  // The map covers Canada; Seoul stays in the city picker as coming soon but is left off the zoomed-out map (owner 2026-12-11).
  const mapCities = useMemo(() => CITIES.filter(value => value.province !== 'KR').map(value => ({ id: value.id, name: tr(value.name), englishName: value.englishName, open: value.state === 'open' })), [tr]);
  const cityCenters = useMemo(() => mapCities.map(value => { const [longitude, latitude] = mapCityCenter(value.englishName); return { ...value, center: { latitude, longitude } }; }), [mapCities]);
  const locate = async () => {
    if (locating) return;
    const revision = ++locationRevision.current; setLocating(true); setLocationError('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (revision !== locationRevision.current) return;
      if (!permission.granted) throw new Error('PERMISSION');
      const value = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('TIMEOUT')), 15000); })]);
      if (revision !== locationRevision.current || AppState.currentState !== 'active') return;
      const fix = { latitude: value.coords.latitude, longitude: value.coords.longitude, accuracy: value.coords.accuracy, measuredAt: value.timestamp, mocked: value.mocked ?? false };
      if (!freshMapFix(fix)) throw new Error('INACCURATE');
      setUserLocation({ latitude: fix.latitude, longitude: fix.longitude });
      // No ring (owner 2026-11-08): the map gliding to the dot is the answer, and the list's own lookup was never a tap.
      setSelectedId(null); setMoved(null); setCenter({ latitude: fix.latitude, longitude: fix.longitude, requestId: revision }); // The last pan no longer says what is on screen.
    } catch (error) {
      if (revision !== locationRevision.current) return;
      play('warning'); setLocationError(error instanceof Error && error.message === 'PERMISSION' ? LOCATION_OFF : "현재 위치를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally { if (timer) clearTimeout(timer); if (revision === locationRevision.current) setLocating(false); }
  };
  // Opening the list from its own buttons asks for location once, as the full-screen list did; a category tap leaves the list where it is (owner 2026-12-06 lag).
  const showList = (snap: SheetSnap) => { play('selection'); setMeetupsOnly(false); setSelectedId(null); setSheet(snap); if (!userLocation) void locate(); };
  // Service pins open around the member, close enough to show the nearest few (owner 2026-12-09 "내위치에서 가장가까운곳 주변으로 먼저").
  // An already allowed location is read without asking; otherwise the map recentres on the pins' middle (same zoom) as before.
  useEffect(() => {
    if (!serviceMarkers.length) return;
    if (userLocation) { setCenter({ ...userLocation, zoom: nearbyZoom(userLocation, serviceMarkers), requestId: ++locationRevision.current }); return; }
    setCenter({ latitude: serviceMarkers.reduce((sum, m) => sum + m.latitude, 0) / serviceMarkers.length, longitude: serviceMarkers.reduce((sum, m) => sum + m.longitude, 0) / serviceMarkers.length, requestId: ++locationRevision.current });
    let active = true;
    Location.getForegroundPermissionsAsync().then(({ granted }) => { if (active && granted) void locate(); }, () => {});
    return () => { active = false; };
  }, [serviceMarkers.map(m => m.id).join(), userLocation]); // eslint-disable-line react-hooks/exhaustive-deps -- ids only: a theme or language change rebuilds the markers and must not move the map
  const showMap = () => { play('selection'); setSheet('closed'); };
  const toggleFilter = (value: DiscoveryFilter) => {
    setMeetupsOnly(false); setServicesOpen(false); setServiceSub(null);
    play('selection'); setBump(current => ({ id: value, n: current.n + 1 }));
    setSubcategories([]); setEventKindPick(null);
    if (value === 'all' || !selectedFilters.includes(value)) setRevealedFilter(value);
    setSelectedFilters(current => value === 'all' ? [] : current.includes(value) ? current.filter(id => id !== value) : [...current, value]); setSortBy(value => value === 'saves' ? value : 'near');
    setDateFilter(null); setDate(''); setDateOpen(false); setDateError('');
  };
  const chooseDate = (value: DiscoveryDate) => {
    play('selection'); animateLayout(reduced); // The date field below fades in or out instead of jumping.
    if (value === 'date') { setDateDraft(date || discoveryDays('today', city.id)[0]); setDateError(''); setDateOpen(true); }
    else { setDateFilter(value); setDateOpen(false); setDateError(''); }
  };
  const openFilters = (path: string[] = []) => { play('selection'); setCategoryPath(path); setFiltersOpen(true); };
  // From an open list the filter opens where that list sits, so the next pick is one tap away (owner 2026-12-11).
  const filtersHere = () => {
    const mid = serviceSub && serviceMidOf(serviceSub);
    if (isAdmission(serviceSub)) return openFilters(['festival']);
    if (mid) return openFilters([SERVICES_PATH, `svc:${mid.id}`]);
    const only = selectedFilters.length === 1 ? selectedFilters[0] : null;
    // Only a kind with tiles has a level to land on; one checked in place opens the top.
    openFilters(only && (only === 'festival' || PLACE_SUBCATEGORIES.some(option => option.filter === only)) ? [only] : []);
  };
  const closeFilters = () => { play('selection'); setFiltersOpen(false); setDateOpen(false); setDateError(''); };
  const eventDates = Object.hasOwn(EVENT_CITIES, city.id) && !!eventCategory;
  const scopeName = scope === 'mine' ? '내가 저장한 곳' : scope === 'friends' ? '친구가 저장한 곳' : '모두';
  const chipBackground = sheet !== 'full' && !filtersOpen ? `${theme.backgroundElement}C7` : theme.backgroundElement;
  const chooseServices = () => {
    play('selection'); setBump(current => ({ id: 'services', n: current.n + 1 })); setRevealedFilter('services');
    if (servicesOpen) { setServicesOpen(false); setServiceSub(null); return; }
    // The service kinds come first with none picked; pins appear once a kind's service is chosen (owner 2026-12-09).
    setMeetupsOnly(false); setSelectedFilters([]); setSubcategories([]); setEventKindPick(null); setSelectedId(null); setServicesOpen(true); setServiceSub(null); setSheet('closed');
  };
  // The category list (owner 2026-12-09) picks one category, sub-category or service, the same state its chips set; the chips keep working beside it.
  const pickCategory = (id: DiscoveryFilter, sub: string | null = null, kind: EventKind | null = null) => {
    setMeetupsOnly(false); setServicesOpen(false); setServiceSub(null); setSelectedId(null); setBump(current => ({ id, n: current.n + 1 }));
    setRevealedFilter(id); setSelectedFilters([id]); setSubcategories(sub ? [sub] : []); setEventKindPick(kind); setSortBy(value => value === 'saves' ? value : 'near');
    setDateFilter(null); setDate(''); setDateOpen(false); setDateError(''); setSheet('closed');
  };
  const pickService = (sub: string) => {
    setMeetupsOnly(false); setSelectedFilters([]); setSubcategories([]); setEventKindPick(null); setSelectedId(null); setRevealedFilter('services');
    setServicesOpen(true); setServiceSub(sub); setSheet('closed');
  };
  const categoryGroups = useMemo((): CategoryGroup[] => {
    if (!filtersOpen) return [];
    const only = selectedFilters.length === 1 && !servicesOpen ? selectedFilters[0] : null;
    const places = MAP_CATEGORIES.map(id => {
      const label = tr(filters.find(value => value.id === id)!.label), matches = scopedItems.filter(item => discoveryMatches(item, [id], search));
      const subs = PLACE_SUBCATEGORIES.filter(option => option.filter === id).map(option => ({ option, count: matches.filter(item => item.place?.subcategories?.includes(option.id)).length })).filter(value => value.count);
      const kinds = id === 'festival' ? eventKindOptions(matches) : [];
      const toggleSub = (sub: string) => { if (only !== id) { pickCategory(id, sub); return; } setEventKindPick(null); setSubcategories(value => value.includes(sub) ? value.filter(other => other !== sub) : [...value, sub]); };
      // A kind with nothing inside is checked on the top level, several at once like its chip.
      const leaf = !subs.length && !kinds.length;
      return { id, label, art: id, count: matches.length,
        all: { id: `${id}:all`, label: tr('{0} 전체', label), count: matches.length, selected: leaf ? selectedFilters.includes(id) : only === id && !activeSubcategories.length && !activeEventKind && !serviceSub, onPick: () => leaf ? toggleFilter(id) : pickCategory(id) },
        rows: [
          ...subs.map(({ option, count }) => ({ id: option.id, label: tr(option.label), art: option.id, count, selected: only === id && activeSubcategories.includes(option.id), onPick: () => toggleSub(option.id) })),
          // 페스티벌's kinds stay one at a time, as on the chips; tapping the checked one clears it.
          ...kinds.map(option => ({ id: `ev_${option.id}`, label: tr(EVENT_KINDS[option.id]), art: `ev_${option.id}`, count: option.count, selected: only === id && activeEventKind === option.id,
            onPick: () => only === id && activeEventKind === option.id ? setEventKindPick(null) : pickCategory(id, null, option.id) })),
          ...(id === 'festival' && services.some(value => value.subs.includes(ADMISSION_SUB)) ? [{ id: ADMISSION_SUB, label: tr('크리스마스 마켓'), art: 'festival', count: services.filter(value => value.subs.includes(ADMISSION_SUB)).length,
            selected: isAdmission(serviceSub), onPick: () => { pickCategory('festival'); setServiceSub(ADMISSION_SUB); setSheet('half'); setFiltersOpen(false); } }] : []),
        ] };
    });
    const counts = serviceCounts(services), name = (value: { ko: string; en: string }) => language === 'en' ? value.en : value.ko;
    // 생활 서비스 kinds come first, matching its place right after 전체 in the chip row; a service opens its price compare straight away (owner 2026-12-11), one at a time, so it closes the list.
    const kinds = SERVICE_MIDS.filter(mid => counts.get(mid.id)).map((mid): CategoryGroup => ({ id: `svc:${mid.id}`, label: name(mid), art: mid.id === 'festival' ? 'festival' : `svc_${mid.id}`, service: true, count: counts.get(mid.id),
      rows: mid.subs.filter(value => counts.get(value.id)).map(value => ({ id: value.id, label: name(value), art: mid.id === 'festival' ? 'festival' : `svc_${value.id}`, count: counts.get(value.id),
        selected: servicesOpen && serviceSub === value.id, onPick: () => { pickService(value.id); setSheet('half'); setFiltersOpen(false); } })) }));
    return [...kinds, ...places];
  }, [filtersOpen, scopedItems, search, selectedFilters, servicesOpen, serviceSub, activeSubcategories, activeEventKind, services, language, tr]); // eslint-disable-line react-hooks/exhaustive-deps
  const filterChip = (value: typeof filters[number]) => {
    const selected = value.id === 'all' ? !selectedFilters.length && !servicesOpen : selectedFilters.includes(value.id);
    return artChip({ id: value.id, label: tr(value.label), selected, analyticsId: 'discovery.filter', onPress: () => toggleFilter(value.id), ink: value.id === 'top25' ? top25Ink : undefined, onLayout: filterRow.chip(value.id) });
  };
  // 생활 서비스 sits after 전체 in the chip row and the filter sheet alike (owner 2026-12-09: the sheet had lost it).
  const servicesChip = () => services.length > 0 && artChip({ id: 'services', label: tr('생활 서비스'), selected: servicesOpen, analyticsId: 'discovery.filter', onPress: chooseServices, onLayout: filterRow.chip('services') });
  // A chip with a 3D picture is just the picture and its name, no chip behind (owner 2026-11-04, mockup ⑪): the chosen one lifts and its name fills.
  // A setting (보여 줄 곳) only gets a purple outline on the card color, so it never reads as a chosen category.
  // Every name sits on the card color so map labels never run into it (owner 2026-11-04 "글이 백그라운드가없으니 지도에 뜨는 글과 겹쳐서").
  const artChip = ({ id, art = id, label, selected, analyticsId, onPress, accessibilityLabel = label, expanded, outline, size = 40, ink = theme.text, onLayout }: { id: string; art?: string; label: string; selected: boolean; analyticsId: string; onPress: () => void; accessibilityLabel?: string; expanded?: boolean; outline?: boolean; size?: number; ink?: string; onLayout?: ReturnType<typeof filterRow.chip> }) =>
    <Pressable key={id} analyticsId={analyticsId} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={expanded === undefined ? { selected } : { selected, expanded }}
      onPress={onPress} onLayout={onLayout} style={({ pressed }) => [styles.artChip, { opacity: pressed ? 0.82 : 1 }]}>
      <View style={selected ? styles.artLift : null}><CategoryIcon id={art} size={size} play={bump.id === id ? bump.n : 0} cache={!selected} /></View>
      {/* The line keeps a white name readable as a chip on a light map too (QA H43-2). */}
      <ThemedText numberOfLines={1} style={[styles.artLabel, !selected ? { color: ink, backgroundColor: `${theme.card}F0`, borderColor: theme.line }
        : outline ? { backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.accent, color: theme.accent } : { backgroundColor: theme.accent, borderColor: theme.accent, color: theme.accentInk }]}>{label}</ThemedText>
    </Pressable>;
  const quickFilters = !meetupsOnly ? <>
    <View><ScrollView horizontal analyticsId="discovery.filter" {...filterRow.scroll} showsHorizontalScrollIndicator={false} style={[styles.filterRow, styles.artRow]} contentContainerStyle={[styles.filters, styles.artRowItems]}>
      {artChip({ id: 'scope', label: `${tr(scope === 'all' ? '보여 줄 곳' : scopeName)} ⌄`, selected: scope !== 'all', outline: true, expanded: scopeOpen, analyticsId: 'discovery.scope',
        accessibilityLabel: tr('보여 줄 곳, {0}', tr(scopeName)), onPress: () => { play('selection'); setScopeOpen(true); } })}
      {/* 말풍선·근처 모임 are chosen like the categories (owner 2026-12-06); 지금 영업 중, price and states live in the filter sheet. */}
      {liveOn && artChip({ id: 'bubble', label: tr('말풍선'), selected: selectedFilters.includes('bubble'), analyticsId: 'livemap.filter', onPress: () => toggleFilter('bubble'), onLayout: filterRow.chip('bubble') })}
      {meetupsOn && artChip({ id: 'events', label: tr('근처 모임'), selected: selectedFilters.includes('meetups'), analyticsId: 'livemap.filter',
        onPress: () => { toggleFilter('meetups'); setBump(value => ({ id: 'events', n: value.n + 1 })); }, onLayout: filterRow.chip('meetups') })}
      {filterChip(filters[0])}
      {servicesChip()}
      {MAP_CATEGORIES.map(id => filterChip(filters.find(value => value.id === id)!))}
    </ScrollView>
    {/* Owner 2026-12-10: the row slides sideways and people may not know; a › sits at its end while chips remain past it. */}
    {filterRow.more && <Pressable testID="filter-row-more" analyticsId="discovery.filter" accessibilityRole="button" accessibilityLabel={tr('카테고리 더 보기')} hitSlop={8}
      onPress={() => { play('selection'); filterRow.more?.(); }} style={({ pressed }) => [styles.chipRowMore, { backgroundColor: `${theme.card}F0`, borderColor: theme.line, opacity: pressed ? 0.82 : 1 }]}>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={14} tintColor={theme.text} />
    </Pressable>}</View>
    {Object.hasOwn(EVENT_CITIES, city.id) && eventCategory && <ScrollView horizontal analyticsId="discovery.date" showsHorizontalScrollIndicator={false} style={styles.eventDateRow} contentContainerStyle={styles.eventDates}>
      <ThemedText type="small" themeColor="textSecondary" style={[styles.mapDateLabel, { backgroundColor: chipBackground }]}>{tr('행사 날짜')}</ThemedText>
      {([{ id: 'today', label: tr('오늘') }, { id: 'week', label: tr('다가오는 7일') }, { id: 'weekend', label: tr('이번 주말') }] as const).map(value => <Pressable key={value.id} analyticsId="discovery.date" accessibilityRole="button" accessibilityState={{ selected: dateFilter === value.id }} onPress={() => chooseDate(value.id)} style={[styles.dateChip, { borderColor: dateFilter === value.id ? theme.accent : theme.line, backgroundColor: dateFilter === value.id ? theme.accent : chipBackground }]}><ThemedText type="smallBold" style={{ color: dateFilter === value.id ? theme.accentInk : theme.text }}>{value.label}</ThemedText></Pressable>)}
      {(dateFilter === 'all' || dateFilter === 'date') && <Pressable analyticsId="discovery.date" accessibilityRole="button" accessibilityLabel={tr('행사 날짜 변경')} onPress={() => { play('selection'); setFiltersOpen(true); }} style={[styles.dateChip, { borderColor: theme.accent, backgroundColor: chipBackground }]}><ThemedText type="smallBold" themeColor="accent">{dateFilter === 'all' ? tr('행사 · 전체 날짜') : date}</ThemedText></Pressable>}
    </ScrollView>}
  </> : <ScrollView horizontal analyticsId="discovery.filter" showsHorizontalScrollIndicator={false} style={[styles.filterRow, styles.artRow]} contentContainerStyle={[styles.filters, styles.artRowItems]}>
    {artChip({ id: 'events', label: `${tr('모임만 보기')} ✕`, selected: true, outline: true, analyticsId: 'livemap.filter', accessibilityLabel: tr('모임만 보기 끄기'),
      onPress: () => { play('selection'); setMeetupsOnly(false); } })}
  </ScrollView>;
  const chooseNearest = () => { play('selection'); setSortBy('near'); if (!userLocation) void locate(); };
  const chooseDiscount = () => { play('selection'); setSortBy('discount'); };
  const chooseSaves = () => { play('selection'); setSortBy('saves'); };
  const serviceCard = serviceSub && serviceId ? services.find(value => value.id === serviceId && value.subs.includes(serviceSub) && value.lat !== undefined) ?? null : null;
  const placeCardShown = !serviceCard && !!selected && located(selected) && cardOpen, cardShown = !!serviceCard || placeCardShown;
  const dockShown = liveOn && showBubbles && !meetupsOnly && sheet === 'closed' && !cardShown, dockSpace = dockShown ? Math.min(dockHeight + 12, 400) : 0;
  // One floating row above the dock or place card: the list pill, the map credits (ⓘ, drawn by the map at this inset) and the card toggle share it (owner 691cf630 "정렬좀 잘해줘").
  // Cards, the list row and the ⓘ share a 20pt side line, close to the iOS 26 tab bar's edge.
  const rowBottom = cardShown ? Math.min(cardHeight + 24, 1000) : 12 + dockSpace;
  // On a short map the card stops where the row above it (toggle at rowBottom + 6, 44pt) still clears the two controls under the chips (QA C18-1); its details scroll inside.
  const cardMaxHeight = Math.max(140, Math.min(contentHeight * 0.45, contentHeight - mapFiltersHeight - 190));
  // M2 (owner 2026-11-05): the open card saves with the place screen's own 가 보고 싶어요/가 봤어요 sheet, read only while the card shows.
  // 가 봤어요 then opens the place for its review, except in the chat sheet where that page would open behind it. A confirmed state also moves the pin mark (M5).
  const cardPlace = placeCardShown ? selected.place : undefined;
  const savedEntry = useSavedEntry(cardPlace ? { kind: 'place', id: cardPlace.id, cityId: cardPlace.cityId } : null, !!cardPlace);
  // What the card just confirmed wins over the read made when the map opened; marks are kept per account so a sign-in switch never shows the last person's saves.
  const cardMark = `${viewerScope}:${cardPlace?.id}`, cardSaved = savedEntry.state?.saved;
  if (cardPlace && cardSaved !== undefined && savedNow[cardMark] !== cardSaved) setSavedNow(current => ({ ...current, [cardMark]: cardSaved }));
  const saveButton = cardPlace && <SavedEntryButton entry={savedEntry} kind="place" analyticsId="save.place"
    onBeen={onClose ? undefined : () => router.push({ pathname: '/places/[id]', params: { id: cardPlace.id, cityId: cardPlace.cityId, review: '1' } })} />;
  // A quiet tool under save, so the name keeps its width on narrow screens (owner 2026-11-11 "지도에서 장소누르고 글 추가"); not in the chat sheet, where the writer would open behind it.
  const composeHere = usePlaceCompose(onClose ? null : cardPlace);
  const composeButton = composeHere && <Pressable analyticsId="discovery.compose" accessibilityRole="button" accessibilityLabel={tr('이 장소로 글쓰기')} onPress={composeHere}
    style={({ pressed }) => [ControlStyles.icon, controlPresentation(theme, { tone: 'ghost', pressed }).container]}>
    <SymbolView name={{ ios: 'square.and.pencil', android: 'edit_square', web: 'edit_square' }} size={IconSize.toolbar} tintColor={theme.text} />
  </Pressable>;
  const listShown = sheet === 'half' || sheet === 'full';
  // Sheet stops are its top edge inside the map area: under the floating chips when full, half way, or only its summary.
  // The price compare's full stop covers the chips and the search row too, so the cards get the whole height (owner 2026-12-09 Fold); its header carries ‹ back.
  // A fully raised list, places or prices, covers the search and chip rows up to the header (owner 2026-12-10: the place list rises like the price compare).
  // Neither brings the chips back inside: the list keeps the height, and ‹ shows the map chips again (owner 2026-12-11 Fold).
  const compareFull = sheet === 'full';
  const sheetStops = { full: 0, half: Math.max(mapFiltersHeight, Math.round(contentHeight * 0.5)), peek: Math.max(mapFiltersHeight, contentHeight - 96), closed: contentHeight };
  const sheetCover = sheet === 'closed' ? 0 : Math.min(Math.max(contentHeight - sheetStops[sheet], 0), 1000);
  // Without location there is no order to name yet; the list's 내 위치 사용 button says what to do instead of a 위치 사용 필요 caption (QA A-map-01).
  const sortKnown = discountOrder || savesOrder || locating || !!userLocation;
  const sortLabel = discountOrder ? tr('할인율 높은 순') : savesOrder ? tr('저장 많은 순') : locating ? tr('위치 확인 중') : userLocation ? tr('가까운 순') : tr('위치 사용 필요');
  const refine = items.length || loading || deliveryUnavailable || current?.errors.length ? null
    : activePrices.length ? { title: tr('이 가격대에 맞는 곳이 없어요'), action: tr('가격 필터 풀기'), clear: () => setPriceLevels([]) }
    : activeSubcategories.length || activeEventKind ? { title: tr('고른 분류에 맞는 곳이 없어요'), action: tr('세부 분류 풀기'), clear: () => { setSubcategories([]); setEventKindPick(null); } }
    : activeStatus ? { title: tr(PLACE_STATUS[activeStatus].empty), action: tr('{0} 필터 풀기', tr(PLACE_STATUS[activeStatus].label)), clear: () => setStatusFilter(null) }
    : region ? { title: tr('이 지역에는 조건에 맞는 곳이 없어요'), action: tr('도시 전체 보기'), clear: () => setRegion(null) }
    : openNow ? { title: tr('지금 영업 중인 곳이 없어요'), action: tr('영업 중 필터 끄기'), clear: () => setOpenNow(false) } : null;
  // An empty saved scope says why first: signed out, no friends yet, or nothing saved in this city.
  const scopeCard = scope === 'all' || loading || scopedItems.length ? null
    : !isAuthed ? <StateCard analyticsId="discovery.scope.empty" title={tr('로그인하면 저장한 곳이 지도에 떠요')} body={tr('내가 저장한 곳과 친구가 저장한 곳을 한 지도에서 같이 볼 수 있어요.')}
      actionLabel={tr('로그인')} onAction={() => promptLogin(tr('로그인하면 저장한 곳이 지도에 떠요'))} />
    : !scopeData?.value ? <StateCard kind="error" analyticsId="discovery.scope.empty" title={tr('저장한 곳을 불러오지 못했어요')} body={tr('연결을 확인하고 다시 시도해 주세요.')} actionLabel={tr('다시 시도')} onAction={refresh} />
    : scope === 'friends' && scopeData.value.friendCount === 0 ? <StateCard analyticsId="discovery.scope.empty" title={tr('아직 친구가 없어요')} body={tr('이웃 프로필에서 친구를 맺으면 그 친구가 저장한 곳이 여기에 모여요.')}
      actionLabel={tr('친구 목록 보기')} onAction={() => router.push('/profile/friends')} />
    : <StateCard analyticsId="discovery.scope.empty" title={scope === 'friends' ? tr('친구가 저장한 곳이 아직 없어요') : tr('아직 저장한 곳이 없어요')}
      body={scope === 'friends' ? tr('친구가 이 도시에서 장소를 저장하면 여기에 떠요.') : tr('지도에서 마음에 드는 곳을 저장하면 여기에 모여요.')} actionLabel={tr('모두 보기')} onAction={() => setScope('all')} />;
  const refineCard = scopeCard || refine && <StateCard kind="empty" title={refine.title} body={unknownItems.length ? tr('영업시간을 모르는 곳은 목록 맨 아래에 모아 뒀어요.') : tr('필터를 풀면 다른 곳도 보여요.')} actionLabel={refine.action} onAction={refine.clear} />;
  const priceChip = (level: number) => {
    const on = activePrices.includes(level);
    return <SelectionChip key={level} selected={on} baseColor={theme.backgroundElement} analyticsId="discovery.price" accessibilityRole="button" accessibilityLabel={tr('가격대 {0}단계', level)} accessibilityState={{ selected: on }}
      onPress={() => { play('selection'); setPriceLevels(value => value.includes(level) ? value.filter(other => other !== level) : [...value, level]); }} style={[styles.chip, { borderColor: on ? theme.accent : theme.line }]}>
      <ThemedText type="smallBold" style={{ color: on ? theme.accentInk : theme.text }}>{priceSymbol(level)}</ThemedText>
    </SelectionChip>;
  };
  const subcategoryChip = (option: typeof PLACE_SUBCATEGORIES[number]) => {
    const on = activeSubcategories.includes(option.id);
    return artChip({ id: option.id, label: tr(option.label), selected: on, size: 32, analyticsId: `discovery.chip.place.${option.id}`,
      onPress: () => { play('selection'); setSubcategories(value => value.includes(option.id) ? value.filter(id => id !== option.id) : [...value, option.id]); } });
  };
  // 페스티벌's sub-chips pick one kind at a time; 전체 clears it and keeps the 페스티벌 picture, each kind has its own ev_<kind> picture (owner 2026-12-09 "3d 세부칩").
  const eventKindChip = (id: EventKind | null, count: number) => {
    const label = tr(id ? EVENT_KINDS[id] : '전체');
    return artChip({ id: `ev_${id ?? 'all'}`, art: id ? undefined : 'festival', label: `${label} ${count}`, accessibilityLabel: tr('{0}, {1}개', label, count), selected: activeEventKind === id, size: 32, analyticsId: `discovery.chip.festival.${id ?? 'all'}`,
      onPress: () => { play('selection'); setEventKindPick(id); } });
  };
  // A state no place here has yet stays in the sheet, dimmed and named as empty, so the four always read the same.
  const statusChip = (id: MapPlaceStatus) => {
    const on = activeStatus === id, empty = !statusOptions.includes(id), label = tr(PLACE_STATUS[id].label);
    return <SelectionChip key={id} selected={on} disabled={empty} baseColor={theme.backgroundElement} analyticsId="discovery.status" accessibilityRole="button" accessibilityLabel={empty ? tr('{0}, 아직 없어요', label) : label} accessibilityState={{ selected: on, disabled: empty }}
      onPress={() => { play('selection'); setStatusFilter(on ? null : id); }} style={[styles.chip, { borderColor: on ? theme.accent : theme.line }]}>
      <View style={[styles.dot, { backgroundColor: PLACE_STATUS[id].color }]} /><ThemedText type="smallBold" style={{ color: on ? theme.accentInk : theme.text }}>{label}</ThemedText>{empty && <ThemedText type="small" themeColor="textSecondary">{tr('아직 없어요')}</ThemedText>}
    </SelectionChip>;
  };
  // 친구가 저장 shows only when a friend saved somewhere here; the other states always show.
  const sheetStatuses = (Object.keys(PLACE_STATUS) as MapPlaceStatus[]).filter(id => id !== 'friends' || statusOptions.includes(id));
  // Owner 2026-12-10 A안: the list wears the price compare's top, one 정렬 ▾ button with its rule line.
  const orderName = order === 'discount' ? tr('할인율 높은 순') : order === 'saves' ? tr('저장 많은 순') : locating ? tr('위치 확인 중') : tr('가까운 순');
  const listTop = <View style={styles.listTop}>
    <View style={styles.sortControls}>
      {(deliveryOnly || savesReady || !!userLocation) && <ListPill label={`${orderName} ▾`} analyticsId="discovery.current" onPress={() => { play('selection'); setSortMenu(true); }} accessibilityLabel={tr('정렬, 지금 {0}', orderName)} />}
      {!userLocation && <ListPill label={locating ? tr('위치 확인 중') : tr('내 위치 사용')} analyticsId="discovery.current" onPress={() => { play('selection'); void locate(); }} disabled={locating} accessibilityLabel={tr('내 위치 사용')} />}
    </View>
    {/* The order's rule always shows under the button, like the price compare. */}
    <ThemedText type="caption" themeColor="textSecondary">{order === 'discount' ? tr('확인한 할인율이 큰 순서예요') : order === 'saves' ? tr('글링 회원이 많이 저장한 순서예요') : userLocation ? tr('내 위치 기준 · 직선거리') : tr('위치를 켜면 가까운 순으로 정렬해요')}</ThemedText>
    {deliveryOnly && registry.ready && !registry.failed && !hasVerifiedDiscount && <ThemedText type="caption" themeColor="textSecondary">{tr('아직 할인율을 확인한 가게가 없어요')}</ThemedText>}
    {/* Owner 2026-12-10: the map chips alone choose what is listed; the full list, which covers them, brings back the search box and the same chips. */}
    {compareFull && <View style={[styles.search, styles.listSearch, { backgroundColor: theme.backgroundElement, borderColor: theme.line }]}>
      <ClayIcon clay="search" claySize={24} name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={18} tintColor={theme.textSecondary} />
      <TextInput value={query} onChangeText={setQuery} onFocus={() => play('selection')} placeholder={tr('이 목록에서 이름·주소로 찾기')} accessibilityLabel={tr('이 목록에서 이름·주소로 찾기')} placeholderTextColor={theme.textSecondary} maxLength={100} returnKeyType="search" style={[styles.input, { color: theme.text }]} />
      {!!query && <Pressable analyticsId="discovery.search" accessibilityRole="button" accessibilityLabel={tr('검색어 지우기')} onPress={() => { play('selection'); setQuery(''); }} style={styles.icon}><ThemedText>×</ThemedText></Pressable>}
    </View>}
  </View>;
  // Owner 2026-11-05 "메인칩셋아래에 서브칩들": this row sits right under the big chips, so it shows without opening the list.
  const serviceChip = (id: string, label: string, selected: boolean, onPress: () => void, accessibilityLabel: string) =>
    artChip({ id: `svc_${id}`, label, selected, size: 32, analyticsId: `discovery.chip.service.${id}`, onPress, accessibilityLabel, onLayout: serviceRow.chip(`svc_${id}`) });
  // 크리스마스 마켓 입장료 (owner 2026-12-09): a chip under 페스티벌 opens the same compare sheet; 페스티벌 stays chosen, tapping the chip again closes it.
  const admissionOn = isAdmission(serviceSub), admissionChip = selectedFilters.includes('festival') && services.some(value => value.subs.includes(ADMISSION_SUB))
    ? artChip({ id: 'festival', label: tr('크리스마스 마켓'), selected: admissionOn, size: 32, analyticsId: 'discovery.chip.market',
      onPress: () => { play('selection'); if (admissionOn) { setServiceSub(null); return; } setMeetupsOnly(false); setSelectedId(null); setServiceSub(ADMISSION_SUB); setSheet('half'); } }) : null;
  // A kind with no item picked yet has nothing to compare, so the sheet stays shut instead of falling back to the place list (owner 2026-12-10).
  const refineRow = (servicesOpen || subcategoryOptions.length > 0 || eventKinds.length > 0 || admissionChip) && <ScrollView horizontal analyticsId="discovery.subcategory" {...(servicesOpen && serviceSub ? serviceRow.scroll : null)} showsHorizontalScrollIndicator={false} style={[styles.filterRow, styles.artRow]} contentContainerStyle={[styles.filters, styles.artRowItems]}>
    {servicesOpen ? <ServiceRefineChips services={services} sub={serviceSub} onSub={sub => { setServiceSub(sub); setSheet(sub ? 'half' : 'closed'); }} onPicking={picking => setSheet(!picking && serviceSub ? 'half' : 'closed')} chip={serviceChip} /> : <>{admissionChip}{!admissionOn && <>{eventKinds.length > 0 && [eventKindChip(null, eventKinds.reduce((sum, option) => sum + option.count, 0)), ...eventKinds.map(option => eventKindChip(option.id, option.count))]}{subcategoryOptions.map(subcategoryChip)}</>}</>}</ScrollView>;
  const serviceName = serviceSub && serviceMidOf(serviceSub)?.subs.find(value => value.id === serviceSub);
  const filtersOn = selectedFilters.length + activeSubcategories.length + (activeEventKind ? 1 : 0) + (activePrices.length ? 1 : 0) + (activeStatus ? 1 : 0) + (openNow ? 1 : 0) + (eventCategory && chosenDateFilter && chosenDateFilter !== (selectedFilters.includes('festival') ? 'week' : 'today') ? 1 : 0);
  const sheetFilterButton = <Pressable analyticsId="discovery.filter" testID="sheet-filter" accessibilityRole="button" accessibilityLabel={filtersOn ? tr("분류와 날짜 필터 열기, {0}개 켜짐", filtersOn) : tr("분류와 날짜 필터 열기")} onPress={filtersHere} style={styles.icon}>
    <SymbolView name={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }} size={IconSize.inline} tintColor={filtersOn ? theme.accent : theme.text} /></Pressable>;
  const sheetHeader = serviceSub ? <View style={styles.sheetSummary}>
    {compareFull && <Pressable analyticsId="discovery.sheet" accessibilityRole="button" accessibilityLabel={tr('지도와 칩 다시 보기')} onPress={() => { play('selection'); setSheet('half'); }} style={styles.icon}>
      <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={IconSize.inline} tintColor={theme.text} /></Pressable>}
    <Pressable analyticsId="discovery.filter" testID="sheet-filter" accessibilityRole="button" accessibilityHint={tr('필터 열기')} onPress={filtersHere} style={styles.flex}>
      <ThemedText type="smallBold" accessibilityRole="header" accessibilityLiveRegion="polite">{admissionOn ? tr('크리스마스 마켓 · {0}곳', services.filter(value => value.subs.includes(serviceSub)).length) : tr('생활 서비스 · {0} {1}곳', serviceName ? language === 'en' ? serviceName.en : serviceName.ko : '', services.filter(value => value.subs.includes(serviceSub)).length)}</ThemedText>
    </Pressable>
    {sheetFilterButton}
    <Pressable analyticsId="discovery.mode" accessibilityRole="button" accessibilityLabel={tr('목록 닫기')} onPress={showMap} style={styles.icon}><SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={IconSize.inline} tintColor={theme.textSecondary} /></Pressable>
  </View> : <>
    <View style={styles.sheetSummary}>
      {/* One line like the price compare's: what is listed and how many (owner 2026-12-10 A안). */}
      {compareFull && <Pressable analyticsId="discovery.sheet" accessibilityRole="button" accessibilityLabel={tr('지도와 칩 다시 보기')} onPress={() => { play('selection'); setSheet('half'); }} style={styles.icon}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={IconSize.inline} tintColor={theme.text} /></Pressable>}
      <Pressable analyticsId="discovery.filter" testID="sheet-filter" accessibilityRole="button" accessibilityHint={tr('필터 열기')} onPress={filtersHere} style={styles.flex}>
        <ThemedText type="smallBold" accessibilityRole="header" accessibilityLiveRegion="polite">{`${selectedFilters.length ? selectedFilters.map(id => tr(filters.find(value => value.id === id)!.label)).join(' · ') : tr('전체')} · ${tr(limited ? '{0}곳+' : '{0}곳', items.length)}`}{region ? ` · ${tr('이 지역')}` : ''}</ThemedText>
      </Pressable>
      {sheetFilterButton}
      <Pressable analyticsId="discovery.mode" accessibilityRole="button" accessibilityLabel={tr('목록 닫기')} onPress={showMap} style={styles.icon}><SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={IconSize.inline} tintColor={theme.textSecondary} /></Pressable>
    </View>
    {listTop}
    <DragSheet visible={sortMenu} onClose={() => setSortMenu(false)} title={tr('정렬')}>
      <SortOption accessibilityLabel={tr('가까운 순')} accessibilityHint={tr('내 위치에서 가까운 곳부터')} accessibilityState={{ selected: order === 'near' }} onPress={() => { chooseNearest(); setSortMenu(false); }} />
      {deliveryOnly && <SortOption accessibilityLabel={tr('할인율 높은 순')} accessibilityHint={hasVerifiedDiscount ? tr('확인한 대표 메뉴 할인이 큰 곳부터') : tr('아직 할인율을 확인한 가게가 없어요')} accessibilityState={{ selected: order === 'discount', disabled: !hasVerifiedDiscount }} onPress={() => { chooseDiscount(); setSortMenu(false); }} />}
      {savesReady && <SortOption accessibilityLabel={tr('저장 많은 순')} accessibilityHint={tr('글링 회원이 많이 저장한 곳부터')} accessibilityState={{ selected: order === 'saves' }} onPress={() => { chooseSaves(); setSortMenu(false); }} />}
    </DragSheet>
  </>;
  const unknownRow = useMemo(() => openNow && unknownItems.length > 0 && <Pressable analyticsId="discovery.unknown-hours" accessibilityRole="button" accessibilityState={{ expanded: showUnknown }}
    onPress={() => { play('selection'); animateLayout(reduced); setShowUnknown(value => !value); }} style={[styles.unknownRow, { borderColor: theme.line }]}>
    <ThemedText type="smallBold" style={styles.flex}>{tr('영업시간을 모르는 곳 {0}곳', unknownItems.length)}</ThemedText>
    <SymbolView name={showUnknown ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' } : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={IconSize.inline} tintColor={theme.textSecondary} />
  </Pressable>, [openNow, unknownItems.length, showUnknown, theme, reduced, play, tr]);
  // One card renderer while the cards' inputs stay the same, so a pan or a layout pass does not redraw every mounted card (map lag 2026-11-11).
  // Closed cards read only the day (the 요즘 뜨는 곳 link); the open hours of an open card need the minute, so the list stays put each minute until one is open.
  const rowNow = openRow ? now : statusDay;
  // Opening a row or a compare card moves the map to it without the pin card, so the list stays open (owner 2026-12-13 "장소누르면 지도에서 딱 보여줘야되는데 가만잇네").
  const focusOn = useCallback((pin: { latitude: number | null; longitude: number | null }) => { if (pin.latitude !== null && pin.longitude !== null) setCenter({ latitude: pin.latitude, longitude: pin.longitude, zoom: 15, requestId: ++locationRevision.current }); }, []);
  const renderCard = useCallback(({ item, index }: { item: DiscoveryItem; index: number }) => <>{showUnknown && index === listedCount && unknownRow}<View style={[styles.listCard, clayBox ? styles.listCardClay : { backgroundColor: theme.card, borderColor: theme.line }]}>{clayBox && <ClayBoxFill kind="tile" />}<DiscoveryRow item={item} now={rowNow} distance={discoveryDistanceKm(item, userLocation)} externalInfo={!!onClose} translationVisible={visibleResultIds.has(item.id)} viewerScope={viewerScope} savedBy={friendsOf(item)} saves={savesOf(item)} status={statusesOf(item)[0]} onOpen={() => open(item)}
    expanded={openRow === item.id} onToggle={() => { if (openRow !== item.id) focusOn(item); setOpenRow(value => value === item.id ? null : item.id); }}
    >{orderButton(item)}<ReservationButton website={item.place?.website} style={styles.reserve} /></DiscoveryRow></View>{adsSupported && !loading && !current?.errors.length && !selectedFilters.includes('top25') && index === 3 && contentAdPosition(index, listedCount) && <FeedAd key={`ad-after-${item.id}`} surface="map" />}</>,
    [showUnknown, listedCount, unknownRow, clayBox, theme, rowNow, userLocation, onClose, visibleResultIds, viewerScope, friendsOf, savesOf, statusesOf, open, orderButton, loading, current?.errors.length, selectedFilters, openRow, focusOn]);
  // What the filter button counts: chosen chips and sub-chips, each condition, and a date other than the chip's own default.
  // Every list and pin here is this city's, so over another city the map is empty and "search here" finds nothing: say so instead (owner 2026-12-31).
  const lookingAt = moved ? { latitude: (moved.bounds.south + moved.bounds.north) / 2, longitude: (moved.bounds.west + moved.bounds.east) / 2 } : center;
  const otherCity = lookingAt && (moved?.zoom ?? FAR_ZOOM) >= FAR_ZOOM && sheet !== 'full' && !cardShown ? otherCityAt(lookingAt, city.id, cityCenters) : null;
  const searchHere = !otherCity && !!moved && moved.bounds !== region && (moved.zoom ?? FAR_ZOOM) >= FAR_ZOOM && sheet !== 'full' && !cardShown;
  // As a tab there is no back button; the bottom edge already stops above the tab bar (iOS inset includes it, Android content ends at it).
  // The route opened from a list wears the shared round-back bar (owner 2026-11-04 "위쪽: 동그란 뒤로 + 가운데 제목"); the tab and the chat sheet keep their own row.
  const routeHeader = !tab && !onClose;
  const headerActions = <>{sheet === 'full' && <Pressable analyticsId="discovery.refresh" accessibilityRole="button" accessibilityLabel={tr("지도 결과 새로고침")} onPress={() => { play('selection'); refresh(); }} style={styles.icon}><SymbolView name={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} size={21} tintColor={theme.text} /></Pressable>}
      <Pressable analyticsId="discovery.mode" accessibilityRole="button" accessibilityLabel={listShown ? tr("지도 보기") : tr("리스트 보기")} onPress={() => listShown ? showMap() : showList('full')} style={styles.icon}><ClayIcon clay={listShown ? 'map' : 'list'} claySize={28} name={listShown ? { ios: 'map', android: 'map', web: 'map' } : { ios: 'list.bullet', android: 'format_list_bulleted', web: 'format_list_bulleted' }} size={21} tintColor={theme.text} /></Pressable></>;
  // Transparent and passing touches through where nothing is drawn, so the map page below shows and takes them.
  return <SafeAreaView pointerEvents="box-none" style={styles.screen} edges={routeHeader ? ['bottom', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}>
    {routeHeader ? <PageHeader title={tr('{0} 지도', tr(city.name))} analyticsId="discovery.back" right={<View style={styles.headerActions}>{headerActions}</View>} />
    : <View style={[styles.header, tab && styles.tabHeader]}>
      {!tab && <Pressable analyticsId="discovery.back" accessibilityRole="button" accessibilityLabel={tr("지도를 닫고 이전 화면으로")} onPress={() => { play('selection'); if (onClose) onClose(); else if (router.canGoBack()) router.back(); else router.replace('/'); }} style={styles.icon}><SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={21} tintColor={theme.text} /></Pressable>}
      {/* M6 (owner 2026-11-05): the title opens the same city picker as the home screen; the small arrow says it can be pressed.
        shortcut: reuses the registered 'discovery.open' target (the home map button removed 2026-11-01) since new targets need a migration; register 'discovery.city' when one ships. */}
      <View style={styles.heading}><Pressable analyticsId="discovery.open" accessibilityRole="button" accessibilityLabel={tr('{0} 지도, 도시 바꾸기', tr(city.name))} accessibilityState={{ expanded: cityOpen }}
        onPress={() => { play('selection'); setCityOpen(true); }} style={[styles.titleButton, clay && styles.titleButtonClay]}>
        {clay && <ClayPillFill kind="white" />}
        <ThemedText numberOfLines={1} style={[styles.title, styles.titleText, clay && styles.titleTextClay]}>{tr('{0} 지도', tr(city.name))}</ThemedText>
        <ClayIcon clay="chevron" name={{ ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }} size={IconSize.chevron} tintColor={theme.textSecondary} />
      </Pressable></View>
      {headerActions}
    </View>}
    {!compareFull && <View style={[styles.search, { backgroundColor: theme.backgroundElement, borderColor: theme.line }]}>
      {onClose ? <>
      <ClayIcon clay="search" claySize={24} name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={18} tintColor={theme.textSecondary} />
      <TextInput value={query} onChangeText={setQuery} onFocus={() => play('selection')} placeholder={tr("등록된 장소·매물·행사 검색")} accessibilityLabel={tr("등록된 장소 매물 행사 검색")} placeholderTextColor={theme.textSecondary} maxLength={100} returnKeyType="search" style={[styles.input, { color: theme.text }]} />
      </> : <Pressable analyticsId="search.entry.map" accessibilityRole="button" accessibilityLabel={searchLabel} onPress={() => { play('selection'); router.push({ pathname: '/search', params: { cityId: city.id, ...(query ? { query } : {}) } }); }} style={({ pressed }) => [styles.unifiedSearch, { opacity: pressed ? 0.82 : 1 }]}>
        <ClayIcon clay="search" claySize={24} name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={18} tintColor={theme.textSecondary} /><ThemedText style={styles.unifiedSearchText} themeColor={query ? 'text' : 'textSecondary'}>{query || searchLabel}</ThemedText>
      </Pressable>}
      {!!query && <Pressable analyticsId="discovery.search" accessibilityRole="button" accessibilityLabel={tr("검색어 지우기")} onPress={() => { play('selection'); setQuery(''); }} style={styles.icon}><ThemedText>×</ThemedText></Pressable>}
      <Pressable analyticsId="discovery.filter" accessibilityRole="button" accessibilityLabel={filtersOn ? tr("분류와 날짜 필터 열기, {0}개 켜짐", filtersOn) : tr("분류와 날짜 필터 열기")} accessibilityState={{ expanded: filtersOpen }} onPress={() => openFilters()} style={styles.icon}>
        <ClayIcon clay="sliders" claySize={28} name={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }} size={21} tintColor={filtersOn ? theme.accent : theme.text} />
        {filtersOn > 0 && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.filterBadge, { backgroundColor: theme.accent }]}><ThemedText type="smallBold" style={[styles.filterBadgeText, { color: theme.accentInk }]}>{filtersOn}</ThemedText></View>}
      </Pressable>
    </View>}
    {deliveryUnavailable && <StateCard kind="error" title={tr('배달/픽업 할인 정보를 불러오지 못했어요')} body={tr('연결을 확인하고 다시 시도해주세요. 가게의 기존 정보는 계속 볼 수 있어요.')} actionLabel={tr('다시 시도')} onAction={() => { play('selection'); refresh(); }} />}
    {/* With location off the notice carries the way to turn it on, so the locate button never just does nothing (QA A-map-01). */}
    {!!locationError && <View style={[styles.notice, styles.noticeRow]}>
      <ThemedText accessibilityRole="alert" type="small" style={styles.flex}>{tr(locationError)}</ThemedText>
      {locationError === LOCATION_OFF && <Pressable analyticsId="discovery.current" accessibilityRole="button" accessibilityLabel={tr('설정에서 위치 켜기')}
        onPress={() => { play('selection'); void Linking.openSettings().catch(() => play('warning')); }} style={styles.noticeAction}>
        <ThemedText type="smallBold" themeColor="accent">{tr('설정에서 켜기')}</ThemedText>
      </Pressable>}
    </View>}
    {!!current?.errors.length && <View style={styles.notice}><ThemedText type="small" accessibilityRole="alert">{current.errors.map(error => tr(error)).join(' ')} {tr("새로고침으로 다시 시도할 수 있어요.")}</ThemedText></View>}
    <View style={styles.content} pointerEvents="box-none" onLayout={event => { const { x, y, width, height } = event.nativeEvent.layout; setContentHeight(height); slot.set({ frame: { left: x, top: y, width, height } }); }}>
      <MapPortal slot={slot}><DiscoveryMap keepPage markers={mapMarkers} cityName={city.englishName} cities={mapCities} selectedId={serviceCard ? `svc:${serviceCard.id}` : selected?.id} center={center} userLocation={userLocation} compass={compass} topInset={mapFiltersHeight}
        bottomInset={cardShown || sheet === 'closed' ? rowBottom : sheetCover} active={isFocused} loading={waiting} onSelect={selectPin} onMoved={onMoved} onCity={chooseCity} /></MapPortal>
      {/* The full price compare runs to the top; its header back button brings the chips back. */}
      {!compareFull && <View testID="map-filter-overlay" pointerEvents="box-none" onLayout={event => setMapFiltersHeight(event.nativeEvent.layout.height)} style={styles.mapFilters}>
        {/* Map labels stop running into the chip names (owner 2026-11-06 "칩 줄 뒤에 옅은 그라데이션"); the chips themselves stay as they are.
          Back to the 11-06 light fade (owner 2026-11-13 "다시 옅게", QA C15-2·H43-2): each chip name's own line tells it from the map. */}
        <View pointerEvents="none" style={[styles.mapFiltersFade, { backgroundImage: `linear-gradient(to bottom, ${theme.background}F2 0%, ${theme.background}B3 ${refineRow ? 80 : 62}%, ${theme.background}00 100%)` }]} />
        {quickFilters}
        {refineRow}
      </View>}
      <View style={[styles.mapControls, { top: mapFiltersHeight + 12 }]}>
        <Pressable analyticsId="discovery.current" accessibilityRole="button" accessibilityLabel={locating ? tr("현재 위치 확인 중") : tr("내 위치로 지도 이동")} disabled={locating} onPress={() => { play('selection'); void locate(); }} style={[styles.mapControl, { backgroundColor: clayBox ? 'transparent' : theme.card, borderColor: clayBox ? 'transparent' : theme.line }]}>{clayBox && <ClayBoxFill kind="tile" />}{locating ? <GlingLoader size={12} accessibilityLabel={tr("현재 위치 확인 중")} /> : <ClayIcon clay="locate" claySize={24} name={{ ios: 'location', android: 'my_location', web: 'my_location' }} size={21} tintColor={theme.text} />}</Pressable>
        {/* 이 지역에서 다시 찾기 already reloads this view, so the second reload button steps aside while it shows (QA A-map-01). */}
        {!searchHere && <Pressable analyticsId="discovery.refresh" accessibilityRole="button" accessibilityLabel={tr("지도 결과 새로고침")} onPress={() => { play('selection'); refresh(); }} style={[styles.mapControl, { backgroundColor: clayBox ? 'transparent' : theme.card, borderColor: clayBox ? 'transparent' : theme.line }]}>{clayBox && <ClayBoxFill kind="tile" />}<ClayIcon clay="refresh" claySize={24} name={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} size={21} tintColor={theme.text} /></Pressable>}
      </View>
      {searchHere && <Pressable analyticsId="discovery.search-here" accessibilityRole="button" onPress={() => { play('selection'); setRegion(moved.bounds); setSelectedId(null); }}
        style={({ pressed }) => [styles.searchHere, { top: mapFiltersHeight + 12, backgroundColor: theme.card, borderColor: theme.line, opacity: pressed ? 0.82 : 1 }]}>
        <SymbolView name={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} size={IconSize.inline} tintColor={theme.accent} />
        <ThemedText type="smallBold" themeColor="accent">{tr('이 지역에서 다시 찾기')}</ThemedText>
      </Pressable>}
      {otherCity && <View pointerEvents="box-none" style={[styles.otherCity, { top: mapFiltersHeight, bottom: sheet === 'closed' ? rowBottom : sheetCover }]}>
        <View accessibilityLiveRegion="polite" style={styles.otherCityCard}>
          {/* Same registered target as the title's city picker: both change the map's city. */}
          <StateCard kind="search" analyticsId="discovery.open" title={tr('지금 {0} 쪽을 보고 있어요', otherCity.name)}
            body={otherCity.open ? tr('이 지도에는 {0} 정보만 나와요.', tr(city.name)) : tr('이 지도에는 {0} 정보만 나와요. {1} 지도는 아직 준비 중이에요.', tr(city.name), otherCity.name)}
            {...otherCity.open ? { actionLabel: tr('{0} 지도로 바꾸기', otherCity.name), onAction: () => chooseCity(otherCity.id) } : {}} />
        </View>
      </View>}
      {/* An open place card has its own fold arrow on the same line; the list pill comes back once the card folds (QA 2026-12-09). */}
      {sheet === 'closed' && !meetupsOnly && !cardShown && (!servicesOpen || !!serviceSub) && <Pressable ref={listClear} analyticsId="discovery.mode" accessibilityRole="button" accessibilityLabel={serviceSub ? tr('가격 비교 보기') : tr("리스트 보기")} onPress={() => showList('half')} style={[styles.listLink, { backgroundColor: clay ? 'transparent' : theme.card, borderColor: clay ? 'transparent' : theme.line, bottom: rowBottom }]}>{clay && <ClayPillFill kind="white" />}<ClayIcon clay="list" claySize={24} name={{ ios: 'list.bullet', android: 'format_list_bulleted', web: 'format_list_bulleted' }} size={18} tintColor={theme.text} /><View style={styles.listLinkText}><ThemedText type="smallBold" accessibilityLiveRegion="polite">{serviceSub ? tr('가격 비교 보기') : tr(limited || more ? '목록 {0}개+' : '목록 {0}개', items.length)}</ThemedText>{!serviceSub && sortKnown && <ThemedText type="caption" themeColor="accent">{sortLabel}</ThemedText>}</View></Pressable>}
      {serviceCard ? <Reanimated.View key={serviceCard.id} entering={reduced ? undefined : SlideInDown.duration(ControlMotion.expandMs)} exiting={reduced ? undefined : SlideOutDown.duration(ControlMotion.sheetCloseMs)}
        onLayout={event => setCardHeight(event.nativeEvent.layout.height)} style={[styles.selected, { maxHeight: cardMaxHeight, backgroundColor: theme.card, borderColor: theme.line }]}>
          <ServiceMapCard service={serviceCard} sub={serviceSub!} cityId={city.id} distance={discoveryDistanceKm({ latitude: serviceCard.lat!, longitude: serviceCard.lng! }, userLocation)}
            onCompare={() => { setServiceId(null); showList('half'); }} onClose={() => setServiceId(null)}
            onProfile={() => router.push({ pathname: '/service/[id]', params: { id: serviceCard.id, sub: serviceSub! } })} />
      </Reanimated.View>
      : placeCardShown ? <Reanimated.View entering={reduced ? undefined : SlideInDown.duration(ControlMotion.expandMs)} exiting={reduced ? undefined : SlideOutDown.duration(ControlMotion.sheetCloseMs)}
        onLayout={event => setCardHeight(event.nativeEvent.layout.height)} style={[styles.selected, { maxHeight: cardMaxHeight, backgroundColor: theme.card, borderColor: theme.line }]}>
          <ScrollView analyticsId="discovery.detail" accessibilityLabel={tr("선택한 장소 상세, 스크롤로 더 보기")} style={styles.selectedScroll} contentContainerStyle={styles.selectedContent}>
            <View style={styles.cardRow}><View style={styles.flex}><DiscoveryCard item={selected} now={now} distance={discoveryDistanceKm(selected, userLocation)} externalInfo={!!onClose} viewerScope={viewerScope} savedBy={friendsOf(selected)} saves={savesOf(selected)} status={statusesOf(selected)[0]} onOpen={() => open(selected)} /></View><View>{saveButton}{composeButton}</View></View>
            {!!savedEntry.error && <ThemedText type="small" accessibilityRole="alert">{savedEntry.error}</ThemedText>}<Top25Note item={selected} /><GlingVisitNote item={selected} /></ScrollView>{orderButton(selected)}<Directions item={selected} reserveFromBusiness />
      </Reanimated.View>
        : sheet === 'closed' && !servicesOpen && !meetupsOnly && !layersOnly && !loading && !deliveryUnavailable && items.length === 0 && <View style={[styles.mapEmpty, { bottom: rowBottom }]}>{refineCard || <StateCard kind={current?.errors.length ? 'error' : 'empty'} title={current?.errors.length ? tr("결과를 불러오지 못했어요") : visitedOnly ? visitedReady ? tr("조건에 맞는 글링 방문 장소가 없어요") : tr("아직 글링이 방문한 장소가 없어요") : top25Only ? top25Ready ? tr("조건에 맞는 TOP 50 장소가 없어요") : tr("이 도시의 TOP 50을 준비하고 있어요") : deliveryOnly ? tr("아직 배달 할인 가게가 없어요") : tr("아직 지도에 올릴 공개 위치가 없어요")} body={current?.errors.length ? tr("연결을 확인하고 다시 시도해 주세요.") : visitedOnly ? visitedReady ? tr("검색어나 분류를 바꾸면 다른 장소를 볼 수 있어요.") : tr("직접 다녀온 장소만 모아 보여드려요. 다른 분류에서 먼저 둘러보세요.") : top25Only ? tr("검색어나 분류를 바꾸면 다른 장소를 볼 수 있어요.") : deliveryOnly ? tr("가게가 직접 받는 주문 페이지를 준비하고 있어요.") : tr("직접 첨부한 핀과 위치가 확인된 행사만 지도에 표시해요.")} actionLabel={current?.errors.length ? tr("다시 시도") : visitedOnly ? tr("전체 장소 보기") : tr("리스트 보기")} onAction={current?.errors.length ? refresh : visitedOnly ? () => { setSelectedFilters([]); setRevealedFilter('all'); setDateFilter(null); setDate(''); } : () => showList('half')} />}</View>}
      {/* '모임만 보기' with nothing to show: say why the map is bare and how a meetup gets onto it (owner 2026-11-15 '다음 버전에 안내 한 줄'). */}
      {meetupsOnly && !meetupMarkersPending(meetupMarkers) && meetupMarkers.length === 0 && sheet === 'closed' && <View style={[styles.mapEmpty, { bottom: rowBottom }]} pointerEvents="none">
        <View style={[styles.mapNote, { backgroundColor: theme.card, borderColor: theme.line }]}><ThemedText type="small" accessibilityLiveRegion="polite" style={styles.mapNoteText}>{tr('지도에 뜬 모임이 아직 없어요. 장소를 넣어 모임을 열면 여기 보여요.')}</ThemedText></View>
      </View>}
      {selected && located(selected) && <Pressable analyticsId="discovery.detail" accessibilityRole="button" accessibilityLabel={cardOpen ? tr('장소 카드 접기') : tr('장소 카드 펼치기')} accessibilityState={{ expanded: cardOpen }} onPress={() => { play('selection'); setClosedCardId(cardOpen ? selectedId : undefined); }} style={[styles.cardToggle, { backgroundColor: theme.card, borderColor: theme.line, bottom: rowBottom + 6 }]}>
        <SymbolView name={cardOpen ? { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' } : { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }} size={IconSize.toolbar} tintColor={theme.text} />
      </Pressable>}
      {dockShown && <View style={styles.liveDock} onLayout={event => setDockHeight(event.nativeEvent.layout.height)}>
        <LiveDock map={live.map!} demo={live.demo} now={now} onCompose={() => setLiveOpen({ kind: 'compose', session: Date.now() })} onReceived={requestId => setLiveOpen({ kind: 'received', requestId })} />
      </View>}
      <MapListSheet snap={cardShown ? 'closed' : sheet} positions={sheetStops} onSnap={snap => { if (snap !== 'closed') setMeetupsOnly(false); setSheet(snap); }} header={sheetHeader}>
        {serviceSub ? <ServiceCompare key={serviceSub} cityId={city.id} services={services} sub={serviceSub} bottomInset={Math.max(sheetStops[sheet] - sheetStops.full, 0)} origin={userLocation} onFocus={service => focusOn({ latitude: service.lat ?? null, longitude: service.lng ?? null })} />
        : <FlatList analyticsId="discovery.list" refreshing={false} onRefresh={() => { play('selection'); refresh(); }} onViewableItemsChanged={trackTranslationResults} viewabilityConfig={CONTENT_TRANSLATION_VIEWABILITY} data={listData} keyExtractor={item => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: 24 + Math.max(sheetStops[sheet] - sheetStops.full, 0) }]}
          ListHeaderComponent={pins.length !== items.length || limited || activePrices.length ? <ThemedText type="caption" themeColor="textSecondary" accessibilityLiveRegion="polite">{tr('지도 {0}개 · 목록 {1}개', pins.length, items.length)}{limited ? tr(" · 5,000개까지 표시") : ''}{activePrices.length ? `\n${tr('가격 정보가 있는 곳만 보여요')}` : ''}</ThemedText> : undefined}
          renderItem={renderCard}
          ListEmptyComponent={loading || deliveryUnavailable ? undefined : refineCard || <StateCard kind={current?.errors.length ? 'error' : 'empty'} title={current?.errors.length ? tr("결과를 불러오지 못했어요") : visitedOnly ? visitedReady ? tr("조건에 맞는 글링 방문 장소가 없어요") : tr("아직 글링이 방문한 장소가 없어요") : top25Only ? top25Ready ? tr("조건에 맞는 TOP 50 장소가 없어요") : tr("이 도시의 TOP 50을 준비하고 있어요") : deliveryOnly ? tr("아직 배달 할인 가게가 없어요") : tr("조건에 맞는 항목이 없어요")} body={current?.errors.length ? tr("연결을 확인하고 다시 시도해 주세요.") : visitedOnly ? visitedReady ? tr("검색어나 분류를 바꾸면 다른 장소를 볼 수 있어요.") : tr("직접 다녀온 장소만 모아 보여드려요. 다른 분류에서 먼저 둘러보세요.") : deliveryOnly ? tr("가게가 직접 받는 주문 페이지를 준비하고 있어요.") : tr("다른 분류나 날짜를 선택해 보세요. 장소 위치는 글을 쓸 때 첨부할 수 있어요.")} actionLabel={current?.errors.length ? tr("다시 시도") : visitedOnly ? tr("전체 장소 보기") : undefined} onAction={current?.errors.length ? refresh : visitedOnly ? () => { setSelectedFilters([]); setRevealedFilter('all'); setDateFilter(null); setDate(''); } : undefined} />}
          ListFooterComponent={<>{!showUnknown && unknownRow}{more && <Pressable analyticsId="discovery.more" accessibilityRole="button" disabled={loading} onPress={() => { if (morePending.current || loading) return; morePending.current = true; play('selection'); loadPage(current); }} style={[styles.more, { borderColor: theme.line }]}><ThemedText themeColor="accent">{loading ? tr("불러오는 중…") : tr("더 보기")}</ThemedText></Pressable>}{limited && <ThemedText type="small" themeColor="textSecondary">{tr("500개까지 표시했어요. 검색어나 분류로 범위를 줄여 주세요.")}</ThemedText>}<ThemedText type="small" themeColor="textSecondary" style={styles.source}>{tr("글링 공개 위치 · 장소 자료: OpenStreetMap · 행사 정보: Ticketmaster")}{items.some(item => !located(item)) ? tr("\n위치 확인 전 항목은 지도 핀 없이 목록에 표시해요.") : ''}</ThemedText></>} />}
      </MapListSheet>
      {/* The sheet shows its open-failure line in place once closed; on the map that line floats as a capsule instead of pushing the map. */}
      {webshopOrder && <View pointerEvents="box-none" style={[styles.webshopError, { backgroundColor: theme.card }]}><WebshopComparisonSheet key={webshopOrder.shop.merchantId} client={supabase} shop={webshopOrder.shop} name={webshopOrder.name} origin="map" visible={webshopOrder.open} onClose={() => setWebshopOrder(value => value && { ...value, open: false })} /></View>}
      {/* The map draws its own loader (never over its failure, QA C14-1); this one is only for the full list that hides the map. */}
      {waiting && sheet === 'full' && <View pointerEvents="none" style={[styles.loading, styles.mapLoading]}><GlingLoader color={theme.accent} accessibilityLabel={tr("지도 결과 불러오는 중")} /></View>}
    </View>
    {/* Android back steps out of a category before it closes the sheet. */}
    <Modal visible={filtersOpen} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => categoryPath.length ? setCategoryPath(path => path.slice(0, -1)) : closeFilters()}>
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        <Pressable analyticsId="discovery.filter" accessibilityRole="button" accessibilityLabel={tr("필터 닫기")} onPress={closeFilters} style={StyleSheet.absoluteFill} />
        <SafeAreaView accessibilityViewIsModal style={[styles.filterSheet, { backgroundColor: theme.card, borderColor: theme.line }]} edges={['bottom', 'left', 'right']}>
          <View style={styles.sheetHeading}><ThemedText accessibilityRole="header" type="smallBold">{tr("필터")}</ThemedText><Pressable analyticsId="discovery.filter" accessibilityRole="button" accessibilityLabel={tr("필터 닫기")} onPress={closeFilters} style={styles.icon}><ThemedText>×</ThemedText></Pressable></View>
          <ScrollView analyticsId="discovery.filter" keyboardShouldPersistTaps="handled" style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
            {/* Categories step in one level at a time; the conditions show only on the top level (owner 2026-12-11). */}
            <MapCategoryList groups={categoryGroups} path={categoryPath} onPath={setCategoryPath} serviceTotal={services.length} />
            {!categoryPath.length && <>
            {/* The note opens in place, in the app's own words and button (QA A-map-03). */}
            <Disclosure analyticsId="discovery.filter" title={tr("TOP 50 선정 배지 안내")}>
              <ThemedText type="small" themeColor="textSecondary">{tr("사진 명소와 들러 볼 만한 식당을 도시별 최대 50곳 골랐어요. 장소별 선정 출처도 확인할 수 있어요.")}</ThemedText>
            </Disclosure>
            {eventDates && <>
              <ThemedText type="smallBold">{tr("행사 날짜")}</ThemedText>
              {/* Date choices are marked the same way as the categories above, and a custom day comes from the calendar (QA A-map-03). */}
              <View style={styles.dates}>{([{ id: 'all', label: tr("전체 날짜") }, { id: 'today', label: tr("오늘") }, { id: 'week', label: tr('다가오는 7일') }, { id: 'weekend', label: tr("이번 주말") }, { id: 'date', label: tr("날짜 지정") }] as const).map(value => {
                const on = value.id === 'date' ? dateOpen || dateFilter === 'date' : !dateOpen && dateFilter === value.id;
                return <SelectionChip key={value.id} analyticsId="discovery.date" selected={on} baseColor={theme.backgroundElement} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => chooseDate(value.id)} style={[styles.chip, { borderColor: on ? theme.accent : theme.line }]}>
                  <ThemedText type="smallBold" style={{ color: on ? theme.accentInk : theme.text }}>{value.id === 'date' && dateFilter === 'date' && !dateOpen ? date.slice(5).replace('-', '/') : value.label}</ThemedText>
                </SelectionChip>;
              })}</View>
              {dateFilter === 'date' && !dateOpen && <ThemedText type="small" themeColor="textSecondary">{date}</ThemedText>}
              {dateOpen && <><ChillingDateInput analyticsId="discovery.date" dateOnly label={tr('{0} 현지 날짜', tr(city.name))} value={parseLocalDay(dateDraft)}
                minimumDate={new Date(parseLocalDay(discoveryDays('today', city.id)[0]))} onChange={iso => { const day = localDay(iso); if (day) { setDateDraft(day); setDateError(''); } }} />
                {!!dateError && <ThemedText type="small" accessibilityRole="alert">{tr(dateError)}</ThemedText>}</>}
            </>}
            {/* Conditions (owner 2026-12-06): price, one state and 지금 영업 중 moved here from the chip rows; they hold for places only. */}
            {/* Services have no place conditions, so the block hides while 생활 서비스 is on (owner 2026-12-09). */}
            {!servicesOpen && <>
            <ThemedText type="caption" themeColor="textSecondary">{tr('장소에만 걸려요')}</ThemedText>
            {priceReady && <>
              <ThemedText type="smallBold">{tr('가격')}</ThemedText>
              <View style={styles.dates}>{PRICE_LEVELS.map(priceChip)}</View>
              <ThemedText type="caption" themeColor="textSecondary">{tr('여러 개 같이 고를 수 있어요. 가격 정보가 있는 곳만 남아요.')}</ThemedText>
            </>}
            <ThemedText type="smallBold">{tr('장소 상태')}</ThemedText>
            <View style={styles.dates}>{sheetStatuses.map(statusChip)}</View>
            <Pressable analyticsId="discovery.open-now" accessibilityRole="switch" accessibilityLabel={tr('지금 영업 중')} accessibilityState={{ checked: openNow }} onPress={() => { play('selection'); setOpenNow(value => !value); setShowUnknown(false); }} style={styles.info}>
              <ThemedText type="smallBold" style={styles.flex}>{tr('지금 영업 중')}</ThemedText>
              {/* The row is the control and keeps the old chip's analytics id; the switch only shows the state. */}
              <SwitchMark value={openNow} />
            </Pressable>
            </>}
            {!isAuthed && <Pressable analyticsId="discovery.login" accessibilityRole="button" onPress={() => { closeFilters(); promptLogin(tr("로그인하면 이 도시의 공개 거래 위치와 장소를 함께 볼 수 있어요.")); }} style={styles.info}><ThemedText type="small" themeColor="accent">{tr("로그인하고 매물·거래 위치도 함께 보기 ›")}</ThemedText></Pressable>}
            </>}
          </ScrollView>
          <View style={[styles.sheetActions, { borderColor: theme.line }]}><Pressable analyticsId="discovery.filter" accessibilityRole="button" accessibilityLabel={tr("필터 초기화")} onPress={() => { play('selection'); setSelectedFilters([]); setRevealedFilter('all'); setDateFilter(null); setDate(''); setDateOpen(false); setDateError(''); setSubcategories([]); setEventKindPick(null); setPriceLevels([]); setStatusFilter(null); setOpenNow(false); setShowUnknown(false); }} style={styles.date}><ClayIcon clay="refresh" claySize={28} name={{ ios: 'arrow.counterclockwise', android: 'restart_alt', web: 'restart_alt' }} size={21} tintColor={theme.text} /></Pressable><Pressable analyticsId="discovery.filter" accessibilityRole="button" accessibilityLabel={tr("지도 보기")} onPress={() => { if (dateOpen) { try { const selected = discoveryDays('date', city.id, dateDraft)[0]; const today = discoveryDays('today', city.id)[0]; if (selected < today || Date.parse(`${selected}T00:00:00Z`) > Date.parse(`${today}T00:00:00Z`) + 365 * 86400000) throw new Error(); setDate(selected); setDateFilter('date'); } catch { play('warning'); setDateError("오늘부터 1년 안에서 골라 주세요."); return; } } play('selection'); setSheet('closed'); setFiltersOpen(false); setDateOpen(false); setDateError(''); }} style={[styles.apply, { backgroundColor: theme.accent }]}><ThemedText type="smallBold" style={{ color: theme.accentInk }}>{tr("지도 보기")}</ThemedText></Pressable></View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={cityOpen} animationType={reduced ? 'none' : 'slide'} onRequestClose={() => { play('selection'); setCityOpen(false); }}>
      {/* A Modal is a new native root on iOS, so it needs its own provider for the top inset (same as feed-screen). */}<SafeAreaProvider><SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}><CityPicker onClose={() => setCityOpen(false)} /></SafeAreaView></SafeAreaProvider>
    </Modal>
    {!onClose && <LiveSheets open={liveOpen} onChange={setLiveOpen} city={city} mapCenter={userLocation ?? { latitude: cityLatitude, longitude: cityLongitude }} now={now} />}
    <MapScopeSheet visible={scopeOpen} scope={scope} onClose={() => setScopeOpen(false)} onPick={value => { setScopeOpen(false); setSelectedId(null); setScope(value); }} />
  </SafeAreaView>;
}

function DiscoveryCard({ item, viewerScope, onOpen, translationVisible = true, externalInfo = false, distance = null, now, savedBy, saves, status: state }: { item: DiscoveryItem; distance?: number | null; viewerScope: string; onOpen: () => void; translationVisible?: boolean; externalInfo?: boolean; now?: number; savedBy?: FriendSavedPlace | null; saves?: CityPlaceSave; status?: MapPlaceStatus }) {
  const theme = useTheme(), { play } = useInteractionFeedback();
  const { tr, locale: appLocale } = useLanguage();
  const translatable = !!item.post && item.source === 'post';
  const source = item.post ? visibleTranslationSource('post', item.post.title, item.post.body, !!item.post.room) : { title: item.title, body: '' };
  const translation = useContentTranslation('post', item.post?.id ?? '', source, translatable && translationVisible);
  const displayTitle = translatable ? translation.display.title : item.title;
  const category = DISCOVERY_CATEGORIES.find(value => value.id === item.category)!;
  const image = item.post ? getPostImageSource(item.post, viewerScope) : item.imageUri ? { uri: item.imageUri } : undefined;
  const price = item.event ? eventPriceLabel(item.event, appLocale) : item.price === null ? '' : item.price === 0 ? tr("나눔") : `CA$${item.price.toLocaleString('en-CA')}`;
  const housing = item.source === 'post' && item.post?.kind === 'listing' && item.category === 'housing';
  const headline = housing ? price || tr('가격 미등록') : displayTitle;
  const address = housing && item.post ? postPublicAddress(item.post.body) ?? tr('상세주소 미등록') : item.label;
  const distanceLabel = distance !== null && Number.isFinite(distance) && distance >= 0 ? distance < .1 ? tr('100m 이내') : tr('약 {0}km', distance.toFixed(1)) : null;
  const discountLabel = Number.isFinite(item.webshopDiscount) && item.webshopDiscount! > 0 && item.webshopDiscount! <= 100 ? tr('확인한 대표 메뉴 최대 할인 {0}%', item.webshopDiscount) : null;
  // The friends' line below already says who saved it, so the word is not repeated.
  const status = state && !(state === 'friends' && savedBy) ? PLACE_STATUS[state] : null;
  const saveLine = [status ? tr(status.label) : '', saves?.saverCount ? tr('저장 {0}명', saves.saverCount.toLocaleString(appLocale)) : ''].filter(Boolean).join(' · ');
  // An outside source's word that the place is hot (CityPlace.hot) always shows where it comes from.
  const hot = now === undefined ? null : placeHot(item.place, now);
  return <View><Pressable analyticsId="discovery.card" accessibilityRole={externalInfo ? 'link' : 'button'} accessibilityLabel={`${hasAdLabel(item.post?.hashtags) ? tr("광고") + ", " : ""}${item.glingVisited ? tr("글링 직접 방문 장소, ") : ''}${item.top25 ? tr("TOP 50 선정 장소, ") : ''}${tr(discoveryKind(item))}, ${headline}, ${housing ? `${displayTitle}, ` : ''}${address}, ${distanceLabel ? distanceLabel + ', ' : ''}${discountLabel ? discountLabel + ', ' : ''}${externalInfo ? tr('공개 정보, 외부 페이지 열기') : item.source === 'place' && !item.post && !item.place ? tr("선정 출처 열기") : tr("상세 보기")}`} onPress={onOpen} style={styles.cardBody}>
    <View style={[styles.thumbnail, { backgroundColor: theme.backgroundElement }]}>{item.place && (item.place.mapPhotoUri || !item.post && item.place.photo) ? <CityPlacePhoto place={item.place} style={StyleSheet.absoluteFill} /> : image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : <SymbolView name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }} size={26} tintColor={category.color} />}</View>
    <View style={styles.cardText}>{discountLabel && <ThemedText type="smallBold" style={{ color: theme === Colors.light ? '#276B57' : '#8FD9C4' }}>{discountLabel}</ThemedText>}<View style={styles.badge}><PostAdLabel hashtags={item.post?.hashtags} /><View style={[styles.dot, { backgroundColor: category.color }]} /><ThemedText type="small" themeColor="textSecondary">{tr(discoveryKind(item))}{item.place?.priceLevel ? ` · ${priceSymbol(item.place.priceLevel)}` : ''}{!located(item) ? tr(" · 위치 확인 전") : ''}</ThemedText>{item.glingVisited && <GlingVisitedBadge />}{item.top25 && <Top50Badge />}</View><ThemedText type="smallBold" numberOfLines={2} style={housing ? styles.housingPrice : undefined}>{headline}</ThemedText>{housing && <ThemedText type="small" numberOfLines={2}>{displayTitle}</ThemedText>}{address !== headline && <ThemedText type="small" themeColor="textSecondary" numberOfLines={housing ? 2 : 1}>{address}</ThemedText>}{distanceLabel && <ThemedText type="small" themeColor="accent">{distanceLabel}</ThemedText>}{item.event && <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>{eventTime(item.event, appLocale)}</ThemedText>}{!housing && !!price && <ThemedText type="smallBold" themeColor="accent">{price}</ThemedText>}</View>
    <ThemedText type={externalInfo ? 'small' : 'default'} themeColor="textSecondary">{externalInfo ? tr('공개 정보 ↗') : '›'}</ThemedText>
  </Pressable>{!!saveLine && <View accessible accessibilityLabel={saveLine} style={styles.saveLine}>{!!status && <View style={[styles.dot, { backgroundColor: status.color }]} />}<ThemedText type="small" themeColor="textSecondary">{saveLine}</ThemedText></View>}{!!hot && <Pressable analyticsId="discovery.card" accessibilityRole="link" accessibilityLabel={tr('{0} 요즘 뜨는 곳 소개 글 열기, 외부 사이트', item.title)}
      onPress={() => { play('selection'); void Linking.openURL(hot.sourceUrl).catch(() => { play('warning'); Alert.alert(tr("링크를 열지 못했어요."), tr("잠시 후 다시 눌러주세요.")); }); }} style={styles.top25Source}>
      <ThemedText type="small" themeColor="textSecondary">{tr('요즘 뜨는 곳 · {0} ↗', hot.sourceName)}</ThemedText>
    </Pressable>}{!!savedBy && <FriendSavedLine entry={savedBy} />}{!!item.place?.openingHours && <PlaceHours openingHours={item.place.openingHours} cityId={item.cityId} now={now} />}{translatable && <TranslationControl translation={translation} />}</View>;
}
// The list's 32pt pill and 정렬 option, the same shapes as the price compare (service-compare.tsx).
function ListPill({ label, onPress, analyticsId, selected = false, disabled = false, accessibilityLabel = label }: { label: string; onPress: () => void; analyticsId: string; selected?: boolean; disabled?: boolean; accessibilityLabel?: string }) {
  const theme = useTheme();
  return <SelectionChip selected={selected} disabled={disabled} baseColor={theme.backgroundElement} analyticsId={analyticsId} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    accessibilityState={{ selected, disabled }} hitSlop={6} onPress={onPress} style={[styles.listPill, { borderColor: selected ? theme.accent : theme.line }]}>
    <ThemedText type="smallBold" style={[styles.listPillText, { color: selected ? theme.accentInk : theme.text }]}>{label}</ThemedText>
  </SelectionChip>;
}

function SortOption({ accessibilityLabel: label, accessibilityHint: hint, accessibilityState: { selected, disabled = false }, onPress }: { accessibilityLabel: string; accessibilityHint: string; accessibilityState: { selected: boolean; disabled?: boolean }; onPress: () => void }) {
  const theme = useTheme();
  return <Pressable analyticsId="discovery.current" accessibilityRole="radio" accessibilityState={{ selected, disabled }} accessibilityLabel={label} accessibilityHint={hint} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.option, { borderBottomColor: theme.line, opacity: disabled ? 0.5 : 1 }, pressed && { backgroundColor: theme.backgroundSelected }]}>
    <View style={styles.flex}><ThemedText type="smallBold" style={selected && { color: theme.accent }}>{label}</ThemedText><ThemedText type="caption" themeColor="textSecondary">{hint}</ThemedText></View>
    {selected && <ThemedText type="smallBold" style={{ color: theme.accent }}>✓</ThemedText>}
  </Pressable>;
}

// The list's row (owner 2026-12-10 A안), shaped like a price compare card: name, distance and address, one line of tags.
// A tap unfolds hours, notes, ordering and booking; map-app buttons stay on the open map card (QA A-map-02).
function DiscoveryRow({ item, viewerScope, onOpen, expanded, onToggle, children, translationVisible = true, externalInfo = false, distance = null, now, savedBy, saves, status: state }: { item: DiscoveryItem; distance?: number | null; viewerScope: string; onOpen: () => void; expanded: boolean; onToggle: () => void; children: ReactNode; translationVisible?: boolean; externalInfo?: boolean; now?: number; savedBy?: FriendSavedPlace | null; saves?: CityPlaceSave; status?: MapPlaceStatus }) {
  const { play } = useInteractionFeedback();
  const theme = useTheme();
  const { tr, locale: appLocale } = useLanguage();
  const translatable = !!item.post && item.source === 'post';
  const source = item.post ? visibleTranslationSource('post', item.post.title, item.post.body, !!item.post.room) : { title: item.title, body: '' };
  const translation = useContentTranslation('post', item.post?.id ?? '', source, translatable && translationVisible);
  const displayTitle = translatable ? translation.display.title : item.title;
  const category = DISCOVERY_CATEGORIES.find(value => value.id === item.category)!;
  const image = item.post ? getPostImageSource(item.post, viewerScope) : item.imageUri ? { uri: item.imageUri } : undefined;
  const price = item.event ? eventPriceLabel(item.event, appLocale) : item.price === null ? '' : item.price === 0 ? tr("나눔") : `CA$${item.price.toLocaleString('en-CA')}`;
  const housing = item.source === 'post' && item.post?.kind === 'listing' && item.category === 'housing';
  const headline = housing ? price || tr('가격 미등록') : displayTitle;
  const address = housing && item.post ? postPublicAddress(item.post.body) ?? tr('상세주소 미등록') : item.label;
  const distanceLabel = distance !== null && Number.isFinite(distance) && distance >= 0 ? distance < .1 ? tr('100m 이내') : tr('약 {0}km', distance.toFixed(1)) : null;
  const discountLabel = Number.isFinite(item.webshopDiscount) && item.webshopDiscount! > 0 && item.webshopDiscount! <= 100 ? tr('확인한 대표 메뉴 최대 할인 {0}%', item.webshopDiscount) : null;
  // The right column shows the price over the distance; the line under the name is the address alone.
  const right = !housing && price ? price : null;
  const sub = address !== headline ? address : '';
  const status = state && !(state === 'friends' && savedBy) ? PLACE_STATUS[state] : null;
  const saved = saves?.saverCount ? tr('저장 {0}명', saves.saverCount.toLocaleString(appLocale)) : '';
  const kind = `${tr(discoveryKind(item))}${item.place?.priceLevel ? ` · ${priceSymbol(item.place.priceLevel)}` : ''}`;
  const hot = now === undefined ? null : placeHot(item.place, now);
  return <>
    <Pressable analyticsId="discovery.card" accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => { play('selection'); onToggle(); }} style={styles.rowBody}
      accessibilityLabel={[hasAdLabel(item.post?.hashtags) ? tr("광고") : '', item.glingVisited ? tr("글링 직접 방문 장소") : '', item.top25 ? tr("TOP 50 선정 장소") : '', kind, headline, housing ? displayTitle : '', sub, right ?? '', distanceLabel ?? '', saved, status ? tr(status.label) : '', discountLabel ?? ''].filter(Boolean).join(', ')}>
      {/* The photo comes back beside the row (owner 2026-12-10: "장소는 사진이 중요"), shorter than the old card's. */}
      <View style={[styles.rowPhoto, { backgroundColor: theme.backgroundElement }]}>{item.place && (item.place.mapPhotoUri || !item.post && item.place.photo) ? <CityPlacePhoto place={item.place} style={StyleSheet.absoluteFill} /> : image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : <SymbolView name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }} size={24} tintColor={category.color} />}</View>
      <View style={styles.rowText}>
      <View style={styles.rowTop}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" numberOfLines={2}>{headline}</ThemedText>
          {housing && <ThemedText type="caption" numberOfLines={1}>{displayTitle}</ThemedText>}
          {!!sub && <ThemedText type="caption" themeColor="textSecondary" numberOfLines={2}>{sub}</ThemedText>}
        </View>
        {(!!right || !!distanceLabel || !!saved) && <View style={styles.rowRight}>
          {!!right && <ThemedText type="menu" themeColor="accent" numberOfLines={1}>{right}</ThemedText>}
          {!!distanceLabel && <ThemedText type={right ? 'caption' : 'menu'} themeColor={right ? 'textSecondary' : 'accent'} numberOfLines={1}>{distanceLabel}</ThemedText>}
          {!!saved && <ThemedText type="caption" themeColor="textSecondary">{saved}</ThemedText>}
        </View>}
      </View>
      <View style={styles.rowTags}>
        <PostAdLabel hashtags={item.post?.hashtags} />
        {item.top25 && <Top50Badge />}
        {item.glingVisited && <VisitedBadge />}
        <Tag label={kind} tone="quiet" />
        {!!status && <Tag label={tr(status.label)} />}
        {!!discountLabel && <Tag label={discountLabel} />}
        {!located(item) && <Tag label={tr('위치 확인 전')} tone="quiet" />}
        {item.event && <Tag label={eventTime(item.event, appLocale)} tone="quiet" />}
      </View>
      </View>
    </Pressable>
    {expanded && <View style={styles.rowMore}>
      {!!savedBy && <FriendSavedLine entry={savedBy} />}
      {!!item.place?.openingHours && <PlaceHours openingHours={item.place.openingHours} cityId={item.cityId} now={now} />}
      {!!hot && <Pressable analyticsId="discovery.card" accessibilityRole="link" accessibilityLabel={tr('{0} 요즘 뜨는 곳 소개 글 열기, 외부 사이트', item.title)}
        onPress={() => { play('selection'); void Linking.openURL(hot.sourceUrl).catch(() => { play('warning'); Alert.alert(tr("링크를 열지 못했어요."), tr("잠시 후 다시 눌러주세요.")); }); }} style={styles.top25Source}>
        <ThemedText type="small" themeColor="textSecondary">{tr('요즘 뜨는 곳 · {0} ↗', hot.sourceName)}</ThemedText>
      </Pressable>}
      <GlingVisitNote item={item} />
      {translatable && <TranslationControl translation={translation} />}
      <RaisedActionButton compact analyticsId="discovery.card" label={externalInfo ? tr('공개 정보 ↗') : tr('자세히 보기')} onPress={onOpen} />
      {children}
    </View>}
  </>;
}
function Top25Note({ item }: { item: DiscoveryItem }) {
  const theme = useTheme(), { play } = useInteractionFeedback();
  const top25Ink = theme === Colors.light ? '#68543A' : TOP25_GOLD;
  const { tr, language } = useLanguage();
  if (!item.top25) return null;
  return <View style={[styles.top25Note, { borderTopColor: theme.line }]}>
    <ThemedText type="smallBold" style={{ color: top25Ink }}>{tr("TOP 50 선정 이유")}</ThemedText>
    <ThemedText type="small" themeColor="textSecondary">{language === 'en' ? item.top25.reasonEn ?? item.top25.reason : item.top25.reason}</ThemedText>
    {!!item.post && <ThemedText type="small" themeColor="textSecondary">{tr("글링 추천 글에서도 소개한 장소예요.")}</ThemedText>}
    <Pressable analyticsId="discovery.card" accessibilityRole="link" accessibilityLabel={tr('{0} TOP 50 선정 출처 열기, 외부 사이트', item.title)} onPress={() => { play('selection'); void Linking.openURL(item.top25!.sourceUrl).catch(() => { play('warning'); Alert.alert(tr("선정 출처를 열지 못했어요"), tr("인터넷 연결을 확인하고 다시 시도해 주세요.")); }); }} style={styles.top25Source}><ThemedText type="small" style={{ color: top25Ink }}>{tr("선정 출처 보기 ↗")}</ThemedText></Pressable>
  </View>;
}
function GlingVisitedBadge() {
  return <VisitedBadge style={styles.visitedCard} />;
}
function GlingVisitNote({ item }: { item: DiscoveryItem }) {
  const theme = useTheme(), clay = useClay(), { play } = useInteractionFeedback(), { tr, language } = useLanguage();
  if (!item.glingVisited) return null;
  const line = item.glingVisited.line;
  return <View style={[styles.top25Note, { borderTopColor: theme.line }]}>
    {line ? <ThemedText>{language === 'en' ? line.en : line.ko}</ThemedText> : <ThemedText type="small" themeColor="textSecondary">{tr("글링이 직접 다녀온 곳이에요.")}</ThemedText>}
    {!!item.glingVisited!.sourceUrl && <Pressable analyticsId="discovery.card" accessibilityRole="link" accessibilityLabel={tr("{0} 글링 방문 영상 보기, 외부 사이트", item.title)}
      onPress={() => { play('selection'); void Linking.openURL(item.glingVisited!.sourceUrl).catch(() => { play('warning'); Alert.alert(tr("방문 영상을 열지 못했어요"), tr("인터넷 연결을 확인하고 다시 시도해 주세요.")); }); }} style={({ pressed }) => [ControlStyles.action, styles.visitVideo, clay && styles.visitVideoClay, controlPresentation(theme, { pressed, clay }).container]}>
      {clay && <ClayPillFill kind="white" />}
      <ThemedText type="smallBold">{tr("글링 방문 영상 보기 ↗")}</ThemedText>
    </Pressable>}
  </View>;
}
// Only the open map card reads the business profile; list rows offer a booking-site website alone, so scrolling never fans out profile reads.
function Directions({ item, reserveFromBusiness = false }: { item: DiscoveryItem & PostPin; reserveFromBusiness?: boolean }) {
  const theme = useTheme(), { play } = useInteractionFeedback();
  const { tr } = useLanguage();
  const navigate = (app: 'google' | 'waze' | 'parking') => {
    play('selection');
    void Linking.openURL(mapAppUrl(item, app, Platform.OS === 'ios')).catch(() => { play('warning'); Alert.alert(tr("지도 앱을 열지 못했어요"), tr("인터넷 연결을 확인한 뒤 다시 시도해 주세요.")); });
  };
  return <View style={styles.directions}><ReservationButton merchantId={reserveFromBusiness ? item.merchantId : undefined} website={item.place?.website} style={styles.reserve} />{(['google', 'waze', 'parking'] as const).map(app => <Pressable key={app} analyticsId={`discovery.${app}`} accessibilityRole="link" accessibilityLabel={app === 'parking' ? tr('주변 주차장 찾기, 지도 앱 열기') : tr('{0}에서 장소 보기, 외부 앱 열기', app === 'google' ? 'Google Maps' : 'Waze')} onPress={() => navigate(app)} hitSlop={4} style={[styles.direction, { backgroundColor: theme.backgroundElement, borderColor: theme.line }]}><ThemedText type="smallBold">{app === 'google' ? 'Google Maps' : app === 'waze' ? 'Waze' : tr('주차')} ↗</ThemedText></Pressable>)}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  sheetSummary: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 8, paddingBottom: 6 },
  unknownRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
  otherCity: { position: 'absolute', left: 64, right: 64, alignItems: 'center', justifyContent: 'center' }, otherCityCard: { maxWidth: 320 },
  searchHere: { position: 'absolute', alignSelf: 'center', minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  screen: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 }, tabHeader: { paddingLeft: 16 }, headerActions: { flexDirection: 'row', alignItems: 'center' },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, heading: { flex: 1, gap: 2 },
  titleButtonClay: { paddingHorizontal: 18, gap: 6 }, titleTextClay: { fontSize: 16, lineHeight: 22, fontWeight: '700', letterSpacing: 0 },
  titleButton: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 }, titleText: { flexShrink: 1 }, title: { fontSize: 20, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  unifiedSearch: { flex: 1, minWidth: 0, minHeight: 46, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }, unifiedSearchText: { flex: 1, minWidth: 0 },
  search: { marginHorizontal: 16, marginBottom: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4 }, input: { minHeight: 46, flex: 1, minWidth: 0, paddingHorizontal: 10, fontSize: 14 },
  mapFilters: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 12, zIndex: 1 },
  // A fully raised price compare covers the chips; its grip and close button bring them back (owner 2026-12-09).
  mapFiltersFade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -18 },
  mapDateLabel: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 6, overflow: 'hidden' },
  filterRow: { flexGrow: 0, flexShrink: 0, maxHeight: 58 }, artRow: { maxHeight: 74 }, chipRowMore: { position: 'absolute', right: 6, top: 12, width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' }, artRowItems: { alignItems: 'center' },
 
  artChip: { minWidth: 52, minHeight: 44, alignItems: 'center', gap: 1, paddingHorizontal: 2 }, artLift: { transform: [{ translateY: -2 }, { scale: 1.06 }] },
  artLabel: { fontSize: 12, lineHeight: 16, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, borderWidth: 1, overflow: 'hidden' }, filters: { paddingHorizontal: 16, gap: 8, paddingBottom: 8 }, chip: { minHeight: 44, paddingHorizontal: 13, borderRadius: 24, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 7 }, dot: { width: 8, height: 8, borderRadius: 4 },
  filterBadge: { position: 'absolute', right: 0, top: 2, minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, filterBadgeText: { fontSize: 11, lineHeight: 14 },
  top25Note: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 4, gap: 5 }, top25Source: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, visitVideo: { borderWidth: 1, marginTop: 4 }, visitVideoClay: { overflow: 'visible' },
  dates: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, date: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  eventDateRow: { flexGrow: 0, flexShrink: 0 }, eventDates: { paddingHorizontal: 16, paddingBottom: 10, gap: 8, alignItems: 'center' }, dateChip: { minHeight: 44, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cardToggle: { ...ControlStyles.icon, position: 'absolute', right: 20, bottom: 18, borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  visitedCard: { marginLeft: 6 }, saveLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  // Same top and card as the price compare (service-compare.tsx): 32pt pills with 12pt text, hitSlop keeps the 44pt touch area (map exception, docs/design-system.md).
  listTop: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 }, sortControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }, listSearch: { marginHorizontal: 0, marginBottom: 0 },
  listPill: { ...ControlStyles.pill, minHeight: 32, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12 }, listPillText: { fontSize: 12, lineHeight: 16 },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  rowBody: { paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }, rowPhoto: { width: 64, height: 72, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, rowText: { flex: 1, minWidth: 0, gap: 6 }, rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }, rowRight: { alignItems: 'flex-end', maxWidth: '45%' },
  rowTags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  rowMore: { paddingHorizontal: 12, paddingBottom: 10, gap: 8 },
  notice: { marginHorizontal: 16, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10 },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  content: { flex: 1, minHeight: 180 }, mapHost: { position: 'absolute' }, mapControls: { position: 'absolute', right: 22, top: 22, gap: 8 }, mapControl: { minWidth: 44, minHeight: 44, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  listLinkText: { flexShrink: 1, alignItems: 'center' },
  listLink: { position: 'absolute', alignSelf: 'center', minHeight: 56, maxWidth: '55%', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  selected: { position: 'absolute', bottom: 12, left: 20, right: 20, maxWidth: 560, borderRadius: 18, borderWidth: 1, padding: 12, gap: 12, shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 }, selectedScroll: { flexShrink: 1, minHeight: 0 }, selectedContent: { gap: 12 }, cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  cardBody: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 12 }, thumbnail: { width: 72, height: 84, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, cardText: { flex: 1, minWidth: 0, gap: 3 }, badge: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  housingPrice: { fontSize: 18, lineHeight: 25, fontWeight: '700' },
  directions: { flexDirection: 'row', gap: 8 }, reserve: { flex: 1, borderRadius: 10 }, direction: { flex: 1, minHeight: 37, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  liveDock: { position: 'absolute', left: 20, right: 20, bottom: 12, maxWidth: 560, alignSelf: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 }, listCard: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' }, listCardClay: { backgroundColor: 'transparent', borderColor: 'transparent', overflow: 'visible' }, mapEmpty: { position: 'absolute', bottom: 12, left: 20, right: 20 }, mapNote: { borderWidth: 1, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 16 }, mapNoteText: { textAlign: 'center' },
  loading: { position: 'absolute', top: 20, left: 16, right: 16, alignItems: 'center' },
  mapLoading: { top: 0, bottom: 0, justifyContent: 'center' },
  webshopError: { position: 'absolute', top: 20, alignSelf: 'center', maxWidth: '90%', paddingHorizontal: 14, borderRadius: 14, overflow: 'hidden' },
  more: { minHeight: 48, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 12 }, source: { fontSize: 11, lineHeight: 17, paddingTop: 16 },
  overlay: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' }, filterSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, width: '100%', maxWidth: 560, maxHeight: '90%', alignSelf: 'center' }, sheetHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 8, paddingTop: 8 }, sheetScroll: { flexGrow: 0, flexShrink: 1 }, sheetContent: { padding: 20, paddingTop: 8, gap: 16 }, info: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }, sheetActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth }, apply: { flex: 1, minHeight: 44, minWidth: 90, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
