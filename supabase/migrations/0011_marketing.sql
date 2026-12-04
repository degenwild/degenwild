-- DegenWild marketing department: content queue, publish log, reports and scanner state.
-- Filled by /api/marketing (service role) and by the admin's signed actions through it. NOT applied automatically:
-- apply only after the owner approved marketing/POLICY.md (see marketing/README.md, "Go live").

-- One row per post on one channel (X or a Discord channel). Threads are one row with several parts.
create table public.marketing_posts (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- 'x' | 'discord'
  platform text not null check (platform in ('x', 'discord')),
  -- Discord channel key from DISCORD_CHANNELS (announcements, arena, wild-info, mods); null for X
  target text,
  -- hype | gameplay | community | token | development | report
  category text not null,
  -- thread parts in order; a single post has one part. Each part: { text, media?: [{ url, kind: 'image'|'video', alt? }] }
  parts jsonb not null,
  scheduled_at timestamptz not null default now(),
  -- draft -> needs_approval -> approved -> (sending) -> published | failed | manual | cancelled
  status text not null default 'draft'
    check (status in ('draft', 'needs_approval', 'approved', 'sending', 'published', 'failed', 'manual', 'cancelled')),
  -- why it needs the owner (policy rule ids), empty when routine
  sensitive text[] not null default '{}',
  -- same key = same post: a second insert is refused (duplicate-post prevention)
  dedupe_key text not null unique,
  -- who made it: an agent name, 'event:<kind>', 'admin'
  source text not null,
  approved_at timestamptz,
  attempts int not null default 0,
  last_error text,
  -- Buffer post id / Discord message id once sent
  external_id text,
  external_url text,
  published_at timestamptz
);
create index marketing_posts_due on public.marketing_posts (status, scheduled_at);
alter table public.marketing_posts enable row level security;
-- Marketing copy is meant to be public anyway; the admin tab reads it with the public key. No public writes.
create policy "marketing posts are public" on public.marketing_posts for select to anon, authenticated using (true);
revoke insert, update, delete on public.marketing_posts from anon, authenticated;

-- Everything the department did: enqueue, policy refusals, sends, failures, scam flags, reports. Server only.
create table public.marketing_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  kind text not null,
  post_id bigint references public.marketing_posts (id) on delete set null,
  detail jsonb not null default '{}'
);
create index marketing_log_at on public.marketing_log (at desc);
alter table public.marketing_log enable row level security;
revoke all on public.marketing_log from anon, authenticated;

-- Daily / weekly growth reports (numbers only, no wallet lists).
create table public.marketing_reports (
  id bigint generated always as identity primary key,
  period text not null check (period in ('day', 'week')),
  period_start timestamptz not null,
  created_at timestamptz not null default now(),
  data jsonb not null,
  unique (period, period_start)
);
alter table public.marketing_reports enable row level security;
create policy "reports are public" on public.marketing_reports for select to anon, authenticated using (true);
revoke insert, update, delete on public.marketing_reports from anon, authenticated;

-- Scanner cursors and locks (one row per key): last chain_tx slot seen, last Discord message per channel, tick lock.
create table public.marketing_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.marketing_state enable row level security;
revoke all on public.marketing_state from anon, authenticated;

-- The tick: every minute, authenticated with a random secret generated right here in the database (never typed or
-- committed anywhere). The cron reads it from Vault; /api/marketing compares it with its copy in marketing_state
-- (no public access). Rotate: update both with a new random value.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'marketing_secret')
where not exists (select 1 from vault.secrets where name = 'marketing_secret');
insert into public.marketing_state (key, value)
select 'cron_secret', to_jsonb(decrypted_secret) from vault.decrypted_secrets where name = 'marketing_secret'
on conflict (key) do update set value = excluded.value, updated_at = now();
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule(
  'marketing-tick',
  '* * * * *',
  $$ select net.http_post(
       url := 'https://www.degenwild.app/api/marketing?task=tick',
       headers := jsonb_build_object(
         'content-type', 'application/json',
         'x-marketing-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'marketing_secret')
       ),
       body := '{}'::jsonb,
       timeout_milliseconds := 55000) $$
);
