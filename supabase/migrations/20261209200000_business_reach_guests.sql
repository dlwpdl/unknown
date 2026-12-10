-- 비즈니스 노출 성과: 가격 비교 카드 펼침(business_card)과 비로그인 사용자의 비즈니스 행동도 센다 (owner 2026-12-09 "1,2 이거도 추가하자").
-- Builds on 20261209130000_service_business_reports.sql and 20261209150000_map_pin_events.sql. Apply before the app build that sends p_session.

-- 1) Guest rows: no member, a random in-memory app session instead (src/lib/behavior-analytics.ts, never a credential).
alter table private.product_events alter column user_id drop not null;
alter table private.product_events add column session_id text check(session_id ~ '^[A-Za-z0-9_-]{20,80}$');
alter table private.product_events add constraint product_events_actor check((user_id is null)<>(session_id is null));
alter table private.product_events drop constraint product_events_kind_check;
alter table private.product_events add constraint product_events_kind_check check(kind in ('notification_push_open','notification_inbox_open','event_view','event_website',
  'place_view','place_directions','place_website','business_view','business_card','business_directions','business_website','business_call',
  'place_pin','business_pin','housing_pin','used_pin','client_error','photo_upload_error','map_error'));
alter table private.product_events add constraint product_events_guest_kind check(user_id is not null
  or kind in ('business_view','business_card','business_directions','business_website','business_call','business_pin'));
-- One row per guest session, action, business and day, like product_event_daily for members.
create unique index product_event_guest_daily on private.product_events(session_id,kind,target_id,day,platform) where user_id is null;

-- Guest calls are limited per client IP, which the caller cannot choose the way it chooses p_session (PR #261 security review).
-- Only a hash is kept, for ten minutes.
create table private.guest_event_attempts(client text not null, at timestamptz not null default now());
create index guest_event_attempts_client on private.guest_event_attempts(client,at);
create index guest_event_attempts_at on private.guest_event_attempts(at);
alter table private.guest_event_attempts enable row level security;
revoke all on private.guest_event_attempts from public,anon,authenticated;
create function private.guest_client() returns text language sql stable set search_path='' as $$
  -- cf-connecting-ip is set by the edge and not forgeable; x-forwarded-for's first hop is the fallback.
  select md5(coalesce(nullif(h->>'cf-connecting-ip',''),nullif(trim(split_part(h->>'x-forwarded-for',',',1)),''),'unknown'))
  from (select nullif(current_setting('request.headers',true),'')::jsonb h) r;
$$;
revoke all on function private.guest_client() from public,anon,authenticated;

-- 2) The recorder gains p_session. The old four-argument signature stays for released apps and now calls this one;
-- later migrations patch record_product_event(text,text,text,text,text).
do $$
declare d text;
  signature constant text:='record_product_event(p_kind text, p_target_id text, p_city_id text, p_platform text)';
  auth constant text:='if uid is null then raise exception ''AUTH_REQUIRED''; end if;
  perform private.assert_active_account(uid);';
  kinds constant text:='''business_view'',''business_directions''';
  business constant text:='elsif p_kind in (''business_view'',''business_directions'',''business_website'',''business_call'',''business_pin'') then';
  limiter constant text:='perform private.enforce_rate_limit(''product_event'',60,interval ''1 minute'');';
  row constant text:='insert into private.product_events(user_id,kind,target_id,city_id,platform) values(uid,p_kind,target,city,p_platform)';
begin
  d:=pg_get_functiondef('public.record_product_event(text,text,text,text)'::regprocedure);
  if strpos(d,signature)=0 or strpos(d,auth)=0 or array_length(string_to_array(d,kinds),1)<>3 or strpos(d,business)=0
    or strpos(d,limiter)=0 or strpos(d,row)=0 then raise exception 'PRODUCT_EVENT_ANCHORS_CHANGED'; end if;
  d:=replace(d,signature,'record_product_event(p_kind text, p_target_id text, p_city_id text, p_platform text, p_session text)');
  d:=replace(d,auth,'if uid is null then
    if p_session is null or p_session !~ ''^[A-Za-z0-9_-]{20,80}$''
      or p_kind is null or p_kind not in (''business_view'',''business_card'',''business_directions'',''business_website'',''business_call'',''business_pin'')
      then raise exception ''AUTH_REQUIRED''; end if;
    -- Before any catalog lookup or target upsert, so rejected calls stay cheap.
    perform pg_advisory_xact_lock(hashtextextended(''guest_event:''||private.guest_client(),0));
    delete from private.guest_event_attempts a where a.at<now()-interval ''10 minutes'';
    if (select count(*) from private.guest_event_attempts a where a.client=private.guest_client() and a.at>now()-interval ''1 minute'')>=30
      then raise exception ''RATE_LIMITED''; end if;
    insert into private.guest_event_attempts(client) values(private.guest_client());
  else perform private.assert_active_account(uid);
  end if;');
  -- The branch first, so the kind list below is then the only place left to widen.
  d:=replace(d,business,'elsif p_kind in (''business_view'',''business_card'',''business_directions'',''business_website'',''business_call'',''business_pin'') then');
  d:=replace(d,kinds,'''business_view'',''business_card'',''business_directions''');
  -- Guests were limited per IP above. shortcut: no per-business guest cap, add one if a single business's guest rows look inflated.
  d:=replace(d,limiter,'if uid is not null then '||limiter||' end if;');
  d:=replace(d,row,'insert into private.product_events(user_id,session_id,kind,target_id,city_id,platform)
    values(uid,case when uid is null then p_session end,p_kind,target,city,p_platform)');
  execute d;
end $$;
alter function public.record_product_event(text,text,text,text,text) owner to postgres;
revoke all on function public.record_product_event(text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.record_product_event(text,text,text,text,text) to anon,authenticated;

create or replace function public.record_product_event(p_kind text,p_target_id text,p_city_id text,p_platform text)
returns boolean language sql security definer set search_path='' as $$
  select public.record_product_event(p_kind,p_target_id,p_city_id,p_platform,null);
$$;

-- 3) 대상별 행동: guest rows count when no member filter (tier) applies, business actions follow the business's city,
-- and each row shows its card opens and how many of its actions came from guests.
do $$
declare d text;
  source constant text:='select e.* from private.product_events e join eligible m on m.id=e.user_id';
  city constant text:='''business_website'',''business_call'') then e.city_id else m.city_id end=p_city)';
  views constant text:='count(*) filter(where e.kind in (''event_view'',''place_view'',''business_view'')) views,';
begin
  d:=pg_get_functiondef('public.get_admin_performance(integer,text,text,boolean,text)'::regprocedure);
  if strpos(d,source)=0 or strpos(d,city)=0 or strpos(d,views)=0 then raise exception 'admin performance anchors missing'; end if;
  d:=replace(d,source,'select e.* from private.product_events e left join eligible m on m.id=e.user_id');
  d:=replace(d,city,'''business_website'',''business_call'',''business_card'',''business_pin'') then e.city_id else m.city_id end=p_city)
        and (m.id is not null or (e.user_id is null and p_tier=''all''))');
  d:=replace(d,views,views||'count(*) filter(where e.kind=''business_card'') cards,count(*) filter(where e.user_id is null) guests,');
  execute d;
end $$;

notify pgrst,'reload schema';
