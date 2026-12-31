import { translationHookDefaults } from './test-language-imports.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as designSystem from '../src/constants/design-system.ts';
import * as discovery from '../src/lib/discovery.ts';
import { bindBusinessPlaces } from '../src/lib/webshops.ts';
import * as postMaps from '../src/lib/post-maps.ts';
import * as discoverySort from '../src/lib/discovery-sort.ts';
import { mapCityCenter } from '../src/lib/post-map-html.ts';
import * as location from '../src/lib/location.ts';
import { tr } from '../src/i18n/index.ts';
import { contentAdPosition } from '../src/lib/content-ad-placement.ts';
import * as openingHours from '../src/lib/opening-hours.ts';
import * as chillingDate from '../src/lib/chilling-date.ts';

const source = readFileSync(new URL('../src/app/map.tsx', import.meta.url), 'utf8');
// The list sheet's header (summary, sub-filters, sort) is a prop, so it is walked like children.
// The routed map's list/map switch rides in the PageHeader's right slot, so that prop is walked too.
const children = node => [node?.props?.children, ...(node?.props?.header ? [node.props.header] : []), ...(node?.props?.right ? [node.props.right] : [])].flat(Infinity);
const nodes = node => !node || typeof node !== 'object' || node.type === 'Modal' && !node.props.visible ? [] : [node, ...children(node).flatMap(nodes)];
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'object' ? children(node).map(text).join(' ') : String(node);
// The filter sheet's own 지도 보기, not the header's list/map switch with the same name.
const modalControl = (tree, label) => control(nodes(tree).find(node => node.type === 'Modal' && node.props.visible), label);
const emptyCards = tree => [...nodes(tree), ...nodes(nodes(tree).find(node => node.type === 'FlatList')?.props.ListEmptyComponent)].filter(node => node.type === 'StateCard');
// The filter button's name carries how many things are on (owner 2026-12-06), so this finds it whatever the count.
const openFilters = (view, tree) => { nodes(tree).find(node => node.props?.analyticsId === 'discovery.filter' && !node.props.testID).props.onPress(); return view.render(); };
const control = (tree, label) => { const result = nodes(tree).find(node => node.props?.accessibilityLabel === label || node.type === 'Pressable' && text(node).trim() === label); assert.ok(result, `Missing control: ${label}`); return result; };

// Render the actual route and run its handlers; only native/external services are replaced.
function mount({ rowMore, serviceMids = [], cities = [], routeParams = {}, light = false, reduced = false, places = [], services = [], business = {}, origin = { latitude: 49.25, longitude: -122.86 }, registryReady = true, onClose, loadWebshops = async () => [], loadLinks = async () => ({}), loadPhotos = async () => ({}), loadSaves = async () => null, loadScope = async () => ({ places: new Map(), friendCount: 0 }) } = {}) {
  const routes = [], state = [], feedback = [], alerts = [], memoValues = [], cityMemos = [], effects = [], focusEffects = [], chosenCities = [], compass = { watches: [], removed: 0 }, savedEntry = { targets: [], state: null };
  // useMemo/useCallback keep their value while the dependencies stay the same, like React; only CityMap renders keep that memory.
  let index = 0, memoSlot = 0, memos = null, focused = true, viewer = 'guest', city = { id: 'vancouver', name: '밴쿠버', englishName: 'Vancouver' };
  const theme = { background: light ? '#fff' : '#0B0B12', card: light ? '#fff' : '#171722', backgroundElement: '#222231', backgroundSelected: '#343443', text: '#F6F3F0', textSecondary: '#B7B4C3', accent: '#CBB9FF', accentInk: '#171123', line: '#343443' };
  const memo = (fn, deps) => { const slot = memoSlot++, last = memos?.[slot], value = last && deps && last.deps.length === deps.length && last.deps.every((dep, i) => Object.is(dep, deps[i])) ? last.value : fn(); if (memos) memos[slot] = { deps, value }; return value; };
  const hooks = { useState(initial) { const slot = index++; if (!(slot in state)) { const value = typeof initial === 'function' ? initial() : initial; state[slot] = value && typeof value === 'object' && 'ready' in value && 'shops' in value ? { ...value, key: 'vancouver:guest', ready: registryReady } : value; } return [state[slot], next => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }]; }, useRef: current => ({ current }), useMemo(fn, deps) { const value = memo(fn, deps); memoValues.push(value); return value; }, useCallback: (fn, deps) => memo(() => fn, deps), useEffect: (fn, deps) => effects.push({ fn, deps }) };
  const jsx = (type, props, key) => ({ type, props, key });
  // The real router, feedback, visibility and live-marker hooks hand back the same values between renders.
  const router = { push: route => routes.push(route), setParams: params => routes.push({ setParams: params }) }, play = kind => feedback.push(kind), neverHidden = () => false, noMarkers = [], visibleIds = [new Set(), () => {}];
  const imports = {
    react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { ActivityIndicator: 'ActivityIndicator', Alert: { alert: (...args) => alerts.push(args) }, AppState: { currentState: 'active' }, Linking: {}, Modal: 'Modal', StyleSheet: { create: value => value, hairlineWidth: 1 }, TextInput: 'TextInput', View: 'View', KeyboardAvoidingView: 'KeyboardAvoidingView', Platform: { OS: 'ios' } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, 'expo-image': { Image: 'Image' }, 'expo-symbols': { SymbolView: 'SymbolView' }, '@/components/symbol-view': { SymbolView: 'SymbolView' }, 'expo-location': { Accuracy: { Balanced: 3 }, requestForegroundPermissionsAsync: async () => ({ granted: true }), getCurrentPositionAsync: async () => ({ coords: { ...origin, accuracy: 10 }, timestamp: Date.now(), mocked: false }),
      watchHeadingAsync: async callback => { compass.watches.push(callback); return { remove() { compass.removed++; } }; } },
    'expo-web-browser': {}, '@/lib/merchant-source': {}, '@/lib/public-seo': {},
    '../../supabase/functions/_shared/ticketmaster': {},
    'react-native-reanimated': { __esModule: true, default: { View: 'ReanimatedView' }, useReducedMotion: () => reduced, LayoutAnimationConfig: 'LayoutAnimationConfig',
      FadeIn: { duration: ms => ({ fadeIn: ms }) }, SlideInDown: { duration: ms => ({ slideIn: ms }) }, SlideOutDown: { duration: ms => ({ slideOut: ms }) } },
    'expo-router': { useFocusEffect: fn => focusEffects.push(fn), useIsFocused: () => focused, useLocalSearchParams: () => routeParams, useRouter: () => router },
    '@/lib/mock': { CITIES: cities },
    '@/constants/theme': { Colors: { dark: { ...theme, card: '#171722' }, light: theme } }, '@/constants/design-system': designSystem, '@/hooks/use-language': { useLanguage: () => ({ tr }) },
    '@/components/analytics-controls': { FlatList: 'FlatList', ScrollView: 'ScrollView', Pressable: 'Pressable', SwitchMark: 'SwitchMark' }, '@/components/page-header': { PageHeader: 'PageHeader' },
    '@/components/selection-chip': { SelectionChip: 'Pressable' }, '@/components/disclosure': { animateLayout() {}, Disclosure: 'Disclosure' },
    '@/components/chilling-date-input': { ChillingDateInput: 'ChillingDateInput' }, '@/lib/chilling-date': chillingDate,
    '@/lib/delivery-partners': { DELIVERY_PARTNERS: [], deliveryPartnerPlace: () => undefined },
    '@/lib/webshops': { bindBusinessPlaces: (...args) => bindBusinessPlaces(...args).map(item => ({ ...item, ...business[item.sourceId] })), loadCityBusinessLinks: loadLinks, loadCityBusinessMapPhotos: loadPhotos, loadCityWebshops: loadWebshops },
    '@/components/live-bubbles': { useLive: () => ({ status: 'idle', map: null }), useLiveMarkers: () => noMarkers, useMeetupMarkers: () => noMarkers, useKeepClearOfNotice: () => ({ current: null }), LiveDock: 'LiveDock', LiveSheets: 'LiveSheets' },
    '@/lib/live-bubbles': { loadLiveMap: async () => {} }, '@/lib/post-map-html': { mapCityCenter },
    '@/components/discovery-map': { DiscoveryMap: 'DiscoveryMap' }, '@/components/gling-loader': { GlingLoader: 'GlingLoader' },
    '@/components/city-place-photo': { CityPlacePhoto: 'CityPlacePhoto' }, '@/components/category-icon': { CategoryIcon: 'CategoryIcon' },
    '@/components/feed-ad': { FeedAd: 'FeedAd' }, '@/lib/ads': { adsSupported: false }, '@/lib/content-ad-placement': { contentAdPosition },
    '@/components/state-card': { StateCard: 'StateCard' }, '@/components/content-translation': {}, '@/hooks/use-content-translation': { ...translationHookDefaults, useTranslationVisibleIds: () => visibleIds, useContentTranslation: (_kind, _id, source) => ({ display: source }) },
    '@/lib/content-translation': { CONTENT_TRANSLATION_VIEWABILITY: {} }, '@/lib/translation-source': {},
    '@/components/clay': { useClay: () => false, useClayBox: () => false, ClayIcon: 'SymbolView', ClayPillFill: () => null, ClayBoxFill: () => null, ClayCoinFill: () => null, ClayControlFill: () => null, ClayPhoto: () => null },
    '@/components/themed-text': { ThemedText: 'Text' }, '@/hooks/use-theme': { useTheme: () => theme }, '@/hooks/use-reveal-chip': { useRevealChip: selected => ({ ...(rowMore ? { more: () => rowMore.push(selected) } : {}), scroll: { revealing: selected }, chip: key => `layout:${key}` }) },
    '@/hooks/use-content-visibility': { useContentVisibility: () => neverHidden },
    '@/lib/auth': { useAuth: () => ({ isAuthed: viewer !== 'guest', me: { id: viewer }, promptLogin() {} }) },
    '@/lib/community-city': { useCommunityCity: () => ({ city, selectCity: async next => { chosenCities.push(next.id); return true; } }) },
    '@/lib/discovery': discovery, '@/lib/discovery-sort': discoverySort, '@/lib/post-maps': postMaps, '@/lib/city-places': { getCityDiscoveryPlaces: () => places, getCityServices: () => services }, '@/components/service-compare': { ADMISSION_SUB: 'christmas_market', isAdmission: sub => sub === 'christmas_market', ServiceCompare: 'ServiceCompare', ServiceRefineChips: 'ServiceRefineChips', firstServiceSub: list => list[0]?.subs[0] ?? null, serviceMidOf: sub => serviceMids.find(mid => mid.subs.some(value => value.id === sub)) }, '@/lib/city-top25': { cityTop25Recommendations: () => [] }, '@/hooks/use-city-places': { useCityPlacesRevision: () => 0 }, '@/lib/discovery-data': { loadDiscoveryListings: async () => [], loadDiscoveryPosts: async () => ({ items: [], cursor: null, hasMore: false }) }, '@/lib/feed-data': {},
    '@/lib/interaction-feedback': { useInteractionFeedback: () => ({ play }) }, '@/lib/location': location, '@/lib/product-analytics': { recordProductEvent: async () => true }, '@/lib/supabase': { supabase: {} },
    '@/lib/ticketmaster': { EVENT_CITIES: { vancouver: {} }, loadTicketmasterEvents: async () => ({ events: [], hasMore: false }) }, '@/lib/public-web': { loadPublicFestivals: async () => ({ events: [] }) }, '@/components/post-ad-label': {}, '@/lib/hashtags': { hasAdLabel: () => false },
    '@/components/drag-sheet': { DragSheet: 'DragSheet' }, '@/components/price-sheet': { PriceSheet: 'PriceSheet' }, '@/components/city-picker': { CityPicker: 'CityPicker' }, '@/components/saved-entry': { SavedEntryButton: 'SavedEntryButton', useSavedEntry: target => { savedEntry.targets.push(target); return { state: savedEntry.state }; } }, '@/components/map-list-sheet': { MapListSheet: 'MapListSheet' }, '@/components/map-category-list': { MapCategoryList: 'MapCategoryList', SERVICES_PATH: 'services' }, '@/lib/city-services': { SERVICE_MIDS: serviceMids, serviceCounts: list => { const counts = new Map(); for (const value of list) for (const id of [...value.mids, ...value.subs]) counts.set(id, (counts.get(id) ?? 0) + 1); return counts; } }, '@/components/map-scope': { FriendSavedLine: 'FriendSavedLine', MapScopeSheet: 'MapScopeSheet' }, '@/lib/profile-friends': { loadMapScope: (...args) => loadScope(...args), loadCityPlaceSaves: (...args) => loadSaves(...args) }, '@/components/place-hours': { PlaceHours: 'PlaceHours' }, '@/components/list-card': { Tag: 'Tag' }, '@/components/raised-action-button': { RaisedActionButton: 'RaisedActionButton' },
    '@/components/reservation-button': { ReservationButton: 'ReservationButton' }, '@/components/place-badges': { GlingVisitedBadge: 'GlingVisitedBadge', Top50Badge: 'Top50Badge' }, '@/components/business-webshop': { WebshopComparisonSheet: 'WebshopComparisonSheet', WebshopOrderButton: 'WebshopOrderButton' }, '@/lib/opening-hours': openingHours,
    '@/hooks/use-place-compose': { usePlaceCompose: () => null },
    '@/lib/listing-details': { inBounds: (b, p) => p.latitude >= b.south && p.latitude <= b.north && p.longitude >= b.west && p.longitude <= b.east },
  };
  const exports = {};
  const code = ts.transpileModule(source + '\nexports.CityMap = CityMap; exports.DiscoveryCard = DiscoveryCard; exports.GlingVisitedBadge = GlingVisitedBadge;', { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, Date, AbortController, setTimeout, clearTimeout, require: name => { if (name.startsWith('@/assets/')) return name; assert.ok(Object.hasOwn(imports, name), name); return imports[name]; } });
  return { settleSearch: () => new Promise(done => { effects.find(value => String(value.fn).includes('setSearch(query.trim())')).fn(); setTimeout(done, 320); }), render() { index = 0; memoSlot = 0; memos = cityMemos; memoValues.length = 0; effects.length = 0; focusEffects.length = 0; return exports.CityMap({ city: imports['@/lib/community-city'].useCommunityCity().city, onClose, slot: { set() {} } }); }, renderCard(item, distance, saves, status, savedBy) { index = 0; memoSlot = 0; memos = null; return exports.DiscoveryCard({ item, distance, saves, status, savedBy, now: Date.now(), viewerScope: 'guest', onOpen() {} }); }, renderBadge(selected) { index = 0; memoSlot = 0; memos = null; return exports.GlingVisitedBadge({ selected }); }, get days() { return memoValues[0]; }, get registryDependencies() { return effects.find(value => String(value.fn).includes('loadCityWebshops')).deps; }, readRegistry() { return effects.find(value => String(value.fn).includes('loadCityWebshops')).fn(); }, readResults() { return focusEffects.find(fn => String(fn).includes('loadPage(null)'))(); }, readScope() { return effects.find(value => String(value.fn).includes('loadMapScope')).fn(); }, readMine() { return effects.find(value => String(value.fn).includes("'mine'")).fn(); }, readFriends() { return effects.find(value => String(value.fn).includes("'friends', city.id")).fn(); }, readSaves() { return effects.find(value => String(value.fn).includes('loadCityPlaceSaves')).fn(); }, compass, savedEntry, setCity: id => { city = { ...city, id }; }, setViewer: id => { viewer = id; }, setFocused: value => { focused = value; }, feedback, alerts, routes, chosenCities };
}

