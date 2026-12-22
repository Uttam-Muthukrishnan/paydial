-- Verdiento: invoices through Mollie. Run once in the Supabase SQL editor. Safe to run more than once.
-- It only adds three small tables; nothing existing is changed. The app can't read or write them directly:
-- only the server function "mollie" can, after it has checked who is signed in.
create table if not exists public.mollie_links (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  token      text not null,  -- the permission to use this person's Mollie account, encrypted with TOKEN_KEY
  profile_id text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.mollie_states (  -- one-time codes while someone is connecting, valid for 10 minutes
  state      text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.mollie_invoices (
  id         uuid primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  mollie_id  text,           -- empty while an invoice is being sent
  body       jsonb not null, -- what the app shows: number, status, amounts, dates, links
  created_at timestamptz not null default now()
);
create index if not exists mollie_invoices_user on public.mollie_invoices (user_id, created_at desc);
alter table public.mollie_links    enable row level security; -- and no policies: nobody but the server gets in
alter table public.mollie_states   enable row level security;
alter table public.mollie_invoices enable row level security;
revoke all on public.mollie_links, public.mollie_states, public.mollie_invoices from anon, authenticated;
grant select, insert, update, delete on public.mollie_links, public.mollie_states, public.mollie_invoices to service_role;
notify pgrst, 'reload schema';
