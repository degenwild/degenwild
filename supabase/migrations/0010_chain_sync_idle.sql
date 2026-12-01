-- history-sync: after a run that found nothing new, skip calls until idle_until (saves private-RPC credits when quiet).
alter table public.chain_sync add column if not exists idle_until timestamptz;
