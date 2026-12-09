"""Refresh reviewed OSM identities once daily; publish only with --publish."""
import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import re
import ssl
import subprocess
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
PROJECT = 'wjvahbdwmctzpkndqaxa'
# Same limit as the octet_length(payload::text) check in supabase/migrations/20261206140000_city_place_catalog_split.sql; raise both together.
CATALOG_DB_LIMIT = 16_000_000

def https(value):
    if not isinstance(value, str) or len(value) > 2500: return False
    u = urlsplit(value)
    return u.scheme == 'https' and bool(u.hostname) and not u.username and not u.password

# Same paths the app's instagramPostLink refuses (supabase/functions/_shared/post-links.ts).
IG_RESERVED = {'accounts','oauth','redirect','linkshim','p','reel','reels','stories','explore','direct','tv','about','developer','developers','legal','privacy','terms','login','challenge','web','api'}

def osm_phone(value):
    """First number of an OSM phone tag, in the shape merchantPhoneUrl (src/lib/merchant-source.ts) accepts."""
    if not isinstance(value, str): return None
    phone = value.split(';')[0].strip()
    return phone if len(phone) <= 40 and re.fullmatch(r'\+?[0-9(). -]+', phone) and 7 <= len(re.sub(r'\D', '', phone)) <= 15 else None

def osm_instagram(value):
    """An OSM contact:instagram tag (URL, @handle or handle) as the profile URL the app shows."""
    if not isinstance(value, str) or len(value) > 200: return None
    v = value.strip()
    m = re.fullmatch(r'(?:https?://)?(?:www\.)?instagram\.com/([A-Za-z0-9_.]+)/?(?:\?[^\s]*)?', v) or re.fullmatch(r'@?([A-Za-z0-9_.]+)', v)
    handle = m.group(1).lower() if m else None
    if not handle or '..' in handle or handle in IG_RESERVED or not re.fullmatch(r'[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?', handle): return None
    return f'https://www.instagram.com/{handle}/'

