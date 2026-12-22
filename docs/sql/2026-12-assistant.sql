-- Verdiento: daily limits for the AI assistant. Run once in the Supabase SQL editor. Safe to run more than once.
-- It only adds one small table and one function; nothing existing is changed.
-- Stored: how many questions an account asked on a day. Never the questions. Rows older than 30 days are removed.
create table if not exists public.assistant_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  used    integer not null default 0,
  primary key (user_id, day)
);
alter table public.assistant_usage enable row level security; -- and no policy: only the function below can touch it
revoke all on public.assistant_usage from anon, authenticated;

create or replace function public.assistant_take() returns text
language plpgsql security definer set search_path = '' as $$
declare
  per_user constant integer := 10;  -- questions per account and day
  per_day  constant integer := 100; -- questions per day, everyone together: this caps the bill
  me    uuid := (select auth.uid());
  today date := (now() at time zone 'Europe/Berlin')::date;
begin
  if me is null or not public.passed_required_mfa() then return 'not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('assistant_take')); -- one at a time, so the limits can't be passed by asking in parallel
  if coalesce((select used from public.assistant_usage where user_id = me and day = today), 0) >= per_user then return 'user_limit'; end if;
  if coalesce((select sum(used) from public.assistant_usage where day = today), 0) >= per_day then return 'day_limit'; end if;
  insert into public.assistant_usage as a (user_id, day, used) values (me, today, 1)
    on conflict (user_id, day) do update set used = a.used + 1;
  delete from public.assistant_usage where day < today - 30;
  return 'ok';
end $$;
revoke all on function public.assistant_take() from public, anon;
grant execute on function public.assistant_take() to authenticated;
notify pgrst, 'reload schema';
