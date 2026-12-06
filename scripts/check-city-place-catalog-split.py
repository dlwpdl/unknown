#!/usr/bin/env python3
"""Checks supabase/migrations/20261206140000_city_place_catalog_split.sql in a throwaway local container (no network).
Usage: python3 scripts/check-city-place-catalog-split.py"""
import importlib.util, json, re, subprocess, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / 'supabase/migrations'
IMAGE = 'public.ecr.aws/supabase/postgres:17.6.1.165'
CONTAINER = 'gling-city-place-catalog-split-check'


def command(args, source=None, check=True):
    return subprocess.run(args, input=source, text=True, capture_output=True, check=check)


def sql(source):
    result = command(['docker', 'exec', '-i', CONTAINER, 'psql', '-X', '-qAt', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], source, check=False)
    if result.returncode: raise SystemExit(result.stderr[-3000:])
    return result.stdout.strip()


def place(n, city, lat, lng, name):
    return dict(id=f'osm:node:{n}', cityId=city, name=name, address=f'{n} Main St', category='food', latitude=lat, longitude=lng,
                sourceUrl=f'https://www.openstreetmap.org/node/{n}')


A, R, E, M = place(11, 'vancouver', 49.1, -123.0, 'A'), place(12, 'vancouver', 49.2, -123.1, 'R'), place(13, 'vancouver', 49.282, -123.12, 'E'), place(14, 'vancouver', 49.3, -123.2, 'M')
O = place(21, 'ottawa', 45.4, -75.7, 'O')
CATALOG = dict(collectedAt='2026-12-06T11:00:00+00:00', source='s', license='ODbL-1.0', selectionRevision=1, recommendationTheme='photo-spots',
               cities=dict(vancouver=dict(coverage='c', places=[A], regionalPlaces=[R], extraPlaces=[E], morePlaces=[M], extraPhotos=[dict(placeId=E['id'])]),
                           ottawa=dict(coverage='c', places=[O])),
               photoCatalog=dict(source='p', cities=dict(vancouver=[1], ottawa=[2]), flickrCatalog=dict(cities=dict(vancouver=[3])), additionalCatalog=dict(cities=dict(ottawa=[4]))),
               externalRatings=[dict(cityId='vancouver', placeId=A['id']), dict(cityId='ottawa', placeId=O['id']), dict(cityId='vancouver', placeId=E['id'])])
PUBLISH = """insert into private.city_place_catalog as current(id,payload,refreshed_on) values(true,$c${}$c$::jsonb,'{}')
on conflict(id) do update set payload=excluded.payload,refreshed_on=excluded.refreshed_on,updated_at=now() where current.refreshed_on < excluded.refreshed_on;"""
MAP_LINE = "E'글\\nGoogle 지도: https://www.google.com/maps/search/?api=1&query={}%2C{}'"
MEETUP = "E'모임\\n\\n장소: 장소\\n장소 정보: https://www.openstreetmap.org/node/{}'"

command(['docker', 'rm', '-f', CONTAINER], check=False)
command(['docker', 'run', '--pull', 'never', '--rm', '-d', '--name', CONTAINER, '--network', 'none', '-e', 'POSTGRES_PASSWORD=split-local-only',
         IMAGE, 'postgres', '-c', 'config_file=/etc/postgresql/postgresql.conf'])
