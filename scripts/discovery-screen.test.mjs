import { sortDiscoveryItems } from '../src/lib/discovery-sort.ts';
import { bindBusinessPlaces } from '../src/lib/webshops.ts';
import { tr } from '../src/i18n/index.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { PLACE_STATUS, PLACE_SUBCATEGORIES, discoveryEventOnDays, eventKindMatches, eventKindOptions, placeStatuses, discoveryMatches, discoveryRefines, mergeCityTop25 } from '../src/lib/discovery.ts';
import { cityClock, openState } from '../src/lib/opening-hours.ts';
import { isFreshLocation } from '../src/lib/location.ts';

const source = readFileSync(new URL('../src/app/map.tsx', import.meta.url), 'utf8');
// The price, sub-filter, area and open-now steps of the result pipeline, all switched off.
const noRefine = { PLACE_STATUS, placeStatuses, friendsScope: false, friendsResult: null, mineKey: '', PLACE_SUBCATEGORIES, discoveryRefines, eventKindMatches, eventKindOptions, eventKindPick: null, cityClock, openState, priceLevels: [], subcategories: [], region: null, openNow: false, showUnknown: false, placeSaves: null, statusFilter: null, sortBy: 'near' };
const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const tick = () => new Promise(resolve => setImmediate(resolve));
const previous = { key: 'viewer-and-city', page: 0, items: [{ id: 'post:old' }], cursor: { id: 'last-post', sortAt: '2026-10-14' }, postMore: true, eventMore: false };

test('a system permission dialog preserves GPS while an actual background transition cancels it', () => {
  const start = source.indexOf("    const listener = AppState.addEventListener('change', state => {");
  const end = source.indexOf('    const revision = locationRevision;', start);
  let listener;
  const locationRevision = { current: 1 }, states = [], times = [], exports = {};
  vm.runInNewContext(compile(source.slice(start, end) + '\nexports.ready = true;'), {
    exports, Date, locationRevision, AppState: { addEventListener: (_event, callback) => { listener = callback; return { remove() {} }; } },
    setLocating: value => states.push(value), setNow: value => times.push(value),
  });
  listener('inactive'); assert.equal(locationRevision.current, 1); assert.equal(states.length, 0);
  listener('active'); assert.equal(times.length, 1);
  listener('background'); assert.equal(locationRevision.current, 2); assert.deepEqual(states, [false]);
});

function gps({ granted = true, fix, defer = false } = {}) {
  const start = source.indexOf('  const locate = async () => {'), end = source.indexOf('  const showList = ', start);
  const changes = { center: null, userLocation: null }, calls = [], locationRevision = { current: 0 }, AppState = { currentState: 'active' }, exports = {};
  let finish;
  const value = fix ?? { coords: { latitude: 49.28, longitude: -123.12, accuracy: 10 }, timestamp: Date.now() };
  const fixCheck = ts.createSourceFile('map.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX).statements.filter(statement =>
    ts.isVariableStatement(statement) && statement.declarationList.declarations.some(item => ['freshMapFix', 'LOCATION_OFF'].includes(item.name.getText()))).map(statement => statement.getText()).join('\n');
  vm.runInNewContext(compile(fixCheck + '\n' + source.slice(start, end) + '\nexports.locate = locate;'), {
    exports, locating: false, locationRevision, AppState, isFreshLocation, Date,
    Location: { Accuracy: { Balanced: 3 }, requestForegroundPermissionsAsync: async () => { calls.push('permission'); return { granted }; },
      getCurrentPositionAsync: async () => { calls.push('gps'); return defer ? new Promise(resolve => { finish = resolve; }) : value; } },
    play: kind => calls.push(kind), setLocating: value => { changes.locating = value; }, setLocationError: value => { changes.error = value; },
    setSelectedId: value => { changes.selectedId = value; }, setMoved: value => { changes.moved = value; }, setCenter: value => { changes.center = value; }, setUserLocation: value => { changes.userLocation = value; }, setTimeout: () => 1, clearTimeout() {},
  });
  return { ...exports, changes, calls, locationRevision, AppState, finish: () => finish(value) };
}

test('My Location uses the actual fresh device fix and sends a new camera request on every press', async () => {
  for (const [latitude, longitude] of [[49.28, -123.12], [37.7749, -122.4194]]) {
    const ui = gps({ fix: { coords: { latitude, longitude, accuracy: 10 }, timestamp: Date.now() } });
    await ui.locate();
    assert.equal(ui.changes.center.latitude, latitude);
    assert.equal(ui.changes.center.longitude, longitude);
    assert.deepEqual({ ...ui.changes.userLocation }, { latitude, longitude });
    const requestId = ui.changes.center.requestId;
    await ui.locate();
    assert.ok(ui.changes.center.requestId > requestId);
    assert.equal(ui.changes.locating, false);
  }
});

