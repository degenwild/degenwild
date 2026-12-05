-- Mainnet launch, step 2 (48 h later): usernames + $WILD holder fee discount go live after a program upgrade.
-- mainnet_at: when the arena switched to mainnet (set in #admin -> Launch control); the banner counts down to +48 h.
-- usernames_live / holder_live: switched on in #admin after the upgrade. Ignored on devnet (both always on there).
alter table public.site_settings
  add column if not exists mainnet_at timestamptz,
  add column if not exists usernames_live boolean not null default false,
  add column if not exists holder_live boolean not null default false;
