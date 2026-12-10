-- 생활 서비스 제보 넓히기 (owner 2026-12-09 "지도에 가격업데이트나 업체+가격정보 업데이트를 유저로부터 받을수잇게 해주고").
-- 1) The receipt queue (20261208120000_service_price_reports.sql) also takes a business that is not on the list: its name, kind,
--    address or link and one price, with a receipt/quote photo or a link as evidence. Same table, same daily cap, same admin queue;
--    nothing reaches the compare until an admin approves it.
-- 2) Per-business clicks (owner 2026-12-09 "비지니스로 타고가서 구글맵연결하는거 이거 데이터애널리틱스에 다 연결되어잇어?"):
--    Google Maps, website/booking and phone taps on a service card or a business profile are product events with the business id,
--    and the admin 대상별 행동 table shows them as 비즈니스 rows.

alter table private.service_price_reports
  alter column service_id drop not null, alter column photo_path drop not null, alter column fingerprint drop not null,
  add column business_name text check(business_name=btrim(business_name) and char_length(business_name) between 1 and 120 and business_name !~ '[[:cntrl:]]'),
  add column business_place text check(business_place=btrim(business_place) and char_length(business_place) between 1 and 300 and business_place !~ '[[:cntrl:]]'),
  add column evidence_url text check(evidence_url ~ '^https://[^[:space:][:cntrl:]]{4,490}$'),
  -- A listed business (service_id) or a new one (name + place), never both.
  add constraint service_price_reports_target check((service_id is null)=(business_name is not null) and (business_name is null)=(business_place is null)),
  -- A listed business keeps the receipt-only rule; a new one needs a photo or a link.
  add constraint service_price_reports_evidence check(case when service_id is not null then photo_path is not null and evidence_url is null
    else photo_path is not null or evidence_url is not null end),
  add constraint service_price_reports_photo check((photo_path is null)=(fingerprint is null));

create function public.submit_service_business_report(p_city_id text,p_sub text,p_name text,p_place text,p_item text,
  p_price numeric,p_tax text,p_paid_on date,p_path text,p_evidence_url text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o record; new_id uuid; link text:=nullif(btrim(coalesce(p_evidence_url,'')),'');
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  perform private.assert_active_account(u);
  if p_city_id is null or p_city_id !~ '^[a-z][a-z0-9-]{0,63}$' or not exists(select 1 from public.cities c where c.id=p_city_id and c.is_open)
    or p_sub is null or p_sub !~ '^[a-z_]{1,40}$' or p_name is null or p_place is null or p_item is null
    or p_price is null or p_price<=0 or p_price>=100000 or p_price<>round(p_price,2)
    or p_tax is null or p_tax not in ('included','extra') or p_paid_on is null
    or p_paid_on<(now() at time zone 'America/Vancouver')::date-180 or p_paid_on>(now() at time zone 'America/Vancouver')::date+1
    or (p_path is null and link is null)
    or (p_path is not null and (split_part(p_path,'/',1)<>u::text or not private.can_upload_service_receipt(p_path)))
    then raise exception 'INVALID_SERVICE_PRICE_REPORT'; end if;
  perform private.enforce_rate_limit('service_price_report',5,interval '1 day');
  if p_path is not null then
    select o2.created_at, nullif(btrim(o2.metadata->>'eTag','"'),'') etag into o from storage.objects o2
      where o2.bucket_id='service-price-receipts' and o2.name=p_path and (o2.owner_id=u::text or o2.owner=u)
        and o2.metadata->>'mimetype'='image/webp'
        and case when o2.metadata->>'size' ~ '^[0-9]{1,10}$' then (o2.metadata->>'size')::bigint between 1 and 2097152 else false end;
    if o.created_at is null or o.etag is null then raise exception 'INVALID_SERVICE_PRICE_REPORT'; end if;
    if exists(select 1 from private.service_price_reports where fingerprint=o.etag) then raise exception 'PHOTO_DUPLICATE'; end if;
  end if;
  insert into private.service_price_reports(user_id,city_id,service_id,sub,item,unit,price,tax,paid_on,photo_path,fingerprint,business_name,business_place,evidence_url)
    values(u,p_city_id,null,p_sub,btrim(p_item),'per_service',p_price,p_tax,p_paid_on,p_path,case when p_path is not null then o.etag end,
      btrim(p_name),btrim(p_place),link)
    returning id into new_id;
  return new_id;
exception when check_violation then raise exception 'INVALID_SERVICE_PRICE_REPORT';
end $$;

-- A new business is sent as serviceId 'report:<id>' with its name and place: older apps match no card with it and ignore it.
create or replace function public.get_service_price_reports(p_city_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_city_id is null or p_city_id !~ '^[a-z][a-z0-9-]{0,63}$' then raise exception 'INVALID_SERVICE_PRICE_REPORT'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'serviceId',coalesce(r.service_id,'report:'||r.id),'sub',r.sub,'item',r.item,'unit',r.unit,
      'price',r.price,'tax',r.tax,'paidOn',r.paid_on,'status',r.status,'mine',r.user_id=u)
      ||case when r.business_name is not null then jsonb_build_object('name',r.business_name,'place',r.business_place) else '{}'::jsonb end
      ||case when r.user_id=u and r.status='rejected' then jsonb_build_object('note',r.reject_note) else '{}'::jsonb end
      order by r.paid_on desc,r.reviewed_at desc nulls first)
    from (select * from private.service_price_reports x where x.city_id=p_city_id
      and (x.status='approved' or (x.user_id=u and x.created_at>now()-interval '60 days'))
      order by x.paid_on desc limit 2000) r),'[]'::jsonb);
