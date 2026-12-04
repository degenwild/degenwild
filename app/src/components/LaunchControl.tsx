// #admin: launch control. Live site settings (domain, $WILD contract address, creator wallet) changed with one
// signed click, copy-ready posts that fill themselves in, the creator-rewards tracker toward mainnet, and the
// launch checklist (ticks saved on this device).
import { MAINNET_FUND_GOAL_SOL } from './LaunchBanner';
import { useEffect, useMemo, useState } from 'react';
import type { TransactionSigner } from '@solana/kit';
import checklistSource from '../content/launch-checklist.md?raw';
import { signText } from '../chat';
import { domainOf, pumpUrlOf, refreshSiteSettings, useSiteSettings, wildMintOf } from '../siteSettings';

const PREFIX = 'DegenWild admin settings\n';
/** Mainnet deploy: ~3.05 SOL stays in the program account, ~3 SOL is a temporary upload buffer (returned). */
const MAINNET_COST_SOL = 3.1;
const MAINNET_ON_HAND_SOL = 6;
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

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

/** Checklist: "## Section" then "- [ ] item" lines. */
/** Sections of `- [ ]` / `- [x]` items; `[x]` (done in the file) shows ticked on every device. */
function parseChecklist(md: string) {
  const out: { title: string; items: string[]; done: Set<string> }[] = [];
  for (const line of md.split('\n')) {
    const h = line.match(/^##\s+(.*)/);
    const it = line.match(/^- \[( |x)\]\s+(.*)/i);
    if (h) out.push({ title: h[1], items: [], done: new Set() });
    else if (it && out.length) {
      const sec = out[out.length - 1];
      sec.items.push(it[2]);
      if (it[1] !== ' ') sec.done.add(it[2]);
    }
  }
  return out;
}
/** Tiny inline markdown for checklist items: **bold** and `code`. */
const inline = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');

function Copy({ title, text }: { title: string; text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="lc-post">
      <div className="lc-post-head">
        <b>{title}</b>
        <button
          className="adm-btn ghost"
          onClick={() => {
            void navigator.clipboard.writeText(text).then(() => {
              setDone(true);
              window.setTimeout(() => setDone(false), 1500);
            });
          }}
        >
          {done ? 'Copied ✓' : 'Copy'}
        </button>
      </div>
      <pre>{text}</pre>
    </div>
  );
}

export function LaunchControl({ admin }: { admin: TransactionSigner | null }) {
  const settings = useSiteSettings();
  const mint = wildMintOf(settings);
  const pump = pumpUrlOf(settings);
  const domain = domainOf(settings);
  const site = `https://${domain}`;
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

  const apply = async (label: string, patch: Record<string, string>) => {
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

  const ca = mint || '[CONTRACT ADDRESS]';
  const pumpLink = pump || '[PUMP.FUN LINK]';
  const posts = [
    {
      title: 'Discord #official-links',
      text: `**Official DegenWild links**\n\nSite: ${site}\nX / Twitter: https://x.com/DegenWild\n$WILD on pump.fun: ${pumpLink}\n\n**$WILD contract address**\n\`${ca}\`\n\nThis is the only contract address. We will never DM you, never run a presale, and never ask for your seed phrase or private key.`,
    },
    {
      title: 'Discord #announcements (launch)',
      text: `@everyone **$WILD IS LIVE**\n\nThe DegenWild community token is out on pump.fun.\n\nBuy: ${pumpLink}\nContract address: see #official-links (the only place we post it)\nTop holders, live: ${site}/#leaderboard\n\n**What holding $WILD gets you**\nYour name on the holder leaderboard from today\n**At mainnet:** a 2.5% fee on your wins instead of 3.5% (hold 1M $WILD)\n**At mainnet:** entry to the weekly SOL wager race, top 25 get paid\n**Later:** rewards, holder badges, coin skins, a Founder badge for early holders and votes on new features\n\n**Devnet first:** the arena runs right now with free play money: ${site}\n$WILD creator rewards fund the move to mainnet. At ${MAINNET_FUND_GOAL_SOL} SOL we start the switch. Live progress at the top of the site.`,
    },
    {
      title: 'X launch post',
      text: `$WILD is live 🔥\n\n${pumpLink}\n\nCA: ${ca}\n\nHolders get:\n• their name on the top holder board\n• 2.5% win fee instead of 3.5% with 1M $WILD (at mainnet)\n• the weekly SOL wager race (at mainnet)\n\narena runs on devnet (play money) until creator rewards hit ${MAINNET_FUND_GOAL_SOL} SOL, then we start the mainnet switch. progress is live on the site\n\n${domain}`,
    },
    {
      title: 'Discord + X: new domain',
      text: `DegenWild has a new home: ${site}\n\nSame arena, same games: coinflip battles and the jackpot wheel. Update your bookmarks. Old links keep working.`,
    },
  ];

  const sections = useMemo(() => parseChecklist(checklistSource), []);
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('dw-admin-checklist') ?? '{}');
    } catch {
      return {};
    }
  });
  const tick = (key: string, v: boolean) => {
    const next = { ...ticks, [key]: v };
    setTicks(next);
    try {
      localStorage.setItem('dw-admin-checklist', JSON.stringify(next));
    } catch {
      /* storage blocked */
    }
  };
  /** Ticked on this device, else done in the file. */
  const isDone = (s: (typeof sections)[number], it: string) => ticks[`${s.title}|${it}`] ?? s.done.has(it);
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  const done = sections.reduce((n, s) => n + s.items.filter((it) => isDone(s, it)).length, 0);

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

        <div className="lc-box">
          <h3>2 · Coin is live</h3>
          <p className="adm-muted">Banner turns LIVE + Buy, the $WILD leaderboard and the rewards tracker switch on.</p>
          <div className="lc-row">
            <input value={mintInput} onChange={(e) => setMintInput(e.target.value.trim())} placeholder="$WILD contract address" spellCheck={false} />
          </div>
          <div className="lc-row">
            <input value={creatorInput} onChange={(e) => setCreatorInput(e.target.value.trim())} placeholder="Creator wallet (the one that launched it)" spellCheck={false} />
            <button
              className="adm-btn"
              disabled={!!busy || !B58.test(mintInput) || (!!creatorInput && !B58.test(creatorInput))}
              onClick={() => void apply('Coin', { wild_mint: mintInput, creator_wallet: creatorInput })}
            >
              {busy === 'Coin' ? 'Sign in wallet…' : 'Apply'}
            </button>
          </div>
          <small>
            Now: {mint ? <a href={pump} target="_blank" rel="noreferrer">{mint.slice(0, 6)}…{mint.slice(-6)} on pump.fun ↗</a> : 'not live yet'}
          </small>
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
      </div>

      <h3 className="lc-sub">Copy-ready posts</h3>
      <p className="adm-muted">They fill in the domain and the contract address from the settings above.</p>
      <div className="lc-posts">
        {posts.map((p) => (
          <Copy key={p.title} title={p.title} text={p.text} />
        ))}
      </div>

      <h3 className="lc-sub">
        Checklist <span className="adm-muted">{done} / {total} done (saved on this device)</span>
      </h3>
      <div className="lc-check">
        {sections.map((s) => (
          <div key={s.title} className="lc-sec">
            <h4>{s.title}</h4>
            {s.items.map((it) => {
              const key = `${s.title}|${it}`;
              return (
                <label key={key} className={isDone(s, it) ? 'done' : ''}>
                  <input type="checkbox" checked={isDone(s, it)} onChange={(e) => tick(key, e.target.checked)} />
                  <span dangerouslySetInnerHTML={{ __html: inline(it) }} />
                </label>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
