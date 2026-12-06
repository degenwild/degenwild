import { useState } from 'react';
import { client } from '../client';
import { fetchPaused } from '../chain';
import { DISCORD_INVITE, HOUSE_WALLET } from '../config';
import { refreshSiteSettings } from '../siteSettings';

// One button that re-checks everything the $WILD launch depends on, right before creating the coin.
// Read-only: no signature, nothing is written or sent.
type State = 'ok' | 'warn' | 'fail';
type Result = { name: string; state: State; detail: string };
type Check = { name: string; run: () => Promise<Omit<Result, 'name'>> };

const CREATOR_MIN_SOL = 0.17; // ~0.13 dev buy + creation fee + transaction fees
const HOUSE_MIN_SOL = 20; // faucet keeps 20 SOL in reserve (api/faucet.ts)
const TICK_MAX_AGE_MS = 3 * 60_000;

const json = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) {
    const b = (await r.json().catch(() => null)) as { error?: string; reason?: string; rpc?: string } | null;
    throw new Error([`HTTP ${r.status}`, b?.error, b?.reason, b?.rpc && `${b.rpc} RPC`].filter(Boolean).join(' · '));
  }
  return (await r.json()) as T;
};
const head = async (url: string) => (await fetch(url, { method: 'HEAD', cache: 'no-store' })).ok;
const timeout = <T,>(p: Promise<T>, ms = 12_000) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timed out')), ms))]);

type Overview = {
  mode: string;
  integrations: { scheduler: boolean; discordBot: boolean; discordChannels: string[]; xVia: string };
  lastTick?: { at: string } | null;
  buffer?: { ok: boolean; channel?: string; error?: string } | null;
  scanner?: { ready: boolean } | null;
};
let overview: Promise<Overview> | null = null;
const getOverview = () => (overview ??= json<Overview>('/api/marketing?task=overview'));

const CHECKS: Check[] = [
  {
    name: 'Creator wallet funded (mainnet)',
    run: async () => {
      const r = await json<{ walletSol: number; rpc: string; creator: string }>('/api/creator-rewards?prelaunch=1');
      const sol = r.walletSol.toFixed(3);
      const who = `${r.creator.slice(0, 4)}…${r.creator.slice(-4)}`;
      if (r.walletSol >= CREATOR_MIN_SOL) return { state: 'ok', detail: `${who}: ${sol} SOL` };
      return { state: r.walletSol >= 0.05 ? 'warn' : 'fail', detail: `${who}: only ${sol} SOL (dev buy 0.13 + fees needs ~${CREATOR_MIN_SOL})` };
    },
  },
  {
    name: 'Server mainnet RPC',
    run: async () => {
      const r = await json<{ rpc: string; slot: number }>('/api/creator-rewards?prelaunch=1');
      return r.rpc === 'private'
        ? { state: 'ok', detail: `private RPC answers (slot ${r.slot.toLocaleString()})` }
        : { state: 'warn', detail: 'answers, but on the public RPC (rate limits on launch night)' };
    },
  },
  {
    name: 'No $WILD saved yet',
    run: async () => {
      const s = await refreshSiteSettings();
      return s.wild_mint
        ? { state: 'warn', detail: `a mint is already saved: ${s.wild_mint.slice(0, 6)}… (GO skips the switch if it's the same CA)` }
        : { state: 'ok', detail: 'site waits for the CA (GO saves it)' };
    },
  },
  {
    name: 'Maintenance page off',
    run: async () => ((await refreshSiteSettings()).maintenance ? { state: 'fail', detail: 'maintenance is ON, players see the maintenance page' } : { state: 'ok', detail: 'off' }),
  },
  {
    name: 'Arena open (not paused)',
    run: async () => ((await fetchPaused(client.rpc)) ? { state: 'fail', detail: 'on-chain pause is ON (Launch tab → Pause)' } : { state: 'ok', detail: 'new games allowed' }),
  },
  {
    name: 'House wallet / faucet',
    run: async () => {
      const { value } = await client.rpc.getBalance(HOUSE_WALLET, { commitment: 'confirmed' }).send();
      const sol = Number(value) / 1e9;
      return sol >= HOUSE_MIN_SOL + 5
        ? { state: 'ok', detail: `${sol.toFixed(2)} devnet SOL` }
        : { state: 'warn', detail: `${sol.toFixed(2)} devnet SOL, faucet stops at ${HOUSE_MIN_SOL}` };
    },
  },
  {
    name: 'Marketing bot running',
    run: async () => {
      const o = await getOverview();
      const age = o.lastTick?.at ? Date.now() - Date.parse(o.lastTick.at) : Infinity;
      if (o.mode !== 'live') return { state: 'fail', detail: `mode is "${o.mode}", launch posts won't publish` };
      if (!o.integrations.scheduler) return { state: 'fail', detail: 'no scheduler secret' };
      if (age > TICK_MAX_AGE_MS) return { state: 'fail', detail: `last tick ${Number.isFinite(age) ? Math.round(age / 60_000) + ' min ago' : 'never'}` };
      return { state: 'ok', detail: `live, last tick ${Math.max(0, Math.round(age / 1000))} s ago` };
    },
  },
  {
    name: 'Discord bot + launch channels',
    run: async () => {
      const o = await getOverview();
      const need = ['official-links', 'announcements', 'wild-info'];
      const missing = need.filter((c) => !o.integrations.discordChannels.includes(c));
      if (!o.integrations.discordBot) return { state: 'fail', detail: 'bot not configured' };
      return missing.length ? { state: 'fail', detail: `channel not set: ${missing.join(', ')}` } : { state: 'ok', detail: need.map((c) => '#' + c).join(' · ') };
    },
  },
  {
    name: 'X via Buffer',
    run: async () => {
      const o = await getOverview();
      if (o.integrations.xVia !== 'buffer') return { state: 'fail', detail: `X goes "${o.integrations.xVia}", tweets won't post automatically` };
      return o.buffer?.ok ? { state: 'ok', detail: `connected (${o.buffer.channel ?? 'X'})` } : { state: 'fail', detail: o.buffer?.error ?? 'Buffer check failed' };
    },
  },
  {
    name: 'Chain event scanner',
    run: async () => ((await getOverview()).scanner?.ready ? { state: 'ok', detail: 'ready (wins / jackpot posts)' } : { state: 'warn', detail: 'not ready yet' }),
  },
  {
    name: 'Discord invite link',
    run: async () => {
      const code = DISCORD_INVITE.split('/').pop();
      const r = await json<{ approximate_member_count?: number; expires_at?: string | null }>(`https://discord.com/api/v10/invites/${code}?with_counts=true`);
      if (r.expires_at) return { state: 'warn', detail: `valid but expires ${new Date(r.expires_at).toUTCString()}` };
      return { state: 'ok', detail: `valid, never expires${r.approximate_member_count ? ` · ${r.approximate_member_count} members` : ''}` };
    },
  },
  {
    name: 'Coin image + banner files',
    run: async () => {
      const files = ['/media/wild-coin-2000.png', '/media/wild-coin-1000.png', '/media/wild-banner-1500x500.png'];
      const ok = await Promise.all(files.map(head));
      const bad = files.filter((_, i) => !ok[i]);
      return bad.length ? { state: 'fail', detail: `missing: ${bad.join(', ')}` } : { state: 'ok', detail: 'all 3 download' };
    },
  },
];

