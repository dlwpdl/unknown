"""Load the collected 생활 서비스 businesses into cities[<city>].services of the published place catalog.

Dry-run by default: reads the published catalog (read-only), converts and checks the collection, measures the size the
database will count, and writes the payload for review. Only --publish writes, and only into the one services field:
places, picks, photos and collectedAt stay as published, so released apps (before 1.8.1) see the same catalog.
The daily refresh (scripts/refresh-city-places.py) carries the field forward unchanged.

  python3 scripts/publish-city-services.py --source <businesses.json>             # dry-run
  python3 scripts/publish-city-services.py --source <businesses.json> --publish   # operator only
"""
import argparse, hashlib, importlib.util, json, math, re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('refresh_city_places', ROOT / 'scripts/refresh-city-places.py')
refresh = importlib.util.module_from_spec(spec); spec.loader.exec_module(refresh)


def taxonomy():
    """mid -> sub ids, read from src/lib/city-services.ts so the loader and the app accept the same subs."""
    source = (ROOT / 'src/lib/city-services.ts').read_text()
    mids = {}
    for name in ('SERVICE_MIDS', 'ADMISSION_MIDS'):
        for block in re.split(r"\n  m\(", source.split(f'export const {name}')[1].split('];')[0])[1:]:
            mid = re.match(r"'([a-z_]+)'", block)[1]
            # The admission sub is named by its constant (ADMISSION_SUB), so read it from its own line.
            mids[mid] = set(re.findall(r"\['([a-z_]+)', '", block)) or set(re.findall(r"ADMISSION_SUB = '([a-z_]+)'", source))
    if len(mids) < 10: raise ValueError('SERVICE_TAXONOMY_NOT_READ')
    return mids


def link(value):
    if not isinstance(value, str) or len(value) > 2500 or re.search(r'[\x00-\x1f\x7f]', value): return None
    u = urlsplit(value)
    return value if u.scheme in ('https', 'http') and u.hostname and not u.username and not u.password else None


def text(value, limit):
    return value.strip() if isinstance(value, str) and value.strip() and len(value) <= limit and not re.search(r'[\x00-\x1f\x7f]', value) else None


def tax(value):
    # 미표시 and anything unclear stay out; "GST 5%, PST 없음" still adds GST.
    if not isinstance(value, str): return None
    if '별도' in value or 'GST' in value: return 'extra'
    if value in ('포함', '세금 추가 없음'): return 'included'
    return None


def service_id(city_id, row):
    slug = re.sub(r'[^a-z0-9]+', '-', row['name'].lower()).strip('-')[:40] or 'business'
    where = row.get('address') or row.get('website') or ''
    return f"svc:{city_id}:{slug}-{hashlib.sha256((row['name'] + '|' + where).encode()).hexdigest()[:8]}"


ADMISSION_MID = 'festival'  # 크리스마스 마켓 입장료 rows: a price may be 0 (무료) and they carry dates, hours and free times.