test('owner 2026-12-11: a service picked in the category list opens its price compare at once', () => {
  const service = { id: 'svc:1', name: 'Fixture salon', mids: ['beauty'], subs: ['nail'], prices: [] };
  const view = mount({ services: [service], serviceMids: [{ id: 'beauty', ko: '뷰티', en: 'Beauty', subs: [{ id: 'nail', ko: '네일', en: 'Nail' }] }] });
  let tree = view.render();
  tree = openFilters(view, tree);
  const beauty = nodes(tree).find(node => node.type === 'MapCategoryList').props.groups.find(group => group.id === 'svc:beauty');
  assert.equal(beauty.service, true, 'it sits under 생활 서비스');
  beauty.rows.find(row => row.id === 'nail').onPick(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.type === 'ServiceCompare'));
  assert.equal(nodes(tree).find(node => node.type === 'MapListSheet').props.snap, 'half', 'no extra 가격 비교 보기 tap');
  assert.ok(!nodes(tree).some(node => node.type === 'MapCategoryList'), 'the filter sheet closed');
});

test('생활 서비스 opens its kinds with none picked, then a service brings prices and turns off with 전체', () => {
  const service = { id: 'svc:1', name: 'Fixture salon', mids: ['beauty'], subs: ['hair'], prices: [] };
  const view = mount({ services: [service] }); let tree = view.render();
  const chip = () => control(tree, '생활 서비스');
  assert.equal(chip().props.accessibilityState.selected, false);
  assert.ok(!nodes(tree).some(node => node.type === 'ServiceCompare'));
  chip().props.onPress(); tree = view.render();
  assert.equal(chip().props.accessibilityState.selected, true);
  assert.equal(control(tree, '전체').props.accessibilityState.selected, false);
  // Owner 2026-12-09: nothing is picked for the member; the kinds come first and no pins show yet.
  const refine = () => nodes(tree).find(node => node.type === 'ServiceRefineChips');
  assert.equal(refine().props.sub, null);
  assert.ok(!nodes(tree).some(node => node.type === 'ServiceCompare'));
  assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers.length, 0);
  // Owner 2026-12-10: choosing a kind (뷰티) before its item opened the place list; the sheet stays shut until an item is picked.
  const snap = () => nodes(tree).find(node => node.type === 'MapListSheet').props.snap;
  refine().props.onPicking(true); tree = view.render();
  refine().props.onPicking(false); refine().props.onSub(null); tree = view.render();
  assert.equal(snap(), 'closed', 'a kind with no item picked shows no place list');
  refine().props.onSub('hair'); tree = view.render();
  assert.equal(refine().props.sub, 'hair');
  assert.ok(nodes(tree).some(node => node.type === 'ServiceCompare'));
  assert.equal(snap(), 'half', 'picking the item opens its price compare');
  refine().props.onPicking(true); tree = view.render();
  refine().props.onPicking(false); tree = view.render();
  assert.equal(snap(), 'half', 'tapping the same kind again goes back to the item it kept');
  control(tree, '전체').props.onPress(); tree = view.render();
  assert.equal(chip().props.accessibilityState.selected, false);
  assert.ok(!nodes(tree).some(node => node.type === 'ServiceCompare'));
  assert.ok(view.feedback.length >= 2);
});

test('main categories toggle independently and event dates belong to the festival category', () => {
  const view = mount(); let tree = view.render();
  assert.ok(nodes(tree).some(node => node.type === 'DiscoveryMap'));
  assert.ok(!nodes(tree).some(node => text(node).trim() === '전체 날짜'));
  control(tree, '분류와 날짜 필터 열기').props.onPress(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.type === 'Modal' && node.props.visible));
  // QA A-map-03: the sheet is named for what it shows, and the TOP 50 note opens in place instead of a system dialog.
  assert.ok(nodes(tree).some(node => node.props?.accessibilityRole === 'header' && node.props.children === '필터'));
  assert.equal(nodes(tree).find(node => node.type === 'Disclosure')?.props.title, 'TOP 50 선정 배지 안내');
  control(tree, '나이트라이프').props.onPress(); tree = view.render();
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.equal(control(tree, '나이트라이프').props.accessibilityState.selected, true);
  assert.equal(control(tree, '카페').props.accessibilityState.selected, true);
  assert.equal(control(tree, '전체').props.accessibilityState.selected, false);
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  control(tree, '페스티벌').props.onPress(); tree = view.render();
  control(tree, '오늘').props.onPress(); tree = view.render();
  control(tree, '지도 보기').props.onPress(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.type === 'Modal'));
  assert.equal(control(tree, '분류와 날짜 필터 열기, 4개 켜짐').props.accessibilityState.expanded, false, 'three chips and a date other than the festival default');
  assert.ok(view.feedback.length >= 5);
});

test('Q07 map: the category chosen last scrolls into the quick row', () => {
  const view = mount(); let tree = view.render();
  const row = () => nodes(tree).find(node => node.type === 'ScrollView' && node.props.analyticsId === 'discovery.filter');
  assert.equal(row().props.revealing, 'all');
  control(tree, 'TOP 50').props.onPress(); tree = view.render();
  assert.equal(row().props.revealing, 'top25');
  assert.equal(control(tree, 'TOP 50').props.onLayout, 'layout:top25');
  assert.equal(control(tree, '보여 줄 곳, 모두').props.onLayout, undefined, 'only category chips are measured');
  control(tree, '카페').props.onPress(); tree = view.render();
  const cafe = row().props.revealing; assert.notEqual(cafe, 'top25', 'the chip just turned on is the one revealed');
  control(tree, 'TOP 50').props.onPress(); tree = view.render();
  assert.equal(row().props.revealing, cafe, 'turning a chip off leaves the row where it is');
});

test('the quick category row preserves the owner-selected restaurant, cafe, festival and nightlife order', () => {
  const tree = mount().render();
  const row = nodes(tree).find(node => node.type === 'ScrollView' && node.props.horizontal);
  // The live-map chips (말풍선, 근처 모임) are for members only, so a guest sees the row as before.
  assert.deepEqual(children(row).filter(Boolean).map(node => node.props.accessibilityLabel), ['보여 줄 곳, 모두', '전체', '다녀온 곳', 'TOP 50', '배달 할인', '레스토랑', '카페', '페스티벌', '나이트라이프', '가볼 만한 곳', '부동산', '중고거래']);
});

test('the filter sheet\'s category list picks what a chip picks, and the chips keep working beside it (owner 2026-12-09, merged 2026-12-11)', () => {
  const food = { id: 'osm:node:200', cityId: 'vancouver', name: 'Fixture diner', category: 'food', address: 'Fixture address', latitude: 49.29, longitude: -123.13, sourceUrl: 'https://www.openstreetmap.org/node/200' };
  const cafe = { ...food, id: 'osm:node:201', name: 'Fixture cafe', category: 'cafe' };
  const view = mount({ places: [food, cafe] }); let tree = view.render();
  const list = () => nodes(tree).find(node => node.type === 'MapCategoryList');
  assert.equal(list(), undefined);
  tree = openFilters(view, tree);
  assert.ok(nodes(tree).some(node => node.type === 'Modal' && node.props.visible));
  assert.ok(!nodes(tree).some(node => node.props?.accessibilityLabel === '카테고리 목록 열기'), 'the chip row has no second way in (owner 2026-12-11)');
  const dining = list().props.groups.find(group => group.id === 'dining');
  assert.equal(dining.all.count, 1);
  assert.equal(dining.service, undefined);
  assert.equal(dining.rows.length, 0, 'nothing inside, so it is checked on the top level');
  dining.all.onPick(); tree = view.render();
  list().props.groups.find(group => group.id === 'cafe').all.onPick(); tree = view.render();
  assert.ok(list(), 'a pick keeps the sheet open so several can be checked');
  assert.deepEqual(list().props.groups.filter(group => group.all?.selected).map(group => group.id).join(), 'dining,cafe');
  list().props.groups.find(group => group.id === 'cafe').all.onPick(); tree = view.render();
  control(tree, '필터 닫기').props.onPress(); tree = view.render();
  assert.equal(list(), undefined);
  assert.equal(control(tree, '레스토랑').props.accessibilityState.selected, true);
  assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers.length, 1);
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.equal(control(tree, '카페').props.accessibilityState.selected, true);
});

test('the category list checks several sub-categories at once and keeps them on the map (owner 2026-12-11)', () => {
  const base = { cityId: 'vancouver', category: 'cafe', address: 'Fixture address', latitude: 49.29, longitude: -123.13, sourceUrl: 'https://www.openstreetmap.org/node/300' };
  const places = [{ ...base, id: 'osm:node:300', name: 'Fixture bakery', subcategories: ['bakery'] }, { ...base, id: 'osm:node:301', name: 'Fixture matcha', subcategories: ['matcha'] }, { ...base, id: 'osm:node:302', name: 'Fixture plain' }];
  const view = mount({ places }); let tree = view.render();
  const cafe = () => nodes(tree).find(node => node.type === 'MapCategoryList').props.groups.find(group => group.id === 'cafe');
  tree = openFilters(view, tree);
  const tile = id => cafe().rows.find(row => row.id === id);
  assert.equal(tile('bakery').art, 'bakery');
  tile('bakery').onPick(); tree = view.render();
  tile('matcha').onPick(); tree = view.render();
  assert.equal(cafe().rows.filter(row => row.selected).map(row => row.id).sort().join(), 'bakery,matcha');
  assert.equal(cafe().all.selected, false);
  assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers.length, 2);
  tile('bakery').onPick(); tree = view.render();
  assert.equal(cafe().rows.filter(row => row.selected).map(row => row.id).join(), 'matcha');
  cafe().all.onPick(); tree = view.render();
  assert.equal(cafe().all.selected, true);
  assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers.length, 3);
});

