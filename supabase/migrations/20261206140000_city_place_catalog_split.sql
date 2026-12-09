-- The map is one jsonb row for all 11 cities (2 MB on 2026-12-05). Every map lookup below unpacked that whole row, up to
-- eight times a call (meetup_invite_area 250 ms), and 5,000 in-town places a city (owner 2026-12-06) makes it ~14 MB.
-- The publisher and released apps keep the single row; a trigger copies it into one row per city and one row per place
-- in the publisher's own transaction, and the lookups and the per-city download read only those.

-- Room for 5,000 in-town places a city. Keep scripts/refresh-city-places.py CATALOG_DB_LIMIT in step.
alter table private.city_place_catalog
  drop constraint city_place_catalog_payload_check,
  add constraint city_place_catalog_payload_check check(jsonb_typeof(payload)='object' and jsonb_typeof(payload->'cities') is not distinct from 'object'
    and jsonb_typeof(payload->'collectedAt') is not distinct from 'string' and octet_length(payload::text)<=16000000);

-- Copies of private.city_place_catalog; only the trigger below writes them.
create table private.city_place_catalog_city (
  city_id text primary key,
  has_regional boolean not null,
  -- The published catalog cut to this city: every field as published, with city-keyed parts holding only this city.
  payload jsonb not null
);
create table private.city_place_catalog_place (
  city_id text not null,
  list text not null,
  ordinal integer not null,
  place_id text not null,
  latitude numeric,
  longitude numeric,
  entry jsonb not null,
  primary key (city_id, list, ordinal)
);
create index city_place_catalog_place_id on private.city_place_catalog_place(city_id, place_id);
create index city_place_catalog_place_pin on private.city_place_catalog_place(city_id, latitude, longitude);
-- The publisher's query API refuses request bodies over 3 MiB (413, measured 2026-12-06), so scripts/refresh-city-places.py
-- sends the catalog text here in parts and publishes the joined text only when its sha256 matches.
create table private.city_place_catalog_upload (
  upload_id text not null,
  part integer not null,
  body text not null,
  created_at timestamptz not null default now(),
  primary key (upload_id, part)
);
alter table private.city_place_catalog_city enable row level security;
alter table private.city_place_catalog_place enable row level security;
alter table private.city_place_catalog_upload enable row level security;
revoke all on private.city_place_catalog_city, private.city_place_catalog_place, private.city_place_catalog_upload
  from public,anon,authenticated,service_role;

