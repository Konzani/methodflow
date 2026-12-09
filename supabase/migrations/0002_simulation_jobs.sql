-- Run once in Supabase → SQL Editor (after 0001_shares.sql).
-- Serverless-safe simulation jobs: every poll advances a persisted state machine.
create table if not exists public.simulation_jobs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  stage text not null default 'queued' check (stage in ('queued', 'ontology', 'graph', 'simulating', 'report')),
  progress integer not null default 0 check (progress between 0 and 100),
  message text not null default 'Queued',
  rounds integer not null check (rounds between 1 and 20),
  input jsonb not null,
  state jsonb not null default '{}'::jsonb,
  simulation_id text,
  report_markdown text,
  graph_summary jsonb,
  error jsonb,
  lock_token uuid,
  locked_until timestamptz,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists simulation_jobs_user_status_idx
  on public.simulation_jobs (user_id, status);
create index if not exists simulation_jobs_updated_idx
  on public.simulation_jobs (updated_at);
-- Hard concurrency guard: one running simulation per user, even under racing POSTs.
create unique index if not exists simulation_jobs_one_running
  on public.simulation_jobs (user_id) where status = 'running';

-- RLS on with NO policies = deny anon/authenticated direct access.
-- Only the server service-role key can read/write; API routes enforce ownership.
alter table public.simulation_jobs enable row level security;

-- Optional retention: remove finished jobs after 7 days.
-- select cron.schedule('purge-simulation-jobs','30 3 * * *',$$
--   delete from public.simulation_jobs where updated_at < now() - interval '7 days';
-- $$);
