import { translationHookDefaults } from './test-language-imports.mjs';
import * as discoverySort from '../src/lib/discovery-sort.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { bindBusinessPlaces } from '../src/lib/webshops.ts';
import * as discovery from '../src/lib/discovery.ts';
import * as openingHours from '../src/lib/opening-hours.ts';
import { contentAdPosition } from '../src/lib/content-ad-placement.ts';
import { appendUniquePosts } from '../src/lib/feed-data.ts';
import { safeMerchantSourceUrl } from '../src/lib/merchant-source.ts';
import * as publicSeo from '../src/lib/public-seo.ts';

const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
const city = { id: 'vancouver', name: '밴쿠버', englishName: 'Vancouver', state: 'open' };
const ads = tree => nodes(tree).filter(node => node.type === 'FeedAd');

// Same hook/handler harness as the existing map/chat tests; external/native services are inert.
function mount(file, component, imports, globals = {}, props = {}) {
  const hooks = [], pending = [];
  let at = 0, dirty = true, tree;
  const memo = (fn, deps) => {
    const slot = at++, old = hooks[slot];
    if (!old || !deps?.every((value, index) => Object.is(value, old.deps?.[index]))) hooks[slot] = { value: fn(), deps };
    return hooks[slot].value;
  };
  const effect = (fn, deps) => {
    const slot = at++, old = hooks[slot];
    if (old && deps?.every((value, index) => Object.is(value, old.deps?.[index]))) return;
    hooks[slot] = { deps };
    pending.push(() => { old?.cleanup?.(); hooks[slot].cleanup = fn(); });
  };
  const react = {
    useState(initial) { const slot = at++; if (!(slot in hooks)) hooks[slot] = typeof initial === 'function' ? initial() : initial; return [hooks[slot], value => { const next = typeof value === 'function' ? value(hooks[slot]) : value; if (!Object.is(next, hooks[slot])) { hooks[slot] = next; dirty = true; } }]; },
    useRef(initial) { const slot = at++; return hooks[slot] ??= { current: initial }; },
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps), useEffect: effect, useLayoutEffect: effect,
    useSyncExternalStore: (_subscribe, get) => get(),
  };
  const Value = class { interpolate() { return this; } setValue() {} stopAnimation() {} };
  const native = { View: 'View', Modal: 'Modal', Alert: { alert() {} }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'ios' }, StyleSheet: { create: value => value, flatten: value => value },
    Animated: { View: 'AnimatedView', Value, timing: () => ({ start() {}, stop() {} }) }, Easing: { out: value => value, in: value => value, cubic() {}, quad() {} }, useWindowDimensions: () => ({ height: 844 }) };
  const common = {
    react, 'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' },
    'react-native': native, 'react-native-reanimated': { useReducedMotion: () => true },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-router': { Link: 'Link', useIsFocused: () => true, useFocusEffect: fn => effect(fn, [fn]), useLocalSearchParams: () => ({}), useRouter: () => ({}), usePathname: () => '/' },
    'expo-asset': { Asset: { fromModule: () => ({ uri: 'local.png' }) } },
    '@/lib/discovery-sort': discoverySort, '@/hooks/use-content-translation': translationHookDefaults,
    '@/lib/delivery-partners': { DELIVERY_PARTNERS: [], deliveryPartnerPlace: () => undefined },
    '@/lib/webshops': { bindBusinessPlaces, loadCityBusinessLinks: async () => ({}), loadCityBusinessMapPhotos: async () => ({}), loadCityWebshops: async () => [] },
    '@/components/selection-chip': { SelectionChip: 'Pressable' },
    '@/components/analytics-controls': { FlatList: 'FlatList', ScrollView: 'ScrollView', Pressable: 'Pressable' },
    '@/components/feed-ad': { FeedAd: 'FeedAd' }, '@/lib/content-ad-placement': { contentAdPosition },
    '@/components/live-bubbles': { useLive: () => ({ status: 'idle', map: null }), useLiveMarkers: () => [], useMeetupMarkers: () => [], useKeepClearOfNotice: () => ({ current: null }), LiveDock: 'LiveDock', LiveSheets: 'LiveSheets' },
    '@/lib/live-bubbles': { loadLiveMap: async () => {} }, '@/lib/profile-friends': { loadCityPlaceSaves: async () => null }, '@/lib/post-map-html': { mapCityCenter: () => [-123.12, 49.28] },
    '@/components/saved-entry': { SavedEntryButton: 'SavedEntryButton', useSavedEntry: () => ({ state: null }) },
    '@/hooks/use-place-compose': { usePlaceCompose: () => null },
    '@/lib/ads': { adsSupported: true }, './lazy-sections': { FeedAd: 'FeedAd' }, './static-slot': { adoptStatic: () => () => {}, BUILD_FILLED: { __html: '' } },
    '@/hooks/use-language': { useLanguage: () => ({ language: 'ko', tr: value => value, locale: 'ko-KR' }) },
    '@/components/clay': { useClay: () => false, useClayBox: () => false, ClayIcon: ({ name, size, tintColor }) => name ? { type: 'SymbolView', props: { name, size, tintColor } } : null, ClayPillFill: () => null, ClayBoxFill: () => null, ClayCoinFill: () => null, ClayControlFill: () => null, ClayPhoto: () => null },
    '@/hooks/use-theme': { useTheme: () => ({}) }, '@/hooks/use-reveal-chip': { useRevealChip: selected => ({ scroll: { revealing: selected }, chip: key => `layout:${key}` }) }, '@/constants/theme': { Colors: {}, WebNightColors: {}, Spacing: { half: 2, one: 4, two: 8, three: 16, four: 24 } }, '@/lib/event-videos': { eventPhoto: event => event.image ?? null },
    '@/lib/community-city': { useCommunityCity: () => ({ city }) }, '@/lib/interaction-feedback': { useInteractionFeedback: () => ({ play() {} }) },
    '@/lib/auth': { useAuth: () => ({ isAuthed: false, me: { id: 'guest' } }) }, '@/hooks/use-content-visibility': { useContentVisibility: () => () => false },
    '@/lib/hashtags': { hasAdLabel: () => false }, '@/lib/opening-hours': openingHours, '@/lib/mock': { CITIES: [city] },
    '@/lib/merchant-source': { safeMerchantSourceUrl }, '@/lib/public-seo': { PUBLIC_SITE: 'https://gling.ej-entertainment.com' },
    '@/lib/public-web': { loadPublicFestivals: async () => ({ events: [] }) },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8') + `\nexports.TestComponent = ${component};`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, Date, Map, Set, URLSearchParams, AbortController, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, require(name) {
    if (name in imports) return imports[name];
    if (name in common) return common[name];
    if (name.endsWith('.css') || /assets\//.test(name)) return {};
    return new Proxy({}, { get: (_target, key) => key });
  }, ...globals });
  const render = () => { at = 0; dirty = false; tree = exports.TestComponent({ ...(component === 'CityMap' ? { city, slot: { set() {} } } : {}), ...props }); pending.splice(0).forEach(fn => fn()); return tree; };
  return { render, get tree() { return tree; }, async settle() { for (let count = 0; count < 12; count++) { if (dirty) render(); await new Promise(setImmediate); if (!dirty) return; } assert.fail('render loop'); } };
}

