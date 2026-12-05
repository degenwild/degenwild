// #admin: launch control. Live site settings (domain, $WILD contract address, creator wallet) changed with one
// signed click, the one-click $WILD launch (saves the coin + queues the launch posts), the creator-rewards tracker, and the
// launch & operations roadmap (Checklist.tsx; statuses, ticks and notes saved on this device).
import { useEffect, useState } from 'react';
import type { TransactionSigner } from '@solana/kit';
import { Checklist, NextActions, useChecklist } from './Checklist';
import { signText } from '../chat';
import { domainOf, pumpUrlOf, refreshSiteSettings, useSiteSettings, wildMintOf } from '../siteSettings';
import { MAINNET_FUND_GOAL_SOL } from './LaunchBanner';
import { FEATURE_DELAY_MS, dueText } from '../features';

const PREFIX = 'DegenWild admin settings\n';
/**
 * Mainnet deploy of the lean launch build (`--features lean`, 332 KB): 1.69 SOL stays in the program account, the same
 * again is a temporary upload buffer (returned), + ~0.17 fees/setup/keeper. Needed at once ~3.54 SOL; goal = public fund bar.
 * 48 h later the upgrade adding usernames + holder fee needs ~2.1 SOL buffer (returned) + ~0.43 SOL more rent.
 */
const MAINNET_COST_SOL = 1.86;
const MAINNET_ON_HAND_SOL = MAINNET_FUND_GOAL_SOL;
const UPGRADE_SOL = 2.6;
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MARKETING_PREFIX = 'DegenWild marketing\n';
/** The pump.fun account that creates $WILD (verified on mainnet 4 Dec). */
const CREATOR_WALLET = 'F2jA8w3eXc3RCafwip94XnfKYY4jfFFAxWEmQq4wgRwV';
/** pump.fun link (https://pump.fun/coin/<mint>, with or without query) or the bare contract address -> mint */
const mintFrom = (s: string) => {
  const t = s.trim();
  const m = t.match(/pump\.fun\/(?:coin\/)?([1-9A-HJ-NP-Za-km-z]{32,44})/);
  return m ? m[1] : B58.test(t) ? t : '';
};

type Rewards = { creator: string | null; bondingVaultSol?: number; ammVaultSol?: number; walletSol?: number; at?: number; error?: string };

function useRewards(active: boolean) {
  const [r, setR] = useState<Rewards | null>(null);
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const load = () =>
      fetch('/api/creator-rewards')
        .then((x) => x.json())
        .then((j: Rewards) => !stop && setR(j))
        .catch(() => !stop && setR({ creator: null, error: 'Tracker unavailable' }));
    void load();
    const id = window.setInterval(load, 60_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [active]);
  return r;
}

