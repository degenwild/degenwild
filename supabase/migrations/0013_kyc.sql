-- KYC for wager race winners (Didit hosted verification). Only wallets the owner marks in #admin can start a check.
-- We store the outcome only: status, ID document country (ISO alpha-2), 18+ yes/no. No names, no birth dates, no images
-- (those stay with Didit). Server-only: RLS on and no policies, so only the service role (api/site-settings.ts) can read it.
create table if not exists public.kyc_checks (
  wallet text primary key check (wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  required boolean not null default true,
  note text check (note is null or length(note) <= 120),
  status text not null default 'Required',
  session_id uuid,
  doc_country text check (doc_country is null or doc_country ~ '^[A-Z]{2}$'),
  adult boolean,
  checked_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.kyc_checks enable row level security;
