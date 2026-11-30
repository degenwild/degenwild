-- Last activity of each devnet demo player (server/demo.ts); the chat counts the ones active in the last 20 min as online.
-- RLS on, no policies: only the server (service role) reads/writes it.
create table if not exists public.demo_activity (address text primary key, last_at timestamptz not null default now());
alter table public.demo_activity enable row level security;