test('the filter sheet lists 생활 서비스 as one row and hides the place-only conditions while it is on (owner 2026-12-09, 2026-12-11)', () => {
  const service = { id: 'svc:1', name: 'Fixture salon', mids: ['beauty'], subs: ['hair'], prices: [] };
  const view = mount({ services: [service], serviceMids: [{ id: 'beauty', ko: '뷰티', en: 'Beauty', subs: [{ id: 'hair', ko: '헤어', en: 'Hair' }] }] }); let tree = openFilters(view, view.render());
  const list = () => nodes(tree).find(node => node.type === 'MapCategoryList');
  const openNow = () => nodes(tree).some(node => node.props?.accessibilityLabel === '지금 영업 중');
  assert.deepEqual(list().props.groups.filter(group => group.service).map(group => group.id).join(), 'svc:beauty', 'the sheet lists 생활 서비스 as one step-in row');
  assert.ok(openNow());
  // Owner 2026-12-11: stepping into a category hides the conditions, and Android back steps out before it closes the sheet.
  list().props.onPath(['services', 'svc:beauty']); tree = view.render();
  assert.equal(list().props.path.join(), 'services,svc:beauty');
  assert.ok(!openNow());
  nodes(tree).find(node => node.type === 'Modal').props.onRequestClose(); tree = view.render();
  assert.equal(list().props.path.join(), 'services');
  list().props.onPath([]); tree = view.render();
  assert.ok(openNow());
  control(tree, '생활 서비스').props.onPress(); tree = view.render();
  assert.equal(control(tree, '생활 서비스').props.accessibilityState.selected, true);
  // Owner 2026-12-11: with the price compare up, the sheet's own filter opens on that service's tiles, no trip back up.
  list().props.groups.find(group => group.id === 'svc:beauty').rows[0].onPick(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.type === 'Modal' && node.props.visible));
  const sheetFilter = nodes(tree).filter(node => node.props?.testID === 'sheet-filter');
  assert.equal(sheetFilter.length, 2, 'the title and the icon both open it');
  sheetFilter[1].props.onPress(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.type === 'Modal' && node.props.visible));
  assert.equal(list().props.path.join(), 'services,svc:beauty');
  assert.ok(!nodes(tree).some(node => node.props?.accessibilityLabel === '지금 영업 중'), 'place-only conditions hide for services');
  assert.ok(!text(tree).includes('장소에만 걸려요'));
});

test('Visited (다녀온 곳) selects only attested map pins while dining, cafe and All remain independent', () => {
  const food = { id: 'osm:node:100', cityId: 'vancouver', name: 'Fixture team visit', category: 'food',
    address: 'Fixture address', latitude: 49.29, longitude: -123.13, sourceUrl: 'https://www.openstreetmap.org/node/100',
    glingVisited: { sourceUrl: 'https://www.instagram.com/reel/fixture/' } };
  const cafe = { ...food, id: 'osm:node:101', name: 'Fixture cafe', category: 'cafe', glingVisited: undefined };
  const view = mount({ places: [food, cafe] });
  let tree = view.render();
  const pins = () => nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers;
  assert.equal(pins().length, 2);
  control(tree, '다녀온 곳').props.onPress(); tree = view.render();
  assert.equal(control(tree, '다녀온 곳').props.accessibilityState.selected, true);
  assert.equal(pins().length, 1);
  assert.equal(pins()[0].label, food.name);
  assert.equal(pins()[0].latitude, food.latitude);
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.equal(control(tree, '다녀온 곳').props.accessibilityState.selected, true);
  assert.equal(control(tree, '카페').props.accessibilityState.selected, true);
  assert.equal(pins().length, 2, 'visited or cafe includes both places without duplicating the visited restaurant');
  control(tree, '다녀온 곳').props.onPress(); tree = view.render();
  assert.equal(control(tree, '다녀온 곳').props.accessibilityState.selected, false);
  assert.equal(pins().length, 1);
  assert.equal(pins()[0].label, cafe.name);
  control(tree, '전체').props.onPress(); tree = view.render();
  assert.equal(pins().length, 2);
  assert.deepEqual(view.feedback, ['selection', 'selection', 'selection', 'selection']);
});

test('All has no date restriction, while festival dates stay in its subordinate row', () => {
  const view = mount(); let tree = view.render();
  assert.equal(control(tree, '전체').props.accessibilityState.selected, true);
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  assert.deepEqual(Array.from(view.days), []);
  control(tree, '페스티벌').props.onPress(); tree = view.render();
  assert.equal(control(tree, '다가오는 7일').props.accessibilityState.selected, true);
  assert.equal(view.days.length, 7);
  control(tree, '오늘').props.onPress(); tree = view.render();
  assert.equal(view.days.length, 1);
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'), 'festival dates stay available in a mixed selection');
  control(tree, '페스티벌').props.onPress(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  assert.deepEqual(Array.from(view.days), []);
  control(tree, '전체').props.onPress(); tree = view.render();
  assert.equal(control(tree, '전체').props.accessibilityState.selected, true);
  control(tree, '페스티벌').props.onPress(); tree = view.render();
  assert.equal(control(tree, '다가오는 7일').props.accessibilityState.selected, true);
  assert.equal(view.feedback.length, 6);
});
test('an explicit event date is cleared on All and cannot remain active in housing', () => {
  const view = mount(); let tree = view.render();
  control(tree, '페스티벌').props.onPress(); tree = view.render();
  control(tree, '오늘').props.onPress(); tree = view.render();
  control(tree, '부동산').props.onPress(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  control(tree, '페스티벌').props.onPress(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  assert.deepEqual(Array.from(view.days), []);
  control(tree, '전체').props.onPress(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  assert.equal(control(tree, '부동산').props.accessibilityState.selected, false);
});

test('custom dates validate before closing and reset clears both category and date choices', () => {
  const view = mount(); let tree = view.render();
  control(tree, '페스티벌').props.onPress(); tree = view.render();
  control(tree, '분류와 날짜 필터 열기, 1개 켜짐').props.onPress(); tree = view.render();
  control(tree, '날짜 지정').props.onPress(); tree = view.render();
  // QA A-map-03: the day comes from the calendar, and the one-year bound still holds before the sheet closes.
  const picker = () => nodes(tree).find(node => node.type === 'ChillingDateInput');
  assert.ok(!nodes(tree).some(node => node.type === 'TextInput' && node.props.accessibilityLabel === '행사 날짜 연도-월-일'), 'no typed date field');
  const tomorrow = discovery.discoveryDays('today', 'vancouver')[0];
  const farAway = new Date(Date.parse(`${tomorrow}T12:00:00Z`) + 400 * 86400000).toISOString().slice(0, 10);
  picker().props.onChange(chillingDate.parseLocalDay(farAway)); tree = view.render();
  modalControl(tree, '지도 보기').props.onPress(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.props?.accessibilityRole === 'alert'));
  assert.ok(nodes(tree).some(node => node.type === 'Modal'));
  picker().props.onChange(chillingDate.parseLocalDay(tomorrow)); tree = view.render();
  modalControl(tree, '지도 보기').props.onPress(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.type === 'Modal'));
  const button = control(tree, '분류와 날짜 필터 열기, 2개 켜짐');
  assert.equal(text(button).trim(), '2', 'the button shows the count: 페스티벌 and its own date');
  button.props.onPress(); tree = view.render();
  control(tree, '필터 초기화').props.onPress(); tree = view.render();
  assert.equal(control(tree, '전체').props.accessibilityState.selected, true);
  assert.deepEqual(Array.from(view.days), []);
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.date'));
  assert.ok(!nodes(tree).some(node => node.props?.accessibilityRole === 'alert'));
  assert.ok(!nodes(tree).some(node => node.type === 'ChillingDateInput'));
});

test('list and map navigation remain available after compacting the header', () => {
  const view = mount(); let tree = view.render();
  control(tree, '리스트 보기').props.onPress(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.type === 'FlatList'));
  control(tree, '지도 보기').props.onPress(); tree = view.render();
  assert.ok(nodes(tree).some(node => node.type === 'DiscoveryMap'));
});

test('the map draws its own results loader so it never sits on top of the map failure (QA C14-1)', () => {
  for (const light of [false, true]) {
    const tree = mount({ light }).render();
    const map = nodes(tree).find(node => node.type === 'DiscoveryMap');
    assert.equal(map.props.loading, true);
    assert.equal(map.props.active, true, 'the stall timer only runs while the map tab is shown');
    assert.ok(!nodes(tree).some(node => node.type === 'GlingLoader' && node.props?.accessibilityLabel === '지도 결과 불러오는 중'), 'no second logo over the map');
  }
});

test('collapsed place cards leave no panel or map inset and lower the list button', () => {
  const place = { id: 'osm:node:100', cityId: 'vancouver', name: 'Fixture place', category: 'cafe', address: 'Fixture address', latitude: 49.29, longitude: -123.13, sourceUrl: 'https://www.openstreetmap.org/node/100' };
  const view = mount({ places: [place] });
  let tree = view.render();
  let map = nodes(tree).find(node => node.type === 'DiscoveryMap');
  map.props.onSelect(map.props.markers[0].id); tree = view.render();
  const panel = nodes(tree).find(node => typeof node.props?.onLayout === 'function' && Array.isArray(node.props.style));
  assert.ok(panel);
  panel.props.onLayout({ nativeEvent: { layout: { height: 220 } } }); tree = view.render();
  // No credits strip under the map any more (owner 691cf630): the card sits 12pt up and the shared row 12pt above it.
  assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.bottomInset, 244);
  control(tree, '장소 카드 접기').props.onPress(); tree = view.render();
  assert.ok(!nodes(tree).some(node => typeof node.props?.onLayout === 'function' && Array.isArray(node.props.style)), 'the card surface must be removed, not left as an empty strip');
  map = nodes(tree).find(node => node.type === 'DiscoveryMap');
  assert.equal(map.props.bottomInset, 12, 'only the floating row stays, where the map draws its ⓘ');
  const list = nodes(tree).find(node => node.props?.accessibilityLabel === '리스트 보기' && Array.isArray(node.props.style));
  assert.equal(list.props.style.at(-1).bottom, 12);
  assert.ok(map.props.selectedId, 'collapsing keeps the chosen pin');
});

test('QA C18-1: on a short map the open card stops so its toggle row clears the location and refresh buttons', () => {
  const place = { id: 'osm:node:100', cityId: 'vancouver', name: 'Fixture place', category: 'cafe', address: 'Fixture address', latitude: 49.29, longitude: -123.13, sourceUrl: 'https://www.openstreetmap.org/node/100' };
  const view = mount({ places: [place] });
  let tree = view.render();
  const portal = nodes(tree).find(node => children(node).includes(nodes(tree).find(item => item.type === 'DiscoveryMap'))), content = nodes(tree).find(node => children(node).includes(portal));
  content.props.onLayout({ nativeEvent: { layout: { height: 433 } } });
  nodes(tree).find(node => node.props?.testID === 'map-filter-overlay').props.onLayout({ nativeEvent: { layout: { height: 75 } } }); tree = view.render();
  const map = nodes(tree).find(node => node.type === 'DiscoveryMap');
  map.props.onSelect(map.props.markers[0].id); tree = view.render();
  const card = nodes(tree).find(node => node.type === 'ReanimatedView');
  const cap = Object.assign({}, ...[card.props.style].flat(Infinity)).maxHeight;
  card.props.onLayout({ nativeEvent: { layout: { height: cap } } }); tree = view.render();
  const toggle = control(tree, '장소 카드 접기'), refresh = nodes(tree).find(node => children(node).includes(control(tree, '내 위치로 지도 이동')));
  const toggleTop = 433 - Object.assign({}, ...[toggle.props.style].flat(Infinity)).bottom - 44;
  const controlsBottom = refresh.props.style.at(-1).top + 44 + 8 + 44;
  assert.ok(toggleTop >= controlsBottom + 8, `toggle top ${toggleTop} clears the controls ending at ${controlsBottom}`);
  assert.ok(cap >= 140, 'the card keeps room for its name and map buttons');
});

