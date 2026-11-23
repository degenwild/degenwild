-- Server-side copy of the DegenWild program's transaction history, so browsers don't each re-read the chain.
-- Filled only by the `history-sync` edge function (service role). Public chain data, readable by anyone.
create table public.chain_tx (
  signature text primary key,
  slot bigint not null,
  block_time bigint,
  -- "Program ... invoke/success/failed" and "Program data:" lines: enough to decode the program's events.
  logs jsonb not null,
  -- Top-level DegenWild instructions: { d: base58 data, a: [account 0, account 2] } (jackpot enter/leave).
  ixs jsonb not null
);
create index chain_tx_slot on public.chain_tx (slot);
alter table public.chain_tx enable row level security;
create policy "chain history is public" on public.chain_tx for select to anon, authenticated using (true);
revoke insert, update, delete on public.chain_tx from anon, authenticated;

-- One row: how far the copy reaches, plus a short lock so only one sync runs at a time.
create table public.chain_sync (
  id int primary key default 1 check (id = 1),
  newest text,
  oldest text,
  done boolean not null default false,
  synced_at timestamptz,
  locked_until timestamptz
);
alter table public.chain_sync enable row level security;
create policy "sync state is public" on public.chain_sync for select to anon, authenticated using (true);
revoke insert, update, delete on public.chain_sync from anon, authenticated;
insert into public.chain_sync (id) values (1);
