-- Influencer outreach: researched by the marketing agents, approved by the owner in #admin, sent by the owner (one tap:
-- mail draft / copy + open profile). Nothing here sends a message by itself. Service role only (contacts + pitches stay
-- private); #admin reads it through api/outreach.ts with the admin wallet's signature.
create table if not exists public.outreach (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  platform text not null,
  handle text not null,
  profile_url text,
  contact text,
  contact_kind text,
  followers integer,
  niche text,
  why text,
  tier text,
  risk_notes text,
  evidence_urls text[] not null default '{}',
  pitch text not null,
  follow_up text,
  status text not null default 'draft' check (status in ('draft','approved','sent','replied','deal','declined','skipped')),
  approved_at timestamptz,
  sent_at timestamptz,
  followed_up_at timestamptz,
  replied_at timestamptz,
  terms text,
  notes text,
  source text not null default 'agent',
  unique (platform, handle)
);
create index if not exists outreach_status on public.outreach (status);
alter table public.outreach enable row level security; -- no policies: service role only
