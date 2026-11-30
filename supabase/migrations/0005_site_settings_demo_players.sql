-- Devnet demo players on/off (switched from #admin, read by api/demo).
alter table public.site_settings add column if not exists demo_players boolean not null default true;