end $$;

create or replace function public.get_admin_service_price_reports() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  perform public.log_admin_access('evidence',null,null);
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'cityId',r.city_id,'serviceId',r.service_id,'serviceName',e->>'name',
      'businessName',r.business_name,'place',r.business_place,'evidenceUrl',r.evidence_url,
      'sub',r.sub,'item',r.item,'unit',r.unit,'price',r.price,'tax',r.tax,'paidOn',r.paid_on,'photoPath',r.photo_path,'createdAt',r.created_at,
      'current',(select min((pr->>'price')::numeric) from jsonb_array_elements(case when jsonb_typeof(e->'prices')='array' then e->'prices' else '[]'::jsonb end) pr
        where coalesce(pr->>'itemKo',pr->>'item')=r.item and pr->>'unit'=r.unit and jsonb_typeof(pr->'price')='number'),
      'senderApproved',(select count(*) from private.service_price_reports a where a.user_id=r.user_id and a.status='approved'))
      order by r.created_at)
    from (select * from private.service_price_reports where status='pending' order by created_at limit 100) r
    left join lateral (select case when r.service_id is not null then private.service_catalog_entry(r.city_id,r.service_id) end e) c on true),'[]'::jsonb);
end $$;

create or replace function public.review_admin_service_price_report(p_id uuid,p_approve boolean,p_note text default null) returns void
language plpgsql security definer set search_path='' as $$
declare r private.service_price_reports; note text:=left(nullif(btrim(coalesce(p_note,'')),''),300); name text;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_id is null or p_approve is null or (not p_approve and note is null) then raise exception 'INVALID_SERVICE_PRICE_REVIEW'; end if;
  select * into r from private.service_price_reports where id=p_id for update;
  if r.id is null then raise exception 'SERVICE_PRICE_REPORT_NOT_FOUND'; end if;
  if r.status<>'pending' then raise exception 'SERVICE_PRICE_REPORT_ALREADY_REVIEWED'; end if;
  update private.service_price_reports set status=case when p_approve then 'approved' else 'rejected' end,
    reject_note=case when p_approve then null else note end, reviewed_at=now(), reviewed_by=auth.uid(),
    delete_after=now()+interval '30 days' where id=r.id;
  perform public.log_admin_access('evidence',r.user_id,r.id);
  if private.is_active_account(r.user_id) then
    name:=coalesce(left(coalesce(r.business_name,private.service_catalog_entry(r.city_id,r.service_id)->>'name'),80),'비즈니스');
    -- English copy: service_price_reviewed in src/lib/notification-copy.ts.
    perform private.create_notification(r.user_id,'service_price_reviewed',null,'service_price_report',r.id,
      case when r.service_id is null then case when p_approve then '알려 주신 ‘'||name||'’ 비즈니스를 비교 창에 넣었어요.'
          else '알려 주신 ‘'||name||'’ 비즈니스는 이번에 넣지 못했어요. '||note end
        when p_approve then '보내 주신 ‘'||name||'’ 영수증 가격을 비교 창에 넣었어요.'
        else '보내 주신 ‘'||name||'’ 영수증은 이번에 반영하지 못했어요. '||note end,'/discover');
  end if;
