// Storage for the marketing department. SupabaseStore = production (service role, server only).
// MemoryStore = tests and the dry-run demo (same behaviour, including the duplicate refusal).
import type { Part } from './policy.ts';

export type Status = 'draft' | 'needs_approval' | 'approved' | 'sending' | 'published' | 'failed' | 'manual' | 'cancelled';
export type Post = {
  id: number;
  created_at: string;
  platform: 'x' | 'discord';
  target: string | null;
  category: string;
  parts: Part[];
  scheduled_at: string;
  status: Status;
  sensitive: string[];
  dedupe_key: string;
  source: string;
  approved_at: string | null;
  attempts: number;
  last_error: string | null;
  external_id: string | null;
  external_url: string | null;
  published_at: string | null;
};
export type NewPost = Pick<Post, 'platform' | 'target' | 'category' | 'parts' | 'scheduled_at' | 'status' | 'sensitive' | 'dedupe_key' | 'source'>;
export type ChainRow = { signature: string; slot: number; block_time: number | null; logs: string[]; ixs: unknown };
export type Level = 'info' | 'warn' | 'error';

export interface Store {
  insertPost(p: NewPost): Promise<Post | 'duplicate'>;
  getPost(id: number): Promise<Post | null>;
  /** approved posts whose time has come, oldest first */
  duePosts(now: Date, limit: number): Promise<Post[]>;
  /** atomically move a post from one status to another; false if someone else got it first */
  transition(id: number, from: Status, to: Status, patch?: Partial<Post>): Promise<boolean>;
  updatePost(id: number, patch: Partial<Post>): Promise<void>;
  listPosts(q: { status?: Status[]; since?: Date; platform?: 'x' | 'discord'; sourcePrefix?: string; limit?: number }): Promise<Post[]>;
  log(level: Level, kind: string, detail: object, postId?: number): Promise<void>;
  getState<T>(key: string): Promise<T | null>;
  setState(key: string, value: unknown): Promise<void>;
  saveReport(period: 'day' | 'week', start: Date, data: object): Promise<boolean>;
  chainTxAfter(slot: number, limit: number): Promise<ChainRow[]>;
  chainTxBetween(from: number, to: number): Promise<ChainRow[]>;
  /** addresses that are not real players: house wallet + devnet demo players */
  botWallets(): Promise<Set<string>>;
  siteSettings(): Promise<{ wild_mint: string | null; creator_wallet: string | null; domain: string | null }>;
  /** the admin-signed launch: save the coin's contract address + creator wallet (what #admin → Coin → Apply does) */
  setCoin(mint: string, creator: string): Promise<void>;
}

export const SUPABASE_URL = 'https://qotqwwthqdkarnvymxfy.supabase.co';
export const HOUSE = 'CMSsRH5GeVceA6Ck3nhi63C8o6ZgJQR3mujypXHF7sqo';
export const ADMIN_WALLET = '4VUJ1pCqT1TWQhKFSyDC7EP9HkEAUSGrcaBpYhCEfx7b';