test('the place card rises and drops along the same edge, Reduce Motion drops it, and the list sheet replaces the card', () => {
  const place = { id: 'osm:node:100', cityId: 'vancouver', name: 'Fixture place', category: 'cafe', address: 'Fixture address', latitude: 49.29, longitude: -123.13, sourceUrl: 'https://www.openstreetmap.org/node/100' };
  const { ControlMotion } = designSystem;
  for (const reduced of [false, true]) {
    const view = mount({ places: [place], reduced });
    let tree = view.render();
    const map = nodes(tree).find(node => node.type === 'DiscoveryMap');
    map.props.onSelect(map.props.markers[0].id); tree = view.render();
    const card = nodes(tree).find(node => typeof node.props?.onLayout === 'function' && Array.isArray(node.props.style));
    assert.equal(card.type, 'ReanimatedView');
    assert.deepEqual(card.props.entering, reduced ? undefined : { slideIn: ControlMotion.expandMs });
    assert.deepEqual(card.props.exiting, reduced ? undefined : { slideOut: ControlMotion.sheetCloseMs });
    control(tree, '리스트 보기').props.onPress(); tree = view.render();
    assert.equal(nodes(tree).find(node => node.type === 'MapListSheet').props.snap, 'full', 'the list rises over the map instead of replacing it');
    assert.ok(nodes(tree).some(node => node.type === 'DiscoveryMap'), 'the map stays mounted under the sheet');
    assert.ok(!nodes(tree).some(node => node.type === 'ReanimatedView'), 'the place card leaves when the list opens');
  }
});

test('one accessible arrow repeatedly toggles the same selected place with feedback', () => {
  const place = { id: 'osm:node:100', cityId: 'vancouver', name: 'Fixture place', category: 'cafe', address: 'Fixture address', latitude: 49.29, longitude: -123.13, sourceUrl: 'https://www.openstreetmap.org/node/100' };
  for (const light of [false, true]) for (const reduced of [false, true]) {
    const view = mount({ places: [place], light, reduced });
    let tree = view.render();
    const map = nodes(tree).find(node => node.type === 'DiscoveryMap');
    map.props.onSelect(map.props.markers[0].id); tree = view.render();
    const selected = nodes(tree).find(node => node.type === 'DiscoveryMap').props.selectedId;
    for (const expanded of [true, false, true, false]) {
      const arrows = nodes(tree).filter(node => node.type === 'Pressable' && node.props?.analyticsId === 'discovery.detail');
      assert.equal(arrows.length, 1);
      const arrow = arrows[0];
      assert.equal(arrow.props.accessibilityRole, 'button');
      assert.equal(arrow.props.accessibilityState.expanded, expanded);
      assert.equal(arrow.props.accessibilityLabel, expanded ? '장소 카드 접기' : '장소 카드 펼치기');
      const style = Object.assign({}, ...arrow.props.style);
      assert.ok(style.width >= designSystem.ControlMetrics.touch && style.minHeight >= designSystem.ControlMetrics.touch);
      assert.equal(nodes(arrow).find(node => node.type === 'SymbolView').props.name.ios, expanded ? 'chevron.down' : 'chevron.up');
      const count = view.feedback.length;
      arrow.props.onPress(); tree = view.render();
      assert.equal(view.feedback.length, count+1);
      assert.equal(view.feedback.at(-1), 'selection');
      assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.selectedId, selected);
    }
  }
});


test('map categories float over the map and list categories keep normal flow', () => {
  for (const light of [false, true]) {
    const view = mount({ light }); let tree = view.render();
    const map = nodes(tree).find(node => node.type === 'DiscoveryMap');
    const overlay = nodes(tree).find(node => node.props?.testID === 'map-filter-overlay');
    assert.ok(overlay, 'map categories must overlay the map canvas');
    assert.equal(overlay.props.pointerEvents, 'box-none');
    assert.equal(overlay.props.style.position, 'absolute');
    assert.equal(overlay.props.style.backgroundColor, undefined);
    const portal = nodes(tree).find(node => children(node).includes(map));
    assert.ok(nodes(tree).some(node => children(node).includes(portal) && children(node).includes(overlay)));
    const fade = children(overlay)[0];
    assert.equal(fade.props.pointerEvents, 'none', 'the fade behind the chips never takes a tap');
    assert.match(Object.assign({}, ...fade.props.style).backgroundImage, /^linear-gradient\(to bottom, .*00 100%\)$/, 'it fades out toward the map');
    assert.match(Object.assign({}, ...fade.props.style).backgroundImage, /F2 0%, .*B3 62%, .*00 100%\)$/, 'the light 11-06 fade again (owner 2026-11-13 "다시 옅게", QA C15-2·H43-2)');
    const name = nodes(control(overlay, '다녀온 곳')).find(node => node.props?.children === '다녀온 곳');
    const look = Object.assign({}, ...[name.props.style].flat(Infinity).filter(Boolean));
    assert.ok(look.borderWidth > 0 && look.borderColor, 'a chip name keeps its own line, which now tells it from the map');
    assert.equal(control(overlay, '전체').props.baseColor, undefined, '전체 is a picture with its name, nothing behind it');
    assert.equal(control(overlay, '다녀온 곳').props.baseColor, undefined, 'no chip in the row has a pill behind it');
    overlay.props.onLayout({ nativeEvent: { layout: { height: 68 } } }); tree = view.render();
    assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.topInset, 68);
    const location = control(tree, '내 위치로 지도 이동');
    const controls = nodes(tree).find(node => children(node).includes(location));
    assert.equal(controls.props.style.at(-1).top, 80);
    control(tree, '리스트 보기').props.onPress(); tree = view.render();
    // Owner 2026-12-10: the full place list rises over the chips like the price compare; its back arrow brings the chips back.
    assert.ok(!nodes(tree).some(node => node.props?.testID === 'map-filter-overlay'), 'the full list covers the chip rows');
    assert.equal(nodes(tree).find(node => node.type === 'MapListSheet').props.positions.full, 0, 'the full list rises to the header');
    control(tree, '지도와 칩 다시 보기').props.onPress(); tree = view.render();
    assert.ok(nodes(tree).some(node => node.props?.testID === 'map-filter-overlay'), 'the back arrow shows the chips again');
  }
});


test('the full list keeps a centered loader that lets touches through while the map is hidden', () => {
  for (const light of [false, true]) {
    const view = mount({ light }); let tree = view.render();
    control(tree, '리스트 보기').props.onPress(); tree = view.render();
    const capsule = nodes(tree).find(node => node.type === 'GlingLoader' && node.props?.accessibilityLabel === '지도 결과 불러오는 중');
    const overlay = nodes(tree).find(node => children(node).includes(capsule));
    assert.equal(overlay.props.pointerEvents, 'none');
    const style = Object.assign({}, ...[overlay.props.style].flat(Infinity));
    assert.equal(style.position, 'absolute');
    assert.equal(style.top, 0);
    assert.equal(style.bottom, 0);
    assert.equal(style.alignItems, 'center');
    assert.equal(style.justifyContent, 'center');
  }
});

test('coming back to the map refreshes quietly; only a view with nothing to show yet covers it (owner 2026-11-12)', async () => {
  const view = mount();
  const covered = tree => nodes(tree).find(node => node.type === 'DiscoveryMap').props.loading;
  const emptyCard = tree => nodes(tree).find(node => node.type === 'FlatList').props.ListEmptyComponent;
  let tree = view.render();
  assert.ok(covered(tree), 'first entry waits under the loader');
  view.readResults(); await new Promise(setImmediate); tree = view.render();
  assert.ok(!covered(tree));
  assert.ok(emptyCard(tree));
  view.readResults(); tree = view.render();
  assert.ok(emptyCard(tree), 'back within a minute keeps what was loaded without asking again (owner 2026-12-08 back-button lag)');
  const realNow = Date.now;
  Date.now = () => realNow() + 61_000;
  try {
    view.readResults(); tree = view.render();
    assert.ok(!covered(tree), 'a later refocus of the same view keeps the map uncovered while it refreshes');
    assert.equal(emptyCard(tree), undefined, 'the empty card still waits for the refresh like before');
    await new Promise(setImmediate); tree = view.render();
  } finally { Date.now = realNow; }
  assert.ok(emptyCard(tree));
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.ok(!covered(tree), 'a chip tap filters what is already loaded, so nothing waits under the loader (owner 2026-12-06 lag)');
});

test('approved distance appears on place cards and unknown locations do not show a made-up value', () => {
  const view = mount();
  const item = { id: 'place:sample', source: 'place', sourceId: 'sample', cityId: 'vancouver', title: 'Fixture cafe', category: 'dining', label: 'Fixture address', latitude: 49.25, longitude: -122.86, price: null };
  assert.ok(text(view.renderCard(item, .8)).includes('약 0.8km'));
  assert.ok(text(view.renderCard(item, 0)).includes('100m 이내'));
  for (const distance of [null, undefined, NaN, Infinity, -1]) {
    const card = view.renderCard(item, distance);
    assert.ok(!text(card).includes('약 '));
    assert.ok(!text(card).includes('100m 이내'));
  }
  const discounted = view.renderCard({ ...item, webshopDiscount: 20.8 }, .8);
  assert.ok(text(discounted).includes('20.8'));
  assert.ok(text(discounted).includes('확인한 대표 메뉴 최대 할인'));
});

test('the Visited card badge keeps its spacing (the map chip is now the logo tag picture)', () => {
  const view = mount();
  const cardStyle = Object.assign({}, ...[view.renderBadge().props.style].flat(Infinity));
  assert.equal(cardStyle.marginLeft, 6, 'existing row gap6 plus margin6 gives12');
});

test('delivery-only discount sorting preserves the default nearest order and resets after changing category', async () => {
  const places = [{ id: 'osm:node:1', cityId: 'vancouver', name: 'Near shop', category: 'food', address: 'A', latitude: 49.251, longitude: -122.86, sourceUrl: 'https://www.openstreetmap.org/node/1' },
    { id: 'osm:node:2', cityId: 'vancouver', name: 'Larger saving', category: 'food', address: 'B', latitude: 49.29, longitude: -122.86, sourceUrl: 'https://www.openstreetmap.org/node/2' }];
  const view = mount({ places, business: { 'osm:node:1': { delivery: true, webshopDiscount: 10 }, 'osm:node:2': { delivery: true, webshopDiscount: 20.8 } } });
  let tree = view.render();
  assert.ok(!nodes(tree).some(node => node.props?.accessibilityLabel === '할인율 높은 순'));
  control(tree, '배달 할인').props.onPress(); tree = view.render();
  assert.equal(nodes(tree).find(node => node.type === 'MapListSheet').props.snap, 'closed', 'a chip tap no longer opens the list (owner 2026-12-06 lag)');
  control(tree, '내 위치 사용').props.onPress();
  await new Promise(setImmediate); tree = view.render();
  const data = () => nodes(tree).find(node => node.type === 'FlatList').props.data.map(item => item.title);
  assert.deepEqual(Array.from(data()), ['Near shop', 'Larger saving']);
  assert.equal(control(tree, '가까운 순').props.accessibilityState.selected, true);
  control(tree, '할인율 높은 순').props.onPress(); tree = view.render();
  assert.deepEqual(Array.from(data()), ['Larger saving', 'Near shop']);
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.props?.accessibilityLabel === '할인율 높은 순'));
  control(tree, '전체').props.onPress(); tree = view.render();
  control(tree, '배달 할인').props.onPress(); tree = view.render();
  assert.equal(control(tree, '가까운 순').props.accessibilityState.selected, true);
});

