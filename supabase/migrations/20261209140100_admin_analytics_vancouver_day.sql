-- Owner 2026-12-09: admin analytics days start at midnight Vancouver time, not UTC.
-- Rewrites the live definitions in place so earlier in-place edits (e.g. yearly v2 revenue) survive.
do $$
declare signature text; d text;
begin
  foreach signature in array array[
    'public.get_admin_performance(integer,text,text,boolean,text)',
    'public.get_admin_analytics(integer,text,text,boolean,integer)',
    'public.get_admin_behavior(integer,text,text,boolean)'] loop
    if to_regprocedure(signature) is null then raise exception 'missing %', signature; end if;
    d := pg_get_functiondef(signature::regprocedure);
    if strpos(d, 'at time zone ''UTC''') = 0 then continue; end if;
    execute replace(d, 'at time zone ''UTC''', 'at time zone ''America/Vancouver''');
  end loop;
end;
$$;
notify pgrst, 'reload schema';