test('QA C22-3: the event list shows a page in start order, with an untimed event last on its day', async () => {
  const events = [
    { id: 'boy', name: 'BOYNEXTDOOR', startsAt: '2026-11-14T03:30:00Z', localDate: '2026-11-13' },
    { id: 'alley', name: 'ALLEYCVT w/ Cyclops', startsAt: '2026-11-14T02:30:00Z', localDate: '2026-11-13' },
    { id: 'playoffs', name: 'CW Playoffs', startsAt: '2026-11-14T21:00:00Z', localDate: '2026-11-14' },
    { id: 'tba', name: 'Time TBA', startsAt: null, localDate: '2026-11-13' },
    { id: 'luzia', name: 'Luzia', startsAt: '2026-11-14T20:00:00Z', localDate: '2026-11-14' },
  ];
  const view = mount('../src/app/events/index.tsx', 'EventListScreen', {
    '@/lib/ticketmaster': { EVENT_CITIES: { vancouver: {} }, EVENT_CATEGORY_LABELS: {}, eventMatchesPriceFilter: () => true, eventTime: () => '', eventNotice: () => '', eventPriceLabel: () => '', loadTicketmasterEvents: async () => ({ events }), loadTicketmasterEventDays: async () => ({ days: [] }) },
  });
  await view.settle();
  const list = nodes(view.tree).find(node => node.props?.analyticsId === 'ticketmaster.events').props;
  assert.deepEqual(list.data.map(event => event.id), ['alley', 'boy', 'tba', 'luzia', 'playoffs']);
  assert.deepEqual(events.map(event => event.id), ['boy', 'alley', 'playoffs', 'tba', 'luzia'], 'the loaded page itself is left as it came');
});

