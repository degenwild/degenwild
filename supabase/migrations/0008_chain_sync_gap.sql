-- history-sync: a backlog of new transactions is filled backwards from gap_before down to gap_until across runs.
alter table public.chain_sync add column if not exists gap_before text, add column if not exists gap_until text;