test('delivery registry pending, failure and retry are distinct from a successfully empty shop list', async () => {
  let offline = true, reads = 0;
  const view = mount({ registryReady: false, loadWebshops: async () => { reads++; if (offline) throw new Error('offline'); return []; } });
  let tree = view.render();
  control(tree, '배달 할인').props.onPress(); tree = view.render();
  const finishResults = view.readResults(); await new Promise(setImmediate); tree = view.render();
  assert.equal(nodes(tree).find(node => node.type === 'DiscoveryMap').props.loading, true, 'unread registry remains loading after other results have settled');
  assert.ok(!emptyCards(tree).some(node => node.props.title === '아직 배달 할인 가게가 없어요'));
  const stopRead = view.readRegistry(); await new Promise(setImmediate); tree = view.render();
  const error = nodes(tree).find(node => node.type === 'StateCard' && node.props.kind === 'error');
  assert.equal(error.props.title, '배달/픽업 할인 정보를 불러오지 못했어요');
  assert.equal(error.props.actionLabel, '다시 시도');
  assert.ok(!emptyCards(tree).some(node => node.props.title === '아직 배달 할인 가게가 없어요'));
  const attempt = view.registryDependencies[1], feedback = view.feedback.length;
  error.props.onAction(); tree = view.render();
  assert.equal(view.registryDependencies[1], attempt + 1, 'retry changes the actual registry read dependency');
  assert.equal(view.feedback.length, feedback + 1);
  offline = false;
  const stopRetry = view.readRegistry(), finishRetryResults = view.readResults();
  await new Promise(setImmediate); tree = view.render();
  assert.equal(reads, 2);
  assert.ok(!nodes(tree).some(node => node.type === 'StateCard' && node.props.kind === 'error'));
  assert.ok(emptyCards(tree).some(node => node.props.title === '아직 배달 할인 가게가 없어요'), 'only a successful zero-row read shows an empty list');
  stopRead(); stopRetry(); finishResults(); finishRetryResults();
});

test('map photos batch by city, refresh after returning, and clear on removal or failure', async () => {
  const place = { id: 'osm:node:100', cityId: 'vancouver', name: 'Photo branch', category: 'cafe', address: 'A', latitude: 49.25, longitude: -122.86, sourceUrl: 'https://www.openstreetmap.org/node/100', photo: { uri: 'original' } };
  const merchantId = 'a3310000-0000-4000-8000-000000000001';
  let reads = 0, version = 'one';
  const view = mount({ places: [place], loadLinks: async () => ({ [place.id]: merchantId }), loadPhotos: async (_client, cityId) => {
    reads++; if (version === 'offline') throw Error('offline');
    return version === 'removed' ? {} : { [place.id]: { cityId, merchantId, uri: version } };
  } });
  const selected = () => { const tree = view.render(); nodes(tree).find(n => n.type === 'DiscoveryMap').props.onSelect(`place:vancouver:${place.id}`); return nodes(view.render()).find(n => n.type?.name === 'DiscoveryCard').props.item; };
  view.render(); let stop = view.readRegistry(); await new Promise(setImmediate);
  assert.equal(selected().place.mapPhotoUri, 'one');
  view.render(); view.render(); assert.equal(reads, 1, 'renders do not fetch per card');
  stop(); view.setFocused(false); view.render(); view.setFocused(true); view.render(); version = 'two'; stop = view.readRegistry(); await new Promise(setImmediate);
  assert.equal(selected().place.mapPhotoUri, 'two');
  view.setViewer('second-viewer'); assert.equal(selected().place.mapPhotoUri, undefined, 'a previously loaded image is hidden before the next account reads');
  view.setViewer('guest');
  for (const next of ['removed', 'offline']) {
    stop(); view.render(); version = next; stop = view.readRegistry(); await new Promise(setImmediate);
    assert.equal(selected().place.mapPhotoUri, undefined);
    assert.equal(selected().place.photo.uri, 'original');
  }
  stop();
});

test('late map photo reads cannot attach to another city or viewer', async () => {
  const place = { id: 'osm:node:100', cityId: 'vancouver', name: 'Photo branch', category: 'cafe', address: 'A', latitude: 49.25, longitude: -122.86, sourceUrl: 'https://www.openstreetmap.org/node/100' };
  const merchantId = 'a3310000-0000-4000-8000-000000000001', pending = [];
  const view = mount({ places: [place], loadLinks: async () => ({ [place.id]: merchantId }), loadPhotos: (_client, cityId, signal) => new Promise(resolve => pending.push({ cityId, signal, resolve })) });
  view.render(); const stop = view.readRegistry();
  view.setViewer('different-viewer'); view.render(); stop();
  pending[0].resolve({ [place.id]: { cityId: place.cityId, merchantId, uri: 'private-to-previous-scope' } }); await new Promise(setImmediate);
  assert.equal(pending[0].signal.aborted, true);
  let tree = view.render(); nodes(tree).find(n => n.type === 'DiscoveryMap').props.onSelect(`place:vancouver:${place.id}`); tree = view.render();
  assert.equal(nodes(tree).find(n => n.type?.name === 'DiscoveryCard').props.item.place.mapPhotoUri, undefined);
  const dependencies = view.registryDependencies;
  view.setCity('toronto'); view.render(); assert.notDeepEqual(view.registryDependencies, dependencies);
});


test('A안: a business with a published webshop gets the order button on its map card and list row, and it opens the map-tagged price sheet', async () => {
  const place = { id: 'osm:node:200', cityId: 'vancouver', name: 'Webshop branch', category: 'food', address: 'A', latitude: 49.25, longitude: -122.86, sourceUrl: 'https://www.openstreetmap.org/node/200' };
  const plain = { ...place, id: 'osm:node:201', name: 'Plain branch', latitude: 49.251, sourceUrl: 'https://www.openstreetmap.org/node/201' };
  const merchantId = 'a3310000-0000-4000-8000-000000000002', otherCity = 'a3310000-0000-4000-8000-000000000003';
  const shop = { merchantId, cityId: 'vancouver', url: 'https://example.com/shop', provider: 'uber', placeKeys: [place.id], comparisons: [], verifiedAt: null };
  const view = mount({ places: [place, plain], loadLinks: async () => ({ [place.id]: merchantId, [plain.id]: otherCity }),
    loadWebshops: async () => [shop, { ...shop, merchantId: otherCity, cityId: 'toronto' }] });
  view.render(); const stop = view.readRegistry(); await new Promise(setImmediate);
  const select = id => { nodes(view.render()).find(n => n.type === 'DiscoveryMap').props.onSelect(`place:vancouver:${id}`); return view.render(); };
  let tree = select(place.id);
  const button = nodes(tree).find(n => n.type === 'WebshopOrderButton');
  assert.equal(button.props.shop, shop);
  assert.equal(button.props.notice, false, 'the card keeps the Uber notice inside the sheet');
  assert.ok(!nodes(tree).some(n => n.type === 'WebshopComparisonSheet'), 'no sheet before the tap');
  button.props.onPress(); tree = view.render();
  const sheet = nodes(tree).find(n => n.type === 'WebshopComparisonSheet');
  assert.equal(sheet.props.origin, 'map');
  assert.equal(sheet.props.shop, shop);
  assert.equal(sheet.props.name, 'Webshop branch');
  assert.equal(sheet.props.visible, true);
  sheet.props.onClose(); tree = view.render();
  assert.equal(nodes(tree).find(n => n.type === 'WebshopComparisonSheet').props.visible, false);
  assert.ok(!nodes(select(plain.id)).some(n => n.type === 'WebshopOrderButton'), 'a shop registered for another city never attaches');
  const list = nodes(view.render()).find(n => n.type === 'FlatList');
  const row = title => list.props.renderItem({ item: list.props.data.find(item => item.title === title), index: 0 });
  assert.ok(nodes(row('Webshop branch')).some(n => n.type === 'WebshopOrderButton'));
  assert.ok(!nodes(row('Plain branch')).some(n => n.type === 'WebshopOrderButton'));
  stop();
});

test('main Map opens common search while embedded Map retains its local input and dismissal context', () => {
  const main=mount();let tree=main.render();
  const entry=nodes(tree).find(node=>node.props?.analyticsId==='search.entry.map');assert.ok(entry);entry.props.onPress();
  assert.equal(main.routes[0].pathname,'/search');assert.equal(main.routes[0].params.cityId,'vancouver');assert.ok(main.feedback.includes('selection'));
  let closed=0;const embedded=mount({onClose:()=>{closed++;}});tree=embedded.render();
  assert.equal(nodes(tree).some(node=>node.props?.analyticsId==='search.entry.map'),false);
  const input=nodes(tree).find(node=>node.type==='TextInput'&&typeof node.props.onChangeText==='function');assert.ok(input);input.props.onChangeText('지모코');tree=embedded.render();
  assert.equal(nodes(tree).find(node=>node.type==='TextInput').props.value,'지모코');assert.equal(embedded.routes.length,0);assert.equal(closed,0);
});

const fixturePlace = (id, patch = {}) => ({ id: `osm:node:${id}`, cityId: 'vancouver', name: `Place ${id}`, category: 'food', address: 'A', latitude: 49.25 + id / 1000, longitude: -122.86, sourceUrl: `https://www.openstreetmap.org/node/${id}`, ...patch });
const pinsOf = tree => Array.from(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers.map(marker => marker.label));
const listOf = tree => Array.from(nodes(tree).find(node => node.type === 'FlatList').props.data.map(item => item.title));
const footerOf = tree => nodes(nodes(tree).find(node => node.type === 'FlatList').props.ListFooterComponent);

test('지금 영업 중 removes closed and unknown places from the map and keeps unknown ones behind the last list row', () => {
  const view = mount({ places: [fixturePlace(1, { name: 'Always open', openingHours: '24/7' }), fixturePlace(2, { name: 'Closed all week', openingHours: 'Mo-Su off' }), fixturePlace(3, { name: 'No hours' }), fixturePlace(4, { name: 'Unreadable', openingHours: 'sunrise-sunset' })] });
  let tree = view.render();
  assert.equal(pinsOf(tree).length, 4);
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.open-now'), 'it left the chip row for the filter sheet (owner 2026-12-06)');
  tree = openFilters(view, tree);
  const chip = control(tree, '지금 영업 중');
  assert.equal(chip.props.accessibilityRole, 'switch');
  assert.equal(chip.props.accessibilityState.checked, false);
  assert.equal(nodes(chip).find(node => node.type === 'SwitchMark').props.value, false, 'the switch only shows the row\'s state');
  chip.props.onPress(); tree = view.render();
  assert.equal(control(tree, '지금 영업 중').props.accessibilityState.checked, true);
  assert.ok(control(tree, '분류와 날짜 필터 열기, 1개 켜짐'));
  assert.deepEqual(pinsOf(tree), ['Always open']);
  assert.deepEqual(listOf(tree), ['Always open']);
  const row = footerOf(tree).find(node => node.props?.analyticsId === 'discovery.unknown-hours');
  assert.match(text(row), /영업시간을 모르는 곳 2곳/);
  assert.equal(row.props.accessibilityState.expanded, false);
  row.props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Always open', 'No hours', 'Unreadable'], 'unknown hours open below the known ones');
  assert.deepEqual(pinsOf(tree), ['Always open'], 'they still stay off the map');
  assert.ok(!footerOf(tree).some(node => node.props?.analyticsId === 'discovery.unknown-hours'), 'the row moves above the places it opened');
  control(tree, '지금 영업 중').props.onPress(); tree = view.render();
  assert.equal(pinsOf(tree).length, 4);
  assert.deepEqual(view.feedback, ['selection', 'selection', 'selection', 'selection']);
});