test('QA I-event-05: 행사 더 보기 adds the next page under the loaded one, once per event, and a failed page can be retried', async () => {
  const requested = [];
  let failNext = true;
  const pages = [
    { events: [{ id: 'a', name: 'A', localDate: '2026-11-13' }, { id: 'b', name: 'B', localDate: '2026-11-14' }], hasMore: true },
    { events: [{ id: 'b', name: 'B', localDate: '2026-11-14' }, { id: 'c', name: 'C', localDate: '2026-11-15' }], hasMore: false },
  ];
  const view = mount('../src/app/events/index.tsx', 'EventListScreen', {
    '@/lib/ticketmaster': { EVENT_CITIES: { vancouver: {} }, EVENT_CATEGORY_LABELS: {}, eventMatchesPriceFilter: () => true, eventTime: () => '', eventNotice: () => '', eventPriceLabel: () => '', loadTicketmasterEventDays: async () => ({ days: [] }),
      loadTicketmasterEvents: async ({ page }) => { requested.push(page); if (page === 1 && failNext) { failNext = false; throw new Error('offline'); } return pages[page]; } },
  });
  await view.settle();
  const list = () => nodes(view.tree).find(node => node.props?.analyticsId === 'ticketmaster.events').props;
  const more = () => nodes(list().ListFooterComponent).find(node => node.props?.analyticsId === 'ticketmaster.next');
  const ids = () => Array.from(list().data, event => event.id);
  assert.deepEqual(ids(), ['a', 'b']);
  more().props.onPress(); await view.settle();
  assert.deepEqual(ids(), ['a', 'b'], 'a failed page keeps what was loaded');
  assert.ok(JSON.stringify(list().ListFooterComponent).includes('offline'));
  more().props.onPress(); await view.settle();
  assert.deepEqual(requested, [0, 1, 1]);
  assert.deepEqual(ids(), ['a', 'b', 'c']);
  assert.equal(more(), undefined, 'no button once the last page is in');
});

test('event index adds standalone ads after four organic cards, preserving every event and keeping header/actions clear', async () => {
  for (const [count, expected] of [[4, 0], [5, 1], [8, 1], [9, 2]]) {
    const events = Array.from({ length: count }, (_, index) => ({ id: `event-${index}`, name: `Event ${index}` }));
    const view = mount('../src/app/events/index.tsx', 'EventListScreen', {
      '@/lib/ticketmaster': { EVENT_CITIES: { vancouver: {} }, EVENT_CATEGORY_LABELS: {}, eventMatchesPriceFilter: () => true, eventTime: () => '', eventNotice: () => '', eventPriceLabel: () => '', loadTicketmasterEvents: async () => ({ events }), loadTicketmasterEventDays: async () => ({ days: [] }) },
    });
    await view.settle();
    const list = nodes(view.tree).find(node => node.props?.analyticsId === 'ticketmaster.events').props;
    assert.deepEqual(list.data, events);
    const rows = list.data.map((item, index) => list.renderItem({ item, index }));
    assert.equal(rows.flatMap(ads).length, expected);
    assert.equal(ads(list.ListHeaderComponent).length + ads(list.ListFooterComponent).length, 0);
    for (const row of rows) for (const node of nodes(row).filter(node => node.type === 'Link' || node.type === 'Pressable')) assert.equal(ads(node).length, 0);
  }
});

test('map list has one slot after the fourth real result; canvas, selected overlay and TOP50 stay clear', async () => {
  for (const count of [4, 5, 9]) {
    const places = Array.from({ length: count }, (_, index) => ({ id: `osm:node:${index + 1}`, cityId: city.id, name: `Place ${index}`, category: 'cafe', address: 'Vancouver', latitude: 49.28, longitude: -123.12, sourceUrl: 'https://www.openstreetmap.org/' }));
    const view = mount('../src/app/map.tsx', 'CityMap', {
      '@/lib/discovery': discovery, '@/lib/city-places': { getCityDiscoveryPlaces: () => places, getCityServices: () => [] }, '@/components/service-compare': { ADMISSION_SUB: 'christmas_market', isAdmission: sub => sub === 'christmas_market', ServiceCompare: 'ServiceCompare', ServiceRefineChips: 'ServiceRefineChips', firstServiceSub: () => null, serviceMidOf: () => null }, '@/hooks/use-city-places': { useCityPlacesRevision() {} },
      '@/lib/ticketmaster': { EVENT_CITIES: { vancouver: {} }, loadTicketmasterEvents: async () => ({ events: [] }) },
    });
    await view.settle();
    assert.equal(ads(view.tree).length, 0);
    nodes(view.tree).find(node => node.props?.analyticsId === 'discovery.mode').props.onPress(); await view.settle();
    const list = nodes(view.tree).find(node => node.props?.analyticsId === 'discovery.list').props;
    assert.equal(list.data.length, count);
    const rows = list.data.map((item, index) => list.renderItem({ item, index }));
    assert.equal(rows.flatMap(ads).length, count >= 5 ? 1 : 0);
    if (count >= 5) assert.equal(ads(rows[3]).length, 1);
    nodes(view.tree).find(node => node.props?.analyticsId === 'discovery.filter' && node.props.accessibilityLabel === 'TOP 50').props.onPress();
    await view.settle();
    const ranking = nodes(view.tree).find(node => node.props?.analyticsId === 'discovery.list').props;
    assert.equal(ranking.data.flatMap((item, index) => ads(ranking.renderItem({ item, index }))).length, 0);
  }
});

