// DegenWild history sync: copies the program's transactions into public.chain_tx so browsers
// don't each re-read the whole chain. Anyone may call it (POST, no body); it runs at most once per
// MIN_GAP_S and only one at a time. Each run adds new transactions, then backfills older ones until
// the start of the program's history is reached (`chain_sync.done`).
import { createClient } from 'npm:@supabase/supabase-js@2';
import bs58 from 'npm:bs58@6';

const PROGRAM = '6Gv48CrXyPgqNtJsPgAW95ynm6CvbvjkB5x2p3ru2dYV';
// Default: the site's own RPC proxy (Vercel /api/rpc -> private Helius; the key stays on Vercel). The free public devnet
// RPC throttled so hard that a night's backlog took hours to catch up.
const RPC = Deno.env.get('HISTORY_RPC_URL') ?? 'https://www.degenwild.app/api/rpc';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const MIN_GAP_S = 15;
const IDLE_GAP_S = 60; // after a run that found nothing new, wait this long (private-RPC credits)
const LOCK_S = 140; // longer than one run can take (time budget + one page); the platform stops a run at 150s
const BUDGET_MS = 60_000; // stop backfilling after this; the next call carries on
const BACKFILL_PAGE = 25; // small pages: progress is saved after each one
const ENTER = [74, 241, 109, 6, 202, 151, 119, 121];
const LEAVE = [75, 139, 221, 220, 238, 62, 23, 115];
// Whale Mode jackpot (same account order: player, state, round).
const ENTER_WHALE = [55, 83, 152, 210, 117, 254, 212, 245];
const LEAVE_WHALE = [17, 10, 235, 119, 106, 241, 175, 153];
const ORIGINS = [/^https:\/\/degenwild(-[a-z0-9-]+)?\.vercel\.app$/, /^https:\/\/[a-z0-9-]+\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];

// The site's own domain (set on #admin, public.site_settings) is allowed too; re-read every 5 minutes.
let siteDomain: { at: number; d: string | null } = { at: 0, d: null };
async function isSiteDomain(origin: string): Promise<boolean> {
  if (Date.now() - siteDomain.at > 300_000) {
    const { data } = await db.from('site_settings').select('domain').eq('id', 1).maybeSingle();
    siteDomain = { at: Date.now(), d: (data as { domain: string | null } | null)?.domain ?? null };
  }
  const d = siteDomain.d;
  return !!d && (origin === `https://${d}` || origin === `https://www.${d}`);
}

const cors = async (origin: string | null) => ({
  'access-control-allow-origin': origin && (ORIGINS.some((r) => r.test(origin)) || (await isSiteDomain(origin))) ? origin : 'https://degenwild.vercel.app',
  'access-control-allow-headers': 'content-type, apikey, authorization, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
  vary: 'origin',
});

type Sig = { signature: string; slot: number; blockTime: number | null; err: unknown };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** JSON-RPC call; the public devnet RPC rate-limits hard, so back off and retry. */
async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const body = res.headers.get('content-type')?.includes('json') ? await res.json() : { error: { message: `HTTP ${res.status}` } };
    const limited = res.status === 429 || /too many requests/i.test(body.error?.message ?? '');
    if (limited && attempt < 6) {
      await sleep(1000 * 2 ** Math.min(attempt, 3));
      continue;
    }
    if (body.error) throw new Error(`${method}: ${body.error.message}`);
    return body.result as T;
  }
}

const sigs = (opts: { before?: string; until?: string; limit?: number }) =>
  rpc<Sig[]>('getSignaturesForAddress', [PROGRAM, { limit: 100, commitment: 'confirmed', ...opts }]);

const starts = (a: Uint8Array, d: number[]) => d.every((x, i) => a[i] === x);

type Tx = {
  slot: number;
  blockTime: number | null;
  meta: { err: unknown; logMessages?: string[]; loadedAddresses?: { writable: string[]; readonly: string[] } } | null;
  transaction: { message: { accountKeys: string[]; instructions: { programIdIndex: number; accounts: number[]; data: string }[] } };
};

