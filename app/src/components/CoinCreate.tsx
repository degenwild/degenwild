import { useState } from 'react';
import { DISCORD_INVITE } from '../config';

// Everything the pump.fun "Create coin" form asks for, ready to copy. Nothing here signs or sends anything.
const CREATOR = '72JLDY8iPkSpHCxqMEFTRAC26JRTujqJ2DVnz9p3yYNs';

const FIELDS: { label: string; value: string; multi?: boolean }[] = [
  { label: 'Coin name', value: 'DEGEN WILD' },
  { label: 'Ticker', value: 'WILD' },
  {
    label: 'Description',
    multi: true,
    value:
      'The community coin of DegenWild: PvP coinflips and jackpot rounds on Solana, settled on chain with ORAO VRF randomness and escrow. ' +
      'Play free on devnet now at degenwild.app. Creator rewards from this coin pay for the move to mainnet. ' +
      'Holders get perks (lower fees, wager races). No promises on price. Official links only at degenwild.app.',
  },
  { label: 'Website', value: 'https://degenwild.app' },
  { label: 'X / Twitter', value: 'https://x.com/DegenWild' },
  { label: 'Telegram (use the Discord invite)', value: DISCORD_INVITE },
];

const FILES = [
  { label: 'Coin image 2000 × 2000', href: '/media/wild-coin-2000.png' },
  { label: 'Coin image 1000 × 1000', href: '/media/wild-coin-1000.png' },
  { label: 'Banner 1500 × 500', href: '/media/wild-banner-1500x500.png' },
];

export function CoinCreate() {
  const [copied, setCopied] = useState('');
  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied((c) => (c === label ? '' : c)), 1500);
    } catch {
      setCopied('');
    }
  };

  return (
    <section className="panel adm-card lc cc">
      <div className="lc-head">
        <h2>Coin creation (pump.fun)</h2>
        <span className="adm-muted">Copy each field into pump.fun → Create coin. Nothing here is sent anywhere.</span>
      </div>
      <div className="cc-grid">
        <div className="cc-fields">
          {FIELDS.map((f) => (
            <div key={f.label} className="cc-field">
              <span className="cc-label">{f.label}</span>
              <div className="lc-row">
                {f.multi ? <textarea readOnly value={f.value} rows={4} /> : <input readOnly value={f.value} />}
                <button className="adm-btn" onClick={() => void copy(f.label, f.value)}>
                  {copied === f.label ? 'Copied' : 'Copy'}
                </button>
              </div>
              {f.multi && <small>{f.value.length} characters</small>}
            </div>
          ))}
        </div>
        <div className="cc-side">
          <img src="/media/wild-coin-1000.png" alt="$WILD coin image" className="cc-coin" />
          {FILES.map((f) => (
            <a key={f.href} className="adm-btn ghost cc-dl" href={f.href} download>
              ⬇ {f.label}
            </a>
          ))}
          <div className="cc-check">
            <span className="cc-label">Before you press Create</span>
            <ul>
              <li>
                Phantom is on the <b>creator wallet</b> <code>{CREATOR.slice(0, 4)}…{CREATOR.slice(-4)}</code>{' '}
                <button className="adm-btn ghost cc-mini" onClick={() => void copy('creator', CREATOR)}>
                  {copied === 'creator' ? 'Copied' : 'Copy'}
                </button>{' '}
                (GO refuses any other creator)
              </li>
              <li>Dev buy: about 0.13 SOL (keep some SOL for fees)</li>
              <li>Leave the optional supply / volume extras off</li>
              <li>
                After it's live, copy the CA and tell Claude: <b>GO — THAT'S OUR CA: …</b>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
