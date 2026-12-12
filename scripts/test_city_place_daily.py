import hashlib
import importlib.util
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def implementation():
    path = ROOT / 'scripts/refresh-city-places.py'
    assert path.exists(), 'daily place collector is missing'
    spec = importlib.util.spec_from_file_location('city_place_daily', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

class DailyPlaces(unittest.TestCase):
    def test_regional_openverse_photos_keep_existing_flickr_identity_and_licence_guards(self):
        m = implementation(); seed, osm, now = self.fixture()
        seed['cities']['vancouver']['regionalPlaces'] = []
        row = dict(cityId='vancouver',placeId='osm:node:1',title='Fixture photo',artist='Fixture artist',discoveredVia='Openverse',license='CC BY-SA 2.0',licenseUrl='https://creativecommons.org/licenses/by-sa/2.0/',uri='https://live.staticflickr.com/5488/9577330885_201ecb9d5a_b.jpg',sourceUrl='https://www.flickr.com/photos/38601566@N00/9577330885',imageSha256='a'*64)
        seed['cities']['vancouver']['regionalPhotos'] = [row]
        self.assertEqual(m.build_catalog(seed,osm,now)['cities']['vancouver']['regionalPhotos'],[row])
        for key,value in [('uri','https://live.staticflickr.com/5488/9577330886_201ecb9d5a_b.jpg'),('licenseUrl','https://creativecommons.org/licenses/by/2.0/'),('sourceUrl','https://example.org/photos/38601566@N00/9577330885'),('uri',row['uri']+'?untrusted=1')]:
            bad = json.loads(json.dumps(seed)); bad['cities']['vancouver']['regionalPhotos'][0][key] = value
            with self.assertRaises(ValueError): m.build_catalog(bad,osm,now)

    def test_refused_overpass_falls_back_to_osm_api_by_id(self):
        m = implementation(); seed, _, now = self.fixture()
        way = dict(seed['cities']['vancouver']['places'][0], id='osm:way:7', name='Verified Park', category='places', latitude=49.3, longitude=-123.14, sourceUrl='https://www.openstreetmap.org/way/7')
        gone = dict(way, id='osm:node:9', name='Gone Cafe', sourceUrl='https://www.openstreetmap.org/node/9')
        seed['cities']['vancouver']['places'] += [way, gone]
        api = {'node': [dict(type='node', id=1, lat=49.281, lon=-123.121, tags=dict(name='Verified Cafe', opening_hours='Mo-Su 08:00-18:00')), dict(type='node', id=9, visible=False)],
               'way': [dict(type='way', id=7, nodes=[1, 2], tags=dict(name='Verified Park', leisure='park'))]}
        calls = []
        def fake(url, body, headers):
            calls.append(url)
            if 'overpass' in url: raise ConnectionRefusedError('refused')
            self.assertIsNone(body)
            return {'elements': api['node' if '/nodes.json' in url else 'way']}
        previous = {'cities': {'vancouver': {'places': [dict(way, latitude=49.31, longitude=-123.15)]}}}
        with patch.object(m, 'http', side_effect=fake):
            response = m.collect(seed, previous)
        self.assertEqual([u.split('?')[0] for u in calls[1:]], ['https://api.openstreetmap.org/api/0.6/nodes.json', 'https://api.openstreetmap.org/api/0.6/ways.json'])
        self.assertEqual([(e['type'], e['id']) for e in response['elements']], [('node', 1), ('way', 7)])
        seed['cities']['vancouver']['places'].remove(gone)  # keep the 80% completeness guard out of this check
        places = {p['id']: p for p in m.build_catalog(seed, response['elements'], now)['cities']['vancouver']['places']}
        self.assertEqual((places['osm:way:7']['latitude'], places['osm:way:7']['longitude']), (49.31, -123.15))  # the published pin wins over the seed
        self.assertEqual(places['osm:node:1']['openingHours'], 'Mo-Su 08:00-18:00')

    def test_today_guard_stops_before_seed_credentials_collection_or_publication(self):
        m = implementation()
        with tempfile.TemporaryDirectory() as target:
            with patch.object(sys, 'argv', ['refresh-city-places.py','--publish','--seed',str(Path(target)/'not-read.json'),'--output',target]), patch.object(m, 'current_catalog', return_value={'collectedAt':m.datetime.now(m.timezone.utc).isoformat()}), patch.object(m, 'operations_token') as credential, patch.object(m, 'collect') as collect, patch.object(m, 'publish') as publish:
                m.main()
            credential.assert_not_called(); collect.assert_not_called(); publish.assert_not_called()
            self.assertFalse((Path(target)/'attempt.json').exists())

    def test_timed_out_publication_is_read_back_once_and_never_retried(self):
        m = implementation(); seed, osm = self.publication_fixture(); written = {}
        def timed_out(payload, token):
            self.assertEqual(token, 'fixture-token'); written['payload'] = payload
            raise TimeoutError('fixture response lost after write')
        with tempfile.TemporaryDirectory() as target:
            path = Path(target)/'seed.json'; path.write_text(json.dumps(seed))
            with patch.object(sys, 'argv', ['refresh-city-places.py','--publish','--seed',str(path),'--output',target]), patch.object(m, 'current_catalog', side_effect=lambda:written.get('payload',seed)) as readback, patch.object(m, 'operations_token', return_value='fixture-token'), patch.object(m, 'collect', return_value={'elements':osm}), patch.object(m, 'publish', side_effect=timed_out) as publish:
                m.main()
            self.assertEqual(publish.call_count, 1); self.assertEqual(readback.call_count, 2)
            self.assertTrue((Path(target)/'attempt.json').exists())
            self.assertEqual(len(written['payload']['cities']['vancouver']['places']),200)

    def test_catalog_over_the_server_size_check_stops_before_the_attempt_marker(self):
        m = implementation(); seed, osm = self.publication_fixture()
        payload = m.build_catalog(json.loads(json.dumps(seed)), osm, '2026-11-11T12:10:00.123456+00:00')
        compact = len(json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode())
        spaced = len(json.dumps(payload, ensure_ascii=False, separators=(', ', ': ')).encode())
        self.assertGreater(spaced - compact, 1000)
        with tempfile.TemporaryDirectory() as target:
            path = Path(target)/'seed.json'; path.write_text(json.dumps(seed))
            # The compact file fits, but the server's jsonb::text count does not.
            with patch.object(m, 'CATALOG_DB_LIMIT', (compact + spaced) // 2), patch.object(sys, 'argv', ['refresh-city-places.py','--publish','--seed',str(path),'--output',target]), \
                 patch.object(m, 'current_catalog', return_value=seed), patch.object(m, 'operations_token', return_value='fixture-token'), \
                 patch.object(m, 'collect', return_value={'elements':osm}), patch.object(m, 'publish') as publish:
                with self.assertRaisesRegex(ValueError, 'PLACE_CATALOG_TOO_LARGE'): m.main()
            publish.assert_not_called()
            self.assertFalse((Path(target)/'attempt.json').exists(), 'a later retry that day must not be blocked')

    def test_newer_seed_omission_preserves_prior_regional_fields_without_enlarging_legacy_arrays(self):
        m = implementation(); previous, osm = self.publication_fixture()
        seed = json.loads(json.dumps(previous)); seed['selectionRevision'] += 1
        del seed['cities']['vancouver']['regionalPlaces']; del seed['cities']['vancouver']['regionalPhotos']
        with tempfile.TemporaryDirectory() as target:
            path = Path(target)/'seed.json'; path.write_text(json.dumps(seed))
            with patch.object(sys, 'argv', ['refresh-city-places.py','--seed',str(path),'--output',target]), patch.object(m, 'current_catalog', return_value=previous), patch.object(m, 'collect', return_value={'elements':osm}) as collect:
                m.main()
            admitted = collect.call_args.args[0]['cities']['vancouver']
            self.assertEqual(admitted['regionalPlaces'], previous['cities']['vancouver']['regionalPlaces'])
            payload = json.loads(next(Path(target).glob('catalog-*.json')).read_text())
            self.assertEqual(len(payload['cities']['vancouver']['places']), 200)
            self.assertEqual(len(payload['cities']['vancouver']['regionalPlaces']), len(previous['cities']['vancouver']['regionalPlaces']))
            self.assertEqual(payload['cities']['vancouver']['regionalPhotos'], previous['cities']['vancouver']['regionalPhotos'])
        seed['cities']['vancouver']['regionalPlaces'] = []
        seed['cities']['vancouver']['regionalPhotos'] = []
        self.assertEqual(m.build_catalog(seed, [row for row in osm if f"osm:{row['type']}:{row['id']}" not in {p['id'] for p in previous['cities']['vancouver']['regionalPlaces']}], '2026-10-24T00:00:00Z')['cities']['vancouver']['regionalPlaces'], [])

    def test_daily_refresh_keeps_the_loaded_services_of_the_published_catalog(self):
        m = implementation(); previous, osm = self.publication_fixture()
        services = [dict(id='svc:fixture', name='Fixture wax', mid='beauty', subs=['waxing'], checkedAt='2026-12-07T00:00:00Z', prices=[])]
        previous['cities']['vancouver']['services'] = services
        seed = json.loads(json.dumps(previous)); seed['selectionRevision'] += 1; del seed['cities']['vancouver']['services']
        with tempfile.TemporaryDirectory() as target:
            path = Path(target)/'seed.json'; path.write_text(json.dumps(seed))
            with patch.object(sys, 'argv', ['refresh-city-places.py','--seed',str(path),'--output',target]), patch.object(m, 'current_catalog', return_value=previous), patch.object(m, 'collect', return_value={'elements':osm}):
                m.main()
            payload = json.loads(next(Path(target).glob('catalog-*.json')).read_text())
            self.assertEqual(payload['cities']['vancouver']['services'], services)
            self.assertNotIn('services', payload['cities']['toronto'])
        bad = json.loads(json.dumps(previous)); bad['cities']['vancouver']['services'] = {'not': 'a list'}
        with self.assertRaises(ValueError): m.build_catalog(bad, osm, '2026-10-24T00:00:00Z')

    def test_service_ids_stay_when_an_address_is_fixed(self):
        spec = importlib.util.spec_from_file_location('publish_city_services', ROOT/'scripts/publish-city-services.py')
        loader = importlib.util.module_from_spec(spec); spec.loader.exec_module(loader)
        before = [dict(id='svc:vancouver:hive-1', name='Hive', website='https://www.hive.example/'), dict(id='svc:vancouver:chain-a', name='Chain A', website='https://chain.example'),
                  dict(id='svc:vancouver:chain-b', name='Chain B', website='https://chain.example'), dict(id='svc:vancouver:solo-1', name='Solo', website='https://old.example')]
        services = [dict(id='svc:vancouver:hive-new', name='Hive', website='https://hive.example'), dict(id='svc:vancouver:chain-b-new', name='Chain B', website='https://chain.example'),
                    dict(id='svc:vancouver:solo-new', name='Solo', website='https://new.example'), dict(id='svc:vancouver:fresh', name='Fresh')]
        self.assertEqual(loader.keep_ids(services, before), 3)
        self.assertEqual([s['id'] for s in services], ['svc:vancouver:hive-1', 'svc:vancouver:chain-b', 'svc:vancouver:solo-1', 'svc:vancouver:fresh'])
        self.assertEqual(loader.keep_ids([dict(id='x', name='New')], None), 0)

    def test_service_loader_keeps_what_the_app_reads_and_publishes_only_the_services_field(self):
        spec = importlib.util.spec_from_file_location('publish_city_services', ROOT/'scripts/publish-city-services.py')
        loader = importlib.util.module_from_spec(spec); spec.loader.exec_module(loader)
        price = dict(item='Underarm', itemKo='겨드랑이', price=25, unit='per_service', type='fixed', tax='별도(+tax)', quote='Underarm $25', sourceUrl='https://wax.example/prices', observedAt='2026-12-07T00:00:00Z')
        rows = [dict(cityId='vancouver', mid='beauty', sub=['waxing', 'plumbing'], name='Wax', address=None, serviceArea='Burnaby 출장', website='https://wax.example', bookingUrl=None, chain=False, korean=True, priceStatus='some',
                     prices=[price, dict(price, item='Legs', tax='미표시', priceSource='community_business_post', sub='waxing'), dict(price, item='Bad', sourceUrl='javascript:alert(1)')], evidence=dict(checkedAt='2026-12-07T00:00:00Z', robots='ok')),
                dict(cityId='vancouver', mid='beauty', sub=['plumbing'], name='Wrong sub', prices=[], evidence=dict(checkedAt='2026-12-07T00:00:00Z')),
                dict(cityId='vancouver', mid='pet', sub=['grooming'], name='Groom', address='1 Main St', priceStatus='quote_only', prices=[], evidence=dict(checkedAt='2026-12-07T00:00:00Z'))]
        services, dropped = loader.convert(rows, loader.taxonomy())
        self.assertEqual(dropped, ['Wax: Bad', 'Wrong sub'])
        wax, groom = services
        self.assertEqual((wax['subs'], wax['area'], wax['korean'], 'address' in wax, 'chain' in wax), (['waxing'], 'Burnaby 출장', True, False, False))
        self.assertEqual([(p['item'], p.get('tax'), p.get('source'), p.get('sub')) for p in wax['prices']], [('Underarm', 'extra', None, None), ('Legs', None, 'post', 'waxing')])
        self.assertNotIn('quote', wax['prices'][0]); self.assertNotIn('evidence', wax)
        self.assertEqual((groom['quoteOnly'], groom['prices']), (True, []))
        self.assertEqual([loader.tax(v) for v in ['포함', '세금 추가 없음', 'GST 5%, PST 없음', '별도', '미표시']], ['included', 'included', 'extra', 'extra', None])
        sent = []
        with patch.object(loader.refresh, 'http', side_effect=lambda url, body, headers: sent.append(json.loads(body)['query'])), patch.object(loader.refresh, 'PUBLISH_PART', 100):
            loader.publish('vancouver', services, '2026-12-07T11:11:46Z', 'fixture-token')
        body = json.dumps(services, ensure_ascii=False, sort_keys=True, separators=(',', ':')); tag = '$svc_' + hashlib.sha256(body.encode()).hexdigest()[:16] + '$'
        self.assertGreater(len(sent), 2)  # sent in parts, joined in order, then published once
        self.assertEqual(''.join(q.split(tag)[1] for q in sent[:-1]), body)
        self.assertIn("jsonb_set(payload,'{cities,vancouver,services}'", sent[-1])
        self.assertIn("payload->>'collectedAt'='2026-12-07T11:11:46Z'", sent[-1])
        self.assertIn(hashlib.sha256(body.encode()).hexdigest(), sent[-1])
        with self.assertRaises(ValueError): loader.publish('vancouver', services, "x' or true --", 'fixture-token')

    def publication_fixture(self):
        seed, _, _ = self.fixture()
        seed.update(selectionRevision=25, collectedAt='2026-10-21T00:00:00Z')
        city = seed['cities']['vancouver']; place = city['places'][0]
        city['places'] = [dict(place, id=f'osm:node:{i}', name=f'Fixture place {i}',
                              sourceUrl=f'https://www.openstreetmap.org/node/{i}') for i in range(1, 201)]
        regional = dict(place, id='osm:node:201', name='Fixture regional park',
                        address='Real Street, Coquitlam, BC, Canada', sourceUrl='https://www.openstreetmap.org/node/201')
        city['regionalPlaces'] = [regional]
        city['regionalPhotos'] = [dict(self.optional_photo(), placeId=regional['id'])]
        # Retain the supported-city contract without depending on bundled Vancouver size/revision.
        seed['cities'] = {**json.loads((ROOT/'src/lib/city-places.catalog.json').read_text())['cities'], 'vancouver':city}
        facts = {p['id']:p for data in seed['cities'].values() for p in [*data['places'], *data.get('regionalPlaces', [])]}
        osm = [dict(type=p['id'].split(':')[1], id=int(p['id'].split(':')[2]),
                    center={'lat':p['latitude'],'lon':p['longitude']}, tags={'name':p['name']}) for p in facts.values()]
        return seed, osm

    def test_regional_extension_is_collected_validated_and_preserves_real_municipality(self):
        m = implementation(); seed, osm, now = self.fixture()
        regional = dict(seed['cities']['vancouver']['places'][0], id='osm:node:2', name='Regional Park', address='123 Real Street, Coquitlam, BC, Canada', sourceUrl='https://www.openstreetmap.org/node/2')
        city = seed['cities']['vancouver']; city['regionalPlaces'] = [regional]
        city['regionalPhotos'] = [dict(cityId='vancouver', placeId=regional['id'], artist='Fixture artist', imageSha256='a'*64, license='CC BY-SA 4.0', uri='https://upload.wikimedia.org/wikipedia/commons/a/ab/Fixture.jpg', sourceUrl='https://commons.wikimedia.org/wiki/File:Fixture.jpg', licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/')]
        osm += [dict(type='node', id=2, lat=49.3, lon=-122.8, tags={'name':'Regional Park','addr:street':'Real Street','addr:housenumber':'123'})]
        with patch.object(m, 'http', return_value={'elements':osm}) as request:
            m.collect(seed)
            self.assertIn('node%28id%3A1%2C2%29', request.call_args.args[1].decode())
        result = m.build_catalog(seed, osm, now)['cities']['vancouver']
        self.assertEqual(len(result['places']), 1)
        self.assertEqual(result['regionalPlaces'][0]['address'], regional['address'])
        self.assertEqual(result['regionalPlaces'][0]['latitude'], 49.3)
        self.assertEqual(result['regionalPhotos'], city['regionalPhotos'])
        self.assertEqual(city['places'][0]['id'], 'osm:node:1')
        for field, value in [('cityId', 'toronto'), ('latitude', float('nan')), ('sourceUrl', 'https://example.org/forged')]:
            bad = json.loads(json.dumps(seed)); bad['cities']['vancouver']['regionalPlaces'][0][field] = value
            with self.assertRaises(ValueError): m.build_catalog(bad, osm, now)
        bad = json.loads(json.dumps(seed)); bad['cities']['vancouver']['regionalPhotos'][0]['license'] = 'Unverified'
        with self.assertRaises(ValueError): m.build_catalog(bad, osm, now)
        closed = json.loads(json.dumps(osm)); closed[-1]['tags']['closed'] = 'yes'
        removed = m.build_catalog(seed, closed, now)['cities']['vancouver']
        self.assertEqual(removed['regionalPlaces'], [])
        self.assertEqual(removed['regionalPhotos'], [])

    def test_price_level_and_sub_filters_pass_through_with_the_app_checks(self):
        m = implementation(); seed, osm, now = self.fixture()
        seed['cities']['vancouver']['places'][0].update(priceLevel=2, subcategories=['lunch', 'date'])
        place = m.build_catalog(seed, osm, now)['cities']['vancouver']['places'][0]
        self.assertEqual((place['priceLevel'], place['subcategories']), (2, ['lunch', 'date']))
        plain = json.loads(json.dumps(seed)); plain['cities']['vancouver']['places'][0].pop('priceLevel'); plain['cities']['vancouver']['places'][0].pop('subcategories')
        self.assertNotIn('priceLevel', m.build_catalog(plain, osm, now)['cities']['vancouver']['places'][0], 'absent stays absent, never guessed')
        for patch_value in [dict(priceLevel=0), dict(priceLevel=5), dict(priceLevel=True), dict(priceLevel='2'), dict(priceLevel=2.5),
                            dict(subcategories='lunch'), dict(subcategories=['x'] * 2), dict(subcategories=[str(i) for i in range(13)]), dict(subcategories=['x' * 41]), dict(subcategories=['']), dict(subcategories=['a\nb']), dict(subcategories=[3])]:
            bad = json.loads(json.dumps(seed)); bad['cities']['vancouver']['places'][0].update(patch_value)
            with self.assertRaises(ValueError, msg=str(patch_value)): m.build_catalog(bad, osm, now)

    def test_opened_and_hot_states_pass_through_with_the_app_checks(self):
        m = implementation(); seed, osm, now = self.fixture()
        opened, hot = dict(on='2026-10-01', sourceUrl='https://example.org/opening'), dict(since='2026-11-01', sourceUrl='https://example.org/hot', sourceName='Example Eats')
        seed['cities']['vancouver']['places'][0].update(opened=opened, hot=hot)
        place = m.build_catalog(seed, osm, now)['cities']['vancouver']['places'][0]
        self.assertEqual((place['opened'], place['hot']), (opened, hot))
        plain = json.loads(json.dumps(seed)); plain['cities']['vancouver']['places'][0].pop('opened'); plain['cities']['vancouver']['places'][0].pop('hot')
        self.assertFalse({'opened', 'hot'} & set(m.build_catalog(plain, osm, now)['cities']['vancouver']['places'][0]), 'absent stays absent, never guessed')
        for patch_value in [dict(opened='2026-10-01'), dict(opened=dict(opened, on='2026-02-30')), dict(opened=dict(opened, on='10/01/2026')), dict(opened=dict(opened, sourceUrl='http://example.org')),
                            dict(opened=dict(opened, note='x')), dict(hot=dict(hot, sourceName='')), dict(hot=dict(hot, sourceName='  ')), dict(hot=dict(hot, sourceName='x' * 81)), dict(hot={k: v for k, v in hot.items() if k != 'sourceName'})]:
            bad = json.loads(json.dumps(seed)); bad['cities']['vancouver']['places'][0].update(patch_value)
            with self.assertRaises(ValueError, msg=str(patch_value)): m.build_catalog(bad, osm, now)

    def test_extra_places_carry_picks_and_photos_past_the_legacy_200_without_touching_base_arrays(self):
        m = implementation(); seed, osm, now = self.fixture()
        city = seed['cities']['vancouver']
        bar = dict(city['places'][0], id='osm:node:3', name='Fixture Bar', category='food', nightlife=True, address='1 Bar St', sourceUrl='https://www.openstreetmap.org/node/3')
        city['extraPlaces'] = [bar]
        city['extraRecommendations'] = [dict(placeId=bar['id'], reason='Neon-lit bar counter', reasonEn='Neon-lit counter', sourceUrl='https://example.org/bar', verifiedAt='2026-10-17T10:00:00Z')]
        city['extraPhotos'] = [dict(cityId='vancouver', placeId=bar['id'], artist='Fixture Bar', imageSha256='b'*64, license='Business-provided photo', discoveredVia='Business site', uri='https://example.org/bar.jpg', sourceUrl='https://example.org/bar', licenseUrl='https://example.org/bar')]
        osm = osm + [dict(type='node', id=3, lat=49.29, lon=-123.1, tags={'name':'Fixture Bar','amenity':'bar'})]
        with patch.object(m, 'http', return_value={'elements':osm}) as request:
            m.collect(seed)
            self.assertIn('node%28id%3A1%2C3%29', request.call_args.args[1].decode())
        result = m.build_catalog(seed, osm, now)['cities']['vancouver']
        self.assertEqual([p['id'] for p in result['places']], ['osm:node:1'])
        self.assertEqual(result['extraPlaces'][0]['nightlife'], True)
        self.assertEqual(result['extraRecommendations'][0]['reasonEn'], 'Neon-lit counter')
        self.assertEqual(result['extraPhotos'], city['extraPhotos'])
        dup = json.loads(json.dumps(seed)); dup['cities']['vancouver']['extraPlaces'].append(dict(city['places'][0]))
        self.assertEqual([p['id'] for p in m.build_catalog(dup, osm, now)['cities']['vancouver']['extraPlaces']], ['osm:node:3'])
        for mutate in [lambda c: c['extraRecommendations'][0].update(placeId='osm:node:1'),
                       lambda c: c['extraPhotos'][0].update(placeId='osm:node:1'),
                       lambda c: c.update(extraPlaces=[dict(bar, id=f'osm:node:{i}', sourceUrl=f'https://www.openstreetmap.org/node/{i}') for i in range(10, 311)])]:
            bad = json.loads(json.dumps(seed)); mutate(bad['cities']['vancouver'])
            with self.assertRaises(ValueError): m.build_catalog(bad, osm, now)
        closed = json.loads(json.dumps(osm)); closed[-1]['tags']['closed'] = 'yes'
        removed = m.build_catalog(seed, closed, now)['cities']['vancouver']
        self.assertEqual((removed['extraPlaces'], removed['extraRecommendations'], removed['extraPhotos']), ([], [], []))

    def test_more_places_carry_picks_photos_and_osm_facts_up_to_5000_a_city(self):
        m = implementation(); seed, osm, now = self.fixture()
        city = seed['cities']['vancouver']
        bar = dict(city['places'][0], id='osm:node:3', name='Fixture Bar', category='food', nightlife=True, address='1 Bar St', sourceUrl='https://www.openstreetmap.org/node/3')
        cafe = dict(city['places'][0], id='osm:node:4', name='Fixture Corner', subcategories=['bakery'], priceLevel=1, sourceUrl='https://www.openstreetmap.org/node/4')
        pick = lambda ident: dict(placeId=ident, reason='Window seats', reasonEn='Window seats', sourceUrl='https://example.org/corner', verifiedAt='2026-10-17T10:00:00Z')
        city.update(extraPlaces=[bar], extraRecommendations=[pick(bar['id'])], morePlaces=[cafe, dict(bar)], moreRecommendations=[pick(cafe['id']), pick(bar['id'])],
                    morePhotos=[dict(cityId='vancouver', placeId=cafe['id'], artist='Fixture Corner', imageSha256='c'*64, license='Business-provided photo', discoveredVia='Business site', uri='https://example.org/corner.jpg', sourceUrl='https://example.org/corner', licenseUrl='https://example.org/corner')])
        osm = osm + [dict(type='node', id=3, lat=49.29, lon=-123.1, tags={'name':'Fixture Bar'}),
                     dict(type='node', id=4, lat=49.3, lon=-123.11, tags={'name':'Fixture Corner', 'opening_hours':'Mo-Su 07:00-15:00', 'addr:street':'Main St', 'addr:housenumber':'4'})]
        with patch.object(m, 'http', return_value={'elements':osm}) as request:
            m.collect(seed)
            self.assertIn('node%28id%3A1%2C3%2C4%29', request.call_args.args[1].decode())
        result = m.build_catalog(seed, osm, now)['cities']['vancouver']
        self.assertEqual(([p['id'] for p in result['places']], [p['id'] for p in result['extraPlaces']]), (['osm:node:1'], ['osm:node:3']))
        # A copy of an extra place leaves morePlaces with its pick: the app rejects a catalog that lists one place twice.
        self.assertEqual([p['id'] for p in result['morePlaces']], ['osm:node:4'])
        self.assertEqual([p['placeId'] for p in result['moreRecommendations']], ['osm:node:4'])
        self.assertEqual(result['morePhotos'], city['morePhotos'])
        more = result['morePlaces'][0]
        self.assertEqual((more['latitude'], more['openingHours'], more['address'], more['subcategories'], more['priceLevel']), (49.3, 'Mo-Su 07:00-15:00', '4 Main St', ['bakery'], 1))
        for mutate in [lambda c: c['moreRecommendations'][0].update(placeId='osm:node:1'),
                       lambda c: c['morePhotos'][0].update(placeId='osm:node:1'),
                       lambda c: c['morePlaces'].append(dict(cafe)),
                       lambda c: c.update(morePlaces=[dict(cafe, id=f'osm:node:{i}', sourceUrl=f'https://www.openstreetmap.org/node/{i}') for i in range(10, 4511)])]:
            bad = json.loads(json.dumps(seed)); mutate(bad['cities']['vancouver'])
            with self.assertRaises(ValueError): m.build_catalog(bad, osm, now)
        closed = json.loads(json.dumps(osm)); closed[-1]['tags']['closed'] = 'yes'
        removed = m.build_catalog(seed, closed, now)['cities']['vancouver']
        self.assertEqual((removed['morePlaces'], removed['moreRecommendations'], removed['morePhotos']), ([], [], []))

    def test_osm_phone_and_instagram_reach_the_catalog_only_in_the_app_shape(self):
        m = implementation(); seed, osm, now = self.fixture()
        osm[0]['tags'].update({'phone': '+1 604-555-0100;+1 604-555-0199', 'contact:instagram': 'https://www.instagram.com/Verified.Cafe/?hl=en'})
        place = m.build_catalog(seed, osm, now)['cities']['vancouver']['places'][0]
        self.assertEqual((place['phone'], place['instagram']), ('+1 604-555-0100', 'https://www.instagram.com/verified.cafe/'))
        self.assertEqual([m.osm_instagram(v) for v in ['@cafe_1', 'cafe_1', 'instagram.com/reel', 'https://evil.example/cafe', 'a..b', None]],
                         ['https://www.instagram.com/cafe_1/', 'https://www.instagram.com/cafe_1/', None, None, None, None])
        self.assertEqual([m.osm_phone(v) for v in ['604-555-0100', '12345', 'call us', 'x' * 41]], ['604-555-0100', None, None, None])
        osm[0]['tags'] = dict(name='Verified Cafe', amenity='cafe')
        self.assertNotIn('phone', m.build_catalog(seed, osm, now)['cities']['vancouver']['places'][0])

    def fixture(self):
        now = '2026-10-18T01:00:00+00:00'
        place = dict(id='osm:node:1', cityId='vancouver', name='Verified Cafe', category='cafe', latitude=49.28, longitude=-123.12, address='Address', sourceUrl='https://www.openstreetmap.org/node/1')
        seed = dict(recommendationTheme='photo-spots', cities={'vancouver':dict(coverage='municipal-boundary', places=[place], recommendations=[dict(placeId=place['id'], reason='Source-checked photo setting', sourceUrl='https://example.org/venue', verifiedAt='2026-10-17T10:00:00Z')])})
        osm = [dict(type='node', id=1, lat=49.28, lon=-123.12, tags=dict(name='Verified Cafe', amenity='cafe', opening_hours='Mo-Su 09:00-17:00'))]
        return seed, osm, now

    def provider_rows(self, seed):
        place = next(iter(seed['cities'].values()))['places'][0]
        return [dict(cityId=place['cityId'], placeId=place['id'], placeName=place['name'],
                     provider='Google', score=4.7, scale=5, count=120, via='Wanderlog',
                     sourceUrl='https://wanderlog.com/place/details/123', checkedAt='2026-10-17T10:00:00Z')]

    def test_refresh_keeps_source_review_date_and_exact_identity(self):
        m = implementation(); seed, osm, now = self.fixture()
        data = m.build_catalog(seed, osm, now)
        self.assertEqual(data['cities']['vancouver']['places'][0]['id'], 'osm:node:1')
        self.assertEqual(data['cities']['vancouver']['places'][0]['openingHours'], 'Mo-Su 09:00-17:00')
        self.assertEqual(data['cities']['vancouver']['recommendations'][0]['verifiedAt'], seed['cities']['vancouver']['recommendations'][0]['verifiedAt'])
        self.assertEqual(data['collectedAt'], now)
        self.assertEqual(data.get('recommendationTheme'), 'photo-spots')

    def test_daily_refresh_preserves_the_reselected_editorial_revision_and_order(self):
        m = implementation(); seed, osm, now = self.fixture()
        seed['selectionRevision'] = 2
        result = m.build_catalog(seed, osm, now)
        self.assertEqual(result.get('selectionRevision'), 2)
        self.assertEqual(result['cities']['vancouver']['recommendations'], seed['cities']['vancouver']['recommendations'])
        for revision in [-1, 2.5, True]:
            seed['selectionRevision'] = revision
            with self.assertRaisesRegex(ValueError, 'INVALID_SELECTION_REVISION'):
                m.build_catalog(seed, osm, now)

    def test_fifty_distinct_reviewed_places_survive_refresh_but_fifty_one_is_rejected(self):
        m = implementation()
        for count in [50, 51]:
            seed, _, now = self.fixture()
            city = seed['cities']['vancouver']
            place, pick = city['places'][0], city['recommendations'][0]
            city['places'] = [dict(place, id=f'osm:node:{i}', name=f'Fixture photo place {i}',
                                  sourceUrl=f'https://www.openstreetmap.org/node/{i}') for i in range(1, count + 1)]
            city['recommendations'] = [dict(pick, placeId=p['id']) for p in city['places']]
            osm = [dict(type='node', id=i, lat=49.28, lon=-123.12,
                        tags={'name': f'Fixture photo place {i}', 'tourism': 'attraction'}) for i in range(1, count + 1)]
            if count == 51:
                with self.assertRaisesRegex(ValueError, 'CITY_RECOMMENDATIONS_NOT_VERIFIED'):
                    m.build_catalog(seed, osm, now)
            else:
                result = m.build_catalog(seed, osm, now)['cities']['vancouver']
                self.assertEqual([p['id'] for p in result['places']], [p['id'] for p in city['places']])
                self.assertEqual(result['recommendations'], city['recommendations'])

    def test_dining_bank_preserves_51_to_200_reviewed_branches_without_truncation(self):
        m = implementation()
        for count in [51, 200]:
            with self.subTest(count=count):
                seed, _, now = self.fixture()
                city = seed['cities']['vancouver']
                place, pick = city['places'][0], city['recommendations'][0]
                city['places'] = [dict(place, id=f'osm:node:{i}', name=f'Verified branch {i}',
                                      category='cafe' if i % 2 else 'food',
                                      sourceUrl=f'https://www.openstreetmap.org/node/{i}') for i in range(1, count + 1)]
                city['recommendations'] = [dict(pick, placeId=p['id']) for p in city['places'][:50]]
                city['diningRecommendations'] = [dict(pick, placeId=p['id']) for p in city['places']]
                seed['externalRatings'] = self.provider_rows(seed)
                osm = [dict(type='node', id=i, lat=49.28, lon=-123.12,
                            tags={'name': f'Verified branch {i}', 'amenity': 'cafe' if i % 2 else 'restaurant'}) for i in range(1, count + 1)]
                try:
                    result = m.build_catalog(seed, osm, now)
                except ValueError as error:
                    self.fail(f'Valid {count}-branch dining bank was rejected: {error}')
                self.assertEqual(result['cities']['vancouver']['diningRecommendations'], city['diningRecommendations'])
                self.assertEqual(result['cities']['vancouver']['recommendations'], city['recommendations'])
                self.assertEqual(result['externalRatings'], seed['externalRatings'])
                self.assertEqual([p['id'] for p in result['cities']['vancouver']['places']], [p['id'] for p in city['places']])
                osm[0]['tags']['disused'] = 'yes'
                refreshed = m.build_catalog(seed, osm, now)['cities']['vancouver']
                self.assertEqual(refreshed['diningRecommendations'], city['diningRecommendations'][1:])
                self.assertEqual(len(refreshed['places']), count)
                city['diningRecommendations'] += [dict(pick, placeId=city['places'][0]['id'])] * (201 - count)
                with self.assertRaisesRegex(ValueError, 'CITY_RECOMMENDATIONS_NOT_VERIFIED'):
                    m.build_catalog(seed, osm, now)

    def test_general_business_seed_cannot_publish_as_photo_recommendations(self):
        m = implementation(); seed, osm, now = self.fixture()
        seed.pop('recommendationTheme')
        with self.assertRaisesRegex(ValueError, 'PHOTO_SELECTION_REQUIRED'):
            m.build_catalog(seed, osm, now)

    def test_legacy_seed_does_not_spend_the_daily_collection(self):
        m = implementation(); seed = json.loads((ROOT/'src/lib/city-places.catalog.json').read_text())
        seed.pop('recommendationTheme')
        osm = [dict(type=p['id'].split(':')[1], id=int(p['id'].split(':')[2]), lat=p['latitude'], lon=p['longitude'], tags={'name':p['name']}) for city in seed['cities'].values() for p in city['places']]
        with tempfile.TemporaryDirectory() as target:
            path = Path(target)/'legacy.json'; path.write_text(json.dumps(seed))
            with patch.object(sys,'argv',['refresh-city-places.py','--seed',str(path),'--output',target]), patch.object(m,'current_catalog',return_value=None), patch.object(m,'collect',return_value={'elements':osm}) as collect:
                with self.assertRaisesRegex(ValueError, 'PHOTO_SELECTION_REQUIRED'):
                    m.main()
                collect.assert_not_called()

    def test_closed_private_and_renamed_places_leave_recommendations_but_keep_archived_links(self):
        m = implementation()
        for patch in [dict(disused='yes'), dict(access='private'), dict(name='Different Business')]:
            seed, osm, now = self.fixture(); osm[0]['tags'].update(patch)
            city = m.build_catalog(seed, osm, now)['cities']['vancouver']
            self.assertEqual(city['recommendations'], [])
            self.assertEqual(city['places'][0]['id'], 'osm:node:1')

    def test_reviewed_bridge_name_is_not_mistaken_for_a_renamed_road(self):
        m = implementation(); seed, osm, now = self.fixture()
        seed['cities']['vancouver']['places'][0]['name'] = 'Broadway Bridge'
        osm[0]['tags'] = {'name': 'Broadway Avenue', 'bridge': 'yes', 'bridge:name': 'Broadway Bridge'}
        city = m.build_catalog(seed, osm, now)['cities']['vancouver']
        self.assertEqual(len(city['recommendations']), 1)
        osm[0]['tags'].pop('bridge:name')
        self.assertEqual(m.build_catalog(seed, osm, now)['cities']['vancouver']['recommendations'], [])

    def test_invalid_or_empty_upstream_is_not_a_new_verified_snapshot(self):
        m = implementation(); seed, osm, now = self.fixture()
        with self.assertRaises(ValueError): m.build_catalog(seed, [], now)
        osm[0]['lat'] = float('nan')
        with self.assertRaises(ValueError): m.build_catalog(seed, osm, now)

    def test_foreign_identity_and_unsafe_recommendation_source_are_rejected(self):
        m = implementation()
        for change in [lambda c: c['places'][0].update(cityId='toronto'), lambda c: c['recommendations'][0].update(sourceUrl='javascript:alert(1)')]:
            seed, osm, now = self.fixture(); change(seed['cities']['vancouver'])
            with self.assertRaises(ValueError): m.build_catalog(seed, osm, now)

    def test_duplicate_or_unrequested_osm_rows_cannot_count_as_complete_collection(self):
        m = implementation()
        for malformed in ['duplicate','unrequested']:
            seed, osm, now = self.fixture()
            if malformed == 'duplicate': osm.append(dict(osm[0]))
            else: osm[0]['id'] = 999
            with self.assertRaises(ValueError): m.build_catalog(seed, osm, now)

    def test_missing_credentials_do_not_collect_or_leave_a_submission_marker(self):
        m = implementation()
        seed = json.loads((ROOT/'src/lib/city-places.catalog.json').read_text())
        elements = [dict(type=p['id'].split(':')[1], id=int(p['id'].split(':')[2]),lat=p['latitude'],lon=p['longitude'],tags={'name':p['name']}) for c in seed['cities'].values() for p in c['places']]
        with tempfile.TemporaryDirectory() as target, patch.object(sys,'argv',['refresh-city-places.py','--publish','--output',target]), patch.object(m,'current_catalog',return_value=None), patch.object(m,'collect',return_value={'elements':elements}) as collect, patch.object(m.subprocess,'run',return_value=SimpleNamespace(returncode=1,stdout='')):
            with self.assertRaises(ValueError): m.main()
            self.assertFalse((Path(target)/'attempt.json').exists())
            collect.assert_not_called()

    def test_daily_refresh_retains_verified_dining_photo_and_provider_metadata(self):
        m = implementation(); seed, osm, now = self.fixture()
        seed['cities']['vancouver']['diningRecommendations'] = seed['cities']['vancouver']['recommendations']
        seed['photoCatalog'] = {'cities': {'vancouver': [dict(placeId='osm:node:1', cityId='vancouver', uri='https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Fixture.jpg/960px-Fixture.jpg', sourceUrl='https://commons.wikimedia.org/wiki/File:Fixture.jpg', artist='Fixture photographer', license='CC BY 4.0', licenseUrl='https://creativecommons.org/licenses/by/4.0/', imageSha256='a'*64)]}}
        seed['externalRatings'] = [dict(cityId='vancouver', placeId='osm:node:1', placeName='Verified Cafe', provider='Google', score=4.7, scale=5, count=120, via='Wanderlog', sourceUrl='https://wanderlog.com/place/details/123', checkedAt='2026-10-17T10:00:00Z')]
        result = m.build_catalog(seed, osm, now)
        self.assertEqual(result['cities']['vancouver'].get('diningRecommendations'), seed['cities']['vancouver']['diningRecommendations'])
        self.assertEqual(result.get('photoCatalog'), seed['photoCatalog'])
        self.assertEqual(result.get('externalRatings'), seed['externalRatings'])
        osm[0]['tags']['disused'] = 'yes'
        self.assertEqual(m.build_catalog(seed, osm, now)['cities']['vancouver']['diningRecommendations'], [])

    def test_non_dining_supplement_and_unknown_photo_or_rating_identity_are_rejected(self):
        m = implementation()
        for kind in ['category', 'photo', 'rating']:
            seed, osm, now = self.fixture()
            if kind == 'category':
                seed['cities']['vancouver']['places'][0]['category'] = 'places'
                seed['cities']['vancouver']['diningRecommendations'] = seed['cities']['vancouver']['recommendations']
            elif kind == 'photo': seed['photoCatalog'] = {'cities': {'vancouver': [{'cityId':'vancouver','placeId':'osm:node:999'}]}}
            else: seed['externalRatings'] = [{'cityId':'vancouver','placeId':'osm:node:999'}]
            with self.assertRaises(ValueError): m.build_catalog(seed, osm, now)

    def test_old_seed_keeps_already_saved_server_photo_rating_and_newer_editorial_revision(self):
        m = implementation(); seed = json.loads((ROOT/'src/lib/city-places.catalog.json').read_text())
        previous = json.loads(json.dumps(seed)); previous['collectedAt']='2026-10-18T01:00:00Z'; previous['selectionRevision'] = seed.get('selectionRevision',0) + 1
        previous['photoCatalog']=json.loads((ROOT/'src/lib/city-places.photos.json').read_text())
        previous['externalRatings']=self.provider_rows(seed)
        osm = [dict(type=p['id'].split(':')[1],id=int(p['id'].split(':')[2]),lat=p['latitude'],lon=p['longitude'],tags={'name':p['name']}) for city in seed['cities'].values() for p in city['places']]
        with tempfile.TemporaryDirectory() as target:
            path=Path(target)/'seed.json';path.write_text(json.dumps(seed))
            with patch.object(sys,'argv',['refresh-city-places.py','--seed',str(path),'--output',target]), patch.object(m,'current_catalog',return_value=previous), patch.object(m,'collect',return_value={'elements':osm}):m.main()
            result=json.loads(next(Path(target).glob('catalog-*.json')).read_text())
            self.assertEqual(result.get('selectionRevision'),previous['selectionRevision'])
            self.assertEqual(result.get('photoCatalog'),previous['photoCatalog'])
            self.assertEqual(result.get('externalRatings'),previous['externalRatings'])

    def test_same_revision_newer_server_enrichment_wins_over_an_older_seed(self):
        m = implementation(); seed = json.loads((ROOT/'src/lib/city-places.catalog.json').read_text())
        seed['collectedAt']='2026-10-16T01:00:00Z'
        seed['externalRatings']=self.provider_rows(seed)
        previous = json.loads(json.dumps(seed)); previous['collectedAt']='2026-10-18T01:00:00Z'
        cafe=next(p for p in previous['cities']['toronto']['places'] if p['category']=='cafe')
        previous['cities']['toronto']['diningRecommendations']=[dict(placeId=cafe['id'],reason='Verified fixture cafe',sourceUrl='https://example.org/fixture',verifiedAt='2026-10-17T01:00:00Z')]
        previous['externalRatings'][0]['count']+=12
        osm=[dict(type=p['id'].split(':')[1],id=int(p['id'].split(':')[2]),lat=p['latitude'],lon=p['longitude'],tags={'name':p['name']}) for c in previous['cities'].values() for p in c['places']]
        with tempfile.TemporaryDirectory() as target:
            path=Path(target)/'seed.json';path.write_text(json.dumps(seed))
            with patch.object(sys,'argv',['refresh-city-places.py','--seed',str(path),'--output',target]),patch.object(m,'current_catalog',return_value=previous),patch.object(m,'collect',return_value={'elements':osm}):m.main()
            actual=json.loads(next(Path(target).glob('catalog-*.json')).read_text())
            self.assertEqual(actual['cities']['toronto'].get('diningRecommendations'),previous['cities']['toronto']['diningRecommendations'])
            self.assertEqual(actual['externalRatings'][0]['count'],previous['externalRatings'][0]['count'])


    def optional_photo(self):
        return dict(cityId='vancouver', placeId='osm:node:1',
                    uri='https://live.staticflickr.com/65535/12345678901_0123456789_b.jpg',
                    sourceUrl='https://www.flickr.com/photos/fixture/12345678901',
                    artist='Fixture creator', title='Fixture venue detail', discoveredVia='Openverse',
                    license='CC0', licenseUrl='https://creativecommons.org/publicdomain/zero/1.0/', imageSha256='a'*64)

    def test_optional_flickr_metadata_is_validated_before_daily_publish(self):
        for field, bad in [('uri', 'https://evil.example/photo.jpg'),
                           ('sourceUrl', 'https://www.flickr.com/photos/fixture/99999999999'),
                           ('licenseUrl', 'https://creativecommons.org/licenses/by/2.0/'),
                           ('cityId', 'unknown'), ('placeId', 'osm:node:999'),
                           ('title', ''), ('discoveredVia', 'Unverified'), ('imageSha256', 'not-a-hash'),
                           ('uri', 'https://live.staticflickr.com/\n65535/12345678901_0123456789_b.jpg'),
                           ('sourceUrl', 'https://www.flickr.com:444/photos/fixture/12345678901'),
                           ('sourceUrl', 'https://user@www.flickr.com/photos/fixture/12345678901'),
                           ('license', 'CC BY-NC 2.0'), ('imageSha256', None)]:
            with self.subTest(field=field):
                m = implementation(); seed, osm, now = self.fixture(); row = self.optional_photo(); row[field] = bad
                seed['photoCatalog'] = dict(cities={'vancouver': []}, additionalCatalog=dict(cities={'vancouver': [row]}))
                with self.assertRaisesRegex(ValueError, 'INVALID_ADDITIONAL_PHOTOS'): m.build_catalog(seed, osm, now)

    def test_direct_flickr_group_rejects_bad_paths_and_wrong_discovery(self):
        for field, bad in [('uri', 'https://evil.example/photo.jpg'),
                           ('sourceUrl', 'https://www.flickr.com/photos/fixture/99999999999'),
                           ('discoveredVia', 'Openverse')]:
            with self.subTest(field=field):
                m = implementation(); seed, osm, now = self.fixture()
                row = dict(self.optional_photo(), discoveredVia='Flickr'); row[field] = bad
                seed['photoCatalog'] = dict(cities={'vancouver': []},
                                           additionalCatalog=dict(cities={'vancouver': [self.optional_photo()]}),
                                           flickrCatalog=dict(cities={'vancouver': [row]}))
                with self.assertRaisesRegex(ValueError, 'INVALID_ADDITIONAL_PHOTOS'): m.build_catalog(seed, osm, now)

    def test_valid_nested_photos_survive_daily_build_and_previous_server_seed_fallback(self):
        m = implementation(); seed, osm, now = self.fixture()
        metadata = dict(cities={'vancouver': []}, additionalCatalog=dict(cities={'vancouver': [self.optional_photo()]}),
                        flickrCatalog=dict(cities={'vancouver': [dict(self.optional_photo(), discoveredVia='Flickr')]}))
        seed['photoCatalog'] = metadata
        result = m.build_catalog(seed, osm, now)
        self.assertEqual(result['photoCatalog'], metadata)
        self.assertIsNot(result['photoCatalog']['additionalCatalog'], metadata['additionalCatalog'])
        self.assertIsNot(result['photoCatalog']['flickrCatalog'], metadata['flickrCatalog'])
        seed = json.loads((ROOT/'src/lib/city-places.catalog.json').read_text())
        row = dict(self.optional_photo(), placeId=seed['cities']['vancouver']['places'][0]['id'])
        metadata = dict(cities={city: [] for city in seed['cities']}, additionalCatalog=dict(cities={'vancouver': [row]}),
                        flickrCatalog=dict(cities={'vancouver': [dict(row, discoveredVia='Flickr')]}))
        previous = json.loads(json.dumps(seed)); previous['photoCatalog'] = metadata
        previous['collectedAt'] = now; previous['selectionRevision'] = seed.get('selectionRevision', 0) + 1
        seed['collectedAt'] = '2026-10-15T01:00:00Z'
        osm = [dict(type=p['id'].split(':')[1], id=int(p['id'].split(':')[2]), lat=p['latitude'], lon=p['longitude'], tags={'name':p['name']}) for city in seed['cities'].values() for p in city['places']]
        with tempfile.TemporaryDirectory() as target:
            path = Path(target)/'seed.json'; path.write_text(json.dumps(seed))
            with patch.object(sys, 'argv', ['refresh-city-places.py', '--seed', str(path), '--output', target]), patch.object(m, 'current_catalog', return_value=previous), patch.object(m, 'collect', return_value={'elements': osm}): m.main()
            saved = json.loads(next(Path(target).glob('catalog-*.json')).read_text())
            self.assertEqual(saved['photoCatalog'], metadata)

if __name__ == '__main__': unittest.main()
