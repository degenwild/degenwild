// Live site settings, changed by the owner on #admin without a redeploy (see api/site-settings.ts and the
// public.site_settings table). Cached in localStorage so the banner/leaderboard are right on the first paint.
import { useEffect, useState } from 'react';
import { SUPABASE_KEY, SUPABASE_URL } from './chat';
import { WILD_MINT } from './config';

export type SiteSettings = {
  wild_mint: string | null;
  creator_wallet: string | null;
  domain: string | null;
  demo_players?: boolean;
  /** off-chain maintenance page (mainnet switch), on top of the on-chain pause */
  maintenance?: boolean;
  /** when the arena switched to mainnet (usernames + holder fee follow 48 h later) */
  mainnet_at?: string | null;
  usernames_live?: boolean;
  holder_live?: boolean;
  updated_at?: string;
};

const KEY = 'dw-site-settings';
const EMPTY: SiteSettings = { wild_mint: null, creator_wallet: null, domain: null };

function cached(): SiteSettings {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {}) };
  } catch {
    return EMPTY;
  }
}

let current: SiteSettings = cached();
let loading: Promise<SiteSettings> | null = null;
const listeners = new Set<(s: SiteSettings) => void>();

/** Fetches the latest settings (deduplicated); everyone using the hook is updated. */
export function refreshSiteSettings(): Promise<SiteSettings> {
  loading ??= fetch(`${SUPABASE_URL}/rest/v1/site_settings?id=eq.1&select=wild_mint,creator_wallet,domain,demo_players,maintenance,mainnet_at,usernames_live,holder_live,updated_at`, { headers: { apikey: SUPABASE_KEY } })
    .then((r) => (r.ok ? r.json() : []))
    .then(([row]: SiteSettings[]) => {
      if (row) {
        current = { ...EMPTY, ...row };
        try {
          localStorage.setItem(KEY, JSON.stringify(current));
        } catch {
          /* storage blocked */
        }
        listeners.forEach((f) => f(current));
      }
      return current;
    })
    .catch(() => current)
    .finally(() => (loading = null));
  return loading;
}

export function useSiteSettings(): SiteSettings {
  const [s, setS] = useState(current);
  useEffect(() => {
    listeners.add(setS);
    void refreshSiteSettings();
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

/** The $WILD contract address: the live setting, else the build-time WILD_MINT (empty until launch). */
export const wildMintOf = (s: SiteSettings) => s.wild_mint || WILD_MINT || '';
/** pump.fun page of the coin, derived from the contract address. */
export const pumpUrlOf = (s: SiteSettings) => (wildMintOf(s) ? `https://pump.fun/coin/${wildMintOf(s)}` : '');
/** The public domain to show people: the live setting, else the address the site is open on. */
export const domainOf = (s: SiteSettings) => s.domain || (typeof location !== 'undefined' ? location.host : 'degenwild.app');
