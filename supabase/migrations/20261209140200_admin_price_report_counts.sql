-- 성과 화면의 '영수증으로 가격 알려 주기' 숫자: 고른 기간에 들어온 제보와 지금 상태별 개수.
create or replace function public.get_admin_price_report_counts(p_days integer, p_city text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if p_days is null or p_days not in (7,30,90) or (p_city is not null and p_city !~ '^[a-z][a-z0-9-]{0,63}$') then
    raise exception 'INVALID_ADMIN_FILTER';
  end if;
  perform public.log_admin_access('analytics');
  return (select jsonb_build_object(
      'submitted', count(*),
      'approved', count(*) filter (where status='approved'),
      'rejected', count(*) filter (where status='rejected'),
      'pending', count(*) filter (where status='pending'),
      'senders', count(distinct user_id))
    from private.service_price_reports
    where created_at >= now() - p_days * interval '1 day' and (p_city is null or city_id = p_city));
end;
$$;
revoke all on function public.get_admin_price_report_counts(integer, text) from public, anon, authenticated;
grant execute on function public.get_admin_price_report_counts(integer, text) to authenticated;