test('price levels sit in the filter sheet once a place has a price, add up, and an empty result offers 가격 필터 풀기 (owner 2026-12-06)', async () => {
  const places = [fixturePlace(1, { name: 'Cheap lunch', priceLevel: 1, subcategories: ['lunch'] }), fixturePlace(2, { name: 'Date night', priceLevel: 3, subcategories: ['date', 'dinner'] }), fixturePlace(3, { name: 'No price' }),
    fixturePlace(4, { name: 'Cafe', category: 'cafe' })];
  const view = mount({ places }); let tree = view.render();
  const level = n => nodes(tree).find(node => node.props?.accessibilityLabel === `가격대 ${n}단계`);
  const overlay = () => nodes(nodes(tree).find(node => node.props?.testID === 'map-filter-overlay'));
  const header = () => text(nodes(tree).find(node => node.type === 'FlatList').props.ListHeaderComponent);
  control(tree, '레스토랑').props.onPress(); tree = view.render();
  view.readResults(); await new Promise(setImmediate); tree = view.render();
  assert.equal(nodes(tree).find(node => node.type === 'MapListSheet').props.snap, 'closed', 'a chip tap leaves the list closed');
  assert.ok(overlay().some(node => node.props?.analyticsId === 'discovery.subcategory'), 'sub-filters sit right under the big chips, not only in the list (owner 2026-11-05)');
  assert.deepEqual(nodes(tree).filter(node => node.props?.analyticsId?.startsWith('discovery.chip.place.') && node.props.accessibilityLabel).map(node => node.props.accessibilityLabel), ['점심', '저녁', '데이트'], 'only sub-filters some place has');
  assert.ok(!overlay().some(node => ['discovery.price', 'discovery.status', 'discovery.open-now'].includes(node.props?.analyticsId)), 'the sub-chip row holds sub-categories only');
  assert.equal(level(1), undefined, 'price waits in the filter sheet');
  tree = openFilters(view, tree);
  assert.equal(level(1).props.analyticsId, 'discovery.price');
  assert.ok(!header().includes('가격 정보가 있는 곳만 보여요'));
  const before = view.feedback.length;
  level(1).props.onPress(); tree = view.render(); level(2).props.onPress(); tree = view.render();
  assert.equal(view.feedback.length, before + 2);
  assert.equal(level(2).props.accessibilityState.selected, true);
  assert.deepEqual(listOf(tree), ['Cheap lunch'], 'places without a price leave while a price is chosen');
  assert.deepEqual(pinsOf(tree), ['Cheap lunch']);
  assert.ok(header().includes('가격 정보가 있는 곳만 보여요'), 'the list says why places without a price left');
  assert.ok(control(tree, '분류와 날짜 필터 열기, 2개 켜짐'), 'the category and the price count once each');
  level(1).props.onPress(); tree = view.render(); level(2).props.onPress(); tree = view.render(); level(4).props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), []);
  const empty = emptyCards(tree).find(node => node.props.actionLabel === '가격 필터 풀기');
  assert.ok(empty, 'an empty price result can be cleared in one tap');
  empty.props.onAction(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Cheap lunch', 'Date night', 'No price']);
  control(tree, '데이트').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Date night']);
  control(tree, '점심').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Cheap lunch', 'Date night'], 'sub-filters add up');
  control(tree, '레스토랑').props.onPress(); control(tree, '카페').props.onPress(); tree = view.render();
  assert.ok(!level(1) && !nodes(tree).some(node => node.props?.analyticsId === 'discovery.subcategory'), 'a category with no values shows neither');
  assert.deepEqual(listOf(tree), ['Cafe'], 'leftover sub-filters never hide another category');
});

test('search this area narrows to the moved map, hides when zoomed out to cities, and city pills switch the city', () => {
  const cities = [{ id: 'vancouver', name: '밴쿠버', englishName: 'Vancouver', state: 'open' }, { id: 'toronto', name: '토론토', englishName: 'Toronto', state: 'open' }, { id: 'calgary', name: '캘거리', englishName: 'Calgary', state: 'soon' }];
  const view = mount({ cities, places: [fixturePlace(1, { name: 'Inside' }), fixturePlace(2, { name: 'Outside', latitude: 49.4 })] });
  let tree = view.render(); let map = nodes(tree).find(node => node.type === 'DiscoveryMap');
  assert.deepEqual(Array.from(map.props.cities.map(city => [city.id, city.open])), [['vancouver', true], ['toronto', true], ['calgary', false]]);
  map.props.onMoved({ west: -123, south: 49.2, east: -122.8, north: 49.3 }, 5); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.search-here'), 'the far city stage has no area to search');
  nodes(tree).find(node => node.type === 'DiscoveryMap').props.onMoved({ west: -123, south: 49.2, east: -122.8, north: 49.3 }, 12); tree = view.render();
  const pill = nodes(tree).find(node => node.props?.analyticsId === 'discovery.search-here');
  assert.match(text(pill), /이 지역에서 다시 찾기/);
  assert.ok(!nodes(tree).some(node => node.props?.accessibilityLabel === '지도 결과 새로고침'), 'one reload button at a time (QA A-map-01)');
  pill.props.onPress(); tree = view.render();
  assert.deepEqual(pinsOf(tree), ['Inside']);
  assert.ok(!nodes(tree).some(node => node.props?.analyticsId === 'discovery.search-here'));
  map = nodes(tree).find(node => node.type === 'DiscoveryMap');
  map.props.onCity('calgary'); map.props.onCity('toronto');
  assert.deepEqual(view.chosenCities, ['toronto'], 'only open cities can be chosen, through the shared city choice');
  const routed = mount({ cities, routeParams: { cityId: 'vancouver' } });
  nodes(routed.render()).find(node => node.type === 'DiscoveryMap').props.onCity('toronto');
  assert.deepEqual(JSON.parse(JSON.stringify(routed.routes.at(-1))), { setParams: { cityId: 'toronto' } }, 'a map opened for a city link changes its own link');
  assert.deepEqual(routed.chosenCities, []);
});

test('panning to another city says this map is one city’s and offers the switch instead of an empty search', () => {
  const cities = [{ id: 'vancouver', name: '밴쿠버', englishName: 'Vancouver', state: 'open' }, { id: 'toronto', name: '토론토', englishName: 'Toronto', state: 'open' }, { id: 'calgary', name: '캘거리', englishName: 'Calgary', state: 'soon' }];
  const view = mount({ cities }); let tree = view.render();
  const around = (latitude, longitude, zoom = 11) => { nodes(tree).find(node => node.type === 'DiscoveryMap').props.onMoved({ west: longitude - 0.2, south: latitude - 0.1, east: longitude + 0.2, north: latitude + 0.1 }, zoom); tree = view.render(); };
  const notice = () => nodes(tree).find(node => node.type === 'StateCard' && /쪽을 보고 있어요/.test(node.props.title));
  const searchHere = () => nodes(tree).some(node => node.props?.analyticsId === 'discovery.search-here');
  assert.ok(!notice(), 'nothing before a pan');
  around(49.19, -122.85); assert.ok(!notice() && searchHere(), 'Surrey is still the Vancouver map');
  around(43.65, -79.38); assert.equal(notice().props.title, '지금 토론토 쪽을 보고 있어요'); assert.match(notice().props.body, /밴쿠버 정보만/); assert.ok(!searchHere());
  notice().props.onAction(); assert.deepEqual(view.chosenCities, ['toronto']);
  around(51.05, -114.07); assert.equal(notice().props.onAction, undefined, 'a city that is not open has no switch'); assert.match(notice().props.body, /캘거리 지도는 아직 준비 중/);
  around(43.65, -79.38, 5); assert.ok(!notice(), 'the far stage has its own city pills');
  around(48.43, -123.37); assert.ok(!notice(), 'Victoria is nobody’s other city');
});

test('map pins carry a second line, featured names and the category id for the drawn icon', () => {
  const places = [fixturePlace(1, { name: 'Brunch spot', category: 'cafe', subcategories: ['brunch'] }), fixturePlace(2, { name: 'Visited', glingVisited: { sourceUrl: 'https://www.instagram.com/reel/fixture/' } })];
  const markers = nodes(mount({ places }).render()).find(node => node.type === 'DiscoveryMap').props.markers;
  assert.deepEqual(Array.from(markers.map(marker => [marker.label, marker.sublabel, marker.featured ?? false, marker.icon])), [['Brunch spot', '브런치', false, 'cafe'], ['Visited', '다이닝', true, 'dining']]);
  // featured keeps a place out of the mid-zoom counts (owner 2026-11-08 "멀리서묶어보기"), so TOP 50 must set it too.
  assert.match(source, /item\.top25 \|\| item\.glingVisited \? \{ featured: true \}/);
});

test('category chips show the 3D icon in the icon spot and each press replays only the pressed icon', () => {
  const view = mount(); let tree = view.render();
  const icon = (tree, label) => nodes(control(tree, label)).find(node => node.type === 'CategoryIcon');
  assert.equal(icon(tree, '전체').props.id, 'all', '전체 draws the four-tile picture the owner picked');
  assert.equal(icon(tree, '다녀온 곳').props.id, 'visited', 'Visited draws the gling logo tag');
  const name = label => nodes(control(tree, label)).find(node => typeof node.props?.children === 'string');
  assert.equal(name('다녀온 곳').props.children, '다녀온 곳', 'the name under the logo is Korean and a screen reader says the same name (QA C15-1)');
  assert.equal(control(tree, '다녀온 곳').props.accessibilityLabel, '다녀온 곳');
  assert.equal(Object.assign({}, ...[name('카페').props.style].flat(Infinity)).borderWidth, 1, 'every name has an edge so a white chip still reads on a light map (QA H43-2)');
  for (const label of ['TOP 50', '배달 할인', '레스토랑', '카페', '페스티벌', '나이트라이프', '가볼 만한 곳', '부동산', '중고거래']) assert.equal(icon(tree, label).props.play, 0, label);
  control(tree, '카페').props.onPress(); tree = view.render();
  const first = icon(tree, '카페').props.play;
  assert.ok(first > 0);
  assert.equal(icon(tree, '레스토랑').props.play, 0);
  assert.equal(icon(tree, '카페').props.id, 'cafe');
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.ok(icon(tree, '카페').props.play > first, 'pressing again (deselecting too) plays again');
  control(tree, '배달 할인').props.onPress(); tree = view.render();
  assert.equal(icon(tree, '카페').props.play, 0);
  assert.ok(icon(tree, '배달 할인').props.play > 0);
});