end $$;

-- A link-only report has no photo to delete.
create or replace function public.claim_service_receipt_cleanup(p_limit integer default 100) returns table(id uuid, path text)
language sql stable security definer set search_path='' as $$
  (select r.id, r.photo_path from private.service_price_reports r where r.deleted_at is null and r.delete_after<=now() and r.photo_path is not null
    order by r.delete_after limit least(greatest(coalesce(p_limit,100),1),100))
  union all
  (select null::uuid, o.name from storage.objects o where o.bucket_id='service-price-receipts' and o.created_at<now()-interval '1 day'
    and not exists(select 1 from private.service_price_reports r where r.photo_path=o.name)
    order by o.created_at limit least(greatest(coalesce(p_limit,100),1),100));
$$;

alter function public.submit_service_business_report(text,text,text,text,text,numeric,text,date,text,text) owner to postgres;
revoke all on function public.submit_service_business_report(text,text,text,text,text,numeric,text,date,text,text) from public,anon,authenticated,service_role;
grant execute on function public.submit_service_business_report(text,text,text,text,text,numeric,text,date,text,text) to authenticated;

-- 2) 비즈니스 클릭 -------------------------------------------------------------
alter table private.performance_targets drop constraint performance_targets_kind_check;
alter table private.performance_targets add constraint performance_targets_kind_check check(kind in ('event','place','business'));
alter table private.product_events drop constraint product_events_kind_check;
alter table private.product_events add constraint product_events_kind_check check(kind in ('notification_push_open','notification_inbox_open','event_view','event_website',
  'place_view','place_directions','place_website','business_view','business_directions','business_website','business_call','client_error','photo_upload_error','map_error'));

