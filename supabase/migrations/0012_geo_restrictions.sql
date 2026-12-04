-- Geographic access restrictions, configured by the owner in #admin → Access (signed by the admin wallet).
-- OFF by default: nothing is blocked until the owner switches it on.
-- Codes are ISO 3166-1 alpha-2 ("US") or ISO 3166-2 subdivisions ("UA-43" = Crimea), matched against Vercel's
-- x-vercel-ip-country / x-vercel-ip-country-region headers in api/site-settings.ts (GET ?geo=1).
alter table public.site_settings
  add column if not exists geo_block_enabled boolean not null default false,
  add column if not exists geo_blocked text[] not null default '{}'
    check (array_length(geo_blocked, 1) is null or array_length(geo_blocked, 1) <= 300),
  add column if not exists geo_notes jsonb not null default '{}'::jsonb;
-- geo_notes: { "<code>": "legal" | "voluntary" } so #admin can show why each entry is on the list.
