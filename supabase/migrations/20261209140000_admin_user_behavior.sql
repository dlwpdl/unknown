-- Admin-only per-member app flow (screen → button → completion), ordered inside each visit.
-- Business-owner reports must keep using anonymous totals; this function is never exported.
create or replace function public.get_admin_user_behavior(p_user_id uuid, p_days integer default 30)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_user_id is null or p_days is null or p_days not in (7,30,90) then raise exception 'INVALID_ADMIN_FILTER'; end if;
  perform public.log_admin_access('user_detail', p_user_id);
  with recent_sessions as (
    select session_id, min(created_at) started_at, max(created_at) ended_at, min(platform) platform, count(*) events
    from private.behavior_events
    where user_id = p_user_id and created_at >= now() - p_days * interval '1 day'
    group by session_id order by min(created_at) desc limit 30
  )
  select jsonb_build_object('sessions', coalesce(jsonb_agg(jsonb_build_object(
    'sessionId', s.session_id, 'startedAt', s.started_at, 'endedAt', s.ended_at, 'platform', s.platform, 'total', s.events,
    'events', (select coalesce(jsonb_agg(jsonb_build_object('seq', e.seq, 'screen', e.screen, 'kind', e.kind,
        'target', e.target, 'value', e.value, 'at', e.created_at) order by e.seq), '[]'::jsonb)
      from (select * from private.behavior_events e where e.session_id = s.session_id and e.user_id = p_user_id
        order by e.seq limit 200) e)
  ) order by s.started_at desc), '[]'::jsonb)) into result
  from recent_sessions s;
  return result;
end;
$$;
revoke all on function public.get_admin_user_behavior(uuid, integer) from public, anon, authenticated;
grant execute on function public.get_admin_user_behavior(uuid, integer) to authenticated;
