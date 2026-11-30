// #admin: devnet demo players (server/demo.ts). On/off switch (admin-signed, live in ~30 s) and per-wallet stats:
// balance from /api/demo, games / wins / wagered / net from the full game history.
// Also TopWalletsAdmin: the 50 biggest wallets of all time (real players and demo wallets, tagged).
import { type Address, type Instruction, type TransactionSigner } from '@solana/kit';
import { useEffect, useMemo, useState } from 'react';
import { signText } from '../chat';
import { buildUpdateTreasury } from '../chain';
import { HOUSE_NAME, HOUSE_WALLET, PLATFORM_ADMIN, explorerAddress } from '../config';
import { fmtSol, short } from '../format';
import { type FullHistory, jackpotStakes, rankWagers, wagersOf } from '../fullHistory';
import { refreshSiteSettings, useSiteSettings } from '../siteSettings';

const PREFIX = 'DegenWild admin settings\n';
const DEMO_URL: string = import.meta.env?.VITE_DEMO_URL ?? '/api/demo';
type DemoInfo = { enabled: boolean; devnet: boolean; house: string; float: number; wallets: { address: string; lamports: number }[] };

const sol = (l: bigint) => `${l < 0n ? '-' : ''}${fmtSol(l < 0n ? -l : l, 3)}`;

type Run = (label: string, build: () => Promise<Instruction> | Instruction, success: string) => Promise<boolean>;

/** /api/demo (wallet list + balances), shared by both cards and refreshed every 30 s. */
let demoInfo: { info: DemoInfo | null; err: string | null } = { info: null, err: null };
let demoTimer: number | undefined;
const demoListeners = new Set<() => void>();
async function loadDemoInfo() {
  try {
    const r = await fetch(DEMO_URL);
    const j = (await r.json()) as DemoInfo & { error?: string };
    if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
    demoInfo = { info: j, err: null };
  } catch (e) {
    demoInfo = { info: demoInfo.info, err: e instanceof Error ? e.message : 'Could not load the demo wallets.' };
  }
  demoListeners.forEach((l) => l());
}
function useDemoInfo() {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    demoListeners.add(l);
    if (demoListeners.size === 1) {
      void loadDemoInfo();
      demoTimer = window.setInterval(loadDemoInfo, 30_000);
    }
    return () => {
      demoListeners.delete(l);
      if (!demoListeners.size) window.clearInterval(demoTimer);
    };
  }, []);
  return demoInfo;
}

/** Fees each wallet paid: half a coinflip's fee (both stake the same), its stake's share of a jackpot round's fee. */
function feesByWallet(history: FullHistory, only?: Set<string>, since = 0) {
  const per = new Map<string, bigint>();
  let recent = 0n;
  const add = (p: string, f: bigint, t: number | null) => {
    if ((only && !only.has(p)) || f <= 0n) return;
    per.set(p, (per.get(p) ?? 0n) + f);
    if (t !== null && t >= since) recent += f;
  };
  for (const g of history.games) {
    if (g.kind !== 'settled') continue;
    add(g.creator, g.fee / 2n, g.blockTime);
    add(g.opponent, g.fee / 2n, g.blockTime);
  }
  const rounds = jackpotStakes(history);
  for (const j of history.jackpots) {
    if (j.total <= 0n) continue;
    for (const [p, amount] of rounds.get(j.round) ?? []) add(p, (j.fee * amount) / j.total, j.blockTime);
  }
  return { per, recent };
}