def instant(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00'))

def day(value):
    return instant(value).astimezone(ZoneInfo('America/Vancouver')).date().isoformat()

def validate_flickr_photo(row, city_id, ids, discovery):
    fields = ['cityId', 'placeId', 'artist', 'title', 'discoveredVia', 'imageSha256', 'license', 'uri', 'sourceUrl', 'licenseUrl']
    if not isinstance(row, dict) or not all(isinstance(row.get(k), str) for k in fields): raise ValueError('INVALID_ADDITIONAL_PHOTOS')
    if row['cityId'] != city_id or row['placeId'] not in ids or row['discoveredVia'] != discovery: raise ValueError('INVALID_ADDITIONAL_PHOTOS')
    if any(not row[k].strip() or len(row[k]) > 1000 or re.search(r'[\x00-\x1f\x7f]', row[k]) for k in ['artist', 'title']) or not re.fullmatch('[a-f0-9]{64}', row['imageSha256']): raise ValueError('INVALID_ADDITIONAL_PHOTOS')
    try:
        if any(not https(row[k]) or re.search(r'[\x00-\x1f\x7f]', row[k]) for k in ['uri', 'sourceUrl', 'licenseUrl']): raise ValueError('INVALID_ADDITIONAL_PHOTOS')
        image, source, license = (urlsplit(row[k]) for k in ['uri', 'sourceUrl', 'licenseUrl'])
        if any(u.port not in [None, 443] or u.query or u.fragment for u in [image, source, license]): raise ValueError('INVALID_ADDITIONAL_PHOTOS')
    except ValueError:
        raise ValueError('INVALID_ADDITIONAL_PHOTOS') from None
    image_id = re.fullmatch(r'/\d+/([1-9]\d*)_[a-f0-9]+(?:_[a-z0-9]+)?\.(?:jpe?g|png)', image.path, re.I)
    source_id = re.fullmatch(r'/photos/[^/]+/([1-9]\d*)/?', source.path)
    cc = re.fullmatch(r'CC BY(-SA)? ([234]\.0|2\.5)', row['license'])
    license_path = '/publicdomain/zero/1.0' if row['license'] == 'CC0' else '/publicdomain/mark/1.0' if row['license'] == 'Public domain' else f'/licenses/by{"-sa" if cc[1] else ""}/{cc[2]}' if cc else None
    if image.hostname != 'live.staticflickr.com' or source.hostname != 'www.flickr.com' or not image_id or not source_id or image_id[1] != source_id[1] or license.hostname != 'creativecommons.org' or not license_path or license.path.removesuffix('/') != license_path: raise ValueError('INVALID_ADDITIONAL_PHOTOS')

def validate_photos(rows, city_id, ids, allow_flickr=False, limit=200):
    if not isinstance(rows, list) or len(rows) > limit: raise ValueError('INVALID_PLACE_PHOTOS')
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or row.get('cityId') != city_id or row.get('placeId') not in ids or row['placeId'] in seen: raise ValueError('INVALID_PLACE_PHOTOS')
        if allow_flickr and row.get('discoveredVia') in ['Openverse', 'Flickr']:
            validate_flickr_photo(row, city_id, ids, row['discoveredVia'])
            seen.add(row['placeId']); continue
        if not isinstance(row.get('artist'), str) or not row['artist'].strip() or len(row['artist']) > 1000 or not re.fullmatch('[a-f0-9]{64}', row.get('imageSha256', '')): raise ValueError('INVALID_PLACE_PHOTOS')
        if not all(https(row.get(k)) for k in ['uri', 'sourceUrl', 'licenseUrl']): raise ValueError('INVALID_PLACE_PHOTOS')
        image, source, license = (urlsplit(row[k]) for k in ['uri', 'sourceUrl', 'licenseUrl'])
        if row.get('discoveredVia') == 'Business site':
            if row.get('license') != 'Business-provided photo' or row['licenseUrl'] != row['sourceUrl']: raise ValueError('INVALID_PLACE_PHOTOS')
        elif not re.fullmatch(r'(CC BY(?:-SA)? (?:[234]\.0|2\.5)|CC0|Public domain)', row.get('license', '')) or image.hostname not in ['thumb.wikimedia.org', 'upload.wikimedia.org'] or not image.path.startswith('/wikipedia/commons/') or source.hostname != 'commons.wikimedia.org' or not source.path.startswith('/wiki/File:') or license.hostname != 'creativecommons.org' or not re.match(r'^/(licenses|publicdomain)/', license.path): raise ValueError('INVALID_PLACE_PHOTOS')
        seen.add(row['placeId'])

def build_catalog(seed, elements, now):
    if seed.get('recommendationTheme') != 'photo-spots': raise ValueError('PHOTO_SELECTION_REQUIRED')
    selection_revision = seed.get('selectionRevision', 0)
    if type(selection_revision) is not int or not 0 <= selection_revision <= 9007199254740991: raise ValueError('INVALID_SELECTION_REVISION')
    if not elements: raise ValueError('EMPTY_OSM_RESPONSE')
    for city in seed['cities'].values():
        # extraPlaces: a city's places past the 200 that 1.4.4/1.4.5 accept; morePlaces: past the 500 that 1.5.1 and earlier accept, up to 5,000 a city that 1.7.0+ accepts (minimum build 87 on both stores). Older apps ignore each field.
        for field, limit in [('regionalPlaces', 200), ('extraPlaces', 300), ('morePlaces', 4500)]:
            rows = city.get(field, [])
            if not isinstance(rows, list) or len(rows) > limit or any(not isinstance(p, dict) or not isinstance(p.get('id'), str) for p in rows): raise ValueError('INVALID_PLACE_CATALOG')
    expected = {p['id'] for city in seed['cities'].values() for p in [*city['places'], *city.get('regionalPlaces', []), *city.get('extraPlaces', []), *city.get('morePlaces', [])]}
    indexed = {}
    for element in elements:
        if not isinstance(element, dict): raise ValueError('INVALID_OSM_RESPONSE')
        ident = f"osm:{element.get('type')}:{element.get('id')}"
        if ident not in expected or ident in indexed: raise ValueError('UNEXPECTED_OSM_IDENTITY')
        indexed[ident] = element
    # shortcut: drops over 20% require review, revise after a confirmed bulk OSM cleanup.
    if len(indexed) < len(expected) * 0.8: raise ValueError('INCOMPLETE_OSM_RESPONSE')
    result = dict(collectedAt=now, selectionRevision=selection_revision, recommendationTheme='photo-spots', source='OpenStreetMap; source-reviewed Gling photo spots', license='ODbL-1.0',
                  attribution='© OpenStreetMap contributors', attributionUrl='https://www.openstreetmap.org/copyright', cities={})
    for city_id, city in seed['cities'].items():
        places, regional_places, extra_places, more_places, eligible = [], [], [], [], set()
        regional, extra, more = city.get('regionalPlaces', []), city.get('extraPlaces', []), city.get('morePlaces', [])
        if not isinstance(regional, list) or len(regional) > 200 or len({p['id'] for p in regional}) != len(regional): raise ValueError('INVALID_PLACE_CATALOG')
        if len({p['id'] for p in extra}) != len(extra) or len({p['id'] for p in more}) != len(more): raise ValueError('INVALID_PLACE_CATALOG')
        base_ids, extra_ids = {p['id'] for p in city['places']}, {p['id'] for p in extra}
        own_ids = base_ids | extra_ids | {p['id'] for p in more}
        for kind, original in [('base', p) for p in city['places']] + [('regional', p) for p in regional] + [('extra', p) for p in extra] + [('more', p) for p in more]:
            ident = original['id']
            if not re.fullmatch(r'osm:(node|way|relation):[1-9]\d*', ident) or original['cityId'] != city_id: raise ValueError('INVALID_PLACE_IDENTITY')
            p = {k: original.get(k) for k in ['id','cityId','name','category','latitude','longitude','address','sourceUrl','website','openingHours']}
            if p['sourceUrl'] != 'https://www.openstreetmap.org/' + '/'.join(ident.split(':')[1:]): raise ValueError('INVALID_PLACE_SOURCE')
            if not isinstance(p['name'], str) or not 0 < len(p['name']) <= 300 or re.search(r'[\x00-\x1f\x7f]', p['name']) or p['category'] not in ['food','cafe','places'] or not isinstance(p['address'], str) or len(p['address']) > 1000: raise ValueError('INVALID_PLACE_RECORD')
            if p['website'] is not None and not https(p['website']): raise ValueError('INVALID_PLACE_WEBSITE')
            if 'nightlife' in original:  # optional marker for the app's 나이트라이프 filter; older apps ignore it
                if original['nightlife'] is not True: raise ValueError('INVALID_PLACE_NIGHTLIFE')
                p['nightlife'] = True
            if 'priceLevel' in original:  # optional 1-4 ($-$$$$) from a cited source; older apps ignore it
                if original['priceLevel'] not in [1, 2, 3, 4] or isinstance(original['priceLevel'], bool): raise ValueError('INVALID_PLACE_PRICE')
                p['priceLevel'] = original['priceLevel']
            # optional map states from a cited source (CityPlace.opened / .hot in src/lib/city-places.ts); older apps ignore them
            for state, date_key, names in [('opened', 'on', []), ('hot', 'since', ['sourceName'])]:
                if state not in original: continue
                value = original[state]
                if not isinstance(value, dict) or set(value) != {date_key, 'sourceUrl', *names} or not https(value['sourceUrl']) \
                        or not isinstance(value[date_key], str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value[date_key]) \
                        or any(not isinstance(value[k], str) or not value[k].strip() or len(value[k]) > 80 or re.search(r'[\x00-\x1f\x7f]', value[k]) for k in names): raise ValueError('INVALID_PLACE_' + state.upper())
                try: datetime.strptime(value[date_key], '%Y-%m-%d')
                except ValueError: raise ValueError('INVALID_PLACE_' + state.upper())
                p[state] = dict(value)
            if 'subcategories' in original:  # optional map sub-filters, see PLACE_SUBCATEGORIES in src/lib/discovery.ts
                values = original['subcategories']
                if not isinstance(values, list) or len(values) > 12 or len(set(values)) != len(values) or any(not isinstance(v, str) or not 0 < len(v) <= 40 or re.search(r'[\x00-\x1f\x7f]', v) for v in values): raise ValueError('INVALID_PLACE_SUBCATEGORIES')
                p['subcategories'] = values
            if p['openingHours'] is not None and (not isinstance(p['openingHours'], str) or not 0 < len(p['openingHours']) <= 1000): raise ValueError('INVALID_PLACE_HOURS')
            if not all(isinstance(p[k], (int,float)) and math.isfinite(p[k]) for k in ['latitude','longitude']) or not (40 <= p['latitude'] <= 85 and -142 <= p['longitude'] <= -52): raise ValueError('INVALID_PLACE_LOCATION')
            e = indexed.get(ident)
            if e:
                center, tags = e.get('center', e), e.get('tags', {})
                lat, lon = center.get('lat'), center.get('lon')
                if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in [lat, lon]) or not (40 <= lat <= 85 and -142 <= lon <= -52): raise ValueError('INVALID_PLACE_LOCATION')
                p.update(latitude=lat, longitude=lon)
                hours = tags.get('opening_hours')
                if isinstance(hours, str) and 0 < len(hours) <= 1000 and not re.search(r'[\x00-\x1f\x7f]', hours): p['openingHours'] = hours
                website = tags.get('website', tags.get('contact:website'))
                # Regional links were reviewed by hand; an OSM website can point at a lapsed or hijacked domain.
                if https(website) and ident in own_ids: p['website'] = website
                # 장소 화면 전화·인스타 버튼 (owner 2026-11-05 P3): only the city's own places, like the website above; the app hides the button when absent.
                phone, instagram = osm_phone(tags.get('phone', tags.get('contact:phone'))), osm_instagram(tags.get('contact:instagram'))
                if phone and ident in own_ids: p['phone'] = phone
                if instagram and ident in own_ids: p['instagram'] = instagram
                street, number = tags.get('addr:street'), tags.get('addr:housenumber')
                if ident in own_ids and all(isinstance(v, str) and 0 < len(v) <= 300 and not re.search(r'[\x00-\x1f\x7f]', v) for v in [street, number]):
                    p['address'] = (number+' '+street)[:1000]
                closed = any(tags.get(k) == 'yes' for k in ['disused','abandoned','demolished','closed']) or any(k in tags for k in ['disused:amenity','abandoned:amenity','demolished:amenity'])
                names = [tags.get(k) for k in ['name','name:en','name:fr','official_name','brand']]
                if tags.get('bridge') == 'yes': names.append(tags.get('bridge:name'))
                renamed = p['name'].casefold() not in [v.casefold() for v in names if isinstance(v, str)]
                if not closed and not renamed and tags.get('access') not in ['private','no'] and hours not in ['closed','off']: eligible.add(ident)
            if kind == 'base': places.append(p)
            elif ident not in base_ids and ident in eligible and not (kind == 'more' and ident in extra_ids):
                # Keep the reviewed municipality suffix; regional facts are not city-boundary claims.
                {'regional': regional_places, 'extra': extra_places, 'more': more_places}[kind].append(p)
        if len({p['id'] for p in places}) != len(places) or not places or len(places) > 200: raise ValueError('INVALID_PLACE_CATALOG')
        result['cities'][city_id] = dict(coverage=city['coverage'], places=places)
        if 'regionalPlaces' in city: result['cities'][city_id]['regionalPlaces'] = regional_places
        if 'extraPlaces' in city: result['cities'][city_id]['extraPlaces'] = extra_places
        if 'morePlaces' in city: result['cities'][city_id]['morePlaces'] = more_places
        # 생활 서비스 (1.8.1) is loaded by scripts/publish-city-services.py; the daily refresh carries it unchanged.
        if 'services' in city:
            if not isinstance(city['services'], list): raise ValueError('INVALID_CITY_SERVICES')
            result['cities'][city_id]['services'] = city['services']
        for field in ['recommendations', *[f for f in ['diningRecommendations', 'extraRecommendations', 'moreRecommendations'] if f in city]]:
            picks = city.get(field, [])
            if not isinstance(picks, list) or len(picks) > {'diningRecommendations': 200, 'extraRecommendations': 300, 'moreRecommendations': 4500}.get(field, 50): raise ValueError('CITY_RECOMMENDATIONS_NOT_VERIFIED')
            targets = {p['id'] for p in {'extraRecommendations': extra, 'moreRecommendations': more}.get(field, city['places'])}
            # A pick follows its place: one dropped from the published list (closed, or already in an earlier list) drops its pick too.
            shown = {p['id'] for p in {'extraRecommendations': extra_places, 'moreRecommendations': more_places}.get(field, places)}
            reviewed, selected = [], set()
            for pick in picks:
                if field == 'diningRecommendations' and not any(p['id'] == pick.get('placeId') and p['category'] in ['food', 'cafe'] for p in places): raise ValueError('INVALID_DINING_RECOMMENDATION')
                if pick['placeId'] not in targets or pick['placeId'] in selected or not https(pick['sourceUrl']) or not isinstance(pick['reason'], str) or not 0 < len(pick['reason']) <= 500: raise ValueError('INVALID_PLACE_RECOMMENDATION')
                checked = instant(pick['verifiedAt'])
                if checked.tzinfo is None or checked > instant(now): raise ValueError('INVALID_PLACE_REVIEW_DATE')
                selected.add(pick['placeId'])
                if pick['placeId'] in eligible and pick['placeId'] in shown and (instant(now) - checked).days <= 90:
                    selected_pick = {k: pick[k] for k in ['placeId','reason','sourceUrl','verifiedAt']}
                    if 'reasonEn' in pick:
                        if not isinstance(pick['reasonEn'], str) or not 0 < len(pick['reasonEn']) <= 500: raise ValueError('INVALID_PLACE_RECOMMENDATION')
                        selected_pick['reasonEn'] = pick['reasonEn']
                    reviewed.append(selected_pick)
            result['cities'][city_id][field] = reviewed
    for city_id, city in seed['cities'].items():
        if 'regionalPhotos' in city:
            rows = city['regionalPhotos']
            validate_photos(rows, city_id, {p['id'] for p in city.get('regionalPlaces', [])} | {p['id'] for p in city['places']}, allow_flickr=True)
            current = {p['id'] for p in result['cities'][city_id].get('regionalPlaces', [])} | {p['id'] for p in result['cities'][city_id]['places']}
            result['cities'][city_id]['regionalPhotos'] = deepcopy([photo for photo in rows if photo['placeId'] in current])
        if 'extraPhotos' in city:
            rows = city['extraPhotos']
            validate_photos(rows, city_id, {p['id'] for p in city.get('extraPlaces', [])}, limit=300)
            current = {p['id'] for p in result['cities'][city_id].get('extraPlaces', [])}
            result['cities'][city_id]['extraPhotos'] = deepcopy([photo for photo in rows if photo['placeId'] in current])
        if 'morePhotos' in city:
            rows = city['morePhotos']
            validate_photos(rows, city_id, {p['id'] for p in city.get('morePlaces', [])}, limit=4500)
            current = {p['id'] for p in result['cities'][city_id].get('morePlaces', [])}
            result['cities'][city_id]['morePhotos'] = deepcopy([photo for photo in rows if photo['placeId'] in current])
    if 'photoCatalog' in seed:
        metadata = seed['photoCatalog']
        if not isinstance(metadata, dict) or not isinstance(metadata.get('cities'), dict) or set(metadata['cities']) != set(seed['cities']): raise ValueError('INVALID_PLACE_PHOTOS')
        for city_id, rows in metadata['cities'].items():
            validate_photos(rows, city_id, {p['id'] for p in seed['cities'][city_id]['places']})
        for field, discovery in [('additionalCatalog', 'Openverse'), ('flickrCatalog', 'Flickr')]:
            if field in metadata:
                extra = metadata[field]
                if not isinstance(extra, dict) or not isinstance(extra.get('cities'), dict): raise ValueError('INVALID_ADDITIONAL_PHOTOS')
                for city_id, rows in extra['cities'].items():
                    if city_id not in seed['cities'] or not isinstance(rows, list) or len(rows) > 200: raise ValueError('INVALID_ADDITIONAL_PHOTOS')
                    ids, seen = {p['id'] for p in seed['cities'][city_id]['places']}, set()
                    for row in rows:
                        validate_flickr_photo(row, city_id, ids, discovery)
                        if row['placeId'] in seen: raise ValueError('INVALID_ADDITIONAL_PHOTOS')
                        seen.add(row['placeId'])
        result['photoCatalog'] = deepcopy(metadata)
    if 'externalRatings' in seed:
        rows, seen = seed['externalRatings'], set()
        if not isinstance(rows, list) or len(rows) > 4000: raise ValueError('INVALID_EXTERNAL_RATINGS')
        for row in rows:
            if not isinstance(row, dict) or row.get('cityId') not in seed['cities'] or not any(p['id'] == row.get('placeId') and p['name'] == row.get('placeName') for p in seed['cities'][row['cityId']]['places']): raise ValueError('INVALID_EXTERNAL_RATINGS')
            key = (row['cityId'], row['placeId'], row.get('provider'))
            if key in seen or row.get('scale') != 5 or type(row.get('count')) is not int or row['count'] <= 0 or not isinstance(row.get('score'), (int, float)) or not 0 < row['score'] <= 5 or not https(row.get('sourceUrl')) or instant(row['checkedAt']) > instant(now): raise ValueError('INVALID_EXTERNAL_RATINGS')
            u = urlsplit(row['sourceUrl'])
            if not ((row.get('via') == 'Wanderlog' and row.get('provider') in ['Google', 'Tripadvisor'] and u.hostname == 'wanderlog.com' and re.fullmatch(r'/place/details/[1-9]\d*', u.path)) or (row.get('via') == 'Resy' and row.get('provider') == 'Resy' and u.hostname == 'resy.com' and re.fullmatch(r'/cities/[a-z0-9-]+/venues/[a-z0-9-]+', u.path))): raise ValueError('INVALID_EXTERNAL_RATINGS')
            if 'observedUrl' in row or 'evidenceSha256' in row:
                observed = urlsplit(row.get('observedUrl', ''))
                if not https(row.get('observedUrl')) or observed.hostname != 'wanderlog.com' or not re.fullmatch(r'/list/geoCategory/[1-9]\d*/[a-z0-9-]+', observed.path) or not re.fullmatch('[a-f0-9]{64}', row.get('evidenceSha256', '')): raise ValueError('INVALID_EXTERNAL_RATINGS')
            seen.add(key)
        result['externalRatings'] = deepcopy(rows)
    return result

