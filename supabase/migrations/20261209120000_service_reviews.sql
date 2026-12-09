-- 생활 서비스 비즈니스 리뷰 (owner 2026-12-09 "업소프로필도만들어서 지도에도 띄워주고 리뷰도 관리하게", 보드 답 "10점 그대로",
-- "영수증 없는 리뷰: 안 보이게"). A published catalog service (cities[<city>].services) gets reviews through the existing
-- merchant_reviews table: its business row is created on the first review (record_kind 'business', no owner, consent pending), so
-- receipts, admin receipt review, reports, moderation and account erasure all stay the existing ones. Only receipt-verified
-- reviews are public, and a service review always needs a receipt. A business that later contacts us is invited to that row.

create table private.service_merchants(
  city_id text not null references public.cities(id),
  service_id text not null check(service_id ~ '^svc:[a-z0-9-]{1,64}:[a-z0-9-]{1,80}$'),
  merchant_id uuid not null references private.merchants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(city_id,service_id)
);
create index service_merchants_merchant on private.service_merchants(merchant_id);
alter table private.service_merchants enable row level security;
revoke all on private.service_merchants from public,anon,authenticated,service_role;
alter table private.service_merchants owner to postgres;

-- The business of a service that is still in the published catalog, or null.
create function private.service_merchant(p_city_id text,p_service_id text) returns uuid
language sql stable security definer set search_path='' as $$
  select m.id from private.service_merchants sm join private.merchants m on m.id=sm.merchant_id
  where sm.city_id=p_city_id and sm.service_id=p_service_id and m.record_kind='business' and m.deleted_at is null
    and private.service_catalog_entry(p_city_id,p_service_id) is not null;
$$;
-- True when a business row stands for a published service (reports use it instead of a business post).
create function private.is_service_merchant(p_merchant_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.service_merchants sm join private.merchants m on m.id=sm.merchant_id
    where sm.merchant_id=p_merchant_id and m.record_kind='business' and m.deleted_at is null
      and private.service_catalog_entry(sm.city_id,sm.service_id) is not null);
$$;

-- Same shape and visibility as get_merchant_reviews (usage reviews). A service without reviews yet still answers, with no merchant.
create function public.get_service_reviews(p_city_id text,p_service_id text,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare entry jsonb; mid uuid; uid uuid:=auth.uid(); mine private.merchant_reviews; result jsonb;
begin
  if p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'INVALID_REVIEW_OFFSET'; end if;
  entry:=private.service_catalog_entry(p_city_id,p_service_id);
  if entry is null then return null; end if;
  mid:=private.service_merchant(p_city_id,p_service_id);
  if mid is not null then
    select * into mine from private.merchant_reviews where merchant_id=mid and author_id=uid and review_kind='usage';
  end if;
  with visible as materialized (
    select r.* from private.merchant_reviews r where mid is not null and r.merchant_id=mid and r.review_kind='usage'
      and r.status='published' and r.receipt_status='verified'
      and private.is_active_account(r.author_id) and not private.is_blocked_between(uid,r.author_id)
      and not private.has_reported(uid,'merchant_review',r.id) and not private.has_reported(uid,'user',r.author_id)
  ) select jsonb_build_object('merchant_id',mid,'merchant_name',left(entry->>'name',120),'review_kind','usage',
    'rating_average',(select avg(score) from visible),'review_count',(select count(*) from visible),
    'can_review',uid is not null and private.is_active_account(uid) and (mine.id is null or mine.status='published')
      and not exists(select 1 from private.merchants where id=mid and owner_id=uid),
    'my_review',case when mine.id is null then null else jsonb_build_object('id',mine.id,'author_id',mine.author_id,
      'nickname',(select nickname from public.profiles where id=uid),'score',mine.score,'body',mine.body,'status',mine.status,
      'review_kind',mine.review_kind,'receipt_path',mine.receipt_path,'receipt_status',mine.receipt_status,'receipt_review_note',mine.receipt_review_note,
      'created_at',mine.created_at,'updated_at',mine.updated_at) end,
    'reviews',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'author_id',r.author_id,
      'nickname',(select nickname from public.profiles where id=r.author_id),'score',r.score,'body',r.body,'review_kind',r.review_kind,
      'receipt_status',r.receipt_status,'created_at',r.created_at,'updated_at',r.updated_at) order by r.created_at desc,r.id desc)
      from (select * from visible order by created_at desc,id desc limit 20 offset p_offset)r),'[]'::jsonb),
    'has_more',(select count(*) from visible)>p_offset+20) into result;
  return result;
end;
$$;

