------------------------------------------------------------------------------
-- 7. Pay schedules: each job's pay period, payday and kind of job, so the
--    Paydays panel is the same on every device. Safe to run more than once.
--    Only facts about the job are stored here. Personal tax details (tax class,
--    church membership, children) stay on the device and never reach the server.
--    Older copies of the app ignore these columns and keep working.
------------------------------------------------------------------------------
alter table public.jobs add column if not exists pay_kind       text     not null default 'parttime';
alter table public.jobs add column if not exists pay_period_end smallint not null default 0; -- 0 = last day of the month, else 1-28 ("16th to 15th" = 15)
alter table public.jobs add column if not exists pay_day        smallint not null default 0; -- 0 = last day of the month, else 1-31
alter table public.jobs add column if not exists pay_main       boolean  not null default false; -- the job your tax class applies to
alter table public.jobs drop constraint if exists jobs_pay_kind;
alter table public.jobs add  constraint jobs_pay_kind check (pay_kind in ('employee', 'parttime', 'minijob', 'student', 'apprentice'));
alter table public.jobs drop constraint if exists jobs_pay_period_end;
alter table public.jobs add  constraint jobs_pay_period_end check (pay_period_end between 0 and 28);
alter table public.jobs drop constraint if exists jobs_pay_day;
alter table public.jobs add  constraint jobs_pay_day check (pay_day between 0 and 31);
-- Tell the API about the new columns straight away.
notify pgrst, 'reload schema';