create function private.split_city_place_catalog()
returns trigger language plpgsql set search_path='' as $$
declare v_city_id text; v_city jsonb; slice jsonb; base jsonb; path text;
begin
  delete from private.city_place_catalog_place where true;
  delete from private.city_place_catalog_city where true;
  if tg_op='DELETE' then return null; end if;
  base := new.payload - 'cities';
  for v_city_id, v_city in select k,v from jsonb_each(new.payload->'cities') c(k,v) where jsonb_typeof(v)='object' loop
    slice := base || jsonb_build_object('cities',jsonb_build_object(v_city_id,v_city));
    if jsonb_typeof(slice->'externalRatings')='array' then
      slice := jsonb_set(slice,'{externalRatings}',coalesce((select jsonb_agg(r order by n)
        from jsonb_array_elements(slice->'externalRatings') with ordinality x(r,n) where r->>'cityId'=v_city_id),'[]'::jsonb));
    end if;
    foreach path in array array['{photoCatalog,cities}','{photoCatalog,flickrCatalog,cities}','{photoCatalog,additionalCatalog,cities}'] loop
      if jsonb_typeof(slice #> path::text[])='object' then
        slice := jsonb_set(slice,path::text[],coalesce((select jsonb_object_agg(k,v) from jsonb_each(slice #> path::text[]) e(k,v) where k=v_city_id),'{}'::jsonb));
      end if;
    end loop;
    insert into private.city_place_catalog_city(city_id,has_regional,payload) values(v_city_id,v_city ? 'regionalPlaces',slice);
  end loop;
  insert into private.city_place_catalog_place(city_id,list,ordinal,place_id,latitude,longitude,entry)
    select c.k,l,e.n,e.v->>'id',
      case when jsonb_typeof(e.v->'latitude')='number' then (e.v->>'latitude')::numeric end,
      case when jsonb_typeof(e.v->'longitude')='number' then (e.v->>'longitude')::numeric end,e.v
    from jsonb_each(new.payload->'cities') c(k,v)
      cross join unnest(array['places','regionalPlaces','extraPlaces','morePlaces']) l
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c.v->l)='array' then c.v->l else '[]'::jsonb end) with ordinality e(v,n)
    where jsonb_typeof(c.v)='object' and e.v->>'id' is not null;
  return null;
end $$;
revoke all on function private.split_city_place_catalog() from public,anon,authenticated,service_role;
create trigger city_place_catalog_split after insert or update of payload or delete on private.city_place_catalog
  for each row execute function private.split_city_place_catalog();
update private.city_place_catalog set payload=payload where id;

-- One city's catalog, for apps that download only the city on screen.
create function public.get_city_place_catalog_city(p_city_id text)
returns jsonb language sql stable security definer set search_path='' as $$
  select c.payload from private.city_place_catalog_city c where c.city_id=p_city_id;
$$;
revoke all on function public.get_city_place_catalog_city(text) from public,anon,authenticated,service_role;
grant execute on function public.get_city_place_catalog_city(text) to anon,authenticated;

create or replace function private.meetup_invite_area(p_body text, p_city text)
returns text language sql stable security definer set search_path='' as $$
  with pin as (
    select distinct p.latitude::float8 lat,p.longitude::float8 lng
    from private.city_place_catalog_place p
    where p.city_id=p_city and p.place_id=private.meetup_place_key(p_body) and p.entry->>'cityId'=p_city
      and p.latitude is not null and p.longitude is not null
  ), area(city,id,lat,lng) as (values
    ('vancouver','downtown',49.282,-123.12),('vancouver','west-end',49.286,-123.134),
    ('vancouver','yaletown',49.275,-123.122),('vancouver','kitsilano',49.268,-123.168),
    ('vancouver','mount-pleasant',49.263,-123.1),('vancouver','commercial-drive',49.27,-123.07),
    ('vancouver','oakridge',49.233,-123.117),('vancouver','ubc',49.261,-123.246),
    ('vancouver','north-vancouver',49.32,-123.072),('vancouver','west-vancouver',49.328,-123.16),
    ('vancouver','metrotown',49.226,-123.004),('vancouver','brentwood',49.267,-123.001),
    ('vancouver','joyce',49.238,-123.032),('vancouver','edmonds',49.212,-122.959),
    ('vancouver','burquitlam',49.261,-122.89),('vancouver','coquitlam',49.25,-122.85),
    ('vancouver','coquitlam-centre',49.277,-122.8),('vancouver','port-moody',49.284,-122.832),
    ('vancouver','new-westminster',49.206,-122.911),('vancouver','richmond',49.167,-123.134),
    ('vancouver','surrey',49.19,-122.849),('vancouver','langley',49.104,-122.66),('vancouver','delta',49.163,-122.902),
    ('vancouver','ladner',49.089,-123.082),('vancouver','tsawwassen',49.006,-123.083),
    ('vancouver','port-coquitlam',49.262,-122.781),('vancouver','maple-ridge',49.219,-122.598),
    ('vancouver','white-rock',49.025,-122.802),
    ('toronto','downtown',43.651,-79.383),('toronto','koreatown',43.665,-79.418),
    ('toronto','yonge-eglinton',43.706,-79.399),('toronto','north-york',43.768,-79.413),
    ('toronto','finch',43.78,-79.416),('toronto','thornhill',43.815,-79.424),('toronto','richmond-hill',43.883,-79.44),
    ('toronto','vaughan',43.837,-79.508),('toronto','markham',43.856,-79.337),('toronto','scarborough',43.773,-79.258),
    ('toronto','etobicoke',43.621,-79.513),('toronto','mississauga',43.589,-79.644),
    ('montreal','downtown',45.502,-73.567),('montreal','old-montreal',45.508,-73.554),
    ('montreal','plateau',45.523,-73.58),('montreal','mile-end',45.525,-73.6),
    ('montreal','cote-des-neiges',45.496,-73.622),('montreal','ndg',45.473,-73.615),
    ('montreal','westmount',45.485,-73.596),('montreal','verdun',45.458,-73.57),
    ('montreal','saint-laurent',45.51,-73.68),('montreal','laval',45.56,-73.72),('montreal','brossard',45.45,-73.465)
  ), nearest as (
    select a.id,12742*asin(sqrt(power(sin(radians(a.lat-pin.lat)/2),2)
      +cos(radians(pin.lat))*cos(radians(a.lat))*power(sin(radians(a.lng-pin.lng)/2),2))) km
    from pin join area a on a.city=p_city
    -- Two map rows on the same id but different spots: unknown which one, so none.
    where (select count(*) from pin)=1
  )
  select id from nearest where km<=6 order by km,id limit 1;
$$;

create or replace function private.post_catalog_place(p_body text, p_city text)
returns jsonb language sql stable security definer set search_path='' as $$
  with pin as materialized (
    select m[1]::numeric lat, m[2]::numeric lng
    from regexp_match(coalesce(p_body,''),
      '(?:^|\n)Google 지도: https://www\.google\.com/maps/search/\?api=1&query=(-?[0-9]{1,3}(?:\.[0-9]{1,15})?)%2C(-?[0-9]{1,3}(?:\.[0-9]{1,15})?)(?:\n|$)') m
  ), hits as (
    select p.place_id id,p.entry->>'name' name
    from pin join private.city_place_catalog_place p on p.city_id=p_city and p.latitude=pin.lat and p.longitude=pin.lng
    where p.entry->>'cityId'=p_city and length(btrim(coalesce(p.entry->>'name',''))) between 1 and 300
  )
  -- Two places on the same spot: unknown which one, so none.
  select case when count(distinct id)=1 then jsonb_build_object('id',min(id),'name',min(name)) end from hits;
$$;

-- Also reads extraPlaces and morePlaces: places past the first 200 of a city could not be saved (SAVED_TARGET_UNAVAILABLE).
create or replace function private.saved_place_info(p_city text, p_key text)
returns jsonb language plpgsql stable security definer set search_path='' as $$ declare item jsonb; begin
 if exists(select 1 from private.webshop_place_links l join private.merchants m on m.id=l.merchant_id
  where l.place_key=p_key and (l.city_id<>p_city or m.city_id<>p_city)) then return null; end if;
 select p.entry into item from private.city_place_catalog_place p
  where p.city_id=p_city and p.place_id=p_key and p.entry->>'cityId'=p_city and p_key ~ '^osm:(node|way|relation):[1-9][0-9]{0,19}$'
  and p.entry->>'category' in ('food','cafe','places') and jsonb_typeof(p.entry->'name')='string' and length(btrim(p.entry->>'name')) between 1 and 300
  and jsonb_typeof(p.entry->'address')='string' and length(p.entry->>'address')<=1000
  and p.latitude between 40 and 85 and p.longitude between -142 and -52
  and p.entry->>'sourceUrl'='https://www.openstreetmap.org/'||replace(substr(p_key,5),':','/')
  order by array_position(array['places','regionalPlaces','extraPlaces','morePlaces'],p.list),p.ordinal limit 1;
 if item is not null then return jsonb_build_object('name',item->>'name','address',coalesce(item->>'address','')); end if;
 -- A present regional field is authoritative, including empty or malformed tombstones.
 if p_key ~ '^osm:' and exists(select 1 from private.city_place_catalog_city c where c.city_id=p_city and c.has_regional) then return null; end if;
 select jsonb_build_object('name',name,'address',address) into item from private.saved_partner_places where city_id=p_city and place_key=p_key;
 return item;
end $$;

create or replace function public.get_city_place_saves(p_city_id text)
returns jsonb language sql stable security definer set search_path='' as $$
  with pins as materialized (
    -- Posts with a map line, before the visibility check: get_public_post costs ~6ms a post, so it runs only on the few
    -- posts whose line sits on exactly one map place (spots), not on every post of the last 30 days.
    select p.id,p.author_id,p.created_at,m[1]::numeric lat,m[2]::numeric lng from public.posts p
      cross join lateral regexp_match(coalesce(p.body,''),
        '(?:^|\n)Google 지도: https://www\.google\.com/maps/search/\?api=1&query=(-?[0-9]{1,3}(?:\.[0-9]{1,15})?)%2C(-?[0-9]{1,3}(?:\.[0-9]{1,15})?)(?:\n|$)') m
    where p.city_id=p_city_id and p.status='published' and p.room_preview is null and p.created_at>=now()-interval '30 days'
      and m is not null
  ), spots as materialized (
    -- Two places on the same spot: unknown which one, so neither. Each pin is one index lookup: without "offset 0" the planner
    -- flattens this, guesses 1 row for the jsonb filters and compares every place of the city with every pin (2M pairs at 5,000).
    select pins.id,min(c.place_id) place_key,pins.author_id,pins.created_at from pins cross join lateral (
      select p.place_id from private.city_place_catalog_place p
      where p.city_id=p_city_id and p.latitude=pins.lat and p.longitude=pins.lng and p.entry->>'cityId'=p_city_id
        and length(btrim(coalesce(p.entry->>'name',''))) between 1 and 300 offset 0) c
      group by pins.id,pins.author_id,pins.created_at having count(distinct c.place_id)=1
  ), acts as (
    select s.place_key,s.user_id,s.created_at acted_at,true saved from private.saved_places s where s.city_id=p_city_id
    union all
    select l.place_key,sm.user_id,sm.created_at,true from private.webshop_place_links l
      join private.saved_merchants sm on sm.merchant_id=l.merchant_id where l.city_id=p_city_id
    union all
    -- 가 봤어요 is kept against the saved key: 'place:<city>:<place key>', or the business's key once the place links to one.
    select substr(b.saved_key,char_length(p_city_id)+8),b.user_id,b.been_at,false from private.saved_place_been b
      where starts_with(b.saved_key,'place:'||p_city_id||':')
    union all
    select l.place_key,b.user_id,b.been_at,false from private.webshop_place_links l
      join private.saved_place_been b on b.saved_key='merchant:'||l.city_id||':'||l.merchant_id::text where l.city_id=p_city_id
    union all
    select p.place_review_osm_id,p.author_id,p.created_at,false from public.posts p
      where p.city_id=p_city_id and p.place_review_osm_id is not null and p.place_review_score is not null
        and p.status='published' and p.created_at>=now()-interval '30 days' and exists(select 1 from public.get_public_post(p.id))
    union all
    select s.place_key,s.author_id,s.created_at,false from spots s where exists(select 1 from public.get_public_post(s.id))
  ), people as (
    select a.place_key,a.user_id,bool_or(a.saved) saved,max(a.acted_at) last_at from acts a
    where private.is_active_account(a.user_id) and not private.is_operated_character(a.user_id)
    group by a.place_key,a.user_id
  ), totals as (
    select p.place_key,(count(*) filter (where p.saved))::integer savers,
      (count(*) filter (where p.last_at>=now()-interval '7 days'))::integer recent,
      (count(*) filter (where p.last_at>=now()-interval '30 days'))::integer monthly,max(p.last_at) last_at
    from people p group by p.place_key
  ), ranked as (
    select t.place_key,t.savers,case
      when t.recent>=2 and row_number() over (order by t.recent desc,t.last_at desc,t.place_key)<=10 then 'trending'
      when t.monthly>=2 and row_number() over (order by t.monthly desc,t.last_at desc,t.place_key)<=20 then 'popular' end status
    from totals t
  ), shown as (
    -- A place with a state always fits in the 2000 rows released apps accept.
    select r.* from ranked r where r.savers>0 or r.status is not null
    order by r.status is null,r.savers desc,r.place_key limit 2000
  )
  select coalesce(jsonb_agg(jsonb_build_object('placeKey',s.place_key,'saverCount',s.savers,'status',s.status)
    order by s.status is null,s.savers desc,s.place_key),'[]'::jsonb) from shown s
$$;
