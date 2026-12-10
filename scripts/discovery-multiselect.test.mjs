import { sortDiscoveryItems } from '../src/lib/discovery-sort.ts';
import { bindBusinessPlaces } from '../src/lib/webshops.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { IconSize } from '../src/constants/design-system.ts';
import { PLACE_STATUS, PLACE_SUBCATEGORIES, discoveryMatches, eventKindMatches, eventKindOptions, placeStatuses, discoveryRefines, mergeCityTop25, discoveryEvent, discoveryEventOnDays } from '../src/lib/discovery.ts';
import { cityClock, openState } from '../src/lib/opening-hours.ts';

// Legacy programmatic union compatibility; the map UI now selects one category.
const cityId = 'vancouver';
const picks = Array.from({ length: 25 }, (_, index) => ({
  id: `fixture-pick-${index}`, cityId, title: `Fixture pick ${index}`, label: `Fixture address ${index}`,
  category: index === 0 ? 'cafe' : 'dining', latitude: 49.28, longitude: -123.12,
  reason: 'Unit-test selection', sourceUrl: 'https://example.org/fixture', postIds: [],
}));
const cafe = id => ({ id: `place:${cityId}:${id}`, source: 'place', sourceId: id, cityId,
  title: id === 'ordinary' ? 'Ordinary cafe' : 'Fixture pick 0', category: 'cafe', label: 'Fixture address',
  latitude: 49.28, longitude: -123.12, price: null,
  place: { id, cityId, name: id, category: 'cafe', latitude: 49.28, longitude: -123.12, address: 'Fixture address' },
});
const items = mergeCityTop25([cafe('fixture-pick-0'), cafe('ordinary'), cafe('other-branch')], cityId, picks);
const results = (selected, query = '') => items.filter(item => discoveryMatches(item, selected, query));

test('TOP25 plus Cafés includes every pick and ordinary cafés, with overlap shown once', () => {
  const shown = results(['top25', 'cafe']);
  assert.equal(shown.length, 27);
  assert.equal(shown.filter(item => item.top25).length, 25);
  assert.equal(shown.filter(item => item.sourceId === 'fixture-pick-0').length, 1);
  assert.ok(shown.some(item => item.sourceId === 'ordinary'));
  assert.ok(shown.some(item => item.sourceId === 'other-branch'));
});

test('deselecting either option retains only the remaining selection', () => {
  assert.equal(results(['top25']).length, 25);
  assert.equal(results(['cafe']).length, 3);
  assert.ok(results(['cafe']).every(item => item.category === 'cafe'));
});

test('query remains an AND constraint around the union, and cities stay scoped', () => {
  assert.deepEqual(results(['top25', 'cafe'], 'ordinary').map(item => item.sourceId), ['ordinary']);
  assert.equal(mergeCityTop25([cafe('ordinary')], 'toronto', picks).length, 0);
});

test('an empty real Top25 collection never hides ordinary cafés in a mixed selection', () => {
  const ordinary = mergeCityTop25([cafe('ordinary')], cityId, []);
  assert.equal(ordinary.filter(item => discoveryMatches(item, ['top25', 'cafe'], '')).length, 1);
  assert.equal(ordinary.filter(item => discoveryMatches(item, ['top25'], '')).length, 0);
});


test('specific discovery categories stay separate while legacy All Events remains valid', () => {
  const base = cafe('ordinary');
  for (const category of ['nightlife', 'festival', 'cafe', 'dining', 'housing', 'used']) {
    assert.equal(discoveryMatches({ ...base, category }, [category], ''), true);
    assert.equal(discoveryMatches({ ...base, category }, ['places'], ''), false);
  }
  assert.equal(discoveryMatches({ ...base, category: 'nature' }, ['places'], ''), true);
  assert.equal(discoveryMatches({ ...base, category: 'event', source: 'event' }, ['festival'], ''), false);
  assert.equal(discoveryMatches({ ...base, category: 'event', source: 'event' }, ['events'], ''), true);
  assert.equal(discoveryMatches(base, [], ''), true);
  assert.equal(discoveryMatches(base, 'all', ''), true);
});

