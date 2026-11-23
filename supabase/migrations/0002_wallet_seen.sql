-- Wallets that connected to the site (admin dashboard stats).
-- Nobody can read the table directly: the site calls record_wallet() on connect,
-- and the admin dashboard reads only the totals from wallet_stats().
create table public.wallet_seen (
  wallet text primary key check (wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  demo boolean not null default false,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  visits integer not null default 1
);

alter table public.wallet_seen enable row level security;
revoke all on public.wallet_seen from anon, authenticated;

-- Insert or refresh one wallet. A repeat within 10 minutes is ignored (no visit spam).
create function public.record_wallet(w text, is_demo boolean default false)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.wallet_seen (wallet, demo)
  values (w, coalesce(is_demo, false))
  on conflict (wallet) do update
    set last_seen = now(), visits = public.wallet_seen.visits + 1
    where public.wallet_seen.last_seen < now() - interval '10 minutes';
$$;

-- Totals only, never addresses.
create function public.wallet_stats()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'total', count(*) filter (where not demo),
    'demo', count(*) filter (where demo),
    'new_24h', count(*) filter (where first_seen > now() - interval '1 day'),
    'new_7d', count(*) filter (where first_seen > now() - interval '7 days'),
    'active_24h', count(*) filter (where last_seen > now() - interval '1 day'),
    'active_7d', count(*) filter (where last_seen > now() - interval '7 days')
  )
  from public.wallet_seen;
$$;

revoke execute on function public.record_wallet(text, boolean) from public;
revoke execute on function public.wallet_stats() from public;
grant execute on function public.record_wallet(text, boolean) to anon, authenticated;
grant execute on function public.wallet_stats() to anon, authenticated;
