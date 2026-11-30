// #admin: devnet demo players (server/demo.ts). On/off switch (admin-signed, live in ~30 s) and per-wallet stats:
// balance from /api/demo, games / wins / wagered / net from the full game history.
import { type Address, type Instruction, type TransactionSigner } from '@solana/kit';
import { useCallback, useEffect, useMemo, useState } from 'react';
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

export function DemoPlayersAdmin({ admin, history, treasury, run }: { admin: TransactionSigner | null; history: FullHistory; treasury: string | null; run: Run }) {
  const settings = useSiteSettings();
  const on = settings.demo_players !== false;
  const [info, setInfo] = useState<DemoInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(DEMO_URL);
      const j = (await r.json()) as DemoInfo & { error?: string };
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      setInfo(j);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load the demo wallets.');
    }
  }, []);
  useEffect(() => {
    void load();
    const id = window.setInterval(load, 30_000);
    return () => window.clearInterval(id);
  }, [load]);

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

  // Fees paid by each demo wallet: half the fee of a coinflip (both stake the same), and its stake's share of a
  // jackpot round's fee. Also the total over the last 24 h.
  const fees = useMemo(() => {
    const demo = new Set(info?.wallets.map((w) => w.address) ?? []);
    const per = new Map<string, bigint>();
    let day = 0n;
    const since = Date.now() / 1000 - 86_400;
    const add = (p: string, f: bigint, t: number | null) => {
      if (!demo.has(p) || f <= 0n) return;
      per.set(p, (per.get(p) ?? 0n) + f);
      if (t !== null && t >= since) day += f;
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
    return { per, day };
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
          {info ? info.wallets.length : 30} automated devnet wallets keep coinflips and the jackpot busy (bets 0.05 to 0.25 SOL). Each holds {info ? fmtSol(BigInt(info.float), 2) : '0.3'} SOL: wins go straight back to the house wallet, losers get topped up. They only play while someone has the site open.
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
