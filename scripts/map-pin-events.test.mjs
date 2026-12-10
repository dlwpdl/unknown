import { EVENT_KINDS, PLACE_SUBCATEGORIES, mapPinEvent } from '../src/lib/discovery.ts';
import { SERVICE_MIDS } from '../src/lib/city-services.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration = readFileSync(new URL('../supabase/migrations/20261209150000_map_pin_events.sql', import.meta.url), 'utf8');
const map = readFileSync(new URL('../src/app/map.tsx', import.meta.url), 'utf8');

test('map pins name their kind and target; other pins record nothing', () => {
  const items = [
    { id: 'place:vancouver:osm:node:1', source: 'place', sourceId: 'osm:node:1', cityId: 'vancouver', category: 'food', place: { id: 'osm:node:1', cityId: 'vancouver' } },
    { id: 'post:a', source: 'post', sourceId: '11111111-1111-1111-1111-111111111111', cityId: 'toronto', category: 'housing' },
    { id: 'post:b', source: 'post', sourceId: '22222222-2222-2222-2222-222222222222', cityId: 'toronto', category: 'used' },
    { id: 'post:c', source: 'post', sourceId: '33333333-3333-3333-3333-333333333333', cityId: 'toronto', category: 'cafe' },
    { id: 'event:x', source: 'event', sourceId: 'x', cityId: 'toronto', category: 'festival' },
  ];
  assert.deepEqual(mapPinEvent('svc:svc:vancouver:hair-1', items), { kind: 'business_pin', targetId: 'svc:vancouver:hair-1', cityId: 'vancouver' });
  assert.deepEqual(mapPinEvent('place:vancouver:osm:node:1', items), { kind: 'place_pin', targetId: 'osm:node:1', cityId: 'vancouver' });
  assert.deepEqual(mapPinEvent('post:a', items), { kind: 'housing_pin', targetId: items[1].sourceId, cityId: 'toronto' });
  assert.deepEqual(mapPinEvent('post:b', items), { kind: 'used_pin', targetId: items[2].sourceId, cityId: 'toronto' });
  for (const id of ['post:c', 'event:x', 'meetup:1', 'bubble:1', 'svc:bad', 'missing']) assert.equal(mapPinEvent(id, items), null, id);
  assert.match(map, /const pin = mapPinEvent\(id, items\);\n\s+if \(pin && \(isAuthed \|\| pin\.kind === 'business_pin'\)\) void recordProductEvent\(supabase, \{ \.\.\.pin, platform: Platform\.OS \}\)\.catch\(\(\) => \{\}\);/);
});

test('every map sub-chip has its own registered behavior id', () => {
  const ids = [...PLACE_SUBCATEGORIES.map(value => `place.${value.id}`), 'festival.all', ...Object.keys(EVENT_KINDS).map(id => `festival.${id}`),
    ...SERVICE_MIDS.flatMap(mid => [mid.id, ...mid.subs.map(sub => sub.id)]).map(id => `service.${id}`), 'market'];
  for (const id of ids) assert.ok(migration.includes(`('discovery.chip.${id}')`), id);
  for (const template of ['`discovery.chip.place.${option.id}`', "`discovery.chip.festival.${id ?? 'all'}`", '`discovery.chip.service.${id}`', "'discovery.chip.market'"])
    assert.ok(map.includes(`analyticsId: ${template}`), template);
  assert.doesNotMatch(map, /size: 32, analyticsId: 'discovery\.subcategory'/);
});

test('the server checks each pin kind against a real target', () => {
  for (const kind of ['place_pin', 'business_pin', 'housing_pin', 'used_pin']) assert.equal(migration.split(`'${kind}'`).length > 2, true, kind);
  assert.match(migration, /''business_call'',''business_pin''\) then/);
  assert.match(migration, /private\.city_place_catalog_place p/);
  assert.match(migration, /p\.status=''published'' and g\.slug=split_part\(p_kind,''_'',1\)/);
  assert.match(migration, /raise exception 'PRODUCT_EVENT_ANCHORS_CHANGED'/);
});
