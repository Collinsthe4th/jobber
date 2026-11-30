-- Google Sheets sync, email alerts and email tracking.

-- Google connection per user. Tokens are encrypted by the app before they are stored.
-- No policies are added, so only the server (service role) can read or write this table.
create table public.google_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  google_email text,
  refresh_token_enc text not null,
  access_token_enc text,
  access_token_expires_at timestamptz,
  spreadsheet_id text,
  spreadsheet_url text,
  sheet_id integer,
  last_synced_at timestamptz,
  last_sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.google_connections enable row level security;
create trigger touch_google_connections before update on public.google_connections
  for each row execute function public.touch_updated_at();

-- Alert settings and the private forwarding address token.
alter table public.profiles
  add column alerts_enabled boolean not null default true,
  add column alert_min_score integer not null default 70 check (alert_min_score between 0 and 100),
  add column alert_email text,
  add column last_alert_at timestamptz,
  add column last_alert_error text,
  add column inbox_token text unique,
  add column forwarding_confirmation jsonb;

-- What the sheet last held for each tracked job, so sheet edits can be told apart from app edits.
alter table public.user_jobs
  add column sheet_snapshot jsonb,
  add column alerted_at timestamptz;

-- Emails forwarded from the user's inbox and what Jobber did with them.
-- Only a short snippet is kept, never the full email.
create table public.email_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  user_job_id uuid references public.user_jobs (id) on delete set null,
  provider_email_id text not null unique,
  received_at timestamptz not null default now(),
  from_address text,
  from_name text,
  subject text,
  snippet text,
  category text not null check (category in ('acknowledged', 'interview', 'rejected', 'offer', 'other', 'gmail_verification')),
  confidence numeric(3, 2),
  classifier text,
  previous_status text,
  new_status text,
  applied boolean not null default false,
  undone boolean not null default false,
  created_at timestamptz not null default now()
);
create index email_events_user_idx on public.email_events (user_id, received_at desc);
create index email_events_user_job_idx on public.email_events (user_job_id);
alter table public.email_events enable row level security;
create policy "own events read" on public.email_events for select to authenticated using ((select auth.uid()) = user_id);
create policy "own events update" on public.email_events for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
