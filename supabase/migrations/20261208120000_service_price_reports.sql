-- 생활 서비스 가격 제보 (owner 2026-12-08 "유저들이 요청해서 가격업데이트 할수잇도록 물론 그거 요청할때, 영수증첨부해서 인증할수잇도록").
-- A member sends the price they paid with a receipt photo (card number and name covered in the app). Nothing is public until an
-- admin approves it; then the amount, tax and date (never the photo or the sender) reach everyone's compare. The photo is only for
-- the sender and audited admins, and is deleted 30 days after review by the service-receipt-cleanup function. The reward is a badge.

create table private.service_price_reports(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  city_id text not null references public.cities(id),
  service_id text not null check(service_id ~ '^svc:[a-z0-9-]{1,64}:[a-z0-9-]{1,80}$'),
  sub text not null check(sub ~ '^[a-z_]{1,40}$'),
  item text not null check(item=btrim(item) and char_length(item) between 1 and 120 and item !~ '[[:cntrl:]]'),
  unit text not null check(unit=btrim(unit) and char_length(unit) between 1 and 120 and unit !~ '[[:cntrl:]]'),
  price numeric(9,2) not null check(price>0 and price<100000),
  tax text not null check(tax in ('included','extra')),
  paid_on date not null,
  photo_path text not null unique,
  -- Storage eTag (content hash) of the receipt: the same file cannot be sent twice.
  fingerprint text not null unique,
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  reject_note text check(char_length(reject_note)<=300),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  delete_after timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check((status='pending')=(reviewed_at is null)),
  check((status='pending')=(delete_after is null))
);
create index service_price_reports_city on private.service_price_reports(city_id,status);
create index service_price_reports_user on private.service_price_reports(user_id,created_at desc);
create index service_price_reports_cleanup on private.service_price_reports(delete_after) where deleted_at is null;
alter table private.service_price_reports enable row level security;
revoke all on private.service_price_reports from public,anon,authenticated,service_role;
alter table private.service_price_reports owner to postgres;

-- One business of the published catalog (cities[<city>].services), or null.
create function private.service_catalog_entry(p_city_id text,p_service_id text) returns jsonb
language sql stable security definer set search_path='' as $$
  select s from private.city_place_catalog_city c
    cross join lateral jsonb_array_elements(case when jsonb_typeof(c.payload->'cities'->p_city_id->'services')='array'
      then c.payload->'cities'->p_city_id->'services' else '[]'::jsonb end) s
  where c.city_id=p_city_id and s->>'id'=p_service_id limit 1;
$$;

-- The reply to the sender ('system', so it is never throttled). English copy: service_price_reviewed in src/lib/notification-copy.ts.
do $$
declare definition text;
begin
  select pg_get_constraintdef(oid) into definition from pg_constraint
    where conrelid='public.notifications'::regclass and conname='notifications_kind_check';
  if definition is null or definition not like 'CHECK (%' or definition like '%service_price_reviewed%' then raise exception 'SERVICE_PRICE_KIND_CHANGED'; end if;
  alter table public.notifications drop constraint notifications_kind_check;
  execute 'alter table public.notifications add constraint notifications_kind_check '||
    replace(definition,'CHECK (','CHECK (kind = ''service_price_reviewed'' or ');
  select pg_get_constraintdef(oid) into definition from pg_constraint
    where conrelid='public.notifications'::regclass and conname='notifications_target_type_check';
  if definition is null or definition not like 'CHECK (%' or definition like '%service_price_report%' then raise exception 'SERVICE_PRICE_TARGET_CHANGED'; end if;
  alter table public.notifications drop constraint notifications_target_type_check;
  execute 'alter table public.notifications add constraint notifications_target_type_check '||
    replace(definition,'CHECK (','CHECK (target_type = ''service_price_report'' or ');
  definition:=pg_get_functiondef('private.notification_category(text,text)'::regprocedure);
  if array_length(string_to_array(definition,'case p_kind'),1)<>2 then raise exception 'SERVICE_PRICE_CATEGORY_CHANGED'; end if;
  execute replace(definition,'case p_kind','case p_kind when ''service_price_reviewed'' then ''system''');
end $$;

-- Receipt photos: private bucket, the app uploads <uid>/<uuid>.webp and then calls submit_service_price_report.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('service-price-receipts','service-price-receipts',false,2097152,array['image/webp'])
on conflict (id) do nothing;
create function private.can_upload_service_receipt(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and private.is_active_account(auth.uid())
    and p_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
    and split_part(p_path,'/',1)=auth.uid()::text;
$$;
create function private.can_read_service_receipt(p_path text) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); r private.service_price_reports;
begin
  if uid is null or not private.is_active_account(uid) then return false; end if;
  if split_part(p_path,'/',1)=uid::text then return true; end if;
  if not private.is_admin() then return false; end if;
  select * into r from private.service_price_reports where photo_path=p_path;
  if r.id is null then return false; end if;
  -- Every admin open of a receipt is logged.
  perform public.log_admin_access('evidence',r.user_id,r.id);
  return true;
