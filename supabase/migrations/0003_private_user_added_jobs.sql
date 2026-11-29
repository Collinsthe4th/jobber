-- Jobs a user adds by hand or from a link are private to that user.
-- This stops one user from overwriting or reading a listing another user pasted in.
alter table public.jobs add column owner_id uuid references auth.users (id) on delete cascade;
create index jobs_owner_idx on public.jobs (owner_id);

drop policy "jobs readable" on public.jobs;
create policy "jobs readable" on public.jobs for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