def http(url, body, headers):
    cert = Path('/etc/ssl/cert.pem')
    context = ssl.create_default_context(cafile=str(cert) if cert.exists() else None)
    with urlopen(Request(url, data=body, headers=headers, method='GET' if body is None else 'POST'), context=context, timeout=60) as response:
        raw = response.read(20_000_001)  # reads back the published catalog, which the database caps at 16 MB of jsonb text
    if len(raw) > 20_000_000: raise ValueError('PLACE_RESPONSE_TOO_LARGE')
    return json.loads(raw)

def current_catalog():
    from admin_merchant_gateway import configuration
    origin, key = configuration()
    return http(origin + '/rest/v1/rpc/get_city_place_catalog', b'{}', {'Content-Type':'application/json', 'apikey':key})

def collect(seed, previous=None):
    grouped = {kind:[] for kind in ['node','way','relation']}
    for city in seed['cities'].values():
        for p in [*city['places'], *city.get('regionalPlaces', []), *city.get('extraPlaces', []), *city.get('morePlaces', [])]:
            match = re.fullmatch(r'osm:(node|way|relation):([1-9]\d*)', p['id'])
            if not match: raise ValueError('INVALID_PLACE_IDENTITY')
            if match[2] not in grouped[match[1]]: grouped[match[1]].append(match[2])
    query = '[out:json][timeout:45][maxsize:16777216];(' + ''.join(kind+'(id:'+','.join(ids)+');' for kind, ids in grouped.items() if ids) + ');out body center;'
    try:
        response = http('https://overpass-api.de/api/interpreter', urlencode({'data':query}).encode(), {'User-Agent':'Gling-place-catalog/1.0','Content-Type':'application/x-www-form-urlencoded'})
        if response.get('remark') or not isinstance(response.get('elements'), list): raise ValueError('INVALID_OSM_RESPONSE')
        return response
    except Exception:
        # overpass-api.de refused this Mac on 2026-11-07, 09 and 10; the official OSM API reads the same elements by id.
        return collect_osm_api(seed, grouped, previous)