-- Same as 20261014210000_admin_performance.sql plus the business branch: a catalog service (svc:<city>:<slug>), an approved
-- new-business report (report:<uuid>) or a business profile (uuid, only while its public profile is readable).
create or replace function public.record_product_event(p_kind text,p_target_id text,p_city_id text,p_platform text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); city text; target text:=coalesce(p_target_id,''); label text; notice public.notifications; inserted bigint; profile jsonb;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  perform private.assert_active_account(uid);
  if p_kind is null or p_kind not in ('notification_push_open','notification_inbox_open','event_view','event_website',
      'place_view','place_directions','place_website','business_view','business_directions','business_website','business_call','client_error','photo_upload_error','map_error')
    or p_platform is null or p_platform not in ('ios','android','web') then raise exception 'INVALID_PRODUCT_EVENT'; end if;
  if exists(select 1 from auth.users u where u.id=uid and (u.email like '%@seed.gling.invalid'
    or u.raw_app_meta_data->>'role'='admin' or u.raw_app_meta_data->'review_access'='true'::jsonb
    or u.raw_app_meta_data->'analytics_internal'='true'::jsonb)) then return false; end if;
  if p_kind in ('notification_push_open','notification_inbox_open') then
    if p_city_id is not null or target !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then raise exception 'INVALID_PRODUCT_EVENT'; end if;
    select n.* into notice from public.notifications n where n.id=target::uuid and n.user_id=uid and private.can_read_notification(n);
    if not found then return false; end if;
    city:=coalesce(notice.city_id,(select p.city_id from public.profiles p where p.id=uid));
  elsif p_kind in ('event_view','event_website') then
    if target !~ '^[A-Za-z0-9_-]{1,100}$' or p_city_id is null then raise exception 'INVALID_PRODUCT_EVENT'; end if;
    select left(btrim(e->>'name'),200) into label from public.ticketmaster_event_cache c
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c.payload->'events')='array' then c.payload->'events'
        when jsonb_typeof(c.payload->'event')='object' then jsonb_build_array(c.payload->'event') else '[]'::jsonb end) e
      join public.cities city on city.id=p_city_id and city.is_open
      where split_part(c.cache_key,':',2)=p_city_id and c.updated_at>now()-interval '24 hours'
        and e->>'id'=target and e->>'country'='CA'
        and regexp_replace(lower(normalize(btrim(e->>'city'),NFD)),U&'[\0300-\036f]','','g')=p_city_id
        and length(btrim(e->>'name'))>0 order by c.updated_at desc limit 1;
    if label is null then raise exception 'EVENT_NOT_FOUND'; end if;
    city:=p_city_id;
    insert into private.performance_targets(kind,city_id,target_id,name) values('event',city,target,label)
      on conflict(kind,city_id,target_id) do update set name=excluded.name;
  elsif p_kind in ('place_view','place_directions','place_website') then
    if target !~ '^osm:(node|way|relation):[0-9]+$' or p_city_id is null then raise exception 'INVALID_PRODUCT_EVENT'; end if;
    if not exists(select 1 from private.performance_targets t join public.cities c on c.id=t.city_id and c.is_open
      where t.kind='place' and t.city_id=p_city_id and t.target_id=target) then raise exception 'PLACE_NOT_FOUND'; end if;
    city:=p_city_id;
  elsif p_kind in ('business_view','business_directions','business_website','business_call') then
    if p_city_id is null or p_city_id !~ '^[a-z][a-z0-9-]{0,63}$' or length(target)>100 then raise exception 'INVALID_PRODUCT_EVENT'; end if;
    if target ~ '^svc:[a-z0-9-]{1,64}:[a-z0-9-]{1,80}$' and split_part(target,':',2)=p_city_id then
      label:=left(btrim(private.service_catalog_entry(p_city_id,target)->>'name'),200);
    elsif target ~ '^report:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select left(r.business_name,200) into label from private.service_price_reports r
        where r.id=substr(target,8)::uuid and r.city_id=p_city_id and r.status='approved' and r.business_name is not null;
    elsif target ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      profile:=public.get_merchant_profile(target::uuid);
      if profile->>'city_id'=p_city_id then label:=left(btrim(profile->>'name'),200); end if;
    else raise exception 'INVALID_PRODUCT_EVENT';
    end if;
    if label is null or label='' then raise exception 'BUSINESS_NOT_FOUND'; end if;
    if not exists(select 1 from public.cities c where c.id=p_city_id and c.is_open) then raise exception 'BUSINESS_NOT_FOUND'; end if;
    city:=p_city_id;
    insert into private.performance_targets(kind,city_id,target_id,name) values('business',city,target,label)
      on conflict(kind,city_id,target_id) do update set name=excluded.name;
  else
    if p_target_id is not null or p_city_id is not null then raise exception 'INVALID_PRODUCT_EVENT'; end if;
    select p.city_id into city from public.profiles p where p.id=uid;
  end if;
  perform private.enforce_rate_limit('product_event',60,interval '1 minute');
  insert into private.product_events(user_id,kind,target_id,city_id,platform) values(uid,p_kind,target,city,p_platform)
    on conflict do nothing returning id into inserted;
  return inserted is not null;
