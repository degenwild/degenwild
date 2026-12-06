import { address } from '@solana/kit';

export type Cluster = 'devnet' | 'localnet' | 'mainnet';

/** Which cluster the site talks to. Defaults to devnet; mainnet must be opted into explicitly. */
export const CLUSTER = (import.meta.env?.VITE_CLUSTER ?? 'devnet') as Cluster;

const DEFAULT_RPC: Record<Cluster, string> = {
  devnet: 'https://api.devnet.solana.com',
  localnet: 'http://127.0.0.1:8899',
  mainnet: 'https://api.mainnet-beta.solana.com',
};

/**
 * Deployed site (Vercel, devnet or mainnet): go through our /api/rpc proxy, which uses a private RPC server-side.
 * Local dev, scripts and the GitHub Pages copy (no functions there) use VITE_RPC_URL or the public RPC.
 */
const useProxy =
  (CLUSTER === 'devnet' || CLUSTER === 'mainnet') &&
  !import.meta.env?.VITE_RPC_URL &&
  !import.meta.env?.VITE_PAGES &&
  typeof location !== 'undefined' &&
  !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);

export const RPC_URL: string = useProxy
  ? `${location.origin}/api/rpc`
  : (import.meta.env?.VITE_RPC_URL ?? DEFAULT_RPC[CLUSTER]);

/** WebSocket for confirmations. The proxy is HTTP-only, so it uses the cluster's public socket (per-visitor limits). */
export const RPC_WS_URL: string | undefined = useProxy
  ? CLUSTER === 'mainnet' ? 'wss://api.mainnet-beta.solana.com' : 'wss://api.devnet.solana.com'
  : undefined;

/** Wallet Standard chain. Wallets rarely advertise solana:localnet, so override with VITE_WALLET_CHAIN=solana:devnet when testing locally. */
export const CHAIN = (import.meta.env?.VITE_WALLET_CHAIN ?? `solana:${CLUSTER}`) as `solana:${string}`;

/** Mirrors PLATFORM_ADMIN in programs/degenwild/src/constants.rs. */
export const PLATFORM_ADMIN = address('4VUJ1pCqT1TWQhKFSyDC7EP9HkEAUSGrcaBpYhCEfx7b');

/** Devnet house wallet (faucet + house opponent). Shown as HOUSE_NAME instead of an address. */
/** Official Discord invite (never expires). */
export const DISCORD_INVITE = 'https://discord.gg/Pc73Scwzv4';

export const HOUSE_WALLET = address('CMSsRH5GeVceA6Ck3nhi63C8o6ZgJQR3mujypXHF7sqo');
export const HOUSE_NAME = 'Degen Bot';
/** Biggest battle Degen Bot will join (keep in sync with HOUSE_MAX_SOL in server/house.ts, default 0.5). */
export const HOUSE_MAX_LAMPORTS = 500_000_000n;

/** $WILD mint address on mainnet (pump.fun). Empty until the coin exists; the leaderboard shows a placeholder until then. */
export const WILD_MINT = '';

export const ORAO_VRF_PROGRAM = address('VRFzZoJdhFWL8rkvu87LpKM3RbcVezpMEc6X5GVDr7y');

/** Mirrors programs/degenwild/src/constants.rs */
export const MIN_STAKE_LAMPORTS = 50_000_000n; // 0.05 SOL
export const MAX_STAKE_LAMPORTS = 10_000_000_000n; // 10 SOL
export const COINFLIP_FEE_BPS = 350n; // 3.5%
export const REFUND_TIMEOUT_SLOTS = 750n;

/**
 * $WILD holder perks, announced on the site but NOT active yet (the token hasn't launched).
 * Fill in the amounts once they're decided; null shows "announced at launch".
 */
export const HOLDER_PERKS = {
  /** Fee on a holder's winnings instead of COINFLIP_FEE_BPS. */
  feeBps: 250n, // 2.5%
  /** Whole $WILD tokens a player must hold for the lower fee and a unique username (fixed amount, not USD; the
   *  keeper syncs the on-chain holder minimum to this). */
  minWild: 100_000,
  /** $WILD needed to be eligible for the weekly SOL wager race (100K, same as the fee perk; owner 6 Dec). */
  raceMinWild: 100_000 as number | null,
  /** Race: coinflip wagers against the same opponent count up to this many SOL per race (anti self-play). */
  raceCapPerOpponentSol: 10,
  /** Weekly race prize pool in SOL (real SOL, paid by DegenWild; payouts start at mainnet). */
  racePoolSol: 20 as number | null,
  /**
   * The wager race starts with mainnet (real SOL). null = not scheduled yet: the race card shows "Starts at mainnet"
   * and no standings. At the switch set e.g. { start: <go-live ms>, end: <the Monday 00:00 UTC ~1 week later> };
   * after `end` races run weekly, Monday to Monday 00:00 UTC.
   */
  firstRace: null as { start: number; end: number } | null,
  /** Prize per player by place, in percent of the pool. Tiers must add up to 100%. */
  raceTiers: [
    { from: 1, to: 1, pct: 20 },
    { from: 2, to: 2, pct: 12 },
    { from: 3, to: 3, pct: 10 },
    { from: 4, to: 10, pct: 4 },
    { from: 11, to: 25, pct: 2 },
  ],
};


/** How often the lobby re-reads chain state. */
export const POLL_MS = 5_000;

/** Explorer link for an account (e.g. an ORAO randomness account). */
export function explorerAddress(addr: string): string {
  return explorerTx(addr).replace('/tx/', '/address/');
}

export function explorerTx(signature: string): string {
  const q = CLUSTER === 'mainnet' ? '' : CLUSTER === 'localnet'
    ? `?cluster=custom&customUrl=${encodeURIComponent(RPC_URL)}`
    : `?cluster=${CLUSTER}`;
  return `https://explorer.solana.com/tx/${signature}${q}`;
}
