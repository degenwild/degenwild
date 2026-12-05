-- Faucet abuse limits that hold across Vercel instances. On 5 Dec 2026 (22:04-22:10 UTC) 36 fresh wallets claimed
-- 0.4 devnet SOL each in same-second bursts and forwarded it to one collector: the old per-IP / hourly limits lived
-- in each function instance's memory, and a burst starts many instances. One locked SQL check now decides.
create table if not exists public.faucet_drips (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  ip text not null,
  wallet text not null
);
create index if not exists faucet_drips_at on public.faucet_drips (at);
create index if not exists faucet_drips_ip_at on public.faucet_drips (ip, at);
create index if not exists faucet_drips_wallet_at on public.faucet_drips (wallet, at);
alter table public.faucet_drips enable row level security; -- no policies: service role only

create or replace function public.faucet_claim(p_ip text, p_wallet text, p_hourly int, p_daily int, p_ip_daily int)
returns text language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(724001); -- one claim decision at a time, across all instances
  if exists (select 1 from faucet_drips where wallet = p_wallet and at > now() - interval '1 day') then return 'wallet'; end if;
  if exists (select 1 from faucet_drips where ip = p_ip and at > now() - interval '10 minutes') then return 'ip'; end if;
  if (select count(*) from faucet_drips where ip = p_ip and at > now() - interval '1 day') >= p_ip_daily then return 'ip-day'; end if;
  if (select count(*) from faucet_drips where at > now() - interval '1 hour') >= p_hourly then return 'hour'; end if;
  if (select count(*) from faucet_drips where at > now() - interval '1 day') >= p_daily then return 'day'; end if;
  insert into faucet_drips (ip, wallet) values (p_ip, p_wallet);
  return 'ok';
end $$;
revoke all on function public.faucet_claim(text, text, int, int, int) from public, anon, authenticated;
grant execute on function public.faucet_claim(text, text, int, int, int) to service_role;
