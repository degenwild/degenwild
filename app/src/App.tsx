import { type Address, type Instruction, type KeyPairSigner } from '@solana/kit';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react';
import { client, clientV0 } from './client';
import { CLUSTER, DISCORD_INVITE, HOUSE_NAME, HOUSE_WALLET, MAX_STAKE_LAMPORTS, MIN_STAKE_LAMPORTS, PLATFORM_ADMIN, POLL_MS, explorerTx } from './config';

const SETTLE_URL: string = import.meta.env?.VITE_SETTLE_URL ?? '/api/settle';
/** Devnet demo players (server/demo.ts): open pages nudge them every ~15 s. Only where the API exists (deployed site). */
const DEMO_URL: string = import.meta.env?.VITE_DEMO_URL ?? '/api/demo';
const DEMO_POKE =
  CLUSTER === 'devnet' &&
  !import.meta.env?.VITE_PAGES &&
  typeof location !== 'undefined' &&
  (!!import.meta.env?.VITE_DEMO_URL || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname));
import { type BattleView, type JackpotMode, type Randomness, buildCancel, buildChangeUsername, buildCreate, buildCreateProfile, buildDeleteProfile, buildEnterJackpot, buildInitPlatform, buildJoin, buildLeaveJackpot, buildRefund, buildSettle, describeError, isExpiredError, fetchAllBattles, fetchAllUsernames, fetchRandomness, fetchTreasury, opponentOf, payoutFor, refundDeadline, winnerOf } from './chain';
import { BattleStatus } from './generated';
import { MatchScreen } from './MatchScreen';
import { ChatPanel } from './components/ChatPanel';
import { QuickAmounts } from './components/QuickAmounts';
import { recordWallet, setDemoActive, setPresenceWallet } from './chat';
import { JackpotPage } from './components/JackpotPage';
import { Welcome, shouldShowWelcome } from './components/Welcome';
import { Coin } from './components/Coin';
import { SidePicker } from './components/SidePicker';
import { Embers } from './components/Embers';
import { Amount } from './components/Amount';
import { PriceSource } from './components/PriceSource';
import { type GameResult, type JackpotResult, GameHistory, resultToBattle } from './history';
import { useFlipList } from './flip';
import { play } from './sound';
import { SoundToggle } from './components/SoundToggle';
import { SIDE_NAME, type Side, fmtSol, parseSol, short, timeAgo, type Names } from './format';
import { BattleRow } from './components/BattleRow';
import { DEVNET_WALLET_HINT, WalletWaitPill, WalletButton, ProfileDialog, WalletDialog } from './components/wallet';
import { HowDialog } from './components/Modal';
import { LaunchBanner } from './components/LaunchBanner';
import { GeoBlocked } from './components/GeoBlocked';
import { KycClaim } from './components/KycClaim';
import { useGeo } from './geo';
import { Maintenance, MaintenanceStrip, usePaused } from './components/Maintenance';
import { type BurnerClient, DEMO_ENABLED, burnerClient, callHouse, demoIdle, forgetBurner, loadBurner, requestDemoSol, returnDemoSol, touchDemo } from './burner';
import { HolderPerksStrip } from './components/HolderPerks';
import { dueText, useLaunchFeatures } from './features';
import { News, newsUnseen } from './components/News';
import { fmtUsd, useSolPrice } from './price';
import { pollWhileVisible } from './visible';

/** Below this the demo wallet can't cover a minimum stake plus fees. */
const DEMO_LOW = 60_000_000n;
/** SOL kept back when creating a coinflip: the battle account deposit (~0.0023 SOL, returned at settle) + fees. */
const CREATE_RESERVE = 3_000_000n;

// Pages off the main path load on first visit, keeping the lobby's first download small.
const RoadmapPage = lazy(() => import('./components/RoadmapPage').then((m) => ({ default: m.RoadmapPage })));
const FaqPage = lazy(() => import('./components/FaqPage').then((m) => ({ default: m.FaqPage })));
const LeaderboardPage = lazy(() => import('./components/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const AdminPage = lazy(() => import('./components/AdminPage').then((m) => ({ default: m.AdminPage })));
const TopWagersPage = lazy(() => import('./components/TopWagersPage').then((m) => ({ default: m.TopWagersPage })));
const LuckiestWin = lazy(() => import('./components/LuckiestWin').then((m) => ({ default: m.LuckiestWin })));
const pageFallback = <div className="page-loading panel">Loading…</div>;

const skipKey = (a: string) => `dw-skip-username:${a}`;
function skippedUsername(a: string): boolean {
  try {
    return sessionStorage.getItem(skipKey(a)) === '1';
  } catch {
    return false;
  }
}
function skipUsername(a: string) {
  try {
    sessionStorage.setItem(skipKey(a), '1');
  } catch {
    /* storage unavailable */
  }
}
// After-game name prompt: shown at most once per wallet, ever.
const nudgeKey = (a: string) => `dw-name-nudge:${a}`;
function nudgedAfterGame(a: string): boolean {
  try {
    return localStorage.getItem(nudgeKey(a)) === '1';
  } catch {
    return true; // can't remember it: don't risk asking every game
  }
}
function markNudged(a: string) {
  try {
    localStorage.setItem(nudgeKey(a), '1');
  } catch {
    /* storage unavailable */
  }
}

// ------------------------------------------------------------ toast

type ToastMsg = { text: string; link?: string; bottom?: boolean };
function useToast() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, link?: string, bottom?: boolean) => {
    setMsg({ text, link, bottom });
    window.clearTimeout(timer.current);
    // Longer messages stay longer (about 60 ms per character, up to 15 s), so hints can be read.
    timer.current = window.setTimeout(() => setMsg(null), Math.min(15_000, Math.max(link ? 7000 : 4000, text.length * 60)));
  }, []);
  return { msg, show };
}

// ------------------------------------------------------------ app