def convert(rows, mids):
    """The collection rows as the app reads them; quotes, evidence notes and empty fields are left in the review file."""
    services, dropped = [], []
    for row in rows:
        subs = [s for s in row.get('sub') or [] if s in mids.get(row.get('mid'), set())]
        checked = (row.get('evidence') or {}).get('checkedAt')
        name = text(row.get('name'), 200)
        if not name or not subs or not isinstance(checked, str):
            dropped.append(row.get('name')); continue
        prices = []
        for p in row.get('prices') or []:
            price = dict(item=text(p.get('item'), 200), price=p.get('price'), type=p.get('type'), unit=text(p.get('unit'), 120),
                         sourceUrl=link(p.get('sourceUrl')), observedAt=p.get('observedAt'))
            free_ok = row.get('mid') == ADMISSION_MID
            if any(v in (None, '') for v in price.values()) or not isinstance(price['price'], (int, float)) or price['price'] < 0 or (price['price'] == 0 and not free_ok) or price['type'] not in ('fixed', 'from', 'range', 'hourly'):
                dropped.append(f"{row.get('name')}: {p.get('item')}"); continue
            if text(p.get('itemKo'), 200): price['itemKo'] = p['itemKo'].strip()
            if p.get('sub') in subs: price['sub'] = p['sub']
            if isinstance(p.get('max'), (int, float)) and p['max'] >= p['price']: price['max'] = p['max']
            if tax(p.get('tax')): price['tax'] = tax(p.get('tax'))
            # Only a two-week rate on the page: `price` must be that × 26 ÷ 12 (owner 2026-12-08), the app shows the original.
            if isinstance(p.get('biweekly'), (int, float)) and price['unit'] == 'per_month':
                if abs(p['biweekly'] * 26 / 12 - price['price']) > 0.01: dropped.append(f"{row.get('name')}: {p.get('item')} biweekly"); continue
                price['biweekly'] = p['biweekly']
            # Only a weekly rate on the page: `price` must be that × 52 ÷ 12 (owner 2026-12-12).
            if isinstance(p.get('weekly'), (int, float)) and price['unit'] == 'per_month':
                if abs(p['weekly'] * 52 / 12 - price['price']) > 0.01: dropped.append(f"{row.get('name')}: {p.get('item')} weekly"); continue
                price['weekly'] = p['weekly']
            if free_ok and isinstance(p.get('season'), int) and 2000 < p['season'] < 2200: price['season'] = p['season']  # kept every year so next year can show last year's value
            if p.get('priceSource') == 'community_business_post': price['source'] = 'post'
            prices.append(price)
        service = dict(id=service_id(row['cityId'], row), name=name, mid=row['mid'], subs=subs, checkedAt=checked, prices=prices)
        for key, value in [('address', text(row.get('address'), 300)), ('area', text(row.get('serviceArea'), 300)),
                           ('website', link(row.get('website'))), ('bookingUrl', link(row.get('bookingUrl')))]:
            if value: service[key] = value
        lat, lng = row.get('lat'), row.get('lng')
        if all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in (lat, lng)): service['lat'], service['lng'] = round(lat, 6), round(lng, 6)
        if row.get('korean') is True: service['korean'] = True
        if row.get('chain') is True: service['chain'] = True
        if row.get('priceStatus') == 'quote_only': service['quoteOnly'] = True
        if row.get('mid') == ADMISSION_MID:
            dates = row.get('dates') or {}
            if isinstance(dates.get('from'), str) and isinstance(dates.get('until'), str): service['dates'] = {'from': dates['from'], 'until': dates['until']}
            for key in ('hours', 'freeTimes'):
                if text(row.get(key), 600): service[key] = row[key].strip()
        services.append(service)
    if len({s['id'] for s in services}) != len(services): raise ValueError('DUPLICATE_SERVICE_ID')
    return services, dropped


def keep_ids(services, before):
    """A business keeps the id it was published with (owner 2026-12-09): receipts and reviews hang on it, and a fixed address would change a new hash.
    Matched by name + website, then by a website or a name that only one business has on both sides."""
    old = [s for s in before or [] if isinstance(s, dict) and isinstance(s.get('id'), str)]
    site = lambda s: (urlsplit(s.get('website') or '').netloc.lower().removeprefix('www.') + urlsplit(s.get('website') or '').path.rstrip('/').lower()) or None
    keys = [lambda s: (s['name'], site(s)) if site(s) else None, site, lambda s: s['name']]
    taken, kept = set(), 0
    for key in keys:
        counts = lambda rows: {k: sum(1 for r in rows if key(r) == k) for k in {key(r) for r in rows}}
        old_count, new_count = counts(old), counts(services)
        by_key = {key(s): s['id'] for s in old if key(s) is not None and (key is keys[0] or old_count[key(s)] == 1)}
        for service in services:
            if service.get('kept'): continue
            k = key(service)
            if k is None or (key is not keys[0] and new_count[k] != 1): continue
            if k in by_key and by_key[k] not in taken:
                service['id'] = by_key[k]; service['kept'] = True; taken.add(by_key[k]); kept += 1
    for service in services: service.pop('kept', None)
    if len({s['id'] for s in services}) != len(services): raise ValueError('DUPLICATE_SERVICE_ID')
    return kept


def merged_size(catalog, city_id, services):
    whole = json.loads(json.dumps(catalog)); whole['cities'][city_id]['services'] = services
    # Counted as jsonb::text, the way the database's octet_length check does (see refresh-city-places.py).
    return len(json.dumps(whole, ensure_ascii=False, separators=(', ', ': ')).encode())