test('보여 줄 곳 keeps only the saved places inside the other filters, names who saved them and explains an empty scope', async () => {
  const saved = place => ({ placeKey: `osm:node:${place}`, friendCount: 3, friends: [{ id: `f${place}`, nickname: '하늘', avatarPath: null }] });
  const reads = [];
  let answer = { places: new Map([['osm:node:2', saved(2)], ['osm:node:3', saved(3)]]), friendCount: 2 };
  const view = mount({ places: [fixturePlace(1, { name: 'Lunch' }), fixturePlace(2, { name: 'Dinner' }), fixturePlace(3, { name: 'Cafe', category: 'cafe' })],
    loadScope: async (_client, scope, cityId, userId) => { reads.push([scope, cityId, userId]); return answer; } });
  view.setViewer('member-1');
  let tree = view.render();
  view.readResults(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(listOf(tree), ['Lunch', 'Dinner', 'Cafe']);
  const sheet = () => nodes(tree).find(node => node.type === 'MapScopeSheet');
  assert.equal(sheet().props.visible, false);
  assert.equal(control(tree, '보여 줄 곳, 모두').props.accessibilityState.selected, false);
  control(tree, '보여 줄 곳, 모두').props.onPress(); tree = view.render();
  assert.equal(sheet().props.visible, true);
  assert.equal(sheet().props.scope, 'all');
  assert.deepEqual(reads, [], 'the scope filter reads nothing while 모두 shows (the pin marks have their own read, tested below)');

  sheet().props.onPick('friends'); tree = view.render();
  assert.equal(sheet().props.visible, false);
  assert.equal(control(tree, '보여 줄 곳, 친구가 저장한 곳').props.accessibilityState.selected, true);
  view.readScope(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(reads, [['friends', 'vancouver', 'member-1']]);
  assert.deepEqual(listOf(tree), ['Dinner', 'Cafe']);
  assert.deepEqual(pinsOf(tree), ['Dinner', 'Cafe']);
  const list = nodes(tree).find(node => node.type === 'FlatList');
  const card = nodes(list.props.renderItem({ item: list.props.data[1], index: 1 })).find(node => node.type?.name === 'DiscoveryRow');
  assert.equal(card.props.savedBy, answer.places.get('osm:node:3'), 'each card carries who saved it');
  control(tree, '카페').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Cafe'], 'categories still narrow inside the saved scope');
  control(tree, '전체').props.onPress(); tree = view.render();

  answer = { places: new Map(), friendCount: 0 };
  sheet().props.onPick('mine'); tree = view.render();
  view.readScope(); await new Promise(setImmediate); tree = view.render();
  const mine = emptyCards(tree).find(node => node.props.title === '아직 저장한 곳이 없어요');
  assert.ok(mine, 'an empty 내가 저장한 곳 says so');
  assert.equal(mine.props.actionLabel, '모두 보기');
  sheet().props.onPick('friends'); tree = view.render();
  view.readScope(); await new Promise(setImmediate); tree = view.render();
  const lonely = emptyCards(tree).find(node => node.props.title === '아직 친구가 없어요');
  assert.ok(lonely, 'no friends yet is told apart from friends who saved nothing');
  lonely.props.onAction();
  assert.deepEqual(view.routes.at(-1), '/profile/friends');
  answer = { places: new Map(), friendCount: 2 };
  sheet().props.onPick('mine'); tree = view.render(); view.readScope(); await new Promise(setImmediate);
  sheet().props.onPick('friends'); tree = view.render(); view.readScope(); await new Promise(setImmediate); tree = view.render();
  assert.ok(emptyCards(tree).some(node => node.props.title === '친구가 저장한 곳이 아직 없어요'));

  view.setViewer('guest'); tree = view.render();
  view.readResults(); await new Promise(setImmediate); tree = view.render();
  const login = emptyCards(tree).find(node => node.props.title === '로그인하면 저장한 곳이 지도에 떠요');
  assert.ok(login, 'a signed-out visitor is asked to sign in');
  assert.equal(login.props.actionLabel, '로그인');
  sheet().props.onPick('all'); tree = view.render();
  assert.deepEqual(listOf(tree), ['Lunch', 'Dinner', 'Cafe']);
  assert.equal(reads.length, 5, 'a signed-out visitor never reads saved places');
});

test('M5: my saved places carry a pin mark in 모두, and a save confirmed on the map card moves it at once', async () => {
  const reads = [];
  const view = mount({ places: [fixturePlace(1), fixturePlace(2), fixturePlace(3)],
    loadScope: async (_client, scope, cityId, userId) => { reads.push([scope, cityId, userId]); return { places: new Map([['osm:node:2', null]]), friendCount: null }; } });
  const savedPins = tree => Array.from(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers.filter(marker => marker.saved), marker => marker.label);
  let tree = view.render();
  assert.equal(view.readMine(), undefined, 'a signed-out visitor reads nothing');
  assert.deepEqual(reads, []);
  view.setViewer('member-1'); tree = view.render();
  view.readResults(); view.readMine(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(reads, [['mine', 'vancouver', 'member-1']]);
  assert.deepEqual(savedPins(tree), ['Place 2']);
  assert.equal(view.savedEntry.targets.at(-1), null, 'no card, so no saved-state read');
  const map = nodes(tree).find(node => node.type === 'DiscoveryMap');
  map.props.onSelect(map.props.markers[0].id); tree = view.render();
  assert.equal(JSON.stringify(view.savedEntry.targets.at(-1)), JSON.stringify({ kind: 'place', id: 'osm:node:1', cityId: 'vancouver' }));
  const button = nodes(tree).find(node => node.type === 'SavedEntryButton');
  assert.equal(button.props.analyticsId, 'save.place');
  button.props.onBeen();
  assert.equal(JSON.stringify(view.routes.at(-1)), JSON.stringify({ pathname: '/places/[id]', params: { id: 'osm:node:1', cityId: 'vancouver', review: '1' } }), '가 봤어요 opens the place for its review');
  view.savedEntry.state = { saved: true }; view.render(); tree = view.render();
  assert.deepEqual(savedPins(tree), ['Place 1', 'Place 2']);
  map.props.onSelect(map.props.markers[1].id); view.savedEntry.state = { saved: false }; view.render(); tree = view.render();
  assert.deepEqual(savedPins(tree), ['Place 1'], 'unsaving drops the mark without waiting for a reload');
  view.setViewer('member-2'); tree = view.render();
  assert.deepEqual(savedPins(tree), [], 'another account never sees the last person\'s marks');
});

test('M3: 저장 많은 순 orders the list by the server total and every place card carries it', async () => {
  const reads = [], totals = new Map([['osm:node:2', { saverCount: 12 }], ['osm:node:3', { saverCount: 40 }]]);
  const view = mount({ places: [fixturePlace(1), fixturePlace(2), fixturePlace(3)], loadSaves: async (_client, cityId) => { reads.push(cityId); return totals; } });
  let tree = view.render();
  view.readSaves(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(reads, ['vancouver'], 'a signed-out visitor reads the totals too');
  const list = () => nodes(tree).find(node => node.type === 'FlatList');
  const card = title => list().props.renderItem({ item: list().props.data.find(item => item.title === title), index: 0 });
  const saves = title => nodes(card(title)).find(node => node.type?.name === 'DiscoveryRow').props.saves;
  assert.deepEqual(listOf(tree), ['Place 3', 'Place 2', 'Place 1'], 'without a location 가까운 순 cannot sort, so the most saved lead (QA H42-3)');
  assert.equal(nodes(tree).find(node => node.props?.accessibilityLabel === '가까운 순').props.accessibilityState.selected, false, 'Nearest is not shown as chosen while it cannot apply');
  control(tree, '내 위치로 지도 이동').props.onPress(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 1', 'Place 2', 'Place 3'], 'nearest first once the location is known, until someone asks');
  assert.equal(saves('Place 3').saverCount, 40);
  assert.equal(saves('Place 1'), undefined, 'a place nobody saved shows no number');
  const chip = nodes(tree).find(node => node.props?.accessibilityLabel === '저장 많은 순');
  const option = chip.type(chip.props);
  assert.equal(option.props.analyticsId, 'discovery.current', 'a registered target, so old servers keep the analytics batch');
  assert.equal(option.props.accessibilityRole, 'radio', 'the order is one choice in the 정렬 sheet (owner 2026-12-10 A안)');
  chip.props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 3', 'Place 2', 'Place 1']);
  assert.equal(nodes(tree).find(node => node.props?.accessibilityLabel === '저장 많은 순').props.accessibilityState.selected, true);
  assert.ok(view.feedback.includes('selection'));
  assert.ok(text(tree).includes('저장 많은 순'), 'the summary and the list pill name the order');
  control(tree, '레스토랑').props.onPress(); tree = view.render();
  assert.equal(nodes(tree).find(node => node.props?.accessibilityLabel === '저장 많은 순').props.accessibilityState.selected, true, 'picking a category keeps the order');
  const line = view.renderCard({ ...list().props.data[0], source: 'place' }, null, { saverCount: 1234 });
  assert.ok(text(line).includes('저장 1,234명'));
  assert.ok(!text(view.renderCard({ ...list().props.data[0], source: 'place' }, null, { saverCount: 0 })).includes('저장 0명'));
  assert.ok(!text(view.renderCard({ ...list().props.data[0], source: 'place' }, null)).includes('저장'), 'no total, no line');
});

test('M3: an older server, a failed read or an empty city hides the totals and leaves the list as it was', async () => {
  const places = [fixturePlace(1), fixturePlace(2)];
  for (const loadSaves of [async () => null, async () => { throw new Error('offline'); }, async () => new Map()]) {
    const view = mount({ places, loadSaves });
    let tree = view.render();
    view.readSaves(); await new Promise(setImmediate); tree = view.render();
    assert.equal(nodes(tree).find(node => node.props?.accessibilityLabel === '저장 많은 순'), undefined);
    assert.ok(!text(tree).includes('저장 많은 순'));
    assert.ok(text(tree).includes('가까운 순'));
    assert.deepEqual(listOf(tree), ['Place 1', 'Place 2']);
    const list = nodes(tree).find(node => node.type === 'FlatList');
    assert.equal(nodes(list.props.renderItem({ item: list.props.data[0], index: 0 })).find(node => node.type?.name === 'DiscoveryRow').props.saves, undefined);
  }
  let answer = new Map([['osm:node:2', { saverCount: 5 }]]);
  const view = mount({ places, loadSaves: async () => { if (!answer) throw new Error('offline'); return answer; } });
  let tree = view.render();
  view.readSaves(); await new Promise(setImmediate); tree = view.render();
  nodes(tree).find(node => node.props?.accessibilityLabel === '저장 많은 순').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 2', 'Place 1']);
  answer = null; view.readSaves(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 2', 'Place 1'], 'a failed refresh keeps the last good totals');
  answer = new Map(); view.readSaves(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 1', 'Place 2'], 'with no totals left the chosen order falls back to nearest');
});

test('M1: 뜨는 중·인기 show on the pin and the card and filter the list; an older server changes nothing', async () => {
  const places = [fixturePlace(1), fixturePlace(2), fixturePlace(3, { subcategories: ['lunch'] }), fixturePlace(4, { priceLevel: 1 })];
  const totals = new Map([['osm:node:1', { saverCount: 2, status: null }], ['osm:node:2', { saverCount: 12, status: 'popular' }], ['osm:node:3', { saverCount: 4, status: 'trending' }]]);
  const view = mount({ places, loadSaves: async () => totals });
  let tree = view.render();
  view.readSaves(); await new Promise(setImmediate); tree = view.render();
  const pin = (markers, label) => markers.find(marker => marker.label === label);
  const markers = () => Array.from(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers);
  assert.equal(pin(markers(), 'Place 2').statusColor, discovery.PLACE_STATUS.popular.color);
  assert.ok(pin(markers(), 'Place 2').sublabel.startsWith('인기 · '), 'the second line leads with the state');
  assert.equal(pin(markers(), 'Place 3').statusColor, discovery.PLACE_STATUS.trending.color);
  assert.ok(pin(markers(), 'Place 3').sublabel.startsWith('뜨는 중 · '));
  // 로우키 (owner 2026-12-06): two members saved it, yet it is on neither list.
  assert.equal(pin(markers(), 'Place 1').statusColor, discovery.PLACE_STATUS.lowkey.color);
  assert.ok(pin(markers(), 'Place 1').sublabel.startsWith('로우키 · '));
  assert.equal(pin(markers(), 'Place 4').statusColor, undefined, 'no saves, no state');
  const chip = label => nodes(tree).find(node => node.props?.accessibilityLabel === label);
  assert.equal(chip('인기'), undefined, 'states left the chip rows for the filter sheet');
  tree = openFilters(view, tree);
  assert.ok(chip('뜨는 중') && chip('인기') && chip('로우키'));
  assert.equal(chip('새로 생김, 아직 없어요').props.disabled, true, 'a state no place has yet stays, dimmed');
  assert.equal(chip('인기').props.analyticsId, 'discovery.status', 'its own target, registered by the same migration as the state rule');
  assert.ok(chip('인기').props.style.flat().some(style => style?.minHeight === 44), 'a 44pt target');
  chip('인기').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 2']);
  assert.deepEqual(markers().map(marker => marker.label), ['Place 2'], 'the pins follow the list');
  assert.equal(chip('인기').props.selected, true);
  assert.ok(view.feedback.includes('selection'));
  chip('인기').props.onPress(); tree = view.render();
  assert.equal(listOf(tree).length, 4, 'pressing it again clears it');
  chip('로우키').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 1']);
  chip('뜨는 중').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 3'], 'one state at a time');
  const card = view.renderCard(nodes(tree).find(node => node.type === 'FlatList').props.data[0], null, { saverCount: 12, status: 'popular' }, 'popular');
  const listed = nodes(tree).find(node => node.type === 'FlatList').props;
  assert.equal(nodes(listed.renderItem({ item: listed.data[0], index: 0 })).find(node => node.type?.name === 'DiscoveryRow').props.status, 'trending', 'the list hands each card its state');
  const line = nodes(card).find(node => node.props?.accessibilityLabel === '인기 · 저장 12명');
  assert.ok(line, 'the word and the total read as one line');
  assert.equal(nodes(line).find(node => node.type === 'View' && node !== line).props.style.flat().at(-1).backgroundColor, discovery.PLACE_STATUS.popular.color, 'the same colour as the pin');

  const unknown = mount({ places, loadSaves: async () => new Map([['osm:node:2', { saverCount: 12, status: null }]]) });
  tree = unknown.render(); unknown.readSaves(); await new Promise(setImmediate); tree = openFilters(unknown, unknown.render());
  assert.equal(chip('인기'), undefined, 'no place has it, so it cannot be chosen');
  assert.equal(chip('인기, 아직 없어요').props.accessibilityState.disabled, true);

  for (const loadSaves of [async () => null, async () => { throw new Error('offline'); }]) {
    const old = mount({ places, loadSaves });
    tree = old.render(); old.readSaves(); await new Promise(setImmediate); tree = openFilters(old, old.render());
    assert.equal(chip('인기'), undefined);
    assert.equal(chip('뜨는 중'), undefined);
    assert.equal(chip('로우키, 아직 없어요').props.disabled, true);
    assert.ok(markers().every(marker => marker.statusColor === undefined && !marker.sublabel.includes('·')));
    assert.equal(listOf(tree).length, 4);
  }
});

test('M1: an empty result under a state filter offers to clear it, and the choice lapses when the state goes away', async () => {
  const places = [fixturePlace(1), fixturePlace(2, { openingHours: 'Mo-Su off' })];
  let answer = new Map([['osm:node:2', { saverCount: 12, status: 'popular' }]]);
  const view = mount({ places, loadSaves: async () => answer });
  let tree = view.render();
  view.readResults(); view.readSaves(); await new Promise(setImmediate); tree = openFilters(view, view.render());
  const chip = label => nodes(tree).find(node => node.props?.accessibilityLabel === label);
  chip('인기').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 2']);
  control(tree, '지금 영업 중').props.onPress(); tree = view.render();
  const empty = emptyCards(tree)[0];
  assert.equal(empty.props.title, '인기 있는 곳이 없어요');
  assert.equal(empty.props.actionLabel, '인기 필터 풀기');
  empty.props.onAction(); tree = view.render();
  assert.equal(chip('인기').props.selected, false, 'its action clears the filter');
  control(tree, '지금 영업 중').props.onPress(); chip('인기').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 2']);
  answer = new Map(); view.readSaves(); await new Promise(setImmediate); tree = view.render();
  assert.equal(chip('인기'), undefined);
  assert.equal(listOf(tree).length, 2, 'the place lost its state, so the filter stops counting instead of emptying the list');
});

test('새로 생김·친구가 저장·요즘 뜨는 곳 (owner 2026-11-13): opening and outside dates make the state, friends only for a member, and the source sits on the card', async () => {
  const day = days => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const hot = { since: day(5), sourceUrl: 'https://example.com/hot', sourceName: 'Fixture Daily' };
  const places = [fixturePlace(1, { opened: { on: day(10), sourceUrl: 'https://example.com/open' } }), fixturePlace(2, { opened: { on: day(120), sourceUrl: 'https://example.com/old' } }),
    fixturePlace(3, { hot }), fixturePlace(4, { hot: { ...hot, since: day(90) } }), fixturePlace(5)];
  const reads = [], friend = { placeKey: 'osm:node:5', friendCount: 1, friends: [{ id: 'friend-1', nickname: 'Mina' }] };
  const view = mount({ places, loadScope: async (_client, scope, cityId, userId) => { reads.push([scope, cityId, userId]); return scope === 'friends' ? { places: new Map([['osm:node:5', friend]]), friendCount: 1 } : { places: new Map(), friendCount: null }; } });
  let tree = view.render();
  const chip = label => nodes(tree).find(node => node.props?.accessibilityLabel === label);
  const pin = label => Array.from(nodes(tree).find(node => node.type === 'DiscoveryMap').props.markers).find(marker => marker.label === label);
  assert.equal(view.readFriends(), undefined, 'a signed-out visitor never reads friends');
  tree = openFilters(view, tree);
  assert.ok(chip('새로 생김') && chip('뜨는 중'));
  assert.equal(chip('친구가 저장'), undefined);
  assert.equal(pin('Place 1').statusColor, discovery.PLACE_STATUS.new.color);
  assert.ok(pin('Place 1').sublabel.startsWith('새로 생김 · '));
  assert.equal(pin('Place 2').statusColor, undefined, 'an opening over 90 days ago is not new');
  assert.equal(pin('Place 3').statusColor, discovery.PLACE_STATUS.trending.color, 'an outside source alone makes it trending');
  assert.equal(pin('Place 4').statusColor, undefined, 'an outside mention over 60 days ago lapses');
  chip('새로 생김').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 1']);
  chip('새로 생김').props.onPress(); tree = view.render();

  const card = view.renderCard(nodes(tree).find(node => node.type === 'FlatList').props.data.find(item => item.title === 'Place 3'), null, undefined, 'trending');
  const source = nodes(card).find(node => node.props?.accessibilityLabel === 'Place 3 요즘 뜨는 곳 소개 글 열기, 외부 사이트');
  assert.ok(source, 'the card names where the place is called trending');
  assert.equal(source.props.accessibilityRole, 'link');
  assert.ok(text(source).includes('요즘 뜨는 곳 · Fixture Daily ↗'));
  assert.ok(!nodes(view.renderCard(nodes(tree).find(node => node.type === 'FlatList').props.data.find(item => item.title === 'Place 4'), null)).some(node => node.props?.accessibilityRole === 'link' && /요즘 뜨는 곳/.test(node.props.accessibilityLabel ?? '')), 'a lapsed mention shows no link');

  view.setViewer('member-1'); tree = view.render();
  view.readFriends(); await new Promise(setImmediate); tree = view.render();
  assert.deepEqual(reads, [['friends', 'vancouver', 'member-1']], 'the existing friends reader, which leaves out friends who stopped sharing');
  assert.equal(pin('Place 5').statusColor, discovery.PLACE_STATUS.friends.color);
  chip('친구가 저장').props.onPress(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 5']);
  const listed = nodes(tree).find(node => node.type === 'FlatList').props;
  const friendCard = nodes(listed.renderItem({ item: listed.data[0], index: 0 })).find(node => node.type?.name === 'DiscoveryRow').props;
  assert.equal(friendCard.status, 'friends');
  assert.equal(friendCard.savedBy, friend, 'the card names the friend');
  assert.ok(!text(view.renderCard(listed.data[0], null, undefined, 'friends', friend)).includes('친구가 저장 ·'), 'the friend line already says it, so the state word is not repeated');
  view.setViewer('member-2'); tree = view.render();
  assert.equal(pin('Place 5').statusColor, undefined, 'another account never sees the last person\'s friends');
});

test('M7: the map view gets the compass only on screen after a location fix, and the screen itself never holds readings', async () => {
  const view = mount();
  const compassOf = tree => nodes(tree).find(node => node.type === 'DiscoveryMap').props.compass;
  let tree = view.render();
  assert.equal(compassOf(tree), false, 'no location yet, so no compass');
  control(tree, '내 위치로 지도 이동').props.onPress(); await new Promise(setImmediate); tree = view.render();
  assert.equal(compassOf(tree), true);
  // Map lag 2026-11-11: the map view listens itself, so turning the phone re-renders only the map, not this screen and its list.
  assert.equal(view.compass.watches.length, 0);
  view.setFocused(false); tree = view.render();
  assert.equal(compassOf(tree), false, 'a hidden map does not listen');
});

test('map lag 2026-11-11: moving the map keeps the pins, list rows and card renderer the same objects', () => {
  const view = mount({ places: [fixturePlace(1), fixturePlace(2)] });
  const parts = tree => { const map = nodes(tree).find(node => node.type === 'DiscoveryMap').props, list = nodes(tree).find(node => node.type === 'FlatList').props; return [map.markers, list.data, list.renderItem]; };
  let tree = view.render();
  const before = parts(tree);
  assert.equal(before[0].length, 2);
  nodes(tree).find(node => node.type === 'DiscoveryMap').props.onMoved({ west: -123, south: 49.2, east: -122.8, north: 49.3 }, 12); tree = view.render();
  assert.ok(nodes(tree).some(node => node.props?.analyticsId === 'discovery.search-here'), 'the move reached the screen');
  parts(tree).forEach((value, index) => assert.equal(value, before[index]));
});

test('M6: the map title opens the existing city picker with feedback', () => {
  const view = mount({ onClose() {} });
  let tree = view.render();
  assert.ok(!nodes(tree).some(node => node.type === 'CityPicker'));
  const title = control(tree, '밴쿠버 지도, 도시 바꾸기');
  assert.equal(title.props.accessibilityRole, 'button');
  assert.equal(title.props.analyticsId, 'discovery.open', 'a target the server already accepts');
  assert.ok(nodes(title).some(node => node.type === 'SymbolView' && node.props.name.ios === 'chevron.down'));
  title.props.onPress(); tree = view.render();
  assert.equal(view.feedback.at(-1), 'selection');
  const picker = nodes(tree).find(node => node.type === 'CityPicker');
  assert.ok(picker, 'the same picker the home screen uses');
  picker.props.onClose(); tree = view.render();
  assert.ok(!nodes(tree).some(node => node.type === 'CityPicker'));
});

test('map lag 2026-11-11: the list sheet draws its cards on first opening and a closed sheet keeps them without redrawing', () => {
  const slots = [];
  let index = 0;
  const jsx = (type, props) => ({ type, props });
  const imports = {
    react: { memo: (render, same) => ({ render, same }), useState(initial) { const slot = index++; if (!(slot in slots)) slots[slot] = typeof initial === 'function' ? initial() : initial; return [slots[slot], next => { slots[slot] = next; }]; }, useEffect() {}, useLayoutEffect() {} },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Animated: { Value: class {}, View: 'AnimatedView' }, PanResponder: { create: () => ({ panHandlers: {} }) }, StyleSheet: { create: value => value }, View: 'View' },
    'react-native-reanimated': { useReducedMotion: () => false }, '@/components/analytics-controls': { Pressable: 'Pressable' },
    '@/hooks/use-language': { useLanguage: () => ({ tr }) }, '@/hooks/use-theme': { useTheme: () => ({}) }, '@/lib/interaction-feedback': { useInteractionFeedback: () => ({ play() {} }) },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/components/map-list-sheet.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => imports[name] });
  const positions = { full: 100, half: 300, peek: 500, closed: 700 };
  // A state set while rendering renders again at once, as React does.
  const body = snap => { let tree; for (let pass = 0; pass < 2; pass++) { index = 0; tree = exports.MapListSheet({ snap, positions, onSnap() {}, header: null, children: 'cards' }); } return tree.props.children.props.children.at(-1).props.children; };
  assert.equal(body('closed'), false, 'a sheet that has never opened draws no cards');
  const opened = body('half');
  assert.equal(opened.props.children, 'cards');
  assert.equal(opened.type.same(opened.props, { open: true, children: 'new cards' }), false, 'an open sheet redraws its cards');
  const closed = body('closed');
  assert.equal(closed.props.open, false, 'the cards stay mounted after closing');
  assert.equal(closed.type.same(opened.props, closed.props), true, 'a closed sheet skips redrawing them');
});

test('QA A-map-02: a list card names a place once and leaves map-app buttons to the open card', () => {
  const view = mount({ places: [fixturePlace(1, { name: 'Stanley Park' })] });
  const tree = view.render(), list = nodes(tree).find(node => node.type === 'FlatList'), item = list.props.data[0];
  const named = card => nodes(card).filter(node => node.type === 'Text' && node.props.children === item.title).length;
  assert.equal(named(view.renderCard({ ...item, label: item.title }, null)), 1);
  assert.equal(named(view.renderCard({ ...item, label: 'Somewhere else' }, null)), 1);
  const row = nodes(list.props.renderItem({ item, index: 0 }));
  assert.ok(!row.some(node => ['discovery.google', 'discovery.waze'].includes(node.props?.analyticsId)));
  assert.ok(row.some(node => node.type === 'ReservationButton'), 'a booking link still shows when the place has one');
});

test('owner 2026-12-11: the full list keeps its height for places, so only a search box rides along and the chips wait behind ‹', async () => {
  const view = mount({ places: [fixturePlace(1), fixturePlace(2), fixturePlace(3, { category: 'cafe' })] });
  let tree = view.render();
  control(tree, '리스트 보기').props.onPress(); tree = view.render();
  const finder = () => nodes(tree).find(node => node.type === 'TextInput' && node.props.accessibilityLabel === '이 목록에서 이름·주소로 찾기');
  assert.ok(finder(), 'the full list carries the search box it covers');
  assert.ok(!nodes(tree).some(node => node.props?.testID === 'list-filter-chips'), 'no chip rows inside the full list');
  assert.ok(!nodes(tree).some(node => /^전체, \d+개$/.test(node.props?.accessibilityLabel ?? '')), 'no second kind row inside the list');
  finder().props.onChangeText('Place 2'); tree = view.render();
  // Typing filters once the search settles (300ms), so keystrokes never re-sort the whole city.
  assert.equal(listOf(tree).length, 3, 'the list waits while typing');
  await view.settleSearch(); tree = view.render();
  assert.deepEqual(listOf(tree), ['Place 2']);
  control(tree, '지도와 칩 다시 보기').props.onPress(); tree = view.render();
  assert.ok(!finder(), 'half way, the map chips and search row show above, so the list adds none');
  assert.ok(nodes(tree).some(node => node.props?.testID === 'map-filter-overlay'));
});

test('owner 2026-12-10: a › at the end of the chip row shows only while chips remain past it, and moves the row on', () => {
  const more = () => nodes(view.render()).filter(node => node.props?.testID === 'filter-row-more');
  let view = mount({ places: [fixturePlace(1)] });
  assert.equal(more().length, 0, 'a row that fits, or one scrolled to its end, shows no hint');
  const calls = [];
  view = mount({ rowMore: calls, places: [fixturePlace(1)] });
  const [button] = more();
  assert.ok(button, 'chips past the edge put the › on the map row');
  assert.equal(button.props.accessibilityLabel, '카테고리 더 보기');
  assert.ok(button.props.hitSlop >= 8, 'the 28pt circle still gets a 44pt touch target');
  button.props.onPress();
  assert.equal(calls.length, 1, 'the › scrolls the row');
});