const MANUAL = [
  'Phantom is switched to the creator wallet 72JL…yYNs',
  'Discord bot can post in #official-links and #wild-info and has "Mention Everyone"',
  'Coin creation fields below copied into pump.fun, image uploaded',
];

const ICON: Record<State, string> = { ok: '✓', warn: '!', fail: '✕' };

export function PreLaunchCheck() {
  const [results, setResults] = useState<Result[] | null>(null);
  const [running, setRunning] = useState(false);
  const [at, setAt] = useState<Date | null>(null);

  const run = async () => {
    setRunning(true);
    overview = null;
    setResults(CHECKS.map((c) => ({ name: c.name, state: 'warn', detail: 'checking…' })));
    const out = await Promise.all(
      CHECKS.map(async (c) => {
        try {
          return { name: c.name, ...(await timeout(c.run())) };
        } catch (e) {
          return { name: c.name, state: 'fail' as State, detail: `could not check: ${e instanceof Error ? e.message : String(e)}` };
        }
      }),
    );
    setResults(out);
    setAt(new Date());
    setRunning(false);
  };

  const fails = results?.filter((r) => r.state === 'fail').length ?? 0;
  const warns = results?.filter((r) => r.state === 'warn').length ?? 0;
  const verdict = !results || running ? null : fails ? `${fails} problem${fails > 1 ? 's' : ''} — fix before creating the coin` : warns ? `Ready, ${warns} warning${warns > 1 ? 's' : ''}` : 'All clear — ready to create the coin';

  return (
    <section className="panel adm-card lc plc">
      <div className="lc-head">
        <h2>Pre-launch check</h2>
        <span className="adm-muted">Run right before creating the coin. Read-only: nothing is signed, written or posted.</span>
      </div>
      <div className="plc-top">
        <button className="adm-btn lc-launch-btn" disabled={running} onClick={() => void run()}>
          {running ? 'Checking…' : results ? 'Run again' : 'Run pre-launch check'}
        </button>
        {verdict && <span className={`plc-verdict ${fails ? 'fail' : warns ? 'warn' : 'ok'}`}>{verdict}</span>}
        {at && !running && <small>checked {at.toLocaleTimeString()}</small>}
      </div>
      {results && (
        <ul className="plc-list">
          {results.map((r) => (
            <li key={r.name} className={running ? 'run' : r.state}>
              <span className="plc-ico">{running ? '…' : ICON[r.state]}</span>
              <b>{r.name}</b>
              <span>{r.detail}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="plc-manual">
        <span className="cc-label">Check yourself (can't be read from here)</span>
        <ul>
          {MANUAL.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
