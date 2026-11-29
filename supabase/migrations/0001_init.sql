-- Jobber initial schema.
-- Job listings are shared across users (public data, written only by the server).
-- Everything personal (resumes, settings, application tracking, documents) is private to its owner.

create extension if not exists pgcrypto;

-- Keeps updated_at current on every update.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  -- Which remote eligibility groups count as "can apply" for this user.
  eligible_regions text[] not null default '{global,africa,emea}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Master resumes (a user can keep several, e.g. one per target role)
-- ---------------------------------------------------------------------------
create table public.master_resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  raw_text text,
  data jsonb not null default '{}'::jsonb,
  file_path text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index master_resumes_user_idx on public.master_resumes (user_id);

-- ---------------------------------------------------------------------------
-- Application settings (how tailoring behaves)
-- ---------------------------------------------------------------------------
create table public.application_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default 'Default',
  years_experience numeric(4, 1),
  -- [{ "name": "Python", "level": "expert" | "proficient" | "familiar" }]
  skills jsonb not null default '[]'::jsonb,
  target_role text,
  tone text not null default 'concise' check (tone in ('concise', 'detailed')),
  layout text not null default 'chronological' check (layout in ('chronological', 'skills_first')),
  include_projects boolean not null default true,
  extra_instructions text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index application_settings_user_idx on public.application_settings (user_id);

-- ---------------------------------------------------------------------------
-- Saved searches
-- ---------------------------------------------------------------------------
create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  keywords text not null default '',
  exclude_keywords text not null default '',
  sources text[] not null default '{himalayas,jobicy,remotive,remoteok,arbeitnow}',
  eligibility text[] not null default '{global,africa,emea}',
  posted_within_days integer not null default 14 check (posted_within_days between 1 and 90),
  seniority text,
  -- [{ "ats": "greenhouse" | "lever" | "ashby", "slug": "company-board-name" }]
  company_boards jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_searches_user_idx on public.saved_searches (user_id);
create index saved_searches_active_idx on public.saved_searches (active) where active;

-- ---------------------------------------------------------------------------
-- Jobs (shared listings, deduplicated by fingerprint)
-- ---------------------------------------------------------------------------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  source text not null,
  source_job_id text,
  url text not null,
  apply_url text,
  title text not null,
  company text not null,
  company_logo text,
  location text,
  remote boolean not null default true,
  eligibility text not null default 'unknown'
    check (eligibility in ('global', 'africa', 'emea', 'restricted', 'unknown')),
  eligibility_note text,
  employment_type text,
  seniority text,
  salary_min numeric,
  salary_max numeric,
  salary_currency text,
  salary_period text,
  salary_text text,
  description text,
  tags text[] not null default '{}',
  posted_at timestamptz,
  expires_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(company, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C')
  ) stored
);
create index jobs_posted_idx on public.jobs (posted_at desc);
create index jobs_eligibility_idx on public.jobs (eligibility);
create index jobs_source_idx on public.jobs (source, source_job_id);
create index jobs_search_idx on public.jobs using gin (search);
create index jobs_tags_idx on public.jobs using gin (tags);

-- ---------------------------------------------------------------------------
-- User jobs (the application tracker: one row per job a user is following)
-- ---------------------------------------------------------------------------
create table public.user_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  saved_search_id uuid references public.saved_searches (id) on delete set null,
  master_resume_id uuid references public.master_resumes (id) on delete set null,
  status text not null default 'new'
    check (status in ('new', 'saved', 'tailored', 'applied', 'interviewing', 'offer', 'rejected', 'archived')),
  match_score integer check (match_score between 0 and 100),
  match_breakdown jsonb,
  notes text,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);
create index user_jobs_user_status_idx on public.user_jobs (user_id, status);
create index user_jobs_job_idx on public.user_jobs (job_id);
create index user_jobs_saved_search_idx on public.user_jobs (saved_search_id);
create index user_jobs_master_resume_idx on public.user_jobs (master_resume_id);

-- ---------------------------------------------------------------------------
-- Generated documents (tailored resumes and cover letters, always reviewed by the user)
-- ---------------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  user_job_id uuid not null references public.user_jobs (id) on delete cascade,
  master_resume_id uuid references public.master_resumes (id) on delete set null,
  settings_id uuid references public.application_settings (id) on delete set null,
  kind text not null check (kind in ('resume', 'cover_letter')),
  content jsonb not null,
  gap_report jsonb,
  warnings jsonb not null default '[]'::jsonb,
  generator text not null,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_user_job_idx on public.documents (user_job_id);
create index documents_user_idx on public.documents (user_id);
create index documents_master_resume_idx on public.documents (master_resume_id);
create index documents_settings_idx on public.documents (settings_id);

-- ---------------------------------------------------------------------------
-- Ingestion runs (log of each search run, with per-source errors)
-- ---------------------------------------------------------------------------
create table public.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  saved_search_id uuid references public.saved_searches (id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'done', 'partial', 'failed')),
  sources jsonb not null default '{}'::jsonb,
  fetched integer not null default 0,
  matched integer not null default 0,
  added integer not null default 0,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index ingestion_runs_user_idx on public.ingestion_runs (user_id, started_at desc);
create index ingestion_runs_search_idx on public.ingestion_runs (saved_search_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger touch_profiles before update on public.profiles for each row execute function public.touch_updated_at();
create trigger touch_master_resumes before update on public.master_resumes for each row execute function public.touch_updated_at();
create trigger touch_application_settings before update on public.application_settings for each row execute function public.touch_updated_at();
create trigger touch_saved_searches before update on public.saved_searches for each row execute function public.touch_updated_at();
create trigger touch_user_jobs before update on public.user_jobs for each row execute function public.touch_updated_at();
create trigger touch_documents before update on public.documents for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.master_resumes enable row level security;
alter table public.application_settings enable row level security;
alter table public.saved_searches enable row level security;
alter table public.jobs enable row level security;
alter table public.user_jobs enable row level security;
alter table public.documents enable row level security;
alter table public.ingestion_runs enable row level security;

create policy "own profile read" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own profile update" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Jobs: any signed-in user can read listings. Writes go through the service role only.
create policy "jobs readable" on public.jobs for select to authenticated using (true);

-- Owner-only access for personal tables.
create policy "own rows" on public.master_resumes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.application_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.saved_searches for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.user_jobs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.documents for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own runs read" on public.ingestion_runs for select to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Private storage for uploaded resume files: resumes/<user id>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes', 'resumes', false, 5242880,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain', 'text/markdown'
  ]
)
on conflict (id) do nothing;

create policy "own resume files read" on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own resume files write" on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own resume files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