def publish(city_id, services, collected_at, token):
    body = json.dumps(services, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    digest = hashlib.sha256(body.encode()).hexdigest()
    tag = '$svc_' + digest[:16] + '$'
    if tag[:-1] in body or "'" in collected_at or not re.fullmatch(r'[a-z_]+', city_id): raise ValueError('INVALID_SERVICE_PAYLOAD')
    send = lambda query: refresh.http(f'https://api.supabase.com/v1/projects/{refresh.PROJECT}/database/query',
                                      json.dumps({'query': query}, ensure_ascii=False).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token})
    # Same 3 MiB request limit as the place catalog (Toronto passed it 2026-12-12): send parts, publish the join only if its sha256 matches.
    for part, start in enumerate(range(0, len(body), refresh.PUBLISH_PART)):
        send(f"insert into private.city_place_catalog_upload(upload_id,part,body) values('{digest}',{part},{tag}{body[start:start+refresh.PUBLISH_PART]}{tag}) on conflict do nothing;")
    return send(f"""with whole as (select string_agg(body,'' order by part) body from private.city_place_catalog_upload where upload_id='{digest}')
      update private.city_place_catalog set payload=jsonb_set(payload,'{{cities,{city_id},services}}',whole.body::jsonb),updated_at=now() from whole
      where id and payload->'cities' ? '{city_id}' and payload->>'collectedAt'='{collected_at}' and encode(sha256(convert_to(whole.body,'UTF8')),'hex')='{digest}'
      returning payload->>'collectedAt' collected_at, jsonb_array_length(payload->'cities'->'{city_id}'->'services') services;
      delete from private.city_place_catalog_upload where upload_id='{digest}' or created_at < now() - interval '2 days';""")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--source', type=Path, required=True, help='businesses.json from the service collection')
    parser.add_argument('--city', default='vancouver')
    parser.add_argument('--output', type=Path)
    parser.add_argument('--publish', action='store_true')
    args = parser.parse_args()
    now = datetime.now(timezone.utc).isoformat()
    out = args.output or Path.home() / 'Library/Application Support/gling/operations/city-services' / refresh.day(now)
    out.mkdir(parents=True, exist_ok=True)
    rows = json.loads(args.source.read_text())
    if not isinstance(rows, list) or any(r.get('cityId') != args.city for r in rows): raise ValueError('SERVICE_CITY_MISMATCH')
    services, dropped = convert(rows, taxonomy())
    catalog = refresh.current_catalog()
    if args.city not in catalog.get('cities', {}): raise ValueError('UNKNOWN_CITY')
    before = catalog['cities'][args.city].get('services')
    kept = keep_ids(services, before)
    size = merged_size(catalog, args.city, services)
    if size > refresh.CATALOG_DB_LIMIT: raise ValueError('PLACE_CATALOG_TOO_LARGE')
    raw = json.dumps(services, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
    digest = hashlib.sha256(raw).hexdigest()
    path = out / f'services-{args.city}-{digest}.json'; path.write_bytes(raw)
    result = dict(status='dry_run', city=args.city, source=str(args.source), source_rows=len(rows), services=len(services),
                  prices=sum(len(s['prices']) for s in services), quote_only=sum('quoteOnly' in s for s in services),
                  dropped=dropped, services_bytes=len(raw), services_sha256=digest, path=str(path),
                  published_collectedAt=catalog['collectedAt'], published_services_before=None if before is None else len(before), ids_kept=kept,
                  catalog_bytes_before=merged_size(catalog, args.city, before) if before is not None else len(json.dumps(catalog, ensure_ascii=False, separators=(', ', ': ')).encode()),
                  catalog_bytes_after=size, catalog_db_limit=refresh.CATALOG_DB_LIMIT)
    if args.publish:
        try: result['write'] = publish(args.city, services, catalog['collectedAt'], refresh.operations_token())
        except Exception as error: result['write_error'] = type(error).__name__  # read back below before deciding
        saved = refresh.current_catalog()
        expected = json.loads(json.dumps(catalog)); expected['cities'][args.city]['services'] = json.loads(raw)
        if saved != expected: raise ValueError('SERVICE_PUBLICATION_NOT_VERIFIED')
        result['status'] = 'published_and_read_back'
    (out / 'result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
