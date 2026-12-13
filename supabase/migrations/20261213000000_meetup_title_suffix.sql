-- Meetup notifications add " 모임" after the title, so a title that already ends in 모임 read
-- "맛집 탐방 모임 모임에 같이 가고 싶대요." The title's own trailing 모임 is dropped inside the notification text
-- only (the stored title is unchanged). Each function is patched in place from its live definition; every anchor
-- must appear exactly once or the migration stops.

insert into private.behavior_targets(id) values
  ('components_signup-permissions.scrollview.1'),
  ('components_signup-permissions.continue')
on conflict do nothing;

create function pg_temp.rep(def text, find text, repl text, times integer default 1) returns text
language plpgsql as $$
declare found integer := (length(def) - length(replace(def, find, ''))) / greatest(length(find), 1);
begin
  if found <> times then
    raise exception 'MEETUP_TITLE_ANCHOR % (expected %, found %)', left(find, 80), times, found;
  end if;
  return replace(def, find, repl);
end $$;

-- Wraps a title expression so "맛집 탐방 모임" becomes "맛집 탐방"; a title that is only "모임" stays as is.
create function pg_temp.strip(expr text) returns text language sql as $$
  select 'regexp_replace(' || expr || ',''([^[:space:]])[[:space:]]*모임[[:space:]]*$'',''\1'')'
$$;

do $$
declare def text;
begin
  def := pg_get_functiondef('private.request_meetup_join(uuid,text)'::regprocedure);
  def := pg_temp.rep(def, 'left(meetup.title,60)', pg_temp.strip('left(meetup.title,60)'));
  execute def;

  def := pg_get_functiondef('public.respond_meetup_request(uuid,text)'::regprocedure);
  def := pg_temp.rep(def, 'left(p.title,60)', pg_temp.strip('left(p.title,60)'));
  execute def;

  def := pg_get_functiondef('private.notify_meetup_event_change()'::regprocedure);
  def := pg_temp.rep(def, 'left(old.title,160)', pg_temp.strip('left(old.title,160)'));
  def := pg_temp.rep(def, 'left(new.title,160)', pg_temp.strip('left(new.title,160)'));
  execute def;

  def := pg_get_functiondef('private.send_meetup_review_requests(timestamp with time zone)'::regprocedure);
  def := pg_temp.rep(def, 'left(coalesce(item.title,''이번''),60)', pg_temp.strip('left(coalesce(item.title,''이번''),60)'));
  execute def;
end $$;