test('denied, stale, mocked and inaccurate GPS results never move the map to a fallback city', async () => {
  const denied = gps({ granted: false }); await denied.locate();
  assert.equal(denied.calls.includes('gps'), false);
  assert.equal(denied.changes.center, null);
  assert.equal(denied.changes.userLocation, null);
  assert.ok(denied.changes.error.includes('권한'));
  for (const patch of [{ timestamp: Date.now() - 121000 }, { mocked: true }, { coords: { latitude: 49.28, longitude: -123.12, accuracy: 251 } }, { timestamp: Date.now() + 60000 }]) {
    const ui = gps({ fix: { coords: { latitude: 49.28, longitude: -123.12, accuracy: 10 }, timestamp: Date.now(), ...patch } });
    await ui.locate();
    assert.equal(ui.changes.center, null);
    assert.equal(ui.changes.userLocation, null);
    assert.ok(ui.changes.error);
    assert.equal(ui.changes.locating, false);
  }
});

test('a late GPS completion cannot override a chosen pin or a backgrounded screen', async () => {
  for (const cancel of [ui => { ui.locationRevision.current++; }, ui => { ui.AppState.currentState = 'background'; }]) {
    const ui = gps({ defer: true }), pending = ui.locate(); await tick();
    cancel(ui); ui.finish(); await pending;
    assert.equal(ui.changes.center, null);
    assert.equal(ui.changes.userLocation, null);
  }
});

test('Top 25 merges only visible recommendations before filtering and keeps the 5,000-row bound', () => {
  const start = source.indexOf('  const publicItems = '), end = source.indexOf('  const pins = ', start);
  assert.ok(start > 0 && end > start, 'the map needs a privacy-filtered Top 25 merge');
  const pick = { id: 'park', cityId: 'vancouver', title: '공원', label: '공개 장소', category: 'nature', latitude: 49.28, longitude: -123.12, reason: '선정 이유', sourceUrl: 'https://example.org/park', postIds: ['hidden-post'] };
  const exports = {};
  const item = { id: 'post:hidden-post', source: 'post', sourceId: 'hidden-post', cityId: 'vancouver', title: '비공개 제목', category: 'nature', label: '공개 위치', latitude: 49.28, longitude: -123.12, price: null, imageUri: 'private-image', post: { id: 'hidden-post', kind: 'story', author: { id: 'blocked-author' } } };
  const context = { exports, useMemo: fn => fn(), useCallback: fn => fn, bindBusinessPlaces, sortDiscoveryItems, deliveryOnly: false, scope: 'all', registry: { links: {}, shops: [] }, sortBy: 'near', userLocation: null, catalogItems: [], current: { items: [item], limited: false }, city: { id: 'vancouver' }, now: Date.now(), selectedFilters: ['top25'], query: '', search: '', days: [], listings: { key: '', items: [] }, listingKey: 'none', hidden: () => true,
    discoveryEventOnDays, discoveryMatches, mergeCityTop25: (items, city) => mergeCityTop25(items, city, [pick]), discoveryEvent: () => null, ...noRefine };
  vm.runInNewContext(compile(`export function run() { ${source.slice(start, end)} return { items, limited }; }`), context);
  const result = exports.run();
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, '공원');
  assert.equal(result.items[0].post, undefined);
  assert.equal(result.items[0].imageUri, undefined);
  pick.category = 'exhibition';
  context.days = ['2026-10-15'];
  assert.equal(exports.run().items.length, 1, 'a curated venue stays visible when event dates change');
  pick.category = 'nature';
  context.days = [];
  context.hidden = () => false;
  context.selectedFilters = [];
  context.current.items = Array.from({ length: 5000 }, (_, i) => ({ ...item, id: `post:${i}`, sourceId: String(i), category: 'used', post: { ...item.post, id: String(i), kind: 'listing', listingStatus: 'open', expiresAt: '2099-01-01T00:00:00Z' } }));
  const bounded = exports.run();
  assert.equal(bounded.items.length, 5000);
  assert.equal(bounded.limited, true);
});