-- write_merchant_review for a service: same checks and upsert, a receipt is required, and the business row is made on first use.
create function public.write_service_review(p_city_id text,p_service_id text,p_score numeric,p_body text,p_receipt_path text) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); entry jsonb; mid uuid; mine private.merchant_reviews; body_text text:=nullif(btrim(p_body),'');
  next_path text; receipt_changed boolean; shop_name text;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  perform 1 from public.profiles where id=uid and account_status='active' for share;
  if not found then raise exception 'ACCOUNT_LOCKED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||':merchant_review',131));
  if p_score is null or p_score not between 1 and 10 or mod(p_score,0.5)<>0 then raise exception 'INVALID_REVIEW_SCORE'; end if;
  if char_length(body_text)>300 then raise exception 'INVALID_REVIEW_BODY'; end if;
  entry:=private.service_catalog_entry(p_city_id,p_service_id);
  shop_name:=btrim(left(regexp_replace(coalesce(entry->>'name',''),'[[:cntrl:]]','','g'),120));
  if entry is null or shop_name='' then raise exception 'MERCHANT_REVIEW_UNAVAILABLE'; end if;
  -- One business row per service, also when two members write the first review at once.
  perform pg_advisory_xact_lock(hashtextextended(p_city_id||':'||p_service_id,1312));
  mid:=private.service_merchant(p_city_id,p_service_id);
  if mid is null and exists(select 1 from private.service_merchants where city_id=p_city_id and service_id=p_service_id) then
    raise exception 'MERCHANT_REVIEW_UNAVAILABLE';
  end if;
  if mid is not null then
    perform 1 from private.merchants where id=mid for share;
    if exists(select 1 from private.merchants where id=mid and owner_id=uid) then raise exception 'MERCHANT_OWNER_REVIEW_FORBIDDEN'; end if;
    select * into mine from private.merchant_reviews where merchant_id=mid and author_id=uid and review_kind='usage' for update;
  end if;
  if mine.status='removed' then raise exception 'MERCHANT_REVIEW_REMOVED'; end if;
  next_path:=case when p_receipt_path is null then mine.receipt_path else nullif(p_receipt_path,'') end;
  if next_path is null then raise exception 'INVALID_REVIEW_RECEIPT'; end if;
  perform private.assert_merchant_review_receipt(next_path,uid);
  receipt_changed:=mine.receipt_path is distinct from next_path;
  if mine.id is not null and mine.score=p_score and mine.body is not distinct from body_text and not receipt_changed then return mine.id; end if;
  perform private.assert_content_allowed(coalesce(body_text,''));
  if mine.id is null then perform private.enforce_rate_limit('merchant_review_new',20,interval '1 day');
  else perform private.enforce_rate_limit('merchant_review_edit',10,interval '1 hour'); end if;
  if mid is null then
    -- Each service gets its own ownerless row: reusing a same-name row would hand its reviews to whoever owns or squats that name.
    begin
      insert into private.merchants(name,city_id,record_kind) values(shop_name,p_city_id,'business') returning id into mid;
    exception when unique_violation then
      insert into private.merchants(name,city_id,record_kind)
        values(left(shop_name,110)||' · '||left(md5(p_service_id),6),p_city_id,'business') returning id into mid;
    end;
    insert into private.service_merchants(city_id,service_id,merchant_id) values(p_city_id,p_service_id,mid);
  end if;
  insert into private.merchant_reviews(merchant_id,author_id,review_kind,score,body,receipt_path,receipt_status)
    values(mid,uid,'usage',p_score,body_text,next_path,'pending')
  on conflict(merchant_id,author_id,review_kind) do update set score=excluded.score,body=excluded.body,receipt_path=excluded.receipt_path,
    receipt_status=case when receipt_changed then excluded.receipt_status else private.merchant_reviews.receipt_status end,
    receipt_reviewed_at=case when receipt_changed then null else private.merchant_reviews.receipt_reviewed_at end,
    receipt_reviewed_by=case when receipt_changed then null else private.merchant_reviews.receipt_reviewed_by end,
    receipt_review_note=case when receipt_changed then null else private.merchant_reviews.receipt_review_note end
  returning id into mid;
  return mid;
end;
$$;

revoke all on function private.service_merchant(text,text),private.is_service_merchant(uuid),
  public.get_service_reviews(text,text,integer),public.write_service_review(text,text,numeric,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.get_service_reviews(text,text,integer) to anon,authenticated;
grant execute on function public.write_service_review(text,text,numeric,text,text) to authenticated;
-- create_report runs as the database owner and checks service businesses below.
grant execute on function private.is_service_merchant(uuid) to postgres;

-- Members can report a verified service review like a review on a business post.
do $$
declare definition text; anchor text;
begin
  definition:=pg_get_functiondef('public.create_report(text,uuid,text,text)'::regprocedure);
  anchor:='(r.receipt_status=''verified'' and exists(select 1 from private.merchant_posts mp where mp.merchant_id=r.merchant_id';
  if array_length(string_to_array(definition,anchor),1)<>2 then raise exception 'SERVICE_REVIEW_REPORT_ANCHOR_CHANGED'; end if;
  execute replace(definition,anchor,'(r.receipt_status=''verified'' and private.is_service_merchant(r.merchant_id)) or '||anchor);
end $$;

insert into private.behavior_targets(id) values ('service.profile'), ('service.profile.link'), ('service.profile.back')
  on conflict do nothing;
notify pgrst,'reload schema';