end;
$$;
alter function public.record_product_event(text,text,text,text) owner to postgres;
revoke all on function public.record_product_event(text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.record_product_event(text,text,text,text) to authenticated;

-- 대상별 행동: business rows with their own 전화 count; directions/websites count places and businesses alike.
do $$
declare d text;
  kinds constant text:='''event_view'',''event_website'',''place_view'',''place_directions'',''place_website'')';
  directions constant text:='count(*) filter(where e.kind=''place_directions'') directions,';
  websites constant text:='count(*) filter(where e.kind in (''event_website'',''place_website'')) websites';
  views constant text:='count(*) filter(where e.kind in (''event_view'',''place_view'')) views,';
  ordering constant text:='order by views desc,websites desc,t.name limit 25';
begin
  d:=pg_get_functiondef('public.get_admin_performance(integer,text,text,boolean,text)'::regprocedure);
  if array_length(string_to_array(d,kinds),1)<>3 or strpos(d,directions)=0 or strpos(d,websites)=0 or strpos(d,views)=0 or strpos(d,ordering)=0
    then raise exception 'admin performance anchors missing'; end if;
  d:=replace(d,kinds,'''event_view'',''event_website'',''place_view'',''place_directions'',''place_website'',''business_view'',''business_directions'',''business_website'',''business_call'')');
  d:=replace(d,views,'count(*) filter(where e.kind in (''event_view'',''place_view'',''business_view'')) views,');
  d:=replace(d,directions,'count(*) filter(where e.kind in (''place_directions'',''business_directions'')) directions,count(*) filter(where e.kind=''business_call'') calls,');
  d:=replace(d,websites,'count(*) filter(where e.kind in (''event_website'',''place_website'',''business_website'')) websites');
  d:=replace(d,ordering,'order by count(*) desc,t.name limit 25');
  execute d;
end $$;

-- 모르는 분석 대상은 묶음 전체를 거절하므로, 앱 빌드보다 먼저 운영에 들어가야 한다.
insert into private.behavior_targets(id) values
  ('service.card'),('service.website'),('service.price-source'),('service.maps'),
  ('service.map.compare'),('service.map.website'),('service.map.maps'),('service.map.close'),
  ('service.business.open'),('service.business.sub'),('service.map.profile'),
  -- The service profile's own buttons (one id each, so 웹사이트 and Google Maps are not one row) and the 10-point review scores.
  ('service.profile.website'),('service.profile.maps'),
  ('merchant.review.score.1'),('merchant.review.score.1.5'),('merchant.review.score.2'),('merchant.review.score.2.5'),('merchant.review.score.3'),
  ('merchant.review.score.3.5'),('merchant.review.score.4'),('merchant.review.score.4.5'),('merchant.review.score.5'),('merchant.review.score.5.5'),
  ('merchant.review.score.6'),('merchant.review.score.6.5'),('merchant.review.score.7'),('merchant.review.score.7.5'),('merchant.review.score.8'),
  ('merchant.review.score.8.5'),('merchant.review.score.9'),('merchant.review.score.9.5'),('merchant.review.score.10')
on conflict do nothing;

-- The service profile (/service/<id>) is its own screen for visits and button events (src/lib/analytics.ts 'service-detail').
do $$
declare definition text;
begin
  definition:=pg_get_functiondef('public.record_behavior_events(text,text,jsonb)'::regprocedure);
  if strpos(definition,'''events'',''event-detail''')=0 then raise exception 'BEHAVIOR_SCREEN_CHECK_CHANGED'; end if;
  execute replace(definition,'''events'',''event-detail''','''events'',''event-detail'',''service-detail''');
  definition:=pg_get_functiondef('public.record_app_visit(text,text,text)'::regprocedure);
  if strpos(definition,'''events'',''event-detail''')=0 then raise exception 'VISIT_SCREEN_CHECK_CHANGED'; end if;
  execute replace(definition,'''events'',''event-detail''','''events'',''event-detail'',''service-detail''');
end;
$$;
notify pgrst,'reload schema';