test('map pins, list and count exclude community stories but retain actual places, events and active sale listings', () => {
  const start = source.indexOf('  const publicItems = '), end = source.indexOf('  const pins = ', start);
  const story = { id: 'post:coffee-question', source: 'post', sourceId: 'coffee-question', cityId: 'vancouver', title: '원두 이름보다 추출 방식이 궁금해졌어', category: 'dining', label: '공개 위치', latitude: 49.28, longitude: -123.12, price: null, post: { id: 'coffee-question', kind: 'story', author: { id: 'visible' } } };
  const listing = category => ({ ...story, id: `post:${category}`, sourceId: category, category, post: { ...story.post, id: category, kind: 'listing', listingStatus: 'open', expiresAt: '2099-01-01T00:00:00Z' } });
  const place = { ...story, id: 'place:cafe', sourceId: 'cafe', source: 'place', title: '실제 카페', category: 'cafe', post: undefined };
  const event = { ...story, id: 'event:festival', sourceId: 'festival', source: 'event', title: '실제 행사', category: 'festival', post: undefined };
  const exports = {};
  vm.runInNewContext(compile(`exports.run = () => { ${source.slice(start, end)} return items; };`), {
    exports, useMemo: fn => fn(), useCallback: fn => fn, bindBusinessPlaces, sortDiscoveryItems, deliveryOnly: false, scope: 'all', registry: { links: {}, shops: [] }, sortBy: 'near', userLocation: null, current: { items: [story, { ...story, id: 'post:legacy', post: { ...story.post, kind: undefined } }, listing('used'), listing('housing'), listing('dining'), { ...story, id: 'post:missing', post: undefined }, event] },
    catalogItems: [place], city: { id: 'vancouver' }, now: Date.now(), selectedFilters: [], query: '', search: '', days: [], listings: { key: '', items: [] }, listingKey: 'none', hidden: () => false,
    discoveryEventOnDays, discoveryMatches, mergeCityTop25, discoveryEvent: () => null, ...noRefine,
  });
  assert.deepEqual(Array.from(exports.run(), item => item.sourceId), ['cafe', 'used', 'housing', 'festival']);
});

test('changing accounts remounts the map and clears the previous private GPS camera state', () => {
  const start = source.indexOf('export default function MapScreen('), end = source.indexOf('function CityMap(', start);
  assert.ok(start >= 0 && end > start);
  let auth = { isAuthed: true, me: { id: 'viewer-a' } }, params = {};
  const exports = {};
  const code = ts.transpileModule(source.slice(start, end), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, CityMap: 'CityMap', useAuth: () => auth, useCommunityCity: () => ({ city: { id: 'vancouver' } }),
    CITIES: [{ id: 'toronto' }, { id: 'vancouver' }], useLocalSearchParams: () => params,
    useTheme: () => ({}), useState: initial => [initial()], View: 'View', styles: {},
    require: () => ({ jsx: (type, props, key) => ({ type, key, props }), jsxs: (type, props, key) => ({ type, key, props }) }),
  });
  // The map page sits beside the per-account, per-city screen and stays; only that screen remounts.
  const screen = exports.default, mapScreen = props => screen(props).props.children.find(child => child.type === 'CityMap');
  exports.default = mapScreen;
  assert.ok(screen().props.children.some(child => child.type?.name === 'MapHost' && child.key == null));
  const first = exports.default().key;
  auth = { isAuthed: true, me: { id: 'viewer-b' } };
  assert.notEqual(exports.default().key, first);
  auth = { isAuthed: false, me: { id: 'viewer-a' } };
  assert.notEqual(exports.default().key, first);
  params = { cityId: 'toronto', placeId: 'osm:node:1' };
  assert.equal(exports.default().props.city.id, 'toronto');
  assert.equal(exports.default().props.placeId, params.placeId);
  assert.equal(exports.default({ onClose() {} }).props.city.id, 'vancouver', 'embedded maps keep their community city');
  assert.equal(exports.default({ onClose() {} }).props.placeId, undefined);
  params = { cityId: 'unknown', placeId: 'osm:node:1' };
  assert.equal(exports.default().props.city.id, 'vancouver', 'unregistered route city cannot create a new city');
});

