-- The bell list and the unread badge took 0.5-1.5s for a member with many alerts (up to 7s under load), and the chat list waited on a shared lock.
-- What each member may read is unchanged; only how often and how the check runs.
--
-- 1. PL/pgSQL keeps the plans of the per-row check. As nested SQL functions, every branch of it was planned again for every alert.
--    In notification_target_visible, a hashtag alert compares the tag before it checks who may see the post (it checked every tagged post
--    in the city), and an event alert reads only the member's own city.
create or replace function private.is_business_message(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
begin
  return (
  select exists(select 1 from public.messages m join public.conversations c on c.id=m.conversation_id where m.id=p_id and c.kind='business')
  );
end;
$function$;

create or replace function private.notification_city_matches(n notifications)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
begin
  return (
  select n.kind not in ('interest_post','nearby_meetup','trending_post','trending_hashtag',
    'trending_meetup','weekly_ranking','city_food','city_places','saved_merchant_post') or exists (
    select 1 from public.profiles r where r.id=n.user_id and r.city_id=n.city_id
      and case n.target_type
        when 'post' then exists(select 1 from public.posts p where p.id=n.target_id and p.city_id=r.city_id)
        when 'ticketmaster_event' then exists(select 1 from private.ticketmaster_notification_events e
          where e.target_id=n.target_id and e.city_id=r.city_id)
        when 'tag' then n.kind='trending_hashtag' and n.target_id is not null
        else false end
  )
  );
end;
$function$;

create or replace function private.can_receive_notification(p_user_id uuid, p_category text, p_actor_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
begin
  return (
  select p_user_id is not null and (
    p_category = 'system' or (
      p_category in ('new_posts','bubble_alerts','friend_saves','weekend_picks','merchant_updates','merchant_operations','account_security','city_food','city_places','merchant_reviews','post_likes','comment_likes','replies','direct_requests','messages','meetups','interests','nearby','trending','weekly_ranking')
      and private.is_active_account(p_user_id)
      and (p_actor_id is null or (p_actor_id <> p_user_id and private.is_active_account(p_actor_id)
        and not private.is_blocked_between(p_user_id, p_actor_id)))
      and (p_category = 'account_security' or coalesce((select (to_jsonb(p)->>p_category)::boolean from public.notification_preferences p where user_id = p_user_id),
        p_category not in ('interests','nearby')))
    )
  )
  );
end;
$function$;

create or replace function private.comment_visible_to(p_comment_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
begin
  return (
  select exists (
    select 1 from public.comments c
    join public.posts p on p.id = c.post_id and p.status = 'published'
    join public.profiles author on author.id = c.author_id and author.account_status = 'active'
    join public.profiles owner on owner.id = p.author_id and owner.account_status = 'active'
    where c.id = p_comment_id and c.deleted_at is null
      and (coalesce(p.room_preview->>'access','')<>'invite' or private.meetup_invite_allowed(p.id,p_user_id))
    and not private.has_reported(p_user_id, 'comment', c.id)
    and not private.has_reported(p_user_id, 'post', p.id)
      and (p_user_id is null or (
        not private.is_blocked_between(p_user_id, c.author_id)
        and not private.is_blocked_between(p_user_id, p.author_id)))
      and not exists (
        select 1 from public.comments ancestor
        join public.profiles profile on profile.id = ancestor.author_id
        where ancestor.id in (c.parent_id, c.reply_to_id)
          and (private.has_reported(p_user_id, 'comment', ancestor.id) or ancestor.deleted_at is not null or profile.account_status <> 'active'
            or (p_user_id is not null and private.is_blocked_between(p_user_id, ancestor.author_id)))
      )
  )
  );
end;
$function$;

create or replace function private.notification_target_visible(p_user_id uuid, p_target_type text, p_target_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
begin
  return (
  select case p_target_type when 'business' then private.is_admin_id(p_user_id)  when 'saved_folder' then private.is_admin_id(p_user_id) when 'live_bubble' then private.is_admin_id(p_user_id) or private.live_bubble_visible(p_target_id,p_user_id) 
    when 'tag' then exists (
      select 1 from public.profiles r join public.posts p on p.city_id=r.city_id
      cross join lateral unnest(p.hashtags) h(hashtag)
      where r.id=p_user_id and p.status='published' and (p.business_author_id is null or private.public_post_business_id_for(p.id,p_user_id) is not null)
        and case when md5('trending-hashtag:'||r.city_id||':'||private.canonicalize_hashtag(h.hashtag))::uuid=p_target_id
          then private.notification_target_visible(p_user_id,'post',p.id) else false end
    )
    when 'meetup_session' then private.can_attend_session(p_target_id,p_user_id)
    when 'meetup_review' then private.is_admin_id(p_user_id)
    when 'manner_review' then private.is_admin_id(p_user_id)
    when 'meetup_attendance' then private.is_admin_id(p_user_id) when 'meetup_announcement' then private.is_admin_id(p_user_id)  when 'account_security' then private.account_security_event_visible(p_target_id,p_user_id)
    when 'merchant_operation' then exists(select 1 from private.merchant_operation_events e where e.id=p_target_id
      and e.owner_id=p_user_id and private.business_notification_owner(e.merchant_id)=p_user_id) when 'meetup_notice' then private.meetup_notice_visible(p_user_id,p_target_id)
    when 'merchant_review' then private.merchant_review_owner_visible(p_user_id,p_target_id) or private.merchant_review_visible_to(p_target_id,p_user_id) and exists(
      select 1 from private.merchant_reviews r join private.merchant_posts mp on mp.merchant_id=r.merchant_id
      where r.id=p_target_id and private.merchant_review_merchant(mp.post_id,p_user_id)=r.merchant_id)
    when 'merchant_review_reply' then private.merchant_review_reply_visible(p_target_id,p_user_id) and exists(
      select 1 from private.merchant_reviews r join private.merchant_posts mp on mp.merchant_id=r.merchant_id
      where r.id=p_target_id and private.merchant_review_merchant(mp.post_id,p_user_id)=r.merchant_id)
    when 'ticketmaster_event' then exists (
      select 1 from private.ticketmaster_notification_events e
      where e.target_id=p_target_id and e.city_id=(select r.city_id from public.profiles r where r.id=p_user_id))
  
    when 'comment' then private.comment_visible_to(p_target_id, p_user_id)
    when 'post' then exists (
      select 1 from public.posts p where p.id = p_target_id and not private.has_reported(p_user_id, 'post', p.id) and p.status='published' and (p.business_author_id is null or private.public_post_business_id_for(p.id,p_user_id) is not null)
        and private.is_active_account(p.author_id) and not private.is_blocked_between(p_user_id, p.author_id)
        and (coalesce(p.room_preview->>'access','')<>'invite' or private.meetup_invite_allowed(p.id,p_user_id)))
    when 'message' then exists(select 1 from public.messages bm
    cross join lateral private.business_chat_recipients(bm.conversation_id) recipient
    where bm.id=p_target_id and recipient.user_id=p_user_id
      and private.business_chat_message_visible(bm,p_user_id,recipient.business_id)) or exists (
      select 1 from public.messages m where m.id = p_target_id and m.hidden_at is null and not private.has_reported(p_user_id, 'message', m.id)
        and private.is_active_account(m.sender_id) and not private.is_blocked_between(p_user_id, m.sender_id)
        and private.can_read_message(m.conversation_id, p_user_id, m.sender_id, m.created_at))
    when 'meetup_request' then exists (
      select 1 from public.meetup_requests r join public.posts p on p.id = r.post_id
      where r.id = p_target_id and p_user_id in (r.host_id, r.requester_id) and p.status='published' and (p.business_author_id is null or private.public_post_business_id_for(p.id,p_user_id) is not null)
        and private.is_active_account(r.host_id) and private.is_active_account(r.requester_id)
        and not private.is_blocked_between(r.host_id, r.requester_id))
    when 'user' then private.is_active_account(p_target_id) and not private.is_blocked_between(p_user_id, p_target_id)
    else false end
  );
end;
$function$;

create or replace function private.can_read_notification(p_user_id uuid, p_category text, p_actor_id uuid, p_target_type text, p_target_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
begin
  return (
  select p_user_id = auth.uid()
    and (p_category<>'merchant_updates' or private.saved_merchant_post_visible(p_user_id,p_target_id))
    and (not exists(select 1 from public.notifications n where n.user_id=p_user_id and n.target_id=p_target_id
      and n.target_type=p_target_type and n.kind='merchant_review_received') or private.merchant_review_owner_visible(p_user_id,p_target_id)) and private.can_receive_notification(p_user_id, p_category, p_actor_id)
    and (p_category = 'system' or private.notification_target_visible(p_user_id, p_target_type, p_target_id))
  );
end;
$function$;

create or replace function private.can_read_notification(n notifications)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
begin
  return (
  select private.can_read_notification(n.user_id,n.category,n.actor_id,n.target_type,n.target_id)
    and private.notification_city_matches(n) and (n.target_type<>'message' or not private.is_business_message(n.target_id) or private.business_chat_notification_visible(n))
  );
end;
$function$;

-- 2. The table's own policy already runs the same check for a member, so the view repeated it for every row.
--    Admins pass that policy and roles that skip row security never meet it, so the view still checks for both.
create or replace view public.user_notifications with (security_invoker=true) as
select id,user_id,kind,actor_id,target_type,target_id,body,route,read_at,created_at,category,city_id,title
from public.notifications n
where n.user_id=(select auth.uid())
  and case when row_security_active('public.notifications'::regclass) and not (select private.is_admin()) then true
    else private.can_read_notification(n.*) end;

-- 3. Chat tab. The request list is one read-only statement, so its snapshot is already consistent without the shared lock.
create or replace function public.get_pending_chilling_requests(p_before_created timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); result jsonb;
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  perform private.assert_active_account(u);
  if num_nonnulls(p_before_created,p_before_id)=1 or (p_before_created is not null and not isfinite(p_before_created)) then
    raise exception 'INVALID_CURSOR';
  end if;
  select coalesce(jsonb_agg(item order by created_at desc,id desc),'[]'::jsonb) into result from(
    select r.id,r.created_at,jsonb_build_object('id',r.id,'post_id',r.post_id,'requester_id',r.requester_id,
      'message',case when p.room_preview->>'eventKind' is null then r.message else '' end,'status',r.status,'created_at',r.created_at,
      'requester',jsonb_build_object('nickname',coalesce(a.profile->>'displayName',''),'verification_level',0),
      'post',jsonb_build_object('title',p.title,'room',p.room_preview)) item
    from public.meetup_requests r join public.posts p on p.id=r.post_id
    left join private.chilling_applications a on a.id=r.id and a.author_id=r.requester_id
    where r.host_id=u and p.author_id=u and r.status='pending'
      and (p_before_created is null or (r.created_at,r.id)<(p_before_created,p_before_id))
      and private.chilling_context_visible(p.id,u) and private.chilling_pair_visible(u,r.requester_id)
      and not private.has_reported(r.requester_id,'post',p.id)
    order by r.created_at desc,r.id desc limit 50) requests;
  return result;
end;
$function$;

create or replace function public.get_identity_conversation_inbox(p_as_business_id uuid, p_filter text DEFAULT 'all'::text, p_limit integer DEFAULT 30, p_before_status text DEFAULT NULL::text, p_before_created timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid, p_conversation_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare legacy jsonb:='{"items":[],"selected":null,"pending_count":0}'; business jsonb:='[]'; c public.conversations;
  preview jsonb; result jsonb; size integer:=greatest(1,least(coalesce(p_limit,30),50));
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  -- Only a business chat needs the shared lock and the member rows held; without one, opening the chat tab must not wait for every other writer.
  if p_as_business_id is not null or exists(select 1 from public.conversations where kind='business' and status in ('active','ended')
    and auth.uid() in(user_low_id,user_high_id)) then
    perform private.lock_relationships();
    perform 1 from public.profiles where id=auth.uid()
      or id in(select owner_id from private.merchants where id=p_as_business_id)
      or id in(select user_id from private.merchant_operators where merchant_id=p_as_business_id) order by id for share;
    perform 1 from auth.users where id=auth.uid()
      or id in(select owner_id from private.merchants where id=p_as_business_id)
      or id in(select user_id from private.merchant_operators where merchant_id=p_as_business_id) order by id for share;
    if p_as_business_id is not null then
      perform 1 from private.merchants where id=p_as_business_id for share;
      perform 1 from private.merchant_operators where merchant_id=p_as_business_id and user_id=auth.uid() for share;
    end if;
  end if;
  if not private.business_chat_can_use(auth.uid(),p_as_business_id) then raise exception 'CONVERSATION_ACCESS_DENIED'; end if;
  if p_filter is null or p_filter not in ('all','direct','group','requests') then raise exception 'INVALID_INBOX_FILTER'; end if;
  if num_nonnulls(p_before_status,p_before_created,p_before_id) not in (0,3)
    or (p_before_status is not null and p_before_status not in ('active','pending','ended')) then raise exception 'INVALID_INBOX_CURSOR'; end if;
  if p_as_business_id is null then
    legacy:=public.get_conversation_inbox(p_filter,50,p_before_status,p_before_created,p_before_id,p_conversation_id);
  end if;
  for c in select * from public.conversations where kind='business' and status in ('active','ended')
    and (case when p_as_business_id is null then auth.uid() in(user_low_id,user_high_id) else p_as_business_id in(business_low_id,business_high_id) end)
    and (p_filter in ('all','direct') or id=p_conversation_id) order by id
  loop
    if private.business_chat_access(c.id,auth.uid(),p_as_business_id) then
      c:=private.lock_business_chat(c.id,p_as_business_id);
      preview:=private.business_chat_preview(c,auth.uid(),p_as_business_id);
      business:=business||jsonb_build_array(preview);
    end if;
  end loop;
  with candidates as materialized (
    select value item from jsonb_array_elements(legacy->'items')
    union all select value from jsonb_array_elements(business) where p_filter in ('all','direct')
  ), page as materialized (
    select item,case when item->>'status'='active' then 0 else 1 end rank from candidates
    where p_before_created is null
      or case when item->>'status'='active' then 0 else 1 end>case when p_before_status='active' then 0 else 1 end
      or (case when item->>'status'='active' then 0 else 1 end=case when p_before_status='active' then 0 else 1 end
        and ((item->>'latest_at')::timestamptz,(item->>'id')::uuid)<(p_before_created,p_before_id))
    order by rank,(item->>'latest_at')::timestamptz desc,(item->>'id')::uuid desc limit size+1
  ), displayed as materialized (select * from page order by rank,(item->>'latest_at')::timestamptz desc,(item->>'id')::uuid desc limit size)
  select jsonb_build_object('items',coalesce((select jsonb_agg(item order by rank,(item->>'latest_at')::timestamptz desc,(item->>'id')::uuid desc) from displayed),'[]'),
    'pending_count',coalesce((legacy->>'pending_count')::integer,0),
    'selected',coalesce((select value from jsonb_array_elements(business) where value->>'id'=p_conversation_id::text),nullif(legacy->'selected','null')),
    'cursor',case when (select count(*) from page)>size or legacy->'cursor'<>'null'::jsonb then
      (select jsonb_build_object('status',item->>'status','createdAt',item->>'latest_at','id',item->>'id') from displayed
        order by rank desc,(item->>'latest_at')::timestamptz,(item->>'id')::uuid limit 1) else null end) into result;
  return result;
end;
$function$;