end $$;
create policy "members upload service price receipts" on storage.objects for insert to authenticated
  with check(bucket_id='service-price-receipts' and private.can_upload_service_receipt(name));
create policy "senders and audited admins read service price receipts" on storage.objects for select to authenticated
  using(case when bucket_id='service-price-receipts' then private.can_read_service_receipt(name) else false end);

create function public.submit_service_price_report(p_city_id text,p_service_id text,p_sub text,p_item text,p_unit text,
  p_price numeric,p_tax text,p_paid_on date,p_path text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); entry jsonb; o record; new_id uuid;
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  perform private.assert_active_account(u);
  if p_city_id is null or p_city_id !~ '^[a-z][a-z0-9-]{0,63}$' or p_service_id is null or split_part(p_service_id,':',2)<>p_city_id
    or p_sub is null or p_item is null or p_unit is null or p_price is null or p_price<=0 or p_price>=100000 or p_price<>round(p_price,2)
    or p_tax is null or p_tax not in ('included','extra') or p_paid_on is null
    or p_paid_on<(now() at time zone 'America/Vancouver')::date-180 or p_paid_on>(now() at time zone 'America/Vancouver')::date+1
    or coalesce(split_part(p_path,'/',1),'')<>u::text or not private.can_upload_service_receipt(p_path)
    then raise exception 'INVALID_SERVICE_PRICE_REPORT'; end if;
  entry:=private.service_catalog_entry(p_city_id,p_service_id);
  if entry is null or not coalesce(entry->'subs' ? p_sub,false) then raise exception 'SERVICE_NOT_FOUND'; end if;
  perform private.enforce_rate_limit('service_price_report',5,interval '1 day');
  select o2.created_at, nullif(btrim(o2.metadata->>'eTag','"'),'') etag into o from storage.objects o2
    where o2.bucket_id='service-price-receipts' and o2.name=p_path and (o2.owner_id=u::text or o2.owner=u)
      and o2.metadata->>'mimetype'='image/webp'
      and case when o2.metadata->>'size' ~ '^[0-9]{1,10}$' then (o2.metadata->>'size')::bigint between 1 and 2097152 else false end;
  if o.created_at is null or o.etag is null then raise exception 'INVALID_SERVICE_PRICE_REPORT'; end if;
  -- shortcut: the eTag catches only the identical file; a re-shot or edited photo of the same receipt needs a similar-image check.
  if exists(select 1 from private.service_price_reports where fingerprint=o.etag) then raise exception 'PHOTO_DUPLICATE'; end if;
  insert into private.service_price_reports(user_id,city_id,service_id,sub,item,unit,price,tax,paid_on,photo_path,fingerprint)
    values(u,p_city_id,p_service_id,p_sub,btrim(p_item),btrim(p_unit),p_price,p_tax,p_paid_on,p_path,o.etag)
    returning id into new_id;
  return new_id;
exception when check_violation then raise exception 'INVALID_SERVICE_PRICE_REPORT';
end $$;

-- A city's approved prices (amount, tax and date only; no sender, no photo) plus the caller's own reports of the last 60 days.
create function public.get_service_price_reports(p_city_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_city_id is null or p_city_id !~ '^[a-z][a-z0-9-]{0,63}$' then raise exception 'INVALID_SERVICE_PRICE_REPORT'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'serviceId',r.service_id,'sub',r.sub,'item',r.item,'unit',r.unit,
      'price',r.price,'tax',r.tax,'paidOn',r.paid_on,'status',r.status,'mine',r.user_id=u)
      ||case when r.user_id=u and r.status='rejected' then jsonb_build_object('note',r.reject_note) else '{}'::jsonb end
      order by r.paid_on desc,r.reviewed_at desc nulls first)
    from (select * from private.service_price_reports x where x.city_id=p_city_id
      and (x.status='approved' or (x.user_id=u and x.created_at>now()-interval '60 days'))
      order by x.paid_on desc limit 2000) r),'[]'::jsonb);
end $$;

-- 운영팀 ---------------------------------------------------------------------
-- Pending reports, oldest first. The sender stays hidden; the business, the catalog's current price and the receipt path are shown.
create function public.get_admin_service_price_reports() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  perform public.log_admin_access('evidence',null,null);
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'cityId',r.city_id,'serviceId',r.service_id,'serviceName',e->>'name',
      'sub',r.sub,'item',r.item,'unit',r.unit,'price',r.price,'tax',r.tax,'paidOn',r.paid_on,'photoPath',r.photo_path,'createdAt',r.created_at,
      'current',(select min((pr->>'price')::numeric) from jsonb_array_elements(case when jsonb_typeof(e->'prices')='array' then e->'prices' else '[]'::jsonb end) pr
        where coalesce(pr->>'itemKo',pr->>'item')=r.item and pr->>'unit'=r.unit and jsonb_typeof(pr->'price')='number'),
      'senderApproved',(select count(*) from private.service_price_reports a where a.user_id=r.user_id and a.status='approved'))
      order by r.created_at)
    from (select * from private.service_price_reports where status='pending' order by created_at limit 100) r
    left join lateral (select private.service_catalog_entry(r.city_id,r.service_id) e) c on true),'[]'::jsonb);