export class SupabaseStore implements Store {
  constructor(private key: string) {}
  private async rest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: this.key, authorization: `Bearer ${this.key}`, 'content-type': 'application/json', prefer: 'return=representation', ...(init.headers ?? {}) },
    });
    if (!r.ok) {
      const body = await r.text();
      const err = new Error(`supabase ${r.status}: ${body.slice(0, 200)}`) as Error & { status: number; body: string };
      err.status = r.status;
      err.body = body;
      throw err;
    }
    // return=minimal answers 201/204 with an empty body
    const text = await r.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  async insertPost(p: NewPost) {
    try {
      const [row] = await this.rest<Post[]>('marketing_posts', { method: 'POST', body: JSON.stringify(p) });
      return row;
    } catch (e) {
      if ((e as { status?: number }).status === 409) return 'duplicate' as const;
      throw e;
    }
  }
  async getPost(id: number) {
    return (await this.rest<Post[]>(`marketing_posts?id=eq.${id}`))[0] ?? null;
  }
  duePosts(now: Date, limit: number) {
    return this.rest<Post[]>(`marketing_posts?status=eq.approved&scheduled_at=lte.${now.toISOString()}&order=scheduled_at.asc&limit=${limit}`);
  }
  async transition(id: number, from: Status, to: Status, patch: Partial<Post> = {}) {
    const rows = await this.rest<Post[]>(`marketing_posts?id=eq.${id}&status=eq.${from}`, { method: 'PATCH', body: JSON.stringify({ ...patch, status: to }) });
    return rows.length === 1;
  }
  async updatePost(id: number, patch: Partial<Post>) {
    await this.rest(`marketing_posts?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(patch), headers: { prefer: 'return=minimal' } });
  }
  listPosts(q: { status?: Status[]; since?: Date; platform?: 'x' | 'discord'; sourcePrefix?: string; limit?: number }) {
    const f = [
      q.status ? `status=in.(${q.status.join(',')})` : '',
      q.since ? `created_at=gte.${q.since.toISOString()}` : '',
      q.platform ? `platform=eq.${q.platform}` : '',
      q.sourcePrefix ? `source=like.${encodeURIComponent(q.sourcePrefix)}*` : '',
    ].filter(Boolean);
    return this.rest<Post[]>(`marketing_posts?${f.join('&')}&order=scheduled_at.desc&limit=${q.limit ?? 100}`);
  }
  async log(level: Level, kind: string, detail: object, postId?: number) {
    await this.rest('marketing_log', { method: 'POST', body: JSON.stringify({ level, kind, detail, post_id: postId ?? null }), headers: { prefer: 'return=minimal' } }).catch(() => {});
  }
  async getState<T>(key: string) {
    return ((await this.rest<{ value: T }[]>(`marketing_state?key=eq.${encodeURIComponent(key)}`))[0]?.value ?? null) as T | null;
  }
  async setState(key: string, value: unknown) {
    await this.rest('marketing_state', {
      method: 'POST',
      body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    });
  }
  async saveReport(period: 'day' | 'week', start: Date, data: object) {
    try {
      await this.rest('marketing_reports', { method: 'POST', body: JSON.stringify({ period, period_start: start.toISOString(), data }), headers: { prefer: 'return=minimal' } });
      return true;
    } catch (e) {
      if ((e as { status?: number }).status === 409) return false;
      throw e;
    }
  }
  chainTxAfter(slot: number, limit: number) {
    return this.rest<ChainRow[]>(`chain_tx?select=signature,slot,block_time,logs,ixs&slot=gt.${slot}&order=slot.asc,signature.asc&limit=${limit}`);
  }
  async chainTxBetween(from: number, to: number) {
    const out: ChainRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await this.rest<ChainRow[]>(
        `chain_tx?select=signature,slot,block_time,logs,ixs&block_time=gte.${from}&block_time=lt.${to}&order=slot.asc,signature.asc&limit=1000&offset=${offset}`,
      );
      out.push(...page);
      if (page.length < 1000) return out;
    }
  }
  async botWallets() {
    const rows = await this.rest<{ address: string }[]>('demo_activity?select=address').catch(() => []);
    return new Set([HOUSE, ...rows.map((r) => r.address)]);
  }
  async siteSettings() {
    const [row] = await this.rest<{ wild_mint: string | null; creator_wallet: string | null; domain: string | null }[]>(
      'site_settings?id=eq.1&select=wild_mint,creator_wallet,domain',
    );
    return row ?? { wild_mint: null, creator_wallet: null, domain: null };
  }
  async setCoin(mint: string, creator: string) {
    await this.rest('site_settings?id=eq.1', {
      method: 'PATCH',
      body: JSON.stringify({ wild_mint: mint, creator_wallet: creator, updated_at: new Date().toISOString(), updated_by: ADMIN_WALLET }),
      headers: { prefer: 'return=minimal' },
    });
  }
}

/** In-memory store with the same rules (unique dedupe_key, conditional transitions). Chain data is injected. */
export class MemoryStore implements Store {
  posts: Post[] = [];
  logs: { at: string; level: Level; kind: string; detail: object; postId?: number }[] = [];
  state = new Map<string, unknown>();
  reports: { period: string; start: string; data: object }[] = [];
  constructor(
    private chain: ChainRow[] = [],
    private bots = new Set<string>([HOUSE]),
    private settings: { wild_mint: string | null; creator_wallet: string | null; domain: string | null } = { wild_mint: null, creator_wallet: null, domain: 'degenwild.app' },
  ) {}
  async insertPost(p: NewPost) {
    if (this.posts.some((x) => x.dedupe_key === p.dedupe_key)) return 'duplicate' as const;
    const row: Post = { ...p, id: this.posts.length + 1, created_at: new Date().toISOString(), approved_at: null, attempts: 0, last_error: null, external_id: null, external_url: null, published_at: null };
    this.posts.push(row);
    return row;
  }
  async getPost(id: number) {
    return this.posts.find((p) => p.id === id) ?? null;
  }
  async duePosts(now: Date, limit: number) {
    return this.posts.filter((p) => p.status === 'approved' && Date.parse(p.scheduled_at) <= now.getTime()).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)).slice(0, limit);
  }
  async transition(id: number, from: Status, to: Status, patch: Partial<Post> = {}) {
    const p = this.posts.find((x) => x.id === id);
    if (!p || p.status !== from) return false;
    Object.assign(p, patch, { status: to });
    return true;
  }
  async updatePost(id: number, patch: Partial<Post>) {
    const p = this.posts.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
  }
  async listPosts(q: { status?: Status[]; since?: Date; platform?: 'x' | 'discord'; sourcePrefix?: string; limit?: number }) {
    return this.posts
      .filter((p) => (!q.status || q.status.includes(p.status)) && (!q.since || Date.parse(p.created_at) >= q.since.getTime()) && (!q.platform || p.platform === q.platform) && (!q.sourcePrefix || p.source.startsWith(q.sourcePrefix)))
      .slice(0, q.limit ?? 100);
  }
  async log(level: Level, kind: string, detail: object, postId?: number) {
    this.logs.push({ at: new Date().toISOString(), level, kind, detail, postId });
  }
  async getState<T>(key: string) {
    return (this.state.get(key) as T) ?? null;
  }
  async setState(key: string, value: unknown) {
    this.state.set(key, JSON.parse(JSON.stringify(value)));
  }
  async saveReport(period: 'day' | 'week', start: Date, data: object) {
    if (this.reports.some((r) => r.period === period && r.start === start.toISOString())) return false;
    this.reports.push({ period, start: start.toISOString(), data });
    return true;
  }
  async chainTxAfter(slot: number, limit: number) {
    return this.chain.filter((r) => r.slot > slot).slice(0, limit);
  }
  async chainTxBetween(from: number, to: number) {
    return this.chain.filter((r) => r.block_time !== null && r.block_time >= from && r.block_time < to);
  }
  async botWallets() {
    return this.bots;
  }
  async siteSettings() {
    return this.settings;
  }
  async setCoin(mint: string, creator: string) {
    this.settings = { ...this.settings, wild_mint: mint, creator_wallet: creator };
  }
}