test('the independent public reader counts across appended pages without replacing posts or moving existing ads', async () => {
  const posts = Array.from({ length: 33 }, (_, index) => ({ id: `post-${index}`, body: `Body ${index}`, title: `Title ${index}`, tag: { label: '동네' }, author: { nickname: '이웃' }, createdAt: '2026-10-17T12:00:00Z' }));
  let calls = 0;
  const view = mount('../src/components/public-web/reader.tsx', 'ReaderContent', {
    '@/lib/feed-data': { appendUniquePosts, loadPublicFeed: async () => { if (++calls === 2) throw new Error('append failed'); return calls === 1 ? posts.slice(0, 30) : posts.slice(30); } },
    '@/lib/mock': { CITIES: [city], TAGS: [] }, '@/lib/post-maps': { postMapBody: body => ({ body }) },
    '../../../supabase/functions/_shared/post-links': { splitPostAttachments: body => ({ body, urls: [] }) },
    '@/lib/public-web': { publicMerchantId: () => null, publicWebTarget: () => 'gling://' }, '@/lib/public-seo': { ...publicSeo, PUBLIC_SITE: 'https://gling.example', jsonLd: JSON.stringify },
    './analytics': { useReaderAnalytics() {} },
    '@/hooks/use-language': { useLanguage: () => ({ language: 'en', tr: value => value }) },
  }, { window: { location: { pathname: '/' } } });
  await view.settle();
  const before = nodes(view.tree).filter(node => node.type === 'article' || node.type === 'FeedAd');
  assert.equal(before.filter(node => node.type === 'article').length, 30);
  assert.equal(ads(view.tree).length, 7);
  nodes(view.tree).find(node => node.props?.className === 'reader-more').props.onClick(); await view.settle();
  const failed = nodes(view.tree).filter(node => node.type === 'article' || node.type === 'FeedAd');
  assert.equal(failed.filter(node => node.type === 'article').length, 30);
  assert.equal(ads(view.tree).length, 7, 'a failed append cannot remove already-mounted slots above the reader');
  assert.deepEqual(failed.map(node => [node.type, node.key]), before.map(node => [node.type, node.key]));
  nodes(view.tree).find(node => node.props?.className === 'reader-more').props.onClick(); await view.settle();
  const after = nodes(view.tree).filter(node => node.type === 'article' || node.type === 'FeedAd');
  assert.equal(after.filter(node => node.type === 'article').length, 33);
  assert.deepEqual(after.filter(node => node.type === 'article').map(node => nodes(node).find(child => child.props?.['data-analytics'] === 'web_control_10').props.href), posts.map(post => `/posts/${post.id}`));
  assert.equal(ads(view.tree).length, 8);
  assert.deepEqual(after.slice(0, before.length).map(node => [node.type, node.key]), before.map(node => [node.type, node.key]));
});

test('embedded public map back closes only its own presentation', async () => {
  let closed = 0;
  const view = mount('../src/app/map.tsx', 'CityMap', {
    '@/lib/discovery': discovery, '@/lib/city-places': { getCityDiscoveryPlaces: () => [], getCityServices: () => [] }, '@/components/service-compare': { ADMISSION_SUB: 'christmas_market', isAdmission: sub => sub === 'christmas_market', ServiceCompare: 'ServiceCompare', ServiceRefineChips: 'ServiceRefineChips', firstServiceSub: () => null, serviceMidOf: () => null }, '@/hooks/use-city-places': { useCityPlacesRevision() {} },
    '@/lib/ticketmaster': { EVENT_CITIES: { vancouver: {} }, loadTicketmasterEvents: async () => ({ events: [] }) },
  }, {}, { onClose: () => closed++ });
  await view.settle();
  nodes(view.tree).find(node => node.props?.analyticsId === 'discovery.back').props.onPress();
  assert.equal(closed, 1);
});