/** The parts of one transaction the site needs, or null when it has nothing for us. */
async function readTx(s: Sig) {
  const tx = await rpc<Tx | null>('getTransaction', [s.signature, { encoding: 'json', maxSupportedTransactionVersion: 1, commitment: 'confirmed' }]);
  if (!tx || tx.meta?.err) return null;
  const logs = (tx.meta?.logMessages ?? []).filter((l) => /^Program (\w+ (invoke \[\d+\]|success|failed)|data: )/.test(l));
  const msg = tx.transaction.message;
  const keys = [...msg.accountKeys, ...(tx.meta?.loadedAddresses?.writable ?? []), ...(tx.meta?.loadedAddresses?.readonly ?? [])];
  const ixs = msg.instructions
    .filter((ix) => keys[ix.programIdIndex] === PROGRAM)
    .map((ix) => ({ ix, data: bs58.decode(ix.data) }))
    .filter(({ data }) => starts(data, ENTER) || starts(data, LEAVE) || starts(data, ENTER_WHALE) || starts(data, LEAVE_WHALE))
    .map(({ ix }) => ({ d: ix.data, a: [keys[ix.accounts[0]], keys[ix.accounts[2]]] }));
  if (!ixs.length && !logs.some((l) => l.startsWith('Program data: '))) return null;
  return { signature: s.signature, slot: s.slot, block_time: s.blockTime, logs, ixs };
}

async function store(list: Sig[]) {
  const ok = list.filter((s) => s.err === null);
  const rows = [];
  for (let i = 0; i < ok.length; i += 5) {
    const got = await Promise.all(ok.slice(i, i + 5).map((s) => readTx(s)));
    rows.push(...got.filter((r) => r !== null));
    await sleep(150);
  }
  if (rows.length) {
    const { error } = await db.from('chain_tx').upsert(rows, { onConflict: 'signature' });
    if (error) throw new Error(error.message);
  }
}

async function sync() {
  const now = new Date();
  const { data: st } = await db.from('chain_sync').select('*').eq('id', 1).single();
  if (st?.synced_at && now.getTime() - Date.parse(st.synced_at) < MIN_GAP_S * 1000) return { skipped: 'fresh' };
  if (st?.idle_until && now.getTime() < Date.parse(st.idle_until)) return { skipped: 'idle' };
  // Take the lock (only if free or expired).
  const { data: got } = await db
    .from('chain_sync')
    .update({ locked_until: new Date(now.getTime() + LOCK_S * 1000).toISOString() })
    .eq('id', 1)
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .select();
  if (!got?.length) return { skipped: 'busy' };

  const t0 = Date.now();
  let { newest, oldest, done, gap_before, gap_until } = got[0] as {
    newest: string | null;
    oldest: string | null;
    done: boolean;
    gap_before: string | null;
    gap_until: string | null;
  };
  let added = 0;
  const save = (extra: Record<string, unknown> = {}) =>
    db.from('chain_sync').update({ newest, oldest, done, gap_before, gap_until, ...extra }).eq('id', 1);
  try {
    // 1. A backlog from a quiet spell: fill it backwards, from gap_before down to gap_until, saving progress.
    while (gap_before && gap_until && Date.now() - t0 < BUDGET_MS) {
      const page = await sigs({ before: gap_before, until: gap_until, limit: BACKFILL_PAGE });
      if (page.length) {
        await store(page);
        added += page.length;
        gap_before = page[page.length - 1].signature;
      }
      if (page.length < BACKFILL_PAGE) gap_before = gap_until = null; // reached the old newest: gap closed
      await save();
    }
    // 2. Newer than what we have. One page normally covers it; if it's full there are more: those become the gap.
    if (newest && !gap_before && Date.now() - t0 < BUDGET_MS) {
      const page = await sigs({ until: newest, limit: BACKFILL_PAGE });
      if (page.length) {
        await store(page);
        added += page.length;
        if (page.length >= BACKFILL_PAGE) {
          gap_before = page[page.length - 1].signature;
          gap_until = newest;
        }
        newest = page[0].signature;
        await save();
      }
    }
    if (gap_before) {
      await save({ locked_until: null }); // no synced_at: still catching up, the next call carries on at once
      return { added, done, catchingUp: true };
    }
    // 3. Older, back to the start, within the time budget.
    while (!done && Date.now() - t0 < BUDGET_MS) {
      const page = await sigs({ before: oldest ?? undefined, limit: BACKFILL_PAGE });
      if (page.length) {
        await store(page);
        newest ??= page[0].signature;
        oldest = page[page.length - 1].signature;
        added += page.length;
      }
      done = page.length < BACKFILL_PAGE;
      await save();
    }
    const idle_until = added === 0 ? new Date(Date.now() + (IDLE_GAP_S - 5) * 1000).toISOString() : null;
    await save({ synced_at: new Date().toISOString(), locked_until: null, idle_until });
    return { added, done };
  } catch (e) {
    await save({ locked_until: null });
    throw e;
  }
}

Deno.serve(async (req) => {
  const headers = { ...(await cors(req.headers.get('origin'))), 'content-type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers });
  try {
    return new Response(JSON.stringify(await sync()), { headers });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'sync failed' }), { status: 500, headers });
  }
});
