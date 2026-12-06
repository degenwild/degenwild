import { useEffect, useState } from 'react';
import { pumpUrlOf, useSiteSettings, wildMintOf } from '../siteSettings';

/** pump.fun page of the $WILD coin comes from the live site settings (set the contract address on #admin). */

/**
 * Mainnet fund: the arena moves to mainnet once the unclaimed $WILD creator rewards (read live from mainnet by
 * /api/creator-rewards) reach this many SOL. Rule: the creator does NOT claim until the goal is hit, so the
 * unclaimed balance is the whole meter. Devnet platform fees are play money and don't count.
 */
export const MAINNET_FUND_GOAL_SOL = 4;

/** Unclaimed creator rewards in SOL (bonding curve + PumpSwap vaults), refreshed every minute; null until known. */
function useMainnetFund(creatorSet: boolean) {
  const [sol, setSol] = useState<number | null>(null);
  useEffect(() => {
    if (!creatorSet) return;
    let stop = false;
    const load = () =>
      fetch('/api/creator-rewards')
        .then((r) => r.json())
        .then((j: { creator?: string | null; bondingVaultSol?: number; ammVaultSol?: number }) => {
          if (!stop && j.creator) setSol((j.bondingVaultSol ?? 0) + (j.ammVaultSol ?? 0));
        })
        .catch(() => {});
    void load();
    const id = window.setInterval(load, 60_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [creatorSet]);
  return sol;
}

/** The $WILD contract address, shortened, tap to copy the full one (people paste it into their wallet or pump.fun). */
export function CopyCA({ mint, long = false }: { mint: string; long?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard?.writeText(mint).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }, () => {});
  return (
    <button type="button" className={`launch-ca ${copied ? 'copied' : ''}`} onClick={copy} title={`Copy the $WILD contract address: ${mint}`}>
      <span>CA</span>
      <code>{long ? mint : `${mint.slice(0, 4)}…${mint.slice(-4)}`}</code>
      <i>{copied ? 'Copied' : 'Copy'}</i>
    </button>
  );
}

const LOGO = `${import.meta.env.BASE_URL}pumpfun-logo.svg`;

export function LaunchBanner() {
  const settings = useSiteSettings();
  const fund = useMainnetFund(!!settings.creator_wallet);
  // Local dev only: ?previewmint=<mint> shows the LIVE banner with that coin (stripped from production builds).
  const previewMint = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('previewmint') : null;
  const mint = previewMint || wildMintOf(settings);
  const WILD_PUMP_URL = previewMint ? `https://pump.fun/coin/${previewMint}` : pumpUrlOf(settings);
  const have = fund ?? 0;
  const reached = have >= MAINNET_FUND_GOAL_SOL;
  const pct = Math.min(100, (have / MAINNET_FUND_GOAL_SOL) * 100);

  return (
    <div className={`launch-banner ${WILD_PUMP_URL ? 'has-ca' : ''}`} role="status">
      <div className="launch-main">
        {WILD_PUMP_URL ? (
          <>
            <span className="launch-live-tag"><i /> LIVE</span>
            <a className="launch-buy" href={WILD_PUMP_URL} target="_blank" rel="noreferrer">
              Buy $WILD on pump.fun
              <img className="launch-logo" src={LOGO} alt="" width={22} height={22} />
            </a>
            <CopyCA mint={mint} long />
          </>
        ) : (
          <>
            <span className="launch-live-tag soon">SOON</span>
            <b>$WILD launches soon on pump.fun</b>
            <img className="launch-logo" src={LOGO} alt="pump.fun" width={22} height={22} />
          </>
        )}
      </div>
      <span
        className="launch-note"
        title={`The arena runs on Solana devnet with free play money for now. $WILD creator rewards fund the move to mainnet: once they reach ${MAINNET_FUND_GOAL_SOL} SOL, we start the switch.`}
      >
        <span className="launch-devnet">Devnet arena</span>
        <span className="launch-play">Free to play</span>
        <span className={`launch-fund ${reached ? 'done' : ''}`} aria-label={`Mainnet fund: ${have.toFixed(2)} of ${MAINNET_FUND_GOAL_SOL} SOL`}>
          <span className="launch-fund-label">{reached ? 'Mainnet fund reached · switch starting' : 'Mainnet fund'}</span>
          <span className="launch-fund-bar" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </span>
          <b>
            ◎ {have.toFixed(2)} <small>/ {MAINNET_FUND_GOAL_SOL}</small>
          </b>
        </span>
      </span>
    </div>
  );
}