test('embedded discovery opens validated public place info above chat without hidden route navigation', async () => {
  const opened = [], place = { id: 'osm:node:1', cityId: city.id, name: 'Place', category: 'cafe', address: 'Vancouver', latitude: 49.28, longitude: -123.12, sourceUrl: 'https://www.openstreetmap.org/node/1' };
  let closes = 0;
  const view = mount('../src/app/map.tsx', 'CityMap', {
    '@/lib/discovery': discovery, '@/lib/city-places': { getCityDiscoveryPlaces: () => [place], getCityServices: () => [] }, '@/components/service-compare': { ADMISSION_SUB: 'christmas_market', isAdmission: sub => sub === 'christmas_market', ServiceCompare: 'ServiceCompare', ServiceRefineChips: 'ServiceRefineChips', firstServiceSub: () => null, serviceMidOf: () => null }, '@/hooks/use-city-places': { useCityPlacesRevision() {} },
    '@/lib/ticketmaster': { EVENT_CITIES: { vancouver: {} }, loadTicketmasterEvents: async () => ({ events: [] }) },
    'expo-web-browser': { openBrowserAsync: async url => { opened.push(url); return { type: 'dismiss' }; } },
  }, {}, { onClose: () => closes++ });
  await view.settle();
  nodes(view.tree).find(node => node.props?.analyticsId === 'discovery.mode').props.onPress(); await view.settle();
  const card = () => { const list = nodes(view.tree).find(node => node.props?.analyticsId === 'discovery.list').props; return nodes(list.renderItem({ item: list.data[0], index: 0 })).find(node => node.type?.name === 'DiscoveryRow'); };
  assert.equal(card().props.externalInfo, true);
  card().props.onOpen(); await view.settle();
  assert.deepEqual(opened, [place.sourceUrl]); assert.equal(closes, 0);
  place.sourceUrl = 'javascript:alert(1)'; view.render(); card().props.onOpen(); await view.settle();
  assert.equal(opened.length, 1, 'untrusted public source cannot become a browser action');
});


test('Korean City Stories home preserves public pagination and existing ad-slot callbacks', async () => {
  const posts = Array.from({ length: 33 }, (_, index) => ({ id: `post-${index}`, body: `Body ${index}`, title: `Title ${index}`, tag: { label: '동네' }, author: { nickname: '이웃' }, createdAt: '2026-10-17T12:00:00Z' }));
  let calls = 0;
  const view = mount('../src/components/public-web/reader.tsx', 'ReaderContent', {
    '@/lib/feed-data': { appendUniquePosts, loadPublicFeed: async () => { if (++calls === 2) throw new Error('append failed'); return calls === 1 ? posts.slice(0, 30) : posts.slice(30); } },
    '@/lib/mock': { CITIES: [city], TAGS: [] }, '@/lib/post-maps': { postMapBody: body => ({ body }) },
    '../../../supabase/functions/_shared/post-links': { splitPostAttachments: body => ({ body, urls: [] }) },
    '@/lib/public-web': { publicMerchantId: () => null, publicWebTarget: () => 'gling://' }, '@/lib/public-seo': { ...publicSeo, PUBLIC_SITE: 'https://gling.example', jsonLd: JSON.stringify },
    './analytics': { useReaderAnalytics() {} },
  }, { window: { location: { pathname: '/' } } });
  await view.settle();
  const home = () => nodes(view.tree).find(node => Array.isArray(node.props?.posts) && typeof node.props?.onMore === 'function').props;
  const slots = () => home().posts.flatMap((_, index) => ads(home().renderAd(index, home().posts.length)));
  assert.equal(home().posts.length, 30); assert.equal(slots().length, 7);
  const before = home().posts.map(post => post.id);
  await home().onMore(); await view.settle();
  assert.equal(home().posts.length, 30); assert.equal(slots().length, 7); assert.deepEqual(home().posts.map(post => post.id), before);
  await home().onMore(); await view.settle();
  assert.equal(home().posts.length, 33); assert.equal(slots().length, 8); assert.deepEqual(home().posts.slice(0, 30).map(post => post.id), before);
});
