import { useEffect, useState } from 'react';
import { pumpUrlOf, useSiteSettings } from '../siteSettings';
import { dueText, useLaunchFeatures } from '../features';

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

const LOGO = `${import.meta.env.BASE_URL}pumpfun-logo.svg`;

export function LaunchBanner() {
  const settings = useSiteSettings();
  const fund = useMainnetFund(!!settings.creator_wallet);
  const WILD_PUMP_URL = pumpUrlOf(settings);
  const have = fund ?? 0;
  const reached = have >= MAINNET_FUND_GOAL_SOL;
  const pct = Math.min(100, (have / MAINNET_FUND_GOAL_SOL) * 100);
  const feats = useLaunchFeatures();
  // re-render every minute so the 48 h countdown moves
  const [, tick] = useState(0);
  useEffect(() => {
    if (feats.allLive || feats.dueAt === null) return;
    const id = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, [feats.allLive, feats.dueAt]);
  const next = [!feats.holderLive && '$WILD holder fee discount', !feats.usernamesLive && 'unique usernames'].filter(Boolean).join(' + ');

  return (
    <div className="launch-banner" role="status">
      <div className="launch-main">
        {WILD_PUMP_URL ? (
          <>
            <span className="launch-live-tag"><i /> LIVE</span>
            <b>$WILD is live on pump.fun</b>
          </>
        ) : (
          <>
            <span className="launch-live-tag soon">SOON</span>
            <b>$WILD launches soon on pump.fun</b>
          </>
        )}
        <img className="launch-logo" src={LOGO} alt="pump.fun" width={22} height={22} />
        {WILD_PUMP_URL && (
          <a className="launch-cta" href={WILD_PUMP_URL} target="_blank" rel="noreferrer">
            Buy on pump.fun ↗
          </a>
        )}
      </div>
      <span
        className="launch-note"
        title={`The arena runs on Solana devnet with free play money for now. $WILD creator rewards fund the move to mainnet: once they reach ${MAINNET_FUND_GOAL_SOL} SOL, we start the switch.`}
      >
        <span className="launch-devnet">ARENA: DEVNET</span>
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
      {next && (
        <span className="launch-next">
          <span className="launch-live-tag soon">NEXT</span>
          <b>{next.charAt(0).toUpperCase() + next.slice(1)}</b> arrive {dueText(feats.dueAt)}
        </span>
      )}
    </div>
  );
}
