-- Off-chain maintenance switch for the devnet -> mainnet move. The on-chain pause lives on one cluster; once Vercel
-- points the site at mainnet (where the program starts unpaused), this flag keeps the maintenance page up until the
-- owner reopens from #admin. Written only through /api/site-settings (admin-signed).
alter table public.site_settings add column if not exists maintenance boolean not null default false;
