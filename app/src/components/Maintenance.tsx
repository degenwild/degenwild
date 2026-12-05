// Shown to players while the on-chain emergency pause is on (#admin → Launch → Pause). New games are switched off
// on-chain; payouts and refunds keep running. #admin is never covered so the owner can switch it back on.
import { useEffect, useState } from 'react';
import { client } from '../client';
import { fetchPaused } from '../chain';
import { CLUSTER, DISCORD_INVITE } from '../config';
import { refreshSiteSettings, useSiteSettings } from '../siteSettings';

/**
 * Maintenance is on when the on-chain pause is on OR the off-chain flag (site_settings.maintenance, used across the
 * mainnet switch, where the new program starts unpaused) is set. Polls every 30 s and when the tab comes back.
 * null = not known yet.
 */
export function usePaused(): boolean | null {
  const [paused, setPaused] = useState<boolean | null>(null);
  const flag = useSiteSettings().maintenance === true;
  useEffect(() => {
    let live = true;
    const check = () => {
      void refreshSiteSettings();
      return fetchPaused(client.rpc).then((p) => live && setPaused(p), () => {});
    };
    void check();
    const id = setInterval(check, 30_000);
    const onVis = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return flag || paused;
}

export function Maintenance({ onContinue, onAdminConnect }: { onContinue: () => void; onAdminConnect?: () => void }) {
  return (
    <div className="geo-blocked maintenance" role="alert">
      <img className="geo-blocked-logo" src={`${import.meta.env.BASE_URL}degenwild-logo-t.png`} alt="DegenWild" />
      <h1>UPGRADE IN PROGRESS</h1>
      <p>
        {CLUSTER === 'devnet'
          ? 'DEGENWILD is moving to Solana mainnet. New games are paused for a short while and the arena reopens as soon as the switch is complete.'
          : 'DEGENWILD is undergoing scheduled maintenance. New games are paused for a short while and the arena reopens as soon as the work is complete.'}
      </p>
      <p className="maintenance-safe">
        Your funds are safe. Games already in play are paid out and refunds are processed automatically. Coinflips you
        created that nobody has joined can still be cancelled.
      </p>
      <div className="maintenance-actions">
        <a className="primary-btn" href={DISCORD_INVITE} target="_blank" rel="noreferrer">Live updates on Discord</a>
        <a className="ghost-btn" href="https://x.com/DegenWild" target="_blank" rel="noreferrer">Follow on X</a>
      </div>
      <button type="button" className="maintenance-continue" onClick={onContinue}>
        Manage my open games →
      </button>
      {onAdminConnect && (
        <button type="button" className="maintenance-continue" onClick={onAdminConnect}>
          Connect wallet
        </button>
      )}
    </div>
  );
}

/** Slim strip over the site for visitors who continued past the maintenance page. */
export function MaintenanceStrip() {
  return <div className="maintenance-strip" role="status">Upgrade in progress: new games are paused. Payouts, refunds and cancels still work.</div>;
}