try:
    for _ in range(240):
        logs = command(['docker', 'logs', CONTAINER], check=False)
        if 'init process complete' in logs.stdout + logs.stderr and command(['docker', 'exec', CONTAINER, 'pg_isready', '-U', 'supabase_admin'], check=False).returncode == 0: break
        time.sleep(0.25)
    time.sleep(1)
    sql('create schema if not exists private;')
    sql((MIGRATIONS / '20261018040000_city_place_catalog.sql').read_text())
    sql((MIGRATIONS / '20261116180000_city_place_catalog_4mb.sql').read_text())
    sql(re.search(r"create function private\.meetup_place_key\(.*?\n\$\$;", (MIGRATIONS / '20261113120000_meetup_invite_card.sql').read_text(), re.S).group(0))
    # Only the columns the rewritten functions read.
    sql('''create table private.merchants(id uuid primary key, city_id text);
create table private.webshop_place_links(place_key text, city_id text, merchant_id uuid);
create table private.saved_partner_places(city_id text, place_key text, name text, address text);
create table private.saved_places(place_key text, user_id uuid, city_id text, created_at timestamptz);
create table private.saved_merchants(merchant_id uuid, user_id uuid, created_at timestamptz);
create table private.saved_place_been(saved_key text, user_id uuid, been_at timestamptz);
create table public.posts(id uuid primary key default gen_random_uuid(), author_id uuid, city_id text, status text, room_preview jsonb,
  created_at timestamptz default now(), body text, place_review_osm_id text, place_review_score smallint);
create function public.get_public_post(uuid) returns table(id uuid) language sql stable as 'select $1';
create function private.is_active_account(uuid) returns boolean language sql stable as 'select true';
create function private.is_operated_character(uuid) returns boolean language sql stable as 'select false';
insert into private.saved_partner_places values ('vancouver','osm:node:99','Old','Gone'),('ottawa','osm:node:98','Partner','Kept');''')
    sql(PUBLISH.format(json.dumps(CATALOG), '2026-12-05'))
    sql((MIGRATIONS / '20261206140000_city_place_catalog_split.sql').read_text())  # backfills from the row above

    slices = json.loads(sql("select json_object_agg(city_id,payload) from private.city_place_catalog_city"))
    assert slices['vancouver']['cities'] == {'vancouver': CATALOG['cities']['vancouver']}, 'vancouver places'
    assert slices['vancouver']['externalRatings'] == [CATALOG['externalRatings'][0], CATALOG['externalRatings'][2]], 'ratings keep order'
    assert slices['vancouver']['photoCatalog'] == dict(source='p', cities=dict(vancouver=[1]), flickrCatalog=dict(cities=dict(vancouver=[3])), additionalCatalog=dict(cities={})), 'photos'
    assert {k: v for k, v in slices['ottawa'].items() if k not in ('cities', 'photoCatalog', 'externalRatings')} == {k: v for k, v in CATALOG.items() if k not in ('cities', 'photoCatalog', 'externalRatings')}, 'top level'
    assert sql('select count(*) from private.city_place_catalog_place') == '5'

    info = lambda city, key: sql(f"select coalesce(private.saved_place_info('{city}','{key}')::text,'null')")
    assert json.loads(info('vancouver', E['id'])) == {'name': 'E', 'address': '13 Main St'}, 'extra places can be saved'
    assert json.loads(info('vancouver', M['id'])) == {'name': 'M', 'address': '14 Main St'}, 'more places can be saved'
    assert info('ottawa', E['id']) == 'null', 'other city'
    assert info('vancouver', 'osm:node:99') == 'null', 'a city with regionalPlaces hides old partner rows'
    assert json.loads(info('ottawa', 'osm:node:98')) == {'name': 'Partner', 'address': 'Kept'}, 'partner fallback'
    assert json.loads(sql(f"select private.post_catalog_place({MAP_LINE.format(M['latitude'], M['longitude'])},'vancouver')")) == {'id': M['id'], 'name': 'M'}
    assert sql(f"select coalesce(private.post_catalog_place({MAP_LINE.format(O['latitude'], O['longitude'])},'vancouver')::text,'null')") == 'null'
    assert sql(f"select private.meetup_invite_area({MEETUP.format(13)},'vancouver')") == 'downtown'
    sql(f"""insert into public.posts(author_id,city_id,status,body) select gen_random_uuid(),'vancouver','published',{MAP_LINE.format(E['latitude'], E['longitude'])} from generate_series(1,2);""")
    assert json.loads(sql("select public.get_city_place_saves('vancouver')")) == [{'placeKey': E['id'], 'saverCount': 0, 'status': 'trending'}], 'saves'

    assert sql("set role anon; select public.get_city_place_catalog_city('ottawa')->'cities'->'ottawa'->'places'->0->>'id';") == O['id']
    assert sql("set role anon; select coalesce(public.get_city_place_catalog_city('nowhere')::text,'null');") == 'null'
    assert 'permission denied' in command(['docker', 'exec', '-i', CONTAINER, 'psql', '-X', '-qAt', '-U', 'supabase_admin', '-d', 'postgres'],
                                          'set role anon; select count(*) from private.city_place_catalog_place;', check=False).stderr

    # A newer day replaces the copies; the publisher's same-day guard leaves them.
    newer = dict(CATALOG, cities=dict(ottawa=CATALOG['cities']['ottawa']))
    sql(PUBLISH.format(json.dumps(newer), '2026-12-06'))
    assert sql('select string_agg(city_id,\',\') from private.city_place_catalog_city') == 'ottawa' and sql('select count(*) from private.city_place_catalog_place') == '1'
    sql(PUBLISH.format(json.dumps(CATALOG), '2026-12-06'))
    assert sql('select count(*) from private.city_place_catalog_place') == '1'
    assert sql('begin; delete from private.city_place_catalog; select count(*) from private.city_place_catalog_city; rollback;').splitlines()[-1] == '0'

    # The publisher itself, in small parts, with the query API replaced by this database.
    spec = importlib.util.spec_from_file_location('refresh_city_places', ROOT / 'scripts/refresh-city-places.py')
    publisher = importlib.util.module_from_spec(spec); spec.loader.exec_module(publisher)
    sent = []
    def http(url, body, headers):
        assert url.endswith('/database/query') and headers['Authorization'] == 'Bearer t' and len(body) < 3_140_625
        sent.append(json.loads(body)['query']); return sql(sent[-1])
    publisher.http, publisher.PUBLISH_PART = http, 50
    sql("update private.city_place_catalog set refreshed_on='2026-12-05'")
    unicode = dict(CATALOG, source='지도 café 🍜 $city_ \\ "q"')
    publisher.publish(unicode, 't')
    assert len(sent) > 10 and json.loads(sql('select payload::text from private.city_place_catalog')) == unicode, 'parts join into the catalog'
    assert sql('select count(*) from private.city_place_catalog_upload') == '0' and sql('select count(*) from private.city_place_catalog_place') == '5'
    # A missing part publishes nothing and the leftover parts go two days later.
    sql("update private.city_place_catalog set refreshed_on='2026-12-05'")
    sent.clear(); original = http
    publisher.http = lambda url, body, headers: None if '(upload_id,part,body)' in json.loads(body)['query'] and ',3,$' in json.loads(body)['query'] else original(url, body, headers)
    publisher.publish(CATALOG, 't')
    assert sql("select refreshed_on from private.city_place_catalog") == '2026-12-05' and json.loads(sql('select payload::text from private.city_place_catalog')) == unicode
    sql("update private.city_place_catalog_upload set created_at=now()-interval '3 days'")
    publisher.http = original; publisher.publish(newer, 't')
    assert sql('select count(*) from private.city_place_catalog_upload') == '0' and sql('select string_agg(city_id,\',\') from private.city_place_catalog_city') == 'ottawa'
    print('city place catalog split: ok')
finally:
    command(['docker', 'rm', '-f', CONTAINER], check=False)
