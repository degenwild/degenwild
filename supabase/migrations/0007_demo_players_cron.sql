-- Keeps the devnet demo players (app/server/demo.ts) going 24/7, also when nobody has the site open:
-- Supabase calls the live /api/demo every 20 seconds. The #admin switch (site_settings.demo_players) still pauses them.
-- Remove for good (mainnet!):  select cron.unschedule('demo-players');
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule(
  'demo-players',
  '20 seconds',
  $$ select net.http_post(url := 'https://www.degenwild.app/api/demo', headers := '{"content-type":"application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 55000) $$
);
