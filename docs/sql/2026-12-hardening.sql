-- Verdiento: tighter access to the database. Run once in the Supabase SQL editor. Safe to run more than once.
-- No row, column or rule is changed, and the live apps keep working: reading, adding, changing and deleting your own rows stays allowed.
-- Either everything below happens or nothing does.
begin;

-- Until now signed-in accounts also held rights the app never uses. One of them, emptying a whole table (truncate),
-- isn't covered by the "own rows only" rules. The API has no way to call it, and now the right is gone as well.
revoke all on public.settings, public.shifts, public.jobs from anon, authenticated;
grant select, insert, update, delete on public.settings, public.shifts, public.jobs to authenticated;

-- A table added later starts closed: whoever adds it has to open it on purpose.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

commit;

-- To check: this lists who may do what. "anon" must not appear, and "authenticated" must have exactly
-- select, insert, update and delete on settings, shifts and jobs.
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as rights
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated')
group by 1, 2 order by 1, 2;
