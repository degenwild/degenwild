-- Live site settings the owner changes from the #admin page (no redeploy): the $WILD contract address,
-- the wallet that created the coin (for the creator-rewards tracker) and the site's public domain.
-- Anyone can read the single row; only the Vercel function /api/site-settings (service role, after checking
-- a message signed by the platform admin wallet) can change it.
create table public.site_settings (
  id smallint primary key default 1 check (id = 1),
  wild_mint text check (wild_mint is null or wild_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  creator_wallet text check (creator_wallet is null or creator_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  domain text check (domain is null or domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.site_settings (id) values (1);

alter table public.site_settings enable row level security;
create policy "site settings are public to read" on public.site_settings for select to anon, authenticated using (true);
revoke insert, update, delete on public.site_settings from anon, authenticated;