def collect_osm_api(seed, grouped, previous=None):
    # shortcut: the OSM API gives ways/relations no center, so they keep their published (else reviewed) coordinates; drop this once Overpass answers again.
    reviewed = {p['id']: p for source in [seed, previous or {'cities': {}}] for city in source['cities'].values() for p in [*city.get('places', []), *city.get('regionalPlaces', []), *city.get('extraPlaces', []), *city.get('morePlaces', [])]}
    elements = []
    for kind, ids in grouped.items():
        for start in range(0, len(ids), 200):
            response = http(f'https://api.openstreetmap.org/api/0.6/{kind}s.json?{kind}s=' + ','.join(ids[start:start+200]), None, {'User-Agent':'Gling-place-catalog/1.0'})
            if not isinstance(response.get('elements'), list): raise ValueError('INVALID_OSM_RESPONSE')
            for e in response['elements']:
                if not isinstance(e, dict) or e.get('visible') is False: continue  # deleted: Overpass would not return it either
                if kind != 'node':
                    p = reviewed.get(f"osm:{kind}:{e.get('id')}", {})
                    e = {**e, 'center': {'lat': p.get('latitude'), 'lon': p.get('longitude')}}
                elements.append(e)
    return {'elements': elements, 'source': 'api.openstreetmap.org'}