export default function App() {
  type View = 'coinflip' | 'roadmap' | 'leaderboard' | 'jackpot' | 'wagers' | 'admin' | 'faq';
  const viewFromHash = (): View =>
    window.location.hash === '#roadmap'
      ? 'roadmap'
      : window.location.hash === '#leaderboard'
        ? 'leaderboard'
        : window.location.hash === '#jackpot'
          ? 'jackpot'
          : window.location.hash === '#admin'
            ? 'admin'
            : window.location.hash.startsWith('#wagers')
              ? 'wagers'
              : window.location.hash.startsWith('#faq')
                ? 'faq'
                : 'coinflip';
  const [view, setViewState] = useState<View>(viewFromHash);
  useEffect(() => {
    const names: Record<View, string> = { coinflip: 'Coinflip', jackpot: 'Jackpot', leaderboard: '$WILD Leaderboard', roadmap: 'Roadmap', wagers: 'Top Wagers', admin: 'Admin', faq: 'FAQ' };
    document.title = `${names[view]} | DegenWild`;
  }, [view]);
  // #roadmap and #leaderboard are shareable links; the coinflip page has no hash.
  const setView = (v: View) => {
    setViewState(v);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${v}`);
    window.scrollTo({ top: 0 });
  };
  /** Top Wagers, scrolled to the weekly race (the page is lazy-loaded, so wait for it). */
  const goRace = () => {
    setView('wagers');
    let tries = 0;
    const id = window.setInterval(() => {
      const el = document.getElementById('wager-race');
      if (el || ++tries > 30) {
        window.clearInterval(id);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  };

  useEffect(() => {
    const onHash = () => setViewState(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [side, setSide] = useState<Side | null>(null); // nothing picked until the player chooses
  const [stakeInput, setStakeInput] = useState('0.1');
  const [battles, setBattles] = useState<BattleView[]>([]);
  const [randomness, setRandomness] = useState<Record<string, Randomness>>({});
  // Finished games, read from the program's BattleSettled / BattleRefunded events (newest first).
  const [results, setResults] = useState<GameResult[]>([]);
  const [jackpotResults, setJackpotResults] = useState<JackpotResult[]>([]);
  // New results stay out of the feeds for a few seconds, so the lists never spoil a flip or spin
  // that is still animating. Anything from the first load is shown right away.
  const firstSeen = useRef(new Map<string, number>());
  const historyLoaded = useRef(false);
  const [feedTick, setFeedTick] = useState(0);
  const FEED_DELAY_MS = 15000;
  const stamp = (sigs: string[]) => {
    const now = historyLoaded.current ? Date.now() : 0;
    let fresh = false;
    for (const s of sigs)
      if (!firstSeen.current.has(s)) {
        firstSeen.current.set(s, now);
        fresh ||= now > 0;
      }
    if (fresh) window.setTimeout(() => setFeedTick((n) => n + 1), FEED_DELAY_MS + 50);
  };
  const released = (sig: string) => (firstSeen.current.get(sig) ?? 0) <= Date.now() - FEED_DELAY_MS;
  const releasedJackpots = useMemo(
    () => jackpotResults.filter((j) => released(j.signature)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [jackpotResults, feedTick],
  );
  const history = useRef(new GameHistory(client.rpc));
  const lastSettlePoke = useRef(0);
  // Devnet demo players: a light nudge while the tab is visible; the server decides whether anything happens.
  useEffect(() => {
    if (!DEMO_POKE) return;
    const poke = () => {
      if (document.visibilityState !== 'visible') return;
      void fetch(DEMO_URL, { method: 'POST' })
        .then((r) => r.json())
        .then((j: { active?: number }) => typeof j.active === 'number' && setDemoActive(j.active))
        .catch(() => {});
    };
    const first = window.setTimeout(poke, 3000);
    const id = window.setInterval(poke, 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, []);
  const pollTick = useRef(0);
  const [slot, setSlot] = useState<bigint>(0n);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [soonTip, setSoonTip] = useState<'jackpot' | 'rewards' | null>(null);
  const [busySince, setBusySince] = useState<number | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(shouldShowWelcome);
  // Returning visitors get the "What's new" popup once per news batch; first-timers get the welcome intro instead.
  const [newsOpen, setNewsOpen] = useState(() => !shouldShowWelcome() && newsUnseen());
  const [newsDot, setNewsDot] = useState(newsUnseen);
  const [names, setNames] = useState<Names>(() => new Map(DEMO_ENABLED ? [[HOUSE_WALLET, HOUSE_NAME]] : []));
  const [treasury, setTreasury] = useState<Address | null | undefined>(undefined);
  const [namesLoaded, setNamesLoaded] = useState(false);
  const [profileOpen, setProfileOpen] = useState<'first' | 'edit' | 'afterGame' | null>(null);
  const feats = useLaunchFeatures();
  const [match, setMatch] = useState<BattleView | null>(null);
  const [matchRnd, setMatchRnd] = useState<Randomness | undefined>(undefined);
  const [matchClaimed, setMatchClaimed] = useState(false);
  const [matchReplay, setMatchReplay] = useState(false);
  /** When the replayed game was settled (unix seconds), shown as "x ago" in the replay pop-up. */
  const [matchPlayedAt, setMatchPlayedAt] = useState<number | null>(null);
  const seenMatches = useRef<Set<string>>(new Set());
  const toast = useToast();

  const connected = useConnectedWallet(client);
  // Demo wallet (devnet only): used whenever no real wallet is connected.
  const [burner, setBurner] = useState<{ kp: KeyPairSigner; client: BurnerClient } | null>(null);
  const [funding, setFunding] = useState(false);
  const demo = !connected ? burner : null;
  const me = (connected?.account.address ?? demo?.kp.address) as Address | undefined;
  // #admin is a hidden owner-only page: anyone else (or before the wallet connects) sees the lobby.
  // Local dev only: ?adminpreview shows #admin without the admin wallet (stripped from production builds).
  const adminPreview = import.meta.env.DEV && new URLSearchParams(window.location.search).has('adminpreview');
  const page: View = view === 'admin' && me !== PLATFORM_ADMIN && !adminPreview ? 'coinflip' : view;
  // Geographic restriction (#admin → Access, off by default). #admin is never blocked so the owner can't lock themselves out.
  const geo = useGeo();
  const geoBlocked = !!geo?.restricted && page !== 'admin';
  // On-chain emergency pause: players see the maintenance page (they can continue to cancel their own open games).
  const paused = usePaused();
  const [pastMaintenance, setPastMaintenance] = useState(false);
  // "How it works" only exists for the two games.
  const hasGuide = page === 'coinflip' || page === 'jackpot';
  // Admin stats: online counter learns only whether a wallet is connected; the connect itself is counted once.
  const isDemo = !connected && !!demo;
  useEffect(() => {
    setPresenceWallet(me ? (isDemo ? 'demo' : 'wallet') : 'none');
    if (me) recordWallet(me, isDemo);
  }, [me, isDemo]);
  // Own wallet on devnet: remind once per session to switch the wallet to devnet (mainnet mode blocks our transactions).
  useEffect(() => {
    if (!me || isDemo || CLUSTER === 'mainnet') return;
    try {
      if (sessionStorage.getItem('dw-devnet-hint')) return;
      sessionStorage.setItem('dw-devnet-hint', '1');
    } catch {
      /* storage blocked: show it anyway */
    }
    toast.show(DEVNET_WALLET_HINT, undefined, true);
  }, [me, isDemo]); // eslint-disable-line react-hooks/exhaustive-deps
  const signer = connected?.signer ?? demo?.kp ?? null;
  const solPrice = useSolPrice();

  useEffect(() => {
    // Restore a demo wallet from an earlier visit. Away for a day or more: its play money goes back to the house
    // first (the faucet refills it when they play again), so abandoned demo wallets don't drain the faucet.
    void loadBurner(false).then(async (kp) => {
      if (!kp) return;
      const bc = await burnerClient(kp);
      if (demoIdle()) await returnDemoSol(kp, bc, HOUSE_WALLET).catch(() => 0n);
      touchDemo();
      setBurner({ kp, client: bc });
    });
    // Keep the stamp fresh while the tab stays open.
    const id = window.setInterval(() => loadBurner(false).then((kp) => kp && touchDemo()), 30 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  // -------------------------------------------------------- polling chain state
  const refresh = useCallback(async () => {
    try {
      // Names and platform config rarely change: refresh them every 6th poll (~30s) to stay under RPC limits.
      const slow = pollTick.current++ % 6 === 0;
      const [all, s, usernames, tre] = await Promise.all([
        fetchAllBattles(client.rpc),
        client.rpc.getSlot({ commitment: 'confirmed' }).send(),
        slow ? fetchAllUsernames(client.rpc) : Promise.resolve(null),
        slow ? fetchTreasury(client.rpc) : Promise.resolve(undefined),
      ]);
      if (tre !== undefined) setTreasury(tre);
      if (usernames) {
        setNames(DEMO_ENABLED ? new Map([...usernames, [HOUSE_WALLET, HOUSE_NAME]]) : usernames);
        setNamesLoaded(true);
      }
      setSlot(s);
      setLoadError(null);
      const pending = all.filter((b) => b.status === BattleStatus.RandomnessPending);
      const entries = await Promise.all(
        pending.map(async (b) => [b.address, await fetchRandomness(client.rpc, b.randomnessAccount)] as const),
      );
      const rnd = Object.fromEntries(entries);
      // A decided (or timed-out) flip that nobody has paid out yet: ask the server keeper to settle it,
      // so it lands in the feeds even when the winner has left. Throttled; failures are harmless.
      if (
        CLUSTER === 'devnet' &&
        Date.now() - lastSettlePoke.current > 6000 &&
        pending.some((b) => rnd[b.address]?.state === 'fulfilled' || s >= refundDeadline(b))
      ) {
        lastSettlePoke.current = Date.now();
        void fetch(SETTLE_URL, { method: 'POST' }).catch(() => {});
      }

      // Show the lobby right away; the history below can take seconds on the first load.
      setBattles(all);
      setRandomness(rnd);

      // Settled/refunded battles close their accounts; their outcome lives on in the event log.
      try {
        const { games: fresh, jackpots } = await history.current.poll();
        stamp([...fresh.map((g) => g.signature), ...jackpots.map((j) => j.signature)]);
        historyLoaded.current = true;
        if (fresh.length)
          setResults((r) => [...fresh, ...r.filter((x) => !fresh.some((f) => f.signature === x.signature))].slice(0, 60));
        if (jackpots.length)
          setJackpotResults((r) => [...jackpots, ...r.filter((x) => !jackpots.some((f) => f.signature === x.signature))].slice(0, 20));
      } catch {
        /* history is best-effort */
      }
    } catch (e) {
      setLoadError(describeError(e));
    }
  }, []);

  const refreshBalance = useCallback(async () => {
    if (!me) return setBalance(null);
    try {
      const { value } = await client.rpc.getBalance(me, { commitment: 'confirmed' }).send();
      setBalance(value);
    } catch {
      /* keep the last value */
    }
  }, [me]);

  useEffect(() => {
    void refresh();
    return pollWhileVisible(refresh, POLL_MS);
  }, [refresh]);

  useEffect(() => {
    void refreshBalance();
    return pollWhileVisible(refreshBalance, POLL_MS * 2);
  }, [refreshBalance]);

  // -------------------------------------------------------- sending
  // Toast lives in the top layer (manual popover), re-shown per message so it sits above any open <dialog>.
  const toastRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = toastRef.current;
    if (!el?.showPopover) return;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    } catch {
      /* popover unsupported: falls back to the plain fixed toast */
    }
  }, [toast.msg]);

  const send = useCallback(
    async (label: string, build: () => Promise<Instruction> | Instruction, success: string): Promise<boolean> => {
      if (!connected && !demo) {
        setWalletOpen(true);
        return false;
      }
      if (connected && !connected.signer) {
        toast.show('This wallet account cannot sign transactions on this network.');
        return false;
      }
      setBusy(label);
      const sender = !connected ? demo!.client : connected.supportedTransactionVersions.has(1) ? client : clientV0;
      try {
        for (let attempt = 1; ; attempt++) {
          setBusySince(Date.now());
          try {
            const ix = await build();
            const result = await sender.sendTransaction([ix]);
            toast.show(success, explorerTx(result.context.signature));
            await Promise.all([refresh(), refreshBalance()]);
            return true;
          } catch (e) {
            // An expired transaction can never land, so one fresh attempt can't double-charge.
            if (attempt === 1 && isExpiredError(e)) {
              toast.show('That request expired before it was approved. Sending a fresh one to your wallet.');
              continue;
            }
            throw e;
          }
        }
      } catch (e) {
        console.error(e);
        // An own wallet still on mainnet can't simulate our devnet transactions: say how to switch.
        toast.show(connected && CLUSTER !== 'mainnet' ? `${describeError(e)} ${DEVNET_WALLET_HINT}` : describeError(e));
        return false;
      } finally {
        setBusy(null);
        setBusySince(null);
      }
    },
    [connected, demo, refresh, refreshBalance, toast],
  );

  // -------------------------------------------------------- demo wallet
  const fundDemo = useCallback(
    async (address: Address) => {
      setFunding(true);
      try {
        const r = await requestDemoSol(address);
        toast.show(r.message);
        if (r.ok) {
          // The airdrop is confirmed server-side; poll until the balance shows it.
          for (let i = 0; i < 5; i++) {
            const { value } = await client.rpc.getBalance(address, { commitment: 'confirmed' }).send();
            setBalance(value);
            if (value >= DEMO_LOW) break;
            await new Promise((res) => setTimeout(res, 1500));
          }
        }
      } finally {
        setFunding(false);
      }
    },
    [toast],
  );

  const startDemo = useCallback(async () => {
    setWalletOpen(false);
    const kp = (await loadBurner(true))!;
    touchDemo();
    setBurner({ kp, client: await burnerClient(kp) });
    const { value } = await client.rpc.getBalance(kp.address, { commitment: 'confirmed' }).send();
    if (value < DEMO_LOW) await fundDemo(kp.address);
    else toast.show('Demo wallet ready. Pick a side and flip!');
  }, [fundDemo, toast]);

  // Demo: pay out my finished battles from the demo wallet (settle is permissionless, no prompt needed),
  // whoever won, so nobody has to press Claim and Degen Bot wins never get stuck.
  const houseSettling = useRef(new Set<string>());
  useEffect(() => {
    if (!demo) return;
    for (const b of battles) {
      const r = randomness[b.address];
      if (r?.state !== 'fulfilled' || houseSettling.current.has(b.address)) continue;
      const winnerAddr = r.coin === b.creatorSide ? b.creator : opponentOf(b);
      if (!winnerAddr || (b.creator !== me && opponentOf(b) !== me)) continue;
      houseSettling.current.add(b.address);
      void buildSettle(client.rpc, b)
        .then((ix) => demo.client.sendTransaction([ix]))
        .then(
          () => {
            setMatchClaimed((c) => c || match?.address === b.address);
            void refresh();
            void refreshBalance();
          },
          () => { /* already settled by the house or bot */ },
        );
    }
  }, [battles, randomness, demo, me, match, refresh, refreshBalance]);

  /** Devnet: the house joins my open battle right away (server-side, no wallet prompt). */
  const playHouse = useCallback(
    async (b: BattleView) => {
      setBusy(`house:${b.address}`);
      try {
        const r = await callHouse(b.address);
        toast.show(r.message);
        await refresh();
      } finally {
        setBusy(null);
      }
    },
    [refresh, toast],
  );

  const exitDemo = useCallback(async () => {
    // Give the play money back to the house first; the key is gone after this.
    if (burner) {
      try {
        const back = await returnDemoSol(burner.kp, burner.client, HOUSE_WALLET);
        if (back > 0n) toast.show(`Returned ${fmtSol(back)} demo SOL to the house.`);
      } catch {
        /* nothing to return, or the network hiccuped: exit anyway */
      }
    }
    forgetBurner();
    setBurner(null);
    setProfileOpen(null);
  }, [burner, toast]);

  // First connect: ask for a username once names have loaded, unless they chose "later" this session.
  const myName = me ? names.get(me) : undefined;
  useEffect(() => {
    if (me && feats.usernames && namesLoaded && !myName && !skippedUsername(me) && !welcomeOpen) setProfileOpen((p) => p ?? 'first');
    if (!me) setProfileOpen(null);
  }, [me, namesLoaded, myName, welcomeOpen, feats.usernames]);

  // After my first finished game this visit (coinflip I was in, or a jackpot round I entered), ask once more for a name.
  const loadedAt = useRef(Date.now() / 1000);
  const enteredRounds = useRef(new Set<string>()); // "degen:12" / "whale:3"
  // Jackpot pot shown on the jackpot page (remembered on this device).
  const [jackpotMode, setJackpotMode] = useState<JackpotMode>(() => {
    try {
      return localStorage.getItem('dw-jp-mode') === 'whale' ? 'whale' : 'degen';
    } catch {
      return 'degen';
    }
  });
  const changeJackpotMode = (m: JackpotMode) => {
    setJackpotMode(m);
    try {
      localStorage.setItem('dw-jp-mode', m);
    } catch {
      /* storage blocked */
    }
  };
  const [playedGame, setPlayedGame] = useState(false);
  useEffect(() => {
    if (!me || playedGame) return;
    const flip = results.some((g) => g.kind === 'settled' && (g.blockTime ?? 0) >= loadedAt.current && (g.creator === me || g.opponent === me));
    const jp = jackpotResults.some((j) => enteredRounds.current.has(`${j.mode ?? 'degen'}:${j.roundId}`));
    if (flip || jp) setPlayedGame(true);
  }, [me, results, jackpotResults, playedGame]);
  useEffect(() => {
    if (!feats.usernames || !playedGame || !me || myName || !namesLoaded || match || profileOpen || nudgedAfterGame(me)) return;
    // Let the result / wheel celebration finish first.
    const id = window.setTimeout(() => {
      markNudged(me);
      setProfileOpen((p) => p ?? 'afterGame');
    }, 6000);
    return () => window.clearTimeout(id);
  }, [playedGame, me, myName, namesLoaded, match, profileOpen, feats.usernames]);

  // Match pop-up: open when a battle I'm in has just been joined. Skip ones that were joined
  // long before this page loaded (~60s), so reloading doesn't replay old matches.
  useEffect(() => {
    if (!me || match) return;
    const fresh = battles.find(
      (b) =>
        b.status === BattleStatus.RandomnessPending &&
        (b.creator === me || opponentOf(b) === me) &&
        !seenMatches.current.has(b.address) &&
        slot > 0n &&
        slot - b.joinedSlot < 150n,
    );
    if (fresh) {
      seenMatches.current.add(fresh.address);
      setMatch(fresh);
      setMatchRnd(undefined);
      setMatchClaimed(false);
      setMatchReplay(false);
    }
  }, [battles, me, match, slot]);
  useEffect(() => {
    if (!match) return;
    if (randomness[match.address]) return setMatchRnd(randomness[match.address]);
    // Settled before we saw the coin land (e.g. by the auto-settle bot): take the result from its event.
    const r = results.find((x) => x.battle === match.address);
    if (r?.kind === 'settled') {
      seenMatches.current.add(r.battle);
      // Joined AND paid out between two polls while the pop-up still showed "waiting": show the opponent and flip.
      if (!opponentOf(match)) setMatch(resultToBattle(r));
      setMatchRnd({ state: 'fulfilled', coin: r.coin });
      setMatchClaimed(true);
    }
  }, [match, randomness, results]);

  // The bot can settle a battle between two polls, so we may never see it "pending".
  // A fresh result for one of my battles (last ~90s) opens the pop-up too.
  useEffect(() => {
    if (!me || match) return;
    const now = Date.now() / 1000;
    const r = results.find(
      (x) =>
        x.kind === 'settled' &&
        (x.creator === me || x.opponent === me) &&
        !seenMatches.current.has(x.battle) &&
        x.blockTime !== null &&
        now - x.blockTime < 90,
    );
    if (r && r.kind === 'settled') {
      seenMatches.current.add(r.battle);
      setMatch(resultToBattle(r));
      setMatchRnd({ state: 'fulfilled', coin: r.coin });
      setMatchClaimed(true);
      setMatchReplay(false);
    }
  }, [results, me, match]);

  /** Re-runs the match pop-up for a battle whose coin has already landed. */
  /** Opens the live pop-up for an active battle — also while it's still waiting for an opponent. */
  const watch = (b: BattleView) => {
    // Looking at a battle that is still waiting for an opponent doesn't count as "seen": if it gets joined after
    // the pop-up is closed, the flip must still pop up (Degen Bot can join and pay out within seconds).
    if (b.status !== BattleStatus.Open) seenMatches.current.add(b.address);
    setMatch(b);
    setMatchRnd(randomness[b.address]);
    setMatchClaimed(false);
    setMatchReplay(false);
  };
  // Keep the battle on screen current (e.g. an opponent joins while you're watching).
  useEffect(() => {
    if (!match || matchReplay) return;
    const fresh = battles.find((b) => b.address === match.address);
    if (fresh && (fresh.status !== match.status || opponentOf(fresh) !== opponentOf(match))) {
      // The pop-up now shows the joined battle / flip: from here on it counts as seen.
      if (fresh.status !== BattleStatus.Open) seenMatches.current.add(fresh.address);
      setMatch(fresh);
    }
  }, [battles, match, matchReplay]);

  // Shareable link: ?battle=<address> opens that battle's pop-up once it has loaded.
  const linked = useRef<string | null>(new URLSearchParams(window.location.search).get('battle'));
  useEffect(() => {
    const target = linked.current;
    if (!target || match) return;
    const b = battles.find((x) => x.address === target);
    if (b) {
      linked.current = null;
      watch(b);
      return;
    }
    const r = results.find((x) => x.battle === target);
    if (r) {
      linked.current = null;
      replay(resultToBattle(r));
    }
  });

  const replay = (b: BattleView) => {
    const r = randomness[b.address];
    const w = winnerOf(b);
    const coin = r?.state === 'fulfilled' ? r.coin : w ? ((w === b.creator ? b.creatorSide : 1 - b.creatorSide) as 0 | 1) : null;
    if (coin === null) return;
    seenMatches.current.add(b.address);
    setMatch(b);
    setMatchRnd({ state: 'fulfilled', coin });
    setMatchClaimed(b.status === BattleStatus.Settled);
    setMatchReplay(true);
    setMatchPlayedAt(results.find((x) => x.battle === b.address)?.blockTime ?? null);
  };

  const stake = parseSol(stakeInput);
  const stakeError =
    stake === null
      ? 'Enter a SOL amount.'
      : stake < MIN_STAKE_LAMPORTS
        ? `Minimum stake is ${fmtSol(MIN_STAKE_LAMPORTS)} SOL.`
        : stake > MAX_STAKE_LAMPORTS
          ? `Maximum stake is ${fmtSol(MAX_STAKE_LAMPORTS)} SOL.`
          : me && balance !== null && stake + CREATE_RESERVE > balance
            ? `Not enough SOL: you have ${fmtSol(balance, 3)}, max stake ${fmtSol(balance > CREATE_RESERVE ? balance - CREATE_RESERVE : 0n, 3)} (keeps ${fmtSol(CREATE_RESERVE, 3)} for fees).`
            : null;

  const onCreate = () => {
    if (stakeError || stake === null) return toast.show(stakeError ?? 'Invalid stake.');
    if (!signer) return setWalletOpen(true);
    if (side === null) return toast.show('Pick heads or tails first.');
    const s = side;
    void send(
      'create',
      async () => (await buildCreate(signer, stake, s)).ix,
      `Coinflip created: ${fmtSol(stake)} SOL on ${SIDE_NAME[s]}.`,
    ).then((ok) => ok && play('flipCreated'));
  };

  // -------------------------------------------------------- derived lists
  const open = useMemo(() => battles.filter((b) => b.status === BattleStatus.Open), [battles]);
  const mine = useMemo(
    () =>
      me
        ? battles
            .filter((b) => b.creator === me || opponentOf(b) === me)
            .filter((b) => b.status !== BattleStatus.Open)
            .concat(
              results
                .filter((r) => r.creator === me || r.opponent === me)
                .filter((r) => released(r.signature) && r.battle !== match?.address)
                .filter((r) => !battles.some((b) => b.address === r.battle))
                .map(resultToBattle),
            )
            .slice(0, 100)
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [battles, results, me, feedTick, match?.address],
  );
  const myOpen = open.filter((b) => b.creator === me);
  const isDone = (b: BattleView) => b.status === BattleStatus.Settled || b.status === BattleStatus.Refunded;
  const myActive = [...myOpen, ...mine.filter((b) => !isDone(b))];
  const myHistory = mine.filter(isDone);
  const HISTORY_PAGE = 5;
  const historyPages = Math.max(1, Math.ceil(myHistory.length / HISTORY_PAGE));
  const historyShown = myHistory.slice((Math.min(historyPage, historyPages) - 1) * HISTORY_PAGE, Math.min(historyPage, historyPages) * HISTORY_PAGE);
  // Joinable battles, biggest displayed open pot (the creator's stake) first; oldest first on ties.
  const othersOpen = useMemo(
    () =>
      open
        .filter((b) => b.creator !== me)
        .sort((a, b) => (b.amount !== a.amount ? (b.amount > a.amount ? 1 : -1) : a.battleId < b.battleId ? -1 : a.battleId > b.battleId ? 1 : 0)),
    [open, me],
  );
  const [matchedFlash, setMatchedFlash] = useState<BattleView[]>([]);
  const prevJoinable = useRef<Map<string, BattleView> | null>(null);
  useEffect(() => {
    const now = new Map(othersOpen.map((b) => [b.address as string, b]));
    const before = prevJoinable.current;
    prevJoinable.current = now;
    if (!before) return;
    const gone = [...before.values()].filter((b) => !now.has(b.address)).map((b) => battles.find((x) => x.address === b.address)).filter(
      (b): b is BattleView => !!b && b.status !== BattleStatus.Open && b.status !== BattleStatus.Refunded,
    );
    if (!gone.length) return;
    setMatchedFlash((f) => [...f.filter((x) => !gone.some((g) => g.address === x.address)), ...gone]);
    // Safety cap: a matched battle leaves the lobby after 2 minutes even if it somehow never pays out.
    const id = window.setTimeout(() => setMatchedFlash((f) => f.filter((x) => !gone.some((g) => g.address === x.address))), 120_000);
    return () => window.clearTimeout(id);
  }, [othersOpen, battles]);
  // A battle someone just joined stays in the lobby while it flips, so anyone can Watch it; it goes once paid out.
  const matchedLive = useMemo(
    () =>
      matchedFlash
        .map((m) => battles.find((b) => b.address === m.address))
        .filter((b): b is BattleView => !!b && b.status !== BattleStatus.Settled && b.status !== BattleStatus.Refunded),
    [matchedFlash, battles],
  );
  const lobbyRows = useMemo(
    () =>
      [...othersOpen.map((b) => ({ b, flash: false })), ...matchedLive.map((b) => ({ b, flash: true }))].sort(
        (x, y) => (y.b.amount > x.b.amount ? 1 : y.b.amount < x.b.amount ? -1 : 0),
      ),
    [othersOpen, matchedLive],
  );
  const lobbyRef = useRef<HTMLDivElement>(null);
  const recentRef = useRef<HTMLDivElement>(null);
  const recentKeys = results
    .filter((r) => r.kind === 'settled' && released(r.signature) && r.battle !== match?.address)
    .slice(0, 10)
    .map((r) => r.signature as string);
  useFlipList(recentRef, recentKeys);
  useFlipList(
    lobbyRef,
    lobbyRows.map((r) => r.b.address),
  );

  if (geoBlocked && view !== 'admin') return <GeoBlocked geo={geo} />;
  // Only the connected admin wallet gets past the maintenance page (the URL #admin alone is not enough). On #admin the
  // page offers the wallet connect so the owner can sign in and reopen.
  if (paused && page !== 'admin' && !pastMaintenance)
    return (
      <>
        <Maintenance
          onContinue={() => setPastMaintenance(true)}
          onAdminConnect={view === 'admin' && !me ? () => setWalletOpen(true) : undefined}
        />
        {walletOpen && <WalletDialog onClose={() => setWalletOpen(false)} />}
      </>
    );

  return (
    <div className="app-shell">
      {paused && page !== 'admin' && <MaintenanceStrip />}
      <aside className="sidebar">
        <a className="brand" href="#" onClick={() => setView('coinflip')} aria-label="DegenWild home">
          <img className="brand-logo" src={`${import.meta.env.BASE_URL}degenwild-logo-t.png`} alt="DegenWild" />
        </a>
        <div className="nav-label">PLAY</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button className={`nav-link ${view === 'coinflip' ? 'active' : ''}`} onClick={() => setView('coinflip')}>
            <span className="nav-icon">◉</span>Coinflip
          </button>
          <button className={`nav-link ${view === 'jackpot' ? 'active' : ''}`} onClick={() => setView('jackpot')}>
            <span className="nav-icon">♜</span>Jackpot
            <span className="new-tag">NEW</span>
          </button>
          <button className={`nav-link ${view === 'wagers' ? 'active' : ''}`} onClick={() => setView('wagers')}>
            <span className="nav-icon">▲</span>Top Wagers
          </button>
          <div className="nav-link soon" tabIndex={0} aria-disabled="true" aria-describedby="rewards-tip">
            <span className="nav-icon">★</span>Rewards
            <span className="soon-tag">SOON</span>
            <span className="nav-tip" role="tooltip" id="rewards-tip">
              <b>Rewards are coming soon.</b> Earn perks just for playing on DegenWild.
            </span>
          </div>
          <button className={`nav-link nav-tight ${view === 'leaderboard' ? 'active' : ''}`} onClick={() => setView('leaderboard')}>
            <span className="nav-icon">♛</span>$WILD Leaderboard
          </button>
          <button className={`nav-link ${view === 'roadmap' ? 'active' : ''}`} onClick={() => setView('roadmap')}>
            <span className="nav-icon">➜</span>Roadmap
          </button>
        </nav>
        <Suspense fallback={null}>
          <LuckiestWin names={names} me={me} />
        </Suspense>
        <div className="sidebar-bottom">
          <button className={`side-faq ${view === 'faq' ? 'active' : ''}`} onClick={() => setView('faq')}>
            <span aria-hidden="true">?</span>FAQ<small>How it works &amp; fairness</small>
          </button>
          <nav className="side-trust" aria-label="Verify DegenWild">
            <a href="/transparency/">Transparency</a>
            <a href={DISCORD_INVITE} target="_blank" rel="noreferrer">
              Discord ↗
            </a>
            <a href="https://x.com/DegenWild" target="_blank" rel="noreferrer">X ↗</a>
          </nav>
          <div className="sidebar-status">
            <i className={loadError ? 'down' : CLUSTER}></i>
            <span>{loadError ? 'RPC UNREACHABLE' : `${CLUSTER.toUpperCase()} · SLOT ${slot.toString()}`}</span>
          </div>
          <PriceSource />
        </div>
      </aside>

      <main className="main-area">
        <LaunchBanner />
        <header className="topbar">
          <div className="mobile-brand">
            <img className="brand-logo small" src={`${import.meta.env.BASE_URL}degenwild-logo-t.png`} alt="DegenWild" />
            {hasGuide && (
              <button className="mobile-help" onClick={() => setHowOpen(true)} aria-label="How it works">
                ?
              </button>
            )}
          </div>
          <div className="page-kicker">
            {page === 'admin' ? (
              <>
                DEGENWILD <span>/</span> ADMIN
              </>
            ) : view === 'wagers' ? (
              <>
                DEGENWILD <span>/</span> TOP WAGERS
              </>
            ) : view === 'roadmap' ? (
              <>
                DEGENWILD <span>/</span> ROADMAP
              </>
            ) : view === 'faq' ? (
              <>
                DEGENWILD <span>/</span> FAQ
              </>
            ) : view === 'leaderboard' ? (
              <>
                DEGENWILD <span>/</span> $WILD LEADERBOARD
              </>
            ) : view === 'jackpot' ? (
              <>
                DEGENWILD <span>/</span> JACKPOT
              </>
            ) : (
              <>
                DEGENWILD <span>/</span> COINFLIP
              </>
            )}
          </div>
          <div className="top-actions">
            <button className={`news-btn ${newsDot ? 'unseen' : ''}`} onClick={() => setNewsOpen(true)}>
              <i aria-hidden="true" />
              What's new
            </button>
            {hasGuide && (
              <button className="help-btn" onClick={() => setHowOpen(true)}>
                <span aria-hidden="true">?</span>How it works
              </button>
            )}
            <SoundToggle />
            {me && balance !== null && <span className="balance">◎ <Amount lamports={balance} max={3} /></span>}
            {demo && balance !== null && balance < DEMO_LOW && (
              <button className="wallet-btn demo-topup" disabled={funding} onClick={() => void fundDemo(demo.kp.address)}>
                {funding ? 'Sending…' : '+ Free SOL'}
              </button>
            )}
            <WalletButton me={me} name={myName} demo={!!demo} onOpen={() => setWalletOpen(true)} onAccount={() => setProfileOpen('edit')} />
          </div>
        </header>

        {/* Phones: the side menu is hidden, so the same items live in a compact bar. */}
        <nav className="mobile-nav" aria-label="Main navigation">
          <button className={view === 'coinflip' ? 'active' : ''} onClick={() => setView('coinflip')}>
            ◉ Coinflip
          </button>
          <button className={view === 'jackpot' ? 'active' : ''} onClick={() => setView('jackpot')}>
            ♜ Jackpot
          </button>
          <button className={view === 'wagers' ? 'active' : ''} onClick={() => setView('wagers')}>
            ▲ Top Wagers
          </button>
          <button
            className={`soon ${soonTip === 'rewards' ? 'open' : ''}`}
            onClick={() => setSoonTip((v) => (v === 'rewards' ? null : 'rewards'))}
            aria-expanded={soonTip === 'rewards'}
          >
            ★ Rewards <span className="soon-tag">SOON</span>
          </button>
          <button className={view === 'leaderboard' ? 'active' : ''} onClick={() => setView('leaderboard')}>
            ♛ $WILD
          </button>
          <button className={view === 'roadmap' ? 'active' : ''} onClick={() => setView('roadmap')}>
            ➜ Roadmap
          </button>
          <button className={`faq ${view === 'faq' ? 'active' : ''}`} onClick={() => setView('faq')}>
            FAQ
          </button>
          {hasGuide && (
            <button className="help" onClick={() => setHowOpen(true)} aria-label="How it works">
              ?
            </button>
          )}
        </nav>
        {soonTip && (
          <div className="mobile-tip" role="status" onClick={() => setSoonTip(null)}>
            <b>Rewards are coming soon.</b> Earn perks just for playing on DegenWild.
          </div>
        )}

        {geoBlocked ? (
          <section className="view active">
            <GeoBlocked inline geo={geo} />
          </section>
        ) : page === 'admin' ? (
          <section className="view active">
            <Suspense fallback={pageFallback}><AdminPage names={names} admin={signer} run={send} /></Suspense>
          </section>
        ) : page === 'coinflip' ? (
          <section className="view active">
            <section className="hero slim">
              <h1>
                CALL YOUR <em>FLIP.</em>
              </h1>
              <p>Pick a side. Match a player. Winner takes the pot.</p>
              <div className="trust-badges">
                <span>
                  <b>⛓ 100% on-chain.</b> Every stake, flip and payout is a Solana transaction
                </span>
                <span>
                  <b>✓ Provably fair.</b> Nobody can pick the result
                </span>
                <span>
                  <b>⚡ Auto payouts.</b> Winnings land in seconds
                </span>
              </div>
            </section>
            <HolderPerksStrip onRace={goRace} />

            {loadError && (
              <div className="banner">
                <b>Can't load battles:</b> {loadError}
              </div>
            )}

            {treasury === null && !loadError && (
              <div className="banner">
                {me === PLATFORM_ADMIN && signer ? (
                  <>
                    <b>Admin:</b> the platform isn't set up on {CLUSTER} yet, so battles can't be settled.{' '}
                    <button
                      className="join-small hot inline"
                      disabled={busy !== null}
                      onClick={() =>
                        void send('init', () => buildInitPlatform(signer), 'Platform initialized. Fees go to your wallet.')
                      }
                    >
                      {busy === 'init' ? 'Confirm…' : 'Initialize platform'}
                    </button>
                  </>
                ) : (
                  <>
                    <b>Heads up:</b> DegenWild isn't fully set up on {CLUSTER} yet. Battles can be created and joined, but
                    not settled until the admin finishes setup.
                  </>
                )}
              </div>
            )}

            <div className="lobby-split">
            <div className="lobby-main">
            <section className="create-panel panel">
              <div className="smoke-layer" aria-hidden="true" />
              <Embers count={12} />
              <div className="section-top">
                <div>
                  <div className="eyebrow">START A MATCH</div>
                  <h2>Create coinflip</h2>
                </div>
              </div>
              <div className="create-controls create-v2">
                <div className="choice-group">
                  <label>Choose your side</label>
                  <SidePicker side={side} onPick={setSide} />
                </div>
                <div className="create-right">
                <div className="amount-group">
                  <label htmlFor="bet-amount">Your stake</label>
                  <div className={`amount-input ${stakeError ? 'invalid' : ''}`}>
                    <span className="sol-symbol">◎</span>
                    <input
                      id="bet-amount"
                      inputMode="decimal"
                      value={stakeInput}
                      onChange={(e) => setStakeInput(e.target.value)}
                    />
                    <span className="sol-unit">SOL</span>
                  </div>
                  <QuickAmounts value={stakeInput} onChange={setStakeInput} />
                </div>
                <div className="create-facts" aria-label="Match details">
                  <div>
                    <small>Pot</small>
                    <b>{stake !== null && !stakeError ? `${fmtSol(payoutFor(stake).pot)} SOL` : '—'}</b>
                  </div>
                  <div>
                    <small>Chance</small>
                    <b>50 / 50</b>
                  </div>
                  <div>
                    <small>Your side</small>
                    <b className={side === null ? 'muted' : ''}>{side === null ? 'Pick one' : SIDE_NAME[side]}</b>
                  </div>
                </div>
                <button
                  className="primary-btn create-btn"
                  onClick={onCreate}
                  disabled={busy !== null || !!stakeError || (!!me && side === null)}
                >
                  {busy === 'create' ? (demo ? 'Creating…' : 'Confirm in wallet…') : !me ? 'Connect to create' : side === null ? 'Pick a side' : 'Create coinflip'}{' '}
                  <span>↗</span>
                </button>
                </div>
              </div>
              <div className="panel-foot">
                <span className="info-dot">i</span>
                {stakeError ??
                  (stake !== null &&
                    `Win the ${fmtSol(payoutFor(stake).pot)} SOL pot · stakes ${fmtSol(MIN_STAKE_LAMPORTS)}–${fmtSol(MAX_STAKE_LAMPORTS, 0)} SOL`)}
              </div>
            </section>

            {me && myActive.length > 0 && (
              <section className="lobby-section">
                <div className="lobby-heading">
                  <div>
                    <div className="eyebrow">YOUR MATCHES</div>
                    <h2>
                      Active <span className="count-pill">{myActive.length}</span>
                    </h2>
                  </div>
                </div>
                <div className="battle-list">
                  {myActive.map((b) => (
                    <BattleRow
                      names={names}
                      key={b.address}
                      b={b}
                      me={me}
                      slot={slot}
                      rnd={randomness[b.address]}
                      busy={busy}
                      onReplay={() => replay(b)}
                      onView={() => watch(b)}
                      onCancel={() =>
                        void send(`cancel:${b.address}`, () => buildCancel(signer!, b), 'Battle cancelled, stake refunded.')
                      }
                      onHouse={DEMO_ENABLED ? () => void playHouse(b) : undefined}
                      onSettle={() =>
                        void send(`settle:${b.address}`, () => buildSettle(client.rpc, b), `You won the ${fmtSol(payoutFor(b.amount).pot)} SOL pot. Paid to your wallet.`)
                      }
                      onRefund={() =>
                        void send(`refund:${b.address}`, () => buildRefund(b), `Refunded: ${fmtSol(b.amount)} SOL back to each player.`)
                      }
                    />
                  ))}
                </div>
              </section>
            )}


              <section className="lobby-section">
                <div className="lobby-heading">
                  <div>
                    <div className="eyebrow">FIND YOUR OPPONENT</div>
                    <h2>
                      Open battles <span className="count-pill">{othersOpen.length}</span>
                    </h2>
                  </div>
                  <button
                    className="refresh-btn"
                    onClick={() => {
                      void refresh();
                      toast.show('Lobby refreshed.');
                    }}
                  >
                    ↻ <span>Refresh</span>
                  </button>
                </div>
                <div className="battle-list" ref={lobbyRef}>
                  {lobbyRows.length === 0 ? (
                    <div className="empty-state">No open battles right now. Create one and start the lobby.</div>
                  ) : (
                    lobbyRows.map(({ b, flash }) => (
                      <BattleRow
                        names={names}
                        flash={flash}
                        key={b.address}
                        b={b}
                        me={me}
                        slot={slot}
                        busy={busy}
                        onView={() => watch(b)}
                        onJoin={() => {
                          if (!signer) return setWalletOpen(true);
                          void send(
                            `join:${b.address}`,
                            () => buildJoin(client.rpc, signer, b),
                            `Joined for ${fmtSol(b.amount)} SOL on ${SIDE_NAME[1 - b.creatorSide]}. Flipping…`,
                          );
                        }}
                      />
                    ))
                  )}
                </div>
              </section>

            {me && myHistory.length > 0 && (
              <details className="lobby-section history">
                <summary className="lobby-heading">
                  <div>
                    <div className="eyebrow">PAST MATCHES</div>
                    <h2>
                      History <span className="count-pill">{myHistory.length}</span>
                      <span className="history-toggle" aria-hidden="true">▾</span>
                    </h2>
                  </div>
                </summary>
                <div className="battle-list">
                  {historyShown.map((b) => (
                    <BattleRow
                      names={names}
                      key={b.address}
                      b={b}
                      me={me}
                      slot={slot}
                      rnd={randomness[b.address]}
                      busy={busy}
                      onReplay={() => replay(b)}
                      onView={() => watch(b)}
                      onCancel={() =>
                        void send(`cancel:${b.address}`, () => buildCancel(signer!, b), 'Battle cancelled, stake refunded.')
                      }
                      onHouse={DEMO_ENABLED ? () => void playHouse(b) : undefined}
                      onSettle={() =>
                        void send(`settle:${b.address}`, () => buildSettle(client.rpc, b), `You won the ${fmtSol(payoutFor(b.amount).pot)} SOL pot. Paid to your wallet.`)
                      }
                      onRefund={() =>
                        void send(`refund:${b.address}`, () => buildRefund(b), `Refunded: ${fmtSol(b.amount)} SOL back to each player.`)
                      }
                    />
                  ))}
                </div>
                {historyPages > 1 && (
                  <Pager page={Math.min(historyPage, historyPages)} pages={historyPages} onPage={setHistoryPage} />
                )}
              </details>
            )}

            <section className="lobby-section">
              <div className="lobby-heading">
                <div>
                  <div className="eyebrow">LIVE FEED</div>
                  <h2>Recent games</h2>
                </div>
              </div>
              <div className="recent-list" ref={recentRef}>
                {results.filter((r) => r.kind === 'settled' && released(r.signature) && r.battle !== match?.address).length === 0 ? (
                  <div className="empty-state">No finished games yet.</div>
                ) : (
                  results
                    .filter((r): r is Extract<GameResult, { kind: 'settled' }> => r.kind === 'settled' && released(r.signature) && r.battle !== match?.address)
                    .slice(0, 10)
                    .map((r) => {
                      const loser = r.winner === r.creator ? r.opponent : r.creator;
                      const nm = (a: Address) => (a === me ? 'You' : (names.get(a) ?? short(a)));
                      return (
                        <div key={r.signature} data-key={r.signature} className={`recent-row ${r.winner === me ? 'mine-win' : ''}`}>
                          <span className="recent-coin" aria-label={r.coin ? 'Tails' : 'Heads'}><Coin side={r.coin} /></span>
                          <span className="recent-text">
                            <b>{nm(r.winner)}</b> beat {nm(loser)} · won <b>{fmtSol(r.payout + r.fee)} SOL</b>
                            {solPrice ? <span className="jp-usd"> ({fmtUsd((Number(r.payout + r.fee) / 1e9) * solPrice.usd)})</span> : null}
                          </span>
                          <span className="recent-time">{timeAgo(r.blockTime)}</span>
                          <button className="replay-btn" title="Replay the flip" aria-label="Replay the flip" onClick={() => replay(resultToBattle(r))}>
                            Replay <span aria-hidden="true">▶</span>
                          </button>
                        </div>
                      );
                    })
                )}
              </div>
            </section>
            </div>
            <ChatPanel me={me} signer={signer} names={names} onConnect={() => setWalletOpen(true)} />
            </div>
          </section>
        ) : view === 'wagers' ? (
          <section className="view active">
            <KycClaim me={me} signer={connected?.signer ?? null} />
            <Suspense fallback={pageFallback}><TopWagersPage names={names} me={me} /></Suspense>
          </section>
        ) : view === 'leaderboard' ? (
          <section className="view active">
            <Suspense fallback={pageFallback}><LeaderboardPage names={names} me={me} /></Suspense>
          </section>
        ) : view === 'jackpot' ? (
          <section className="view active">
            <section className="hero slim">
              <h1>
                ONE POT. <em>ONE WINNER.</em>
              </h1>
              <p>Throw SOL in the pot. The bigger your stake, the bigger your slice of the wheel.</p>
              <div className="trust-badges">
                <span>
                  <b>⏱ 2-minute countdown.</b> Starts when the second player joins
                </span>
                <span>
                  <b>✓ Provably fair.</b> On-chain randomness spins the wheel
                </span>
                <span>
                  <b>⚡ Auto payouts.</b> Winner takes the pot, minus a 3.5% fee
                </span>
              </div>
            </section>
            <HolderPerksStrip onRace={goRace} />
            <div className="lobby-split">
            <div className="lobby-main">
            <JackpotPage
              key={jackpotMode}
              mode={jackpotMode}
              onModeChange={changeJackpotMode}
              me={me}
              names={names}
              balance={balance}
              busy={busy}
              canPlay={!!signer}
              onConnect={() => setWalletOpen(true)}
              onEnter={async (amount, roundId) => {
                const ok = await send('jackpot', () => buildEnterJackpot(signer!, amount, roundId, jackpotMode), `You're in the ${jackpotMode === 'whale' ? 'whale pot' : 'pot'} with ${fmtSol(amount)} SOL. Good luck!`);
                if (ok) enteredRounds.current.add(`${jackpotMode}:${roundId}`);
                return ok;
              }}
              onLeave={(roundId) => send('jackpot', () => buildLeaveJackpot(signer!, roundId, jackpotMode), 'You left the pot: SOL refunded.')}
              recent={releasedJackpots}
              allRecent={jackpotResults}
            />
            </div>
            <ChatPanel me={me} signer={signer} names={names} onConnect={() => setWalletOpen(true)} />
            </div>
          </section>
        ) : view === 'faq' ? (
          <section className="view active">
            <Suspense fallback={pageFallback}><FaqPage /></Suspense>
          </section>
        ) : (
          <section className="view active">
            <Suspense fallback={pageFallback}><RoadmapPage /></Suspense>
          </section>
        )}

      </main>

      {busySince !== null && !demo && <WalletWaitPill since={busySince} />}
      <div ref={toastRef} popover="manual" className={`toast ${toast.msg ? 'show' : ''} ${toast.msg?.bottom ? 'bottom' : ''}`} role="status" aria-live="polite">
        {toast.msg?.text}
        {toast.msg?.link && (
          <>
            {' '}
            <a href={toast.msg.link} target="_blank" rel="noreferrer">
              View tx ↗
            </a>
          </>
        )}
      </div>

      {welcomeOpen && <Welcome onClose={() => setWelcomeOpen(false)} />}
      {newsOpen && (
        <News
          onClose={() => {
            setNewsOpen(false);
            setNewsDot(false);
          }}
          onGo={(t) => (t === 'race' ? goRace() : setView(t))}
        />
      )}
      {walletOpen && <WalletDialog onClose={() => setWalletOpen(false)} onDemo={DEMO_ENABLED ? () => void startDemo() : undefined} />}
      {match && (
        <MatchScreen
          battle={match}
          rnd={matchRnd}
          me={me}
          open={
            match.status === BattleStatus.Open
              ? {
                  joining: busy === `join:${match.address}`,
                  cancelling: busy === `cancel:${match.address}`,
                  housing: busy === `house:${match.address}`,
                  onHouse: DEMO_ENABLED && match.creator === me ? () => void playHouse(match) : undefined,
                  onJoin:
                    match.creator !== me
                      ? () => {
                          if (!signer) return setWalletOpen(true);
                          void send(
                            `join:${match.address}`,
                            () => buildJoin(client.rpc, signer, match),
                            `Joined for ${fmtSol(match.amount)} SOL on ${SIDE_NAME[1 - match.creatorSide]}. Flipping…`,
                          );
                        }
                      : undefined,
                  onCancel:
                    match.creator === me && signer
                      ? async () => {
                          const ok = await send(`cancel:${match.address}`, () => buildCancel(signer, match), 'Battle cancelled, stake refunded.');
                          if (ok) setMatch(null);
                        }
                      : undefined,
                }
              : undefined
          }
          nameOf={(a) => names.get(a) ?? short(a)}
          fmtSol={fmtSol}
          claiming={busy === `settle:${match.address}`}
          claimed={matchClaimed}
          autoPay={!!demo}
          replay={matchReplay}
          playedAt={matchReplay ? matchPlayedAt : null}
          payoutTx={results.find((r) => r.kind === 'settled' && r.battle === match.address)?.signature}
          doubleDown={
            signer
              ? {
                  amount: match.amount * 2n > MAX_STAKE_LAMPORTS ? MAX_STAKE_LAMPORTS : match.amount * 2n,
                  busy: busy === 'double',
                  onClick: async (amount, s) => {
                    const ok = await send(
                      'double',
                      async () => (await buildCreate(signer, amount, s)).ix,
                      `${amount > match.amount ? 'Double Down: ' : ''}${fmtSol(amount)} SOL on ${SIDE_NAME[s]} is open. Waiting for a challenger.`,
                    );
                    if (ok) setMatch(null);
                  },
                }
              : undefined
          }
          onClaim={async () => {
            const ok = await send(
              `settle:${match.address}`,
              () => buildSettle(client.rpc, match),
              `You won the ${fmtSol(payoutFor(match.amount).pot)} SOL pot. Paid to your wallet.`,
            );
            if (ok) setMatchClaimed(true);
          }}
          onClose={() => setMatch(null)}
        />
      )}
      {profileOpen && me && signer && (
        <ProfileDialog
          first={profileOpen !== 'edit'}
          afterGame={profileOpen === 'afterGame'}
          me={me}
          current={myName}
          busy={busy}
          onExitDemo={demo ? exitDemo : undefined}
          soon={feats.usernames ? undefined : dueText(feats.dueAt)}
          onClose={() => {
            if (profileOpen === 'first') skipUsername(me);
            setProfileOpen(null);
          }}
          onSave={async (name) => {
            const ok = myName
              ? await send('profile', () => buildChangeUsername(signer, myName, name), `You're now ${name}.`)
              : await send('profile', () => buildCreateProfile(client.rpc, signer, name), `Welcome to the arena, ${name}!`);
            if (ok) setProfileOpen(null);
          }}
          onDelete={async () => {
            if (!myName) return;
            const ok = await send('profile', () => buildDeleteProfile(signer, myName), 'Username deleted, rent refunded.');
            if (ok) setProfileOpen(null);
          }}
        />
      )}
      {howOpen && hasGuide && <HowDialog game={page === 'jackpot' ? 'jackpot' : 'coinflip'} onClose={() => setHowOpen(false)} />}
    </div>
  );
}

/** Compact 1 2 3 … pager, right-aligned under a list. */
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  // Show first, last, and the pages around the current one.
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return (
    <nav className="pager" aria-label="History pages">
      <button disabled={page === 1} onClick={() => onPage(page - 1)} aria-label="Previous page">‹</button>
      {nums.map((n, i) => (
        <span key={n} className="pager-group">
          {i > 0 && n - nums[i - 1] > 1 && <span className="pager-gap">…</span>}
          <button className={n === page ? 'active' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>
            {n}
          </button>
        </span>
      ))}
      <button disabled={page === pages} onClick={() => onPage(page + 1)} aria-label="Next page">›</button>
    </nav>
  );
}
