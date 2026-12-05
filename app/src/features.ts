// Features that go live 48 h after the mainnet switch (program upgrade first, then the #admin -> Launch control button).
// On devnet they are always on.
import { CLUSTER } from './config';
import { useSiteSettings } from './siteSettings';

export const FEATURE_DELAY_MS = 48 * 3600_000;

export function useLaunchFeatures() {
  const s = useSiteSettings();
  const devnet = CLUSTER !== 'mainnet';
  const mainnetAt = s.mainnet_at ? Date.parse(s.mainnet_at) : null;
  return {
    usernames: devnet || !!s.usernames_live,
    holder: devnet || !!s.holder_live,
    /** when they are due (mainnet switch + 48 h), or null before the switch */
    dueAt: mainnetAt === null ? null : mainnetAt + FEATURE_DELAY_MS,
    /** the admin switches (on devnet these stay off; the arena just doesn't need them) */
    usernamesLive: !!s.usernames_live,
    holderLive: !!s.holder_live,
    /** both live on mainnet: nothing left to announce */
    allLive: !!s.usernames_live && !!s.holder_live,
  };
}

/** "in 31 h 12 min", "48 h after the mainnet switch" or "very soon" (due time passed, upgrade not switched on yet). */
export function dueText(dueAt: number | null, now = Date.now()): string {
  if (dueAt === null) return '48 h after the mainnet switch';
  const ms = dueAt - now;
  if (ms <= 0) return 'very soon';
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return h > 0 ? `in ${h} h ${m} min` : `in ${m} min`;
}
