-- 성과 > 활동: map pin taps by kind (장소·생활 서비스·집·중고) and the most tapped pins. Reads what 20261209150000_map_pin_events.sql records.
-- Same filters as get_admin_performance; days start at Vancouver midnight. Counts are one row per member, pin and day.
create or replace function public.get_admin_map_pin_counts(p_days integer default 30,p_city text default null,p_tier text default 'all',
  p_include_internal boolean default false,p_platform text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare since timestamptz; started timestamptz; result jsonb;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_days is null or p_days not in (7,30,90) or p_tier is null or p_tier not in ('all','free','plus','pro','premium')
    or p_include_internal is null or p_platform is null or p_platform not in ('all','ios','android','web')
    or (p_city is not null and not exists(select 1 from public.cities where id=p_city)) then raise exception 'INVALID_ANALYTICS_FILTER'; end if;
  since:=(((now() at time zone 'America/Vancouver')::date-(p_days-1))::timestamp) at time zone 'America/Vancouver';
  select min(e.created_at) into started from private.product_events e where e.kind in ('place_pin','business_pin','housing_pin','used_pin');
  perform public.log_admin_access('analytics');
  with members as materialized (
    select p.id,(private.membership_details(p.id)->>'tier') tier,
      (coalesce(u.email like '%@seed.gling.invalid',false) or coalesce(u.raw_app_meta_data->>'role'='admin',false)
        or coalesce(u.raw_app_meta_data->'review_access'='true'::jsonb,false)
        or coalesce(u.raw_app_meta_data->'analytics_internal'='true'::jsonb,false)) internal
    from public.profiles p join auth.users u on u.id=p.id where p.account_status<>'deleted'
  ), pins as materialized (
    select e.* from private.product_events e join members m on m.id=e.user_id
      where e.kind in ('place_pin','business_pin','housing_pin','used_pin') and e.created_at>=since and e.created_at<=now()
        and (p_include_internal or not m.internal) and (p_tier='all' or m.tier=p_tier)
        and (p_city is null or e.city_id=p_city) and (p_platform='all' or e.platform=p_platform)
  ), top as (
    select kind,target_id,city_id,count(*) taps,count(distinct user_id) members from pins group by kind,target_id,city_id order by taps desc,members desc limit 10
  )
  select jsonb_build_object(
    'startedAt',started,
    'kinds',coalesce((select jsonb_agg(jsonb_build_object('kind',k.kind,'taps',coalesce(c.taps,0),'members',coalesce(c.members,0)) order by k.ord)
      from (values ('place_pin',1),('business_pin',2),('housing_pin',3),('used_pin',4)) k(kind,ord)
      left join (select kind,count(*) taps,count(distinct user_id) members from pins group by kind) c on c.kind=k.kind),'[]'::jsonb),
    'top',coalesce((select jsonb_agg(jsonb_build_object('kind',t.kind,'cityId',t.city_id,'taps',t.taps,'members',t.members,
      'name',coalesce(pt.name,(select left(p.title,80) from public.posts p where t.kind in ('housing_pin','used_pin') and p.id::text=t.target_id))) order by t.taps desc,t.members desc)
      from top t left join private.performance_targets pt on t.kind in ('place_pin','business_pin')
        and pt.kind=split_part(t.kind,'_',1) and pt.city_id=t.city_id and pt.target_id=t.target_id),'[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke all on function public.get_admin_map_pin_counts(integer,text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.get_admin_map_pin_counts(integer,text,text,boolean,text) to authenticated;
notify pgrst,'reload schema';