test('real map chips toggle a union and All clears category and date state', () => {
  const source = readFileSync(new URL('../src/app/map.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('  const toggleFilter = '), end = source.indexOf('  const chooseDate = ', start);
  assert.ok(start > 0 && end > start, 'map needs an independent filter-toggle handler');
  const filterStart = source.indexOf('const filters:'), filterEnd = source.indexOf('type Result = ', filterStart);
  const jsxStart = source.indexOf('<ScrollView horizontal analyticsId="discovery.filter"');
  const jsxEnd = source.indexOf('</ScrollView>', jsxStart) + '</ScrollView>'.length;
  let selected = [], sort = 'discount';
  const feedback = [], exports = {};
  const element = (type, props, key) => ({ type, props, key });
  const context = {
    exports, TOP25_GOLD: '#F4CA78', top25Ink: '#68543A',
    styles: {}, theme: { accent: '#CBB9FF', line: '#ccc', backgroundSelected: '#ddd', backgroundElement: '#eee', text: '#222' },
    ScrollView: 'scroll', Pressable: 'button', SelectionChip: 'button', chipBackground: '#eee', View: 'view', ThemedText: 'text', GlingVisitedBadge: 'visited-badge', SymbolView: 'symbol', CategoryIcon: 'category-icon', IconSize, tr: value => value,
    filterRow: { scroll: {}, chip: () => undefined },
    bump: { id: '', n: 0 }, setBump() {}, liveOn: true, meetupsOn: true, scope: 'all', scopeOpen: false, setScopeOpen() {}, scopeName: '모두', openNow: false, setOpenNow() {}, setShowUnknown() {}, setMeetupsOnly() {}, setSubcategories() {}, setEventKindPick() {}, filtersOpen: false, servicesOpen: false, setServicesOpen() {}, serviceSub: null, setServiceSub() {}, services: [], chooseServices() {}, sheet: 'closed', setSheet() {}, setSelectedId() {}, categoryListOpen: false, setCategoryListOpen() {},
    play: value => feedback.push(value), setRevealedFilter: () => {}, setSelectedFilters: update => { selected = Array.from(typeof update === 'function' ? update(selected) : update); },
    setDateFilter() {}, setDate() {}, setDateOpen() {}, setDateError() {}, setSortBy: value => { sort = typeof value === 'function' ? value(sort) : value; },
    get selectedFilters() { return selected; },
    require: () => ({ jsx: element, jsxs: element }),
  };
  const chipStart = source.indexOf('  const filterChip = '), chipEnd = source.indexOf('  const quickFilters', chipStart);
  const code = `${source.slice(filterStart, filterEnd)}\n${source.slice(start, end)}\n${source.slice(chipStart, chipEnd)}\nexports.render = () => (${source.slice(jsxStart, jsxEnd)});`;
  vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  const buttons = () => [exports.render().props.children].flat(Infinity).filter(node => node.key && node.props.analyticsId === 'discovery.filter');
  const row = [exports.render().props.children].flat(Infinity).filter(Boolean); // React skips the false left by a hidden chip, such as 생활 서비스 in a city without services
  // ☰ 목록 opens the category list ahead of the chips (owner 2026-12-09); 보여 줄 곳 leads the chips.
  assert.equal(row.shift().props.accessibilityLabel, '카테고리 목록 열기');
  assert.equal(row[0].props.analyticsId, 'discovery.scope', '보여 줄 곳 leads the row');
  // 지금 영업 중 moved to the filter sheet (owner 2026-12-06), so 다녀온 곳 follows 전체.
  assert.deepEqual(row.slice(0, 5).map(node => node.key), ['scope', 'bubble', 'events', 'all', 'visited']);
  assert.ok(!row.some(node => node.props.analyticsId === 'discovery.open-now'));
  // 말풍선·근처 모임 are chosen like categories: off until picked, and picking them is part of the same union.
  const layer = id => row.find(node => node.key === id);
  assert.equal(layer('bubble').props.accessibilityState.selected, false);
  layer('bubble').props.onPress();
  assert.deepEqual(selected, ['bubble']);
  layer('events').props.onPress();
  assert.deepEqual(selected, ['bubble', 'meetups'], 'the 근처 모임 chip chooses meetups');
  layer('bubble').props.onPress(); layer('events').props.onPress();
  assert.deepEqual(selected, []);
  feedback.length = 0;
  const button = id => buttons().find(node => node.key === id);
  assert.deepEqual(buttons().map(node => node.key), ['all', 'visited', 'top25', 'delivery', 'dining', 'cafe', 'festival', 'nightlife', 'places', 'housing', 'used']);
  button('top25').props.onPress();
  button('cafe').props.onPress();
  assert.deepEqual(selected, ['top25', 'cafe']);
  assert.equal(button('top25').props.accessibilityRole, 'button');
  assert.equal(button('top25').props.accessibilityState.selected, true);
  assert.equal(button('cafe').props.accessibilityState.selected, true);
  assert.equal(button('cafe').props.accessibilityLabel, '카페');
  button('top25').props.onPress();
  assert.deepEqual(selected, ['cafe']);
  assert.equal(button('top25').props.accessibilityState.selected, false);
  assert.equal(button('cafe').props.accessibilityState.selected, true);
  button('visited').props.onPress();
  assert.deepEqual(selected, ['cafe', 'visited']);
  assert.equal(button('visited').props.accessibilityLabel, '다녀온 곳', 'read aloud as the name it shows (QA C15-1)');
  assert.equal(button('top25').props.accessibilityState.selected, false);
  sort = 'discount';
  button('all').props.onPress();
  assert.deepEqual(selected, []);
  assert.equal(sort, 'near');
  assert.equal(button('all').props.accessibilityState.selected, true);
  assert.deepEqual(feedback, ['selection', 'selection', 'selection', 'selection', 'selection']);
});

test('the real result pipeline applies city, hidden author, listing expiry and event dates around the union', () => {
  const source = readFileSync(new URL('../src/app/map.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('  const publicItems = '), end = source.indexOf('  const pins = ', start);
  const event = day => ({ id: day, source: 'event', sourceId: day, cityId, title: 'Fixture festival', label: 'Fixture venue',
    category: 'festival', latitude: 49.28, longitude: -123.12, price: null, localDate: day,
    event: { id: day, name: 'Fixture festival', venue: 'Fixture venue', city: 'Vancouver', localDate: day, status: 'onsale', country: 'CA', endsAt: '2026-10-20T23:00:00Z' },
  });
  const blocked = { ...cafe('blocked'), source: 'post', post: { id: 'blocked', kind: 'story', author: { id: 'blocked-author' } } };
  const expired = { ...cafe('expired'), source: 'post', category: 'used', post: { id: 'expired', kind: 'listing', listingStatus: 'closed', expiresAt: '2027-01-01', author: { id: 'visible' } } };
  const exports = {}, context = {
    useMemo: fn => fn(), useCallback: fn => fn, bindBusinessPlaces, sortDiscoveryItems, deliveryOnly: false, scope: 'all', registry: { links: {}, shops: [] }, sortBy: 'near', userLocation: null,
    exports, catalogItems: [], current: { items: [cafe('ordinary'), blocked, expired, { ...cafe('foreign'), cityId: 'toronto' }, event('2026-10-17'), event('2026-10-18')] },
    city: { id: cityId }, now: Date.parse('2026-10-15T12:00:00Z'), selectedFilters: ['top25', 'cafe', 'used', 'festival'], query: '', search: '', days: ['2026-10-17'],
    listings: { key: '', items: [] }, listingKey: 'none', hidden: (_type, _id, author) => author === 'blocked-author', discoveryEvent, discoveryEventOnDays, discoveryMatches,
    mergeCityTop25: (items, city) => mergeCityTop25(items, city, picks.slice(0, 1)),
    PLACE_STATUS, placeStatuses, friendsScope: false, friendsResult: null, mineKey: '', PLACE_SUBCATEGORIES, discoveryRefines, eventKindMatches, eventKindOptions, eventKindPick: null, cityClock, openState, priceLevels: [], subcategories: [], region: null, openNow: false, showUnknown: false, placeSaves: null, statusFilter: null,
  };
  vm.runInNewContext(ts.transpileModule(`exports.run = () => { ${source.slice(start, end)} return items; };`, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  assert.deepEqual(Array.from(exports.run(), item => item.sourceId), ['fixture-pick-0', 'ordinary', '2026-10-17']);
  context.query = context.search = 'ordinary';
  assert.deepEqual(Array.from(exports.run(), item => item.sourceId), ['ordinary']);
  // 지금 영업 중 (like price and state) holds for places only (owner 2026-12-06): the festival stays, places without hours leave.
  context.query = context.search = ''; context.openNow = true;
  assert.deepEqual(Array.from(exports.run(), item => item.sourceId), ['2026-10-17']);
  context.openNow = false;
  // 말풍선·근처 모임 alone hide every place, post and event; with a category they add to it.
  context.selectedFilters = ['bubble'];
  assert.deepEqual(Array.from(exports.run(), item => item.sourceId), []);
  context.selectedFilters = ['meetups', 'cafe'];
  assert.deepEqual(Array.from(exports.run(), item => item.sourceId), ['fixture-pick-0', 'ordinary']);
});

test('말풍선·근처 모임 follow the chip rule: nothing chosen shows all, a choice shows only what is chosen (owner 2026-12-06)', () => {
  const source = readFileSync(new URL('../src/app/map.tsx', import.meta.url), 'utf8');
  const lines = source.match(/  const showBubbles = [^\n]+\n  const layersOnly = [^\n]+/);
  assert.ok(lines, 'map decides the live layers from the chosen chips');
  const run = selectedFilters => {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(`${lines[0]}\nexports.value = { showBubbles, showMeetups, layersOnly };`, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, selectedFilters });
    return { ...exports.value };
  };
  assert.deepEqual(run([]), { showBubbles: true, showMeetups: true, layersOnly: false });
  assert.deepEqual(run(['cafe']), { showBubbles: false, showMeetups: false, layersOnly: false }, 'picking 카페 no longer leaves bubbles and meetups on');
  assert.deepEqual(run(['bubble']), { showBubbles: true, showMeetups: false, layersOnly: true }, 'bubbles alone');
  assert.deepEqual(run(['bubble', 'meetups']), { showBubbles: true, showMeetups: true, layersOnly: true });
  assert.deepEqual(run(['meetups', 'dining']), { showBubbles: false, showMeetups: true, layersOnly: false });
});

test('a home link opens the map with a union of categories and ignores unknown ones', () => {
  const source = readFileSync(new URL('../src/app/map.tsx', import.meta.url), 'utf8');
  const filterStart = source.indexOf('const filters:'), filterEnd = source.indexOf('type Result = ', filterStart);
  const marker = 'useState<DiscoveryFilter[]>(', start = source.indexOf(marker) + marker.length, end = source.indexOf(');\n  // Chip taps filter the loaded city here', start);
  assert.ok(filterStart > 0 && start > marker.length && end > start);
  const exports = {};
  vm.runInNewContext(ts.transpileModule(`${source.slice(filterStart, filterEnd)}\nexports.initial = initialCategory => (${source.slice(start, end)})();`, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, TOP25_GOLD: '#F4CA78' });
  assert.deepEqual(Array.from(exports.initial('housing,used')), ['housing', 'used']);
  assert.deepEqual(Array.from(exports.initial('top25')), ['top25']);
  assert.deepEqual(Array.from(exports.initial('housing,unknown')), ['housing']);
  for (const value of ['all', '', undefined]) assert.deepEqual(Array.from(exports.initial(value)), []);
});