export function LaunchControl({ admin }: { admin: TransactionSigner | null }) {
  const settings = useSiteSettings();
  const mint = wildMintOf(settings);
  const pump = pumpUrlOf(settings);
  const domain = domainOf(settings);
  const [domainInput, setDomainInput] = useState(settings.domain ?? '');
  const [mintInput, setMintInput] = useState(settings.wild_mint ?? '');
  const [creatorInput, setCreatorInput] = useState(settings.creator_wallet ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    setDomainInput(settings.domain ?? '');
    setMintInput(settings.wild_mint ?? '');
    setCreatorInput(settings.creator_wallet ?? '');
  }, [settings.domain, settings.wild_mint, settings.creator_wallet]);
  const rewards = useRewards(!!settings.creator_wallet);
  const [pumpInput, setPumpInput] = useState('');
  const [launchCreator, setLaunchCreator] = useState(settings.creator_wallet ?? CREATOR_WALLET);
  const [launched, setLaunched] = useState<{ where: string; ok: boolean; error?: string }[] | null>(null);
  const launchMint = mintFrom(pumpInput);

  /** One signed click: verify the coin on mainnet, save it (banner, Buy, holders, fund bar switch on) and queue the launch posts. */
  const launch = async () => {
    if (!admin) return setMsg({ ok: false, text: 'Connect the admin wallet first.' });
    setBusy('Launch');
    setMsg(null);
    setLaunched(null);
    try {
      const text = MARKETING_PREFIX + JSON.stringify({ action: 'launch', mint: launchMint, creator: launchCreator.trim(), ts: Date.now() });
      const signature = await signText(admin, text);
      const r = await fetch('/api/marketing?task=admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, signature }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; result?: { queued?: { where: string; ok: boolean; error?: string }[] } };
      await refreshSiteSettings();
      if (j.result?.queued) setLaunched(j.result.queued);
      if (!r.ok && !j.result?.queued) throw new Error(j.error ?? `Error ${r.status}`);
      setMsg({ ok: !!j.ok, text: j.ok ? '$WILD is live on the site. Launch posts are queued: #official-links first, then #announcements, #wild-info, X and #arena. Track them in Marketing.' : `Coin saved, but: ${j.error}` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Launch failed.' });
    } finally {
      setBusy(null);
    }
  };

  const apply = async (label: string, patch: Record<string, unknown>) => {
    if (!admin) return setMsg({ ok: false, text: 'Connect the admin wallet first.' });
    setBusy(label);
    setMsg(null);
    try {
      const text = PREFIX + JSON.stringify({ ...patch, ts: Date.now() });
      const signature = await signText(admin, text);
      const r = await fetch('/api/site-settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, signature }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      await refreshSiteSettings();
      setMsg({ ok: true, text: `${label} saved. The site uses it right away.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusy(null);
    }
  };


  const chk = useChecklist();

  const unclaimed = (rewards?.bondingVaultSol ?? 0) + (rewards?.ammVaultSol ?? 0);
  const onHand = unclaimed + (rewards?.walletSol ?? 0);
  const pct = Math.min(100, (onHand / MAINNET_ON_HAND_SOL) * 100);

  return (
    <section className="panel adm-card lc">
      <div className="lc-head">
        <h2>Launch control</h2>
        <span className="adm-muted">Changes go live on the site in seconds. Each one asks your admin wallet to sign a message (no transaction, no fee).</span>
      </div>
      {msg && <div className={`lc-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}

      <NextActions chk={chk} />

      <div className="lc-grid">
        <div className="lc-box">
          <h3>1 · Domain switched</h3>
          <p className="adm-muted">After the domain works in Vercel. The FAQ and the posts below use it; chat and history accept it.</p>
          <div className="lc-row">
            <input value={domainInput} onChange={(e) => setDomainInput(e.target.value)} placeholder="degenwild.com" spellCheck={false} />
            <button className="adm-btn" disabled={!!busy || !domainInput.trim()} onClick={() => void apply('Domain', { domain: domainInput.trim() })}>
              {busy === 'Domain' ? 'Sign in wallet…' : 'Apply'}
            </button>
          </div>
          <small>Now: {settings.domain ? <b>{settings.domain}</b> : <>not set (showing {domain})</>}</small>
        </div>

        <div className="lc-box lc-launch">
          <h3>2 · Launch $WILD</h3>
          {!mint ? (
            <>
              <p className="adm-muted">
                Paste the pump.fun link the moment the coin exists. One signature: the server checks on mainnet that it is a real pump.fun coin made by your creator wallet, the site switches to LIVE + Buy, and the launch posts go out (CA in #official-links first, then #announcements, #wild-info, X, #arena).
              </p>
              <div className="lc-row">
                <input value={pumpInput} onChange={(e) => setPumpInput(e.target.value)} placeholder="https://pump.fun/coin/…" spellCheck={false} />
              </div>
              <div className="lc-row">
                <input value={launchCreator} onChange={(e) => setLaunchCreator(e.target.value.trim())} placeholder="Creator wallet" spellCheck={false} title="Creator wallet" />
                <button className="adm-btn lc-launch-btn" disabled={!!busy || !launchMint || !B58.test(launchCreator)} onClick={() => void launch()}>
                  {busy === 'Launch' ? 'Sign in wallet…' : 'Launch $WILD'}
                </button>
              </div>
              <small>{pumpInput && !launchMint ? 'That is not a pump.fun link or contract address.' : launchMint ? <>Contract address: <b>{launchMint}</b></> : 'Not live yet.'}</small>
            </>
          ) : (
            <>
              <p className="adm-muted">Live. Banner shows LIVE + Buy, the $WILD leaderboard and the rewards tracker are on.</p>
              <small>
                <a href={pump} target="_blank" rel="noreferrer">{mint.slice(0, 6)}…{mint.slice(-6)} on pump.fun ↗</a>
              </small>
              <details className="lc-change">
                <summary>Change the saved coin (no posts)</summary>
                <div className="lc-row">
                  <input value={mintInput} onChange={(e) => setMintInput(e.target.value.trim())} placeholder="$WILD contract address" spellCheck={false} />
                </div>
                <div className="lc-row">
                  <input value={creatorInput} onChange={(e) => setCreatorInput(e.target.value.trim())} placeholder="Creator wallet" spellCheck={false} />
                  <button
                    className="adm-btn ghost"
                    disabled={!!busy || !B58.test(mintInput) || (!!creatorInput && !B58.test(creatorInput))}
                    onClick={() => void apply('Coin', { wild_mint: mintInput, creator_wallet: creatorInput })}
                  >
                    {busy === 'Coin' ? 'Sign in wallet…' : 'Save'}
                  </button>
                </div>
              </details>
            </>
          )}
          {launched && (
            <ul className="lc-launched">
              {launched.map((q) => (
                <li key={q.where} className={q.ok ? 'ok' : 'bad'}>
                  {q.ok ? '✓' : '✗'} {q.where}
                  {q.error ? ` (${q.error})` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lc-box">
          <h3>3 · Ready for mainnet</h3>
          <p className="adm-muted">
            Creator rewards on mainnet. Target: <b>~{MAINNET_ON_HAND_SOL} SOL on hand</b> at deploy (~{MAINNET_COST_SOL} SOL is spent, the rest of the upload buffer comes back).
          </p>
          {!settings.creator_wallet ? (
            <small>Starts once the creator wallet is set in step 2.</small>
          ) : !rewards ? (
            <small>Loading…</small>
          ) : rewards.error ? (
            <small>{rewards.error}</small>
          ) : (
            <>
              <div className="lc-bar">
                <i style={{ width: `${pct}%` }} />
              </div>
              <div className="lc-stats">
                <span>
                  Unclaimed <b>◎ {unclaimed.toFixed(3)}</b>
                </span>
                <span>
                  Creator wallet <b>◎ {(rewards.walletSol ?? 0).toFixed(3)}</b>
                </span>
                <span>
                  Together <b>◎ {onHand.toFixed(3)}</b> / {MAINNET_ON_HAND_SOL}
                </span>
              </div>
              <small>Claim on pump.fun to move unclaimed rewards into the creator wallet. Updates every minute.</small>
            </>
          )}
        </div>

        <div className="lc-box">
          <h3>4 · Mainnet + 48 h: usernames and holder fee</h3>
          <p className="adm-muted">
            Mainnet starts with the lean program (no usernames, no holder admin). 48 h later: upgrade the program with both
            (Squads, both keys sign, ~{UPGRADE_SOL} SOL on hand, most of it comes back), then switch each one on here.
          </p>
          <div className="lc-row">
            {settings.mainnet_at ? (
              <small>
                Mainnet since <b>{new Date(settings.mainnet_at).toLocaleString()}</b>. Due {dueText(settings.mainnet_at ? Date.parse(settings.mainnet_at) + FEATURE_DELAY_MS : null)}.
              </small>
            ) : (
              <small>Not on mainnet yet. Press this right after the switch: the site banner starts the 48 h countdown.</small>
            )}
            <button
              className="adm-btn ghost"
              disabled={!!busy}
              onClick={() => window.confirm(settings.mainnet_at ? 'Clear the mainnet switch time?' : 'Mark the mainnet switch as done now?') && void apply('Mainnet switch time', { mainnet_at: settings.mainnet_at ? null : new Date().toISOString() })}
            >
              {settings.mainnet_at ? 'Clear switch time' : 'Mainnet is live now'}
            </button>
          </div>
          <div className="lc-row">
            <span>
              Usernames: <b>{settings.usernames_live ? 'LIVE' : 'off'}</b>
            </span>
            <button
              className={`adm-btn ${settings.usernames_live ? 'ghost' : ''}`}
              disabled={!!busy}
              onClick={() =>
                settings.usernames_live
                  ? window.confirm('Hide usernames again?') && void apply('Usernames', { usernames_live: false })
                  : window.confirm('Is the program upgrade with usernames live on mainnet? Players get the "Pick your name" prompt right away.') &&
                    void apply('Usernames', { usernames_live: true })
              }
            >
              {settings.usernames_live ? 'Turn off' : 'Launch usernames'}
            </button>
          </div>
          <div className="lc-row">
            <span>
              Holder fee: <b>{settings.holder_live ? 'LIVE' : 'off'}</b>
            </span>
            <button
              className={`adm-btn ${settings.holder_live ? 'ghost' : ''}`}
              disabled={!!busy}
              onClick={() =>
                settings.holder_live
                  ? window.confirm('Hide the holder fee discount again?') && void apply('Holder fee', { holder_live: false })
                  : window.confirm('Is the upgrade live AND the holder config initialized with the real $WILD mint (#admin holder card)? The discount applies from the next settle.') &&
                    void apply('Holder fee', { holder_live: true })
              }
            >
              {settings.holder_live ? 'Turn off' : 'Launch holder fee'}
            </button>
          </div>
        </div>
      </div>

      <Checklist chk={chk} />
    </section>
  );
}