def operations_token():
    # Reuse the existing city-operations Keychain credential; never expose it in argv or logs.
    key = subprocess.run(['security','find-generic-password','-s','Supabase CLI','-w'], capture_output=True, text=True, timeout=10)
    if key.returncode or not key.stdout.strip(): raise ValueError('SUPABASE_CONNECTION_REQUIRED')
    return key.stdout.strip()

# The query API refuses request bodies over 3 MiB (413, measured 2026-12-06), so the catalog goes up in parts that stay
# under it even at 4 UTF-8 bytes a character, and the database publishes the joined text only when its sha256 matches.
PUBLISH_PART = 700_000

def publish(payload, token=None):
    token = token or operations_token()
    body = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    digest = hashlib.sha256(body.encode()).hexdigest()
    tag = '$city_' + digest[:16] + '$'
    if tag[:-1] in body: raise ValueError('INVALID_PLACE_PAYLOAD')  # a part ending in the tag's start would close the quote early
    send = lambda query: http(f'https://api.supabase.com/v1/projects/{PROJECT}/database/query', json.dumps({'query':query}, ensure_ascii=False).encode(), {'Content-Type':'application/json','Authorization':'Bearer '+token})
    for part, start in enumerate(range(0, len(body), PUBLISH_PART)):
        send(f"insert into private.city_place_catalog_upload(upload_id,part,body) values('{digest}',{part},{tag}{body[start:start+PUBLISH_PART]}{tag}) on conflict do nothing;")
    return send(f"""with whole as (select string_agg(body,'' order by part) body from private.city_place_catalog_upload where upload_id='{digest}')
      insert into private.city_place_catalog as current(id,payload,refreshed_on)
      select true,body::jsonb,(now() at time zone 'America/Vancouver')::date from whole where encode(sha256(convert_to(body,'UTF8')),'hex')='{digest}'
      on conflict(id) do update set payload=excluded.payload,refreshed_on=excluded.refreshed_on,updated_at=now()
      where current.refreshed_on < excluded.refreshed_on returning refreshed_on;
      delete from private.city_place_catalog_upload where upload_id='{digest}' or created_at < now() - interval '2 days';""")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=Path, default=ROOT/'src/lib/city-places.catalog.json')
    parser.add_argument('--output', type=Path)
    parser.add_argument('--publish', action='store_true')
    args = parser.parse_args()
    now = datetime.now(timezone.utc).isoformat()
    out = args.output or Path.home()/'Library/Application Support/gling/operations/city-places'/day(now)
    out.mkdir(parents=True, exist_ok=True)
    previous = None
    try: previous = current_catalog()
    except Exception:
        if args.publish: raise ValueError('PLACE_CATALOG_NOT_AVAILABLE') from None
    if previous and day(previous['collectedAt']) >= day(now):
        print(json.dumps({'status':'already_refreshed','day':day(now)})); return
    if args.publish and (out/'attempt.json').exists(): raise ValueError('PLACE_PUBLICATION_NEEDS_READBACK')
    seed = json.loads(args.seed.read_text())
    if seed.get('recommendationTheme') != 'photo-spots': raise ValueError('PHOTO_SELECTION_REQUIRED')
    if previous and (previous.get('selectionRevision', 0) > seed.get('selectionRevision', 0)
                     or (previous.get('selectionRevision', 0) == seed.get('selectionRevision', 0)
                         and instant(previous['collectedAt']) > instant(seed['collectedAt']))):
        seed = deepcopy(previous)
    baseline = json.loads((ROOT/'src/lib/city-places.catalog.json').read_text())
    if set(seed['cities']) != set(baseline['cities']): raise ValueError('INVALID_PLACE_CITIES')
    # Retain older identities that already have detail/review links.
    if previous:
        seed = deepcopy(seed)
        for field in ['photoCatalog', 'externalRatings']:
            if field not in seed and field in previous: seed[field] = deepcopy(previous[field])
        for city_id, city in seed['cities'].items():
            for field in ['regionalPlaces', 'regionalPhotos', 'extraPlaces', 'extraRecommendations', 'extraPhotos', 'morePlaces', 'moreRecommendations', 'morePhotos', 'services']:
                if field not in city and field in previous['cities'][city_id]: city[field] = deepcopy(previous['cities'][city_id][field])
            known = {p['id'] for p in city['places']}
            city['places'] += [p for p in previous['cities'][city_id]['places'] if p['id'] not in known]
    token = operations_token() if args.publish else None
    response = collect(seed, previous)
    upstream = json.dumps(response, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
    upstream_sha = hashlib.sha256(upstream).hexdigest()
    (out/f'osm-{upstream_sha}.json').write_bytes(upstream)
    payload = build_catalog(seed, response['elements'], now)
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
    digest = hashlib.sha256(raw).hexdigest()
    path = out/f'catalog-{digest}.json'; path.write_bytes(raw)
    # The server counts jsonb::text, whose ', ' and ': ' separators make it about 5% larger than the compact file
    # (this count gave exactly the server's 1,628,658 bytes for the 2026-11-06 catalog). Stop before the attempt marker so a retry stays possible.
    if len(json.dumps(payload, ensure_ascii=False, separators=(', ', ': ')).encode()) > CATALOG_DB_LIMIT: raise ValueError('PLACE_CATALOG_TOO_LARGE')
    result = dict(status='prepared', day=day(now), payload_sha256=digest, path=str(path), upstream_json_sha256=upstream_sha, osm_source=response.get('source', 'overpass-api.de'), places=sum(len(c['places']) for c in payload['cities'].values()), recommendations=sum(len(c['recommendations']) for c in payload['cities'].values()))
    if args.publish:
        with (out/'attempt.json').open('x') as f: json.dump(result, f)
        try: publish(payload, token)
        except Exception: pass  # Read the actual row before deciding whether a timed-out write succeeded.
        saved = current_catalog()
        if saved != payload: raise ValueError('PLACE_PUBLICATION_NOT_VERIFIED')
        result['status'] = 'published_and_read_back'
    (out/'result.json').write_text(json.dumps(result, indent=2)+'\n')
    print(json.dumps(result))

if __name__ == '__main__':
    try: main()
    except Exception as error:
        code = str(error)
        print(json.dumps({'status':'failed','error':code if re.fullmatch('[A-Z_]{3,80}', code) else type(error).__name__}))
        raise SystemExit(1)