end $$;

create function public.review_admin_service_price_report(p_id uuid,p_approve boolean,p_note text default null) returns void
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
    name:=coalesce(left(private.service_catalog_entry(r.city_id,r.service_id)->>'name',80),'비즈니스');
    perform private.create_notification(r.user_id,'service_price_reviewed',null,'service_price_report',r.id,
      case when p_approve then '보내 주신 ‘'||name||'’ 영수증 가격을 비교 창에 넣었어요.'
        else '보내 주신 ‘'||name||'’ 영수증은 이번에 반영하지 못했어요. '||note end,'/discover');
  end if;
end $$;

-- 사진 정리(서비스 역할 전용, service-receipt-cleanup 함수가 부른다): reviewed 30 days ago, plus uploads never sent after a day.
create function public.claim_service_receipt_cleanup(p_limit integer default 100) returns table(id uuid, path text)
language sql stable security definer set search_path='' as $$
  (select r.id, r.photo_path from private.service_price_reports r where r.deleted_at is null and r.delete_after<=now()
    order by r.delete_after limit least(greatest(coalesce(p_limit,100),1),100))
  union all
  (select null::uuid, o.name from storage.objects o where o.bucket_id='service-price-receipts' and o.created_at<now()-interval '1 day'
    and not exists(select 1 from private.service_price_reports r where r.photo_path=o.name)
    order by o.created_at limit least(greatest(coalesce(p_limit,100),1),100));
$$;
create function public.finish_service_receipt_cleanup(p_ids uuid[]) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  update private.service_price_reports set deleted_at=now() where id=any(coalesce(p_ids,'{}')) and deleted_at is null and delete_after<=now();
  get diagnostics n=row_count;
  return n;
end $$;

-- 배지: approved price reports join the existing badge levels (1/5/10/25). Older apps ignore the extra key.
create function private.service_price_count(p_user_id uuid) returns integer
language sql stable security definer set search_path='' as $$
  select count(*)::integer from private.service_price_reports where user_id=p_user_id and status='approved';
$$;
create or replace function public.get_meetup_badges(p_user_ids uuid[] default null,p_post_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); ids uuid[];
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  perform private.assert_active_account(u);
  ids:=coalesce(p_user_ids,(select array[p.author_id] from public.posts p where p.id=p_post_id and p.room_preview is not null));
  if ids is null or cardinality(ids)>100 then raise exception 'INVALID_BADGE_REQUEST'; end if;
  return coalesce((select jsonb_object_agg(id::text,jsonb_build_object(
      'attended',private.meetup_badge_level(private.meetup_attended_count(id)),
      'hosted',private.meetup_badge_level(private.meetup_hosted_count(id)),
      'prices',private.meetup_badge_level(private.service_price_count(id))))
    from(select distinct id from unnest(ids) id)x where id=u or private.host_loyalty_pair_ok(u,id)),'{}'::jsonb);
end $$;

do $$ declare signature text; begin
  foreach signature in array array['private.service_catalog_entry(text,text)','private.can_upload_service_receipt(text)',
    'private.can_read_service_receipt(text)','private.service_price_count(uuid)',
    'public.submit_service_price_report(text,text,text,text,text,numeric,text,date,text)','public.get_service_price_reports(text)',
    'public.get_admin_service_price_reports()','public.review_admin_service_price_report(uuid,boolean,text)',
    'public.claim_service_receipt_cleanup(integer)','public.finish_service_receipt_cleanup(uuid[])'] loop
    execute 'alter function '||signature||' owner to postgres';
    execute 'revoke all on function '||signature||' from public,anon,authenticated,service_role';
  end loop;
end $$;
grant execute on function private.can_upload_service_receipt(text), private.can_read_service_receipt(text) to authenticated;
grant execute on function public.submit_service_price_report(text,text,text,text,text,numeric,text,date,text), public.get_service_price_reports(text),
  public.get_admin_service_price_reports(), public.review_admin_service_price_report(uuid,boolean,text) to authenticated;
grant execute on function public.claim_service_receipt_cleanup(integer), public.finish_service_receipt_cleanup(uuid[]) to service_role;

-- 하루 한 번 (quest-photo-cleanup과 같은 비밀값·호출 방식).
select cron.schedule('service-receipt-cleanup','50 10 * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'gling_push_project_url') || '/functions/v1/service-receipt-cleanup',
    headers := jsonb_build_object('Content-Type','application/json','x-push-secret',
      (select decrypted_secret from vault.decrypted_secrets where name='gling_push_notifications_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 20000);
$job$);

-- 모르는 분석 대상은 묶음 전체를 거절하므로, 앱 빌드보다 먼저 운영에 들어가야 한다.
insert into private.behavior_targets(id) values
  ('service.receipt.open'),('service.receipt.close'),('service.receipt.scroll'),('service.receipt.item'),('service.receipt.tax'),
  ('service.receipt.camera'),('service.receipt.album'),('service.receipt.cover'),('service.receipt.undo'),('service.receipt.none'),('service.receipt.send')
on conflict do nothing;
notify pgrst,'reload schema';
