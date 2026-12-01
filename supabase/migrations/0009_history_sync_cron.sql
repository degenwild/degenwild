-- Keeps public.chain_tx (the site's game history copy) in sync even when nobody has the site open:
-- before this, only visitors' pages triggered the sync, so a quiet night left the admin stats far behind.
-- Remove:  select cron.unschedule('history-sync');
select cron.schedule(
  'history-sync',
  '30 seconds',
  $$ select net.http_post(url := 'https://qotqwwthqdkarnvymxfy.supabase.co/functions/v1/history-sync', headers := '{"content-type":"application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 150000) $$
);
