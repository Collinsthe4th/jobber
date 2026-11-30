-- Nigeria targeting, the home feed, and applying from inside Jobber.

-- 1. A "nigeria" eligibility label for jobs based in Nigeria or open only to people there.
alter table public.jobs drop constraint jobs_eligibility_check;
alter table public.jobs add constraint jobs_eligibility_check
  check (eligibility in ('nigeria', 'global', 'africa', 'emea', 'restricted', 'unknown'));

alter table public.saved_searches alter column eligibility set default '{nigeria,global,africa,emea}';
update public.saved_searches
  set eligibility = array_prepend('nigeria', eligibility)
  where not ('nigeria' = any (eligibility));

-- 2. Apply details found in a posting, and how the user applied.
alter table public.jobs add column apply_email text;
alter table public.user_jobs add column applied_via text check (applied_via in ('email', 'external'));

-- 3. Small key-value store for app-wide state (for example when the feed was last refreshed).
-- Server only: no policies.
create table public.app_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_state enable row level security;

-- 4. Gmail sender for email applications. The app password is encrypted by the app.
-- Server only: no policies, so the browser can never read it.
create table public.gmail_senders (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text,
  app_password_enc text not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.gmail_senders enable row level security;
create trigger touch_gmail_senders before update on public.gmail_senders
  for each row execute function public.touch_updated_at();

-- 5. The feed lists the newest open jobs first.
create index jobs_feed_idx on public.jobs (eligibility, (coalesce(posted_at, first_seen_at)) desc) where owner_id is null;