// The loader no longer sees the chips (owner 2026-12-06 lag fix); `events: false` stands for a city without events, so post paging is seen alone.
function requests({ deferFirst = false, filter = 'used', events = filter !== 'used', daysKey = '', failDay = '', festivalRow = null } = {}) {
  const start = source.indexOf('    request.current?.abort();');
  const end = source.indexOf('  }, [key, isAuthed, festivalOnly, city.id, search, viewerScope, daysKey]);', start);
  assert.ok(start > 0 && end > start);
  const calls = [], listingCalls = [], eventCalls = [], results = [], exports = {}, request = { current: null }, flight = { now: 0, most: 0 };
  let finishOld;
  const asked = async query => { eventCalls.push(query); flight.most = Math.max(flight.most, ++flight.now); await tick(); flight.now--; };
  vm.runInNewContext(compile(`export function run(previous) { ${source.slice(start, end)}\n}`), {
    exports, request, tr, key: previous.key, AbortController, Promise, Map, Set, isAuthed: true, festivalOnly: filter === 'festival',
    city: { id: 'vancouver' }, search: '', viewerScope: 'viewer', daysKey, supabase: {}, morePending: { current: false },
    setResult: value => results.push(value), setPendingKey() {}, loaded: { current: {} },
    EVENT_CITIES: events ? { vancouver: 'Vancouver' } : {}, discoveryEvent: (event, _city, _now, festival) => ({ id: `event:${event.id}`, category: festival ? 'festival' : 'event' }),
    loadTicketmasterEvents: async query => { await asked(query); if (query.date && query.date === failDay) throw new Error('offline'); return { events: [{ id: `available${query.date ? `-${query.date}` : ''}` }], hasMore: false }; },
    loadPublicFestivals: async (_client, cityId) => { await asked({ cityId, festival: true }); if (festivalRow) return { events: festivalRow }; throw new Error('offline'); },
    loadDiscoveryListings: async (...args) => { listingCalls.push(args); return []; },
    loadDiscoveryPosts: (...args) => {
      calls.push(args);
      if (deferFirst && calls.length === 1) return new Promise(resolve => { finishOld = resolve; });
      return Promise.resolve({ items: [{ id: 'post:new' }], cursor: null, hasMore: false });
    },
  });
  return { load: exports.run, calls, listingCalls, eventCalls, flight, results, request, finish: () => finishOld({ items: [{ id: 'post:stale' }], cursor: null, hasMore: false }) };
}
test('focus entry starts at page zero and cancels the request on blur', () => {
  const marker = '  useFocusEffect(useCallback(() => {';
  const end = source.indexOf('  }, [key, loadPage]));'), start = source.lastIndexOf(marker, end);
  assert.ok(start > 0 && end > start);
  const calls = [], exports = {}, request = { current: new AbortController() }, locationRevision = { current: 0 };
  const signal = request.current.signal;
  vm.runInNewContext(compile(`export function run() { ${source.slice(start + marker.length, end)}\n}`), {
    exports, request, locationRevision, setLocating() {}, morePending: { current: true }, loadPage: cursor => calls.push(cursor),
    key: 'viewer-and-city', loaded: { current: {} }, loadedRecently: () => false, setPendingKey() {},
  });
  const cleanup = exports.run();
  assert.deepEqual(calls, [null]);
  cleanup();
  assert.equal(signal.aborted, true);
  assert.equal(request.current, null);
  assert.equal(locationRevision.current, 1);
});
test('a refresh replaces cached pages without advancing the old cursor', async () => {
  const ui = requests(); ui.load(null); await tick();
  assert.equal(ui.calls[0][4], null);
  assert.ok(!ui.results.includes(null), 'what is on the map stays until the new page arrives');
  assert.equal(ui.results.at(-1).page, 0);
  assert.deepEqual(Array.from(ui.results.at(-1).items, item => item.id), ['post:new']);
});
test('an explicit More request continues from the previous cursor', async () => {
  const ui = requests(); ui.load(previous); await tick();
  assert.equal(ui.calls[0][4].id, 'last-post');
  assert.equal(ui.results.at(-1).page, 1);
  assert.deepEqual(Array.from(ui.results.at(-1).items, item => item.id), ['post:old', 'post:new']);
});
test('late pagination responses cannot restore stale pins after a refresh', async () => {
  const ui = requests({ deferFirst: true }); ui.load(previous); const signal = ui.request.current.signal;
  ui.load(null); await tick(); ui.finish(); await tick();
  assert.equal(signal.aborted, true);
  assert.deepEqual(Array.from(ui.results.at(-1).items, item => item.id), ['post:new']);
});
test('selecting a pin cancels a pending GPS recenter request', () => {
  const marker = '  const selectPin = (id: string) => {';
  const start = source.indexOf(marker), end = source.indexOf('  const chooseCity = ', start);
  const exports = {}, changes = {}, locationRevision = { current: 1 };
  vm.runInNewContext(compile(`export function run(id: string) { ${source.slice(start + marker.length, end).replace(/};\s*$/, '')}\n}`), {
    exports, locationRevision, isAuthed: false, items: [], mapPinEvent: () => null, setLocating: value => { changes.locating = value; }, setLocationError: value => { changes.error = value; },
    setSelectedId: value => { changes.id = value; }, setCenter: value => { changes.center = value; }, setSheet: value => { changes.sheet = value; },
  });
  exports.run('post:chosen');
  assert.equal(locationRevision.current, 2);
  assert.deepEqual(changes, { locating: false, error: '', id: 'post:chosen', center: null, sheet: 'closed' });
});
const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
test('a failed festival supplement keeps available results and reports the partial failure', async () => {
  const ui = requests({ filter: 'all' }); ui.load(null); await settle();
  assert.deepEqual(Array.from(ui.results.at(-1).items, item => item.id), ['post:new', 'event:available']);
  assert.deepEqual(Array.from(ui.results.at(-1).errors), ['일부 페스티벌 정보를 불러오지 못했어요.']);
});
test('a failed day keeps the other dates in a seven-day event window and reports partial results', async () => {
  const days = ['2026-10-18', '2026-10-19', '2026-10-20'];
  const ui = requests({ filter: 'events', daysKey: days.join(','), failDay: days[1] });
  ui.load(null); await settle();
  assert.deepEqual(Array.from(ui.results.at(-1).items, item => item.id), ['post:new', 'event:available-2026-10-18', 'event:available-2026-10-20']);
  assert.equal(ui.eventCalls.length, 4);
  assert.deepEqual(Array.from(ui.results.at(-1).errors), ['일부 행사 정보를 불러오지 못했어요.'], 'a missing day is not called a festival failure');
});
test('QA C22-1: the days of a week go one at a time, and 페스티벌 alone asks only for the festival row', async () => {
  const days = ['2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'];
  const week = requests({ filter: 'events', daysKey: days.join(','), festivalRow: [] });
  week.load(null); await settle();
  assert.equal(week.eventCalls.length, 8, 'no extra calls: seven days and the row, as before');
  assert.equal(week.flight.most, 1, 'never two event requests at once');
  assert.deepEqual(Array.from(week.results.at(-1).errors), []);
  const festival = requests({ filter: 'festival', daysKey: days.join(','), festivalRow: [{ id: 'row' }] });
  festival.load(null); await settle();
  assert.deepEqual(festival.eventCalls.map(query => !!query.festival), [true], 'seven day pages that the chip would hide are not asked for');
  assert.deepEqual(Array.from(festival.results.at(-1).items, item => item.id), ['post:new', 'event:row']);
  assert.equal(festival.results.at(-1).eventMore, false);
  assert.deepEqual(Array.from(festival.results.at(-1).errors), []);
  const offline = requests({ filter: 'festival', daysKey: days.join(',') });
  offline.load(null); await settle();
  assert.deepEqual(Array.from(offline.results.at(-1).errors), ['행사 정보를 불러오지 못했어요.']);
});
test('페스티벌 holds exactly the events-screen festival row, by membership and not by name', async () => {
  const ui = requests({ filter: 'festival', festivalRow: [{ id: 'available' }, { id: 'pinned' }] });
  ui.load(null); await settle();
  const categories = result => Object.fromEntries(Array.from(result.items, item => [item.id, item.category]));
  assert.deepEqual(categories(ui.results.at(-1)), { 'post:new': undefined, 'event:available': 'festival', 'event:pinned': 'festival' });
  assert.equal(ui.results.at(-1).errors.length, 0);
  // A later page re-lists a row event from a day page; it stays a festival because the row is kept, not refetched.
  const more = requests({ filter: 'all' });
  more.load({ ...ui.results.at(-1), eventMore: true }); await settle();
  assert.ok(!more.eventCalls.some(query => query.festival));
  assert.equal(categories(more.results.at(-1))['event:available'], 'festival');
});
test('pagination retains a source warning until a full refresh retries it', async () => {
  const ui = requests(); ui.load({ ...previous, errors: ['게시물 위치를 불러오지 못했어요.'] }); await tick();
  assert.equal(ui.results.at(-1).errors.length, 1);
});


test('chip choices never reach the loader: one unrestricted post page and the events, filtered on the phone (owner 2026-12-06 lag)', async () => {
  const ui = requests({ filter: 'all', festivalRow: [] });
  ui.load(null); await settle();
  assert.equal(ui.calls[0][2], 'all', 'no server-side category');
  assert.equal(ui.listingCalls.length, 0, '부동산·중고거래 load on their own, never inside the paged map read');
  assert.deepEqual(Array.from(ui.results.at(-1).items, item => item.id), ['post:new', 'event:available']);
  assert.match(source, /const key = `\$\{city\.id\}:\$\{viewerScope\}:\$\{festivalOnly \? 'festival' : 'all'\}:\$\{search\}:\$\{daysKey\}:\$\{attempt\}`;/, 'a chip tap keeps the same request key');
});
