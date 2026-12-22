-- Verdiento: limits for the AI in the website's chat. Run once in the Supabase SQL editor. Safe to run more than once.
-- It only adds one small table and one function; nothing existing is changed.
-- Stored: how many questions were asked, per day in total and per visitor for the current day only. A visitor is a code
-- made from the internet address that changes every day and can't be turned back. Never the address, never the questions.
create table if not exists public.site_chat_usage (
  day     date not null,
  visitor text not null, -- a visitor's code for that day, or '*' for everyone together
  used    integer not null default 0,
  primary key (day, visitor)
);
alter table public.site_chat_usage enable row level security; -- and no policy: only the function below can touch it
revoke all on public.site_chat_usage from anon, authenticated;

create or replace function public.site_chat_take(p_visitor text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  per_visitor constant integer := 8;   -- questions per visitor and day
  per_day     constant integer := 50;  -- questions per day, everyone together
  per_month   constant integer := 500; -- questions per calendar month, everyone together: this caps the bill
  today date := (now() at time zone 'Europe/Berlin')::date;
begin
  if p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' then return 'not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('site_chat_take')); -- one at a time, so the limits can't be passed by asking in parallel
  if coalesce((select u.used from public.site_chat_usage u where u.day = today and u.visitor = p_visitor), 0) >= per_visitor then return 'visitor_limit'; end if;
  if coalesce((select u.used from public.site_chat_usage u where u.day = today and u.visitor = '*'), 0) >= per_day then return 'day_limit'; end if;
  if coalesce((select sum(u.used) from public.site_chat_usage u where u.visitor = '*' and u.day >= date_trunc('month', today)::date), 0) >= per_month then return 'month_limit'; end if;
  insert into public.site_chat_usage as u (day, visitor, used) values (today, p_visitor, 1), (today, '*', 1)
    on conflict (day, visitor) do update set used = u.used + 1;
  delete from public.site_chat_usage u where (u.visitor <> '*' and u.day < today) or u.day < today - 40;
  return 'ok';
end $$;
revoke all on function public.site_chat_take(text) from public, anon, authenticated;
grant execute on function public.site_chat_take(text) to service_role; -- only the server function "site-chat"
notify pgrst, 'reload schema';