export function DemoPlayersAdmin({ admin, history, treasury, run }: { admin: TransactionSigner | null; history: FullHistory; treasury: string | null; run: Run }) {
  const settings = useSiteSettings();
  const on = settings.demo_players !== false;
  const { info, err } = useDemoInfo();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const toggle = async () => {
    if (!admin) return setMsg({ ok: false, text: 'Connect the admin wallet first.' });
    setBusy(true);
    setMsg(null);
    try {
      const text = PREFIX + JSON.stringify({ demo_players: !on, ts: Date.now() });
      const signature = await signText(admin, text);
      const r = await fetch('/api/site-settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, signature }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      await refreshSiteSettings();
      setMsg({ ok: true, text: on ? 'Demo players switched off (within ~30 s).' : 'Demo players switched on (within ~30 s).' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  };

  // Fees paid by each demo wallet, and in total over the last 24 h.
  const fees = useMemo(() => {
    const f = feesByWallet(history, new Set(info?.wallets.map((w) => w.address) ?? []), Date.now() / 1000 - 86_400);
    return { per: f.per, day: f.recent };
  }, [info, history]);

  const rows = useMemo(() => {
    if (!info) return [];
    const stats = new Map(rankWagers(wagersOf(history)).map((t) => [t.player as string, t]));
    return info.wallets.map((w, i) => {
      const t = stats.get(w.address);
      const wagered = t?.total ?? 0n;
      const won = t?.won ?? 0n;
      const fee = fees.per.get(w.address) ?? 0n;
      return { n: i + 1, address: w.address as Address, bal: BigInt(w.lamports), games: t?.games ?? 0, wins: t?.wins ?? 0, wagered, won, fee, net: won - wagered };
    });
  }, [info, history, fees]);
  const total = rows.reduce(
    (a, r) => ({ bal: a.bal + r.bal, games: a.games + r.games, wins: a.wins + r.wins, wagered: a.wagered + r.wagered, won: a.won + r.won, fee: a.fee + r.fee, net: a.net + r.net }),
    { bal: 0n, games: 0, wins: 0, wagered: 0n, won: 0n, fee: 0n, net: 0n },
  );

  return (
    <section className="panel adm-card lc">
      <div className="lc-head">
        <h2>Demo players</h2>
        <span className="adm-muted">
          {info ? info.wallets.length : 30} automated devnet wallets keep coinflips and the jackpot busy (bets 0.05 to 0.25 SOL). Each holds {info ? fmtSol(BigInt(info.float), 2) : '0.3'} SOL: wins go straight back to the house wallet, losers get topped up. They play around the clock (Supabase calls them every 20 s), busier in the evening (UTC), quieter at night.
        </span>
      </div>
      {msg && <div className={`lc-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}
      {err && <div className="lc-msg bad">{err}</div>}

      <div className="demo-bar">
        <span className={`demo-state ${on ? 'on' : 'off'}`}>{on ? '● ON' : '○ OFF'}</span>
        <button className="adm-btn" disabled={busy} onClick={() => void toggle()}>
          {busy ? 'Sign in wallet…' : on ? 'Turn off' : 'Turn on'}
        </button>
        <span className="adm-muted">
          In wallets: <b>◎ {sol(total.bal)}</b> · Games: <b>{total.games.toLocaleString()}</b> · Wagered: <b>◎ {sol(total.wagered)}</b> · Fees paid: <b>◎ {sol(total.fee)}</b> (last 24 h: <b>◎ {sol(fees.day)}</b>) · Net (won − wagered): <b className={total.net < 0n ? 'neg' : 'pos'}>◎ {sol(total.net)}</b>
        </span>
      </div>

      <div className="demo-bar">
        <span className="adm-muted">
          3.5% fee goes to:{' '}
          <b>{treasury ? (treasury === HOUSE_WALLET ? `${HOUSE_NAME} (house wallet)` : treasury === PLATFORM_ADMIN ? 'Admin (Phantom)' : short(treasury)) : '…'}</b>
          {treasury === HOUSE_WALLET ? ' · demo players play at zero cost to the house (only network + randomness fees).' : ' · on devnet, point it at the house wallet so demo fees come straight back.'}
        </span>
        {treasury && admin && (
          <button
            className="adm-btn"
            onClick={() =>
              void run(
                'Fee wallet',
                () => buildUpdateTreasury(admin, (treasury === HOUSE_WALLET ? PLATFORM_ADMIN : HOUSE_WALLET) as Address),
                treasury === HOUSE_WALLET ? 'Fees now go to the admin wallet.' : 'Fees now go to the house wallet.',
              )
            }
          >
            {treasury === HOUSE_WALLET ? 'Send fees to admin wallet' : 'Send fees to house wallet'}
          </button>
        )}
      </div>

      <div className="demo-table-wrap">
        <table className="demo-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Wallet</th>
              <th>Balance</th>
              <th>Games</th>
              <th>Wins</th>
              <th>Wagered</th>
              <th>Won</th>
              <th>Fees</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.address}>
                <td>{r.n}</td>
                <td>
                  <a href={explorerAddress(r.address)} target="_blank" rel="noreferrer" title={r.address}>
                    {short(r.address)}
                  </a>
                </td>
                <td>{sol(r.bal)}</td>
                <td>{r.games}</td>
                <td>{r.games ? `${r.wins} (${Math.round((r.wins / r.games) * 100)}%)` : '–'}</td>
                <td>{sol(r.wagered)}</td>
                <td>{sol(r.won)}</td>
                <td>{sol(r.fee)}</td>
                <td className={r.net < 0n ? 'neg' : r.net > 0n ? 'pos' : ''}>{sol(r.net)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className="adm-muted">
                  {err ? 'Not available.' : 'Loading…'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type SortKey = 'wagered' | 'games' | 'won' | 'fee' | 'net';
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'games', label: 'Games' },
  { key: 'wagered', label: 'Wagered' },
  { key: 'won', label: 'Won' },
  { key: 'fee', label: 'Fees' },
  { key: 'net', label: 'Net' },
];

/** The 50 biggest wallets of all time (Degen Bot left out), real players and demo wallets tagged. Click a column to sort. */
export function TopWalletsAdmin({ history, name }: { history: FullHistory; name: (a: string) => string }) {
  const { info } = useDemoInfo();
  const [sort, setSort] = useState<SortKey>('wagered');
  const demo = useMemo(() => new Set(info?.wallets.map((w) => w.address) ?? []), [info]);
  const all = useMemo(() => {
    const fees = feesByWallet(history).per;
    return rankWagers(wagersOf(history)).map((t) => ({
      address: t.player as string,
      games: t.games,
      wins: t.wins,
      wagered: t.total,
      won: t.won,
      fee: fees.get(t.player) ?? 0n,
      net: t.won - t.total,
    }));
  }, [history]);
  const rows = useMemo(() => {
    const v = (r: (typeof all)[number]) => (sort === 'games' ? BigInt(r.games) : r[sort]);
    return [...all].sort((a, b) => (v(b) > v(a) ? 1 : v(b) < v(a) ? -1 : 0)).slice(0, 50);
  }, [all, sort]);
  const real = all.filter((r) => !demo.has(r.address));

  return (
    <section className="panel adm-card lc">
      <div className="lc-head">
        <h2>Top 50 wallets (all time)</h2>
        <span className="adm-muted">
          Every wallet that played, ranked by {SORTS.find((x) => x.key === sort)?.label.toLowerCase()} (click a column to sort). Degen Bot is left out. {all.length.toLocaleString()} wallets in total,{' '}
          {real.length.toLocaleString()} of them real players.
        </span>
      </div>
      <div className="demo-table-wrap">
        <table className="demo-table top-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Wallet</th>
              <th>Type</th>
              {SORTS.slice(0, 1).map((x) => (
                <th key={x.key} className={`sortable ${sort === x.key ? 'on' : ''}`} onClick={() => setSort(x.key)}>
                  {x.label}
                </th>
              ))}
              <th>Wins</th>
              {SORTS.slice(1).map((x) => (
                <th key={x.key} className={`sortable ${sort === x.key ? 'on' : ''}`} onClick={() => setSort(x.key)}>
                  {x.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.address}>
                <td>{i + 1}</td>
                <td>
                  <a href={explorerAddress(r.address)} target="_blank" rel="noreferrer" title={r.address}>
                    {name(r.address)}
                  </a>
                </td>
                <td>{demo.has(r.address) ? <span className="wallet-tag demo">Demo</span> : <span className="wallet-tag real">Player</span>}</td>
                <td>{r.games}</td>
                <td>{r.games ? `${r.wins} (${Math.round((r.wins / r.games) * 100)}%)` : '–'}</td>
                <td>{sol(r.wagered)}</td>
                <td>{sol(r.won)}</td>
                <td>{sol(r.fee)}</td>
                <td className={r.net < 0n ? 'neg' : r.net > 0n ? 'pos' : ''}>{sol(r.net)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className="adm-muted">
                  Reading the game history…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
