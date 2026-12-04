// X (Twitter) publishing at $0: through Buffer's free plan (official X partner, API included on Free, no card).
// No Buffer key -> the post becomes "manual": #admin → Marketing shows it with a one-click "Post on X" button
// (x.com/intent/post, X's own share link) plus the image to attach. We never automate the X website itself.
//
// Buffer API (GraphQL, https://developers.buffer.com): createPost with channelId, schedulingType: automatic,
// mode: customScheduled, dueAt; threads via metadata.twitter.thread; media uploaded by URL first (uploads.buffer.com).
// Free plan: 3 channels, 10 scheduled posts per channel, 600 API requests/day. We hand posts over only when they're
// due, so the 10-slot limit is never reached by our queue.
import type { Part } from './policy.ts';

export type BufferEnv = { apiKey: string; channelId: string; organizationId: string; draftOnly?: boolean };

async function gql<T>(env: BufferEnv, query: string): Promise<T> {
  const r = await fetch('https://api.buffer.com', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const j = (await r.json().catch(() => ({}))) as { data?: T; errors?: { message: string }[] };
  if (!r.ok || j.errors?.length) throw new Error(`buffer ${r.status}: ${j.errors?.map((e) => e.message).join('; ') ?? 'request failed'}`);
  return j.data as T;
}
const q = (s: string) => JSON.stringify(s);

async function uploadByUrl(env: BufferEnv, url: string, name: string): Promise<string> {
  const r = await fetch('https://uploads.buffer.com/uploads/url', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.apiKey}`, 'content-type': 'application/json', prefer: 'wait=30' },
    body: JSON.stringify({ url, metadata: { name, organizationId: env.organizationId } }),
  });
  const j = (await r.json().catch(() => ({}))) as { id?: string; status?: string; asset?: { id: string; status: string } };
  const a = j.asset ?? (j as { id?: string; status?: string });
  if (!r.ok || !a.id) throw new Error(`buffer upload ${r.status}`);
  if (a.status === 'failed') throw new Error('buffer upload failed');
  return a.id;
}

/** The createPost mutation for a post or thread (exported so the dry run can show the exact request). */
export function createPostMutation(env: Pick<BufferEnv, 'channelId' | 'draftOnly'>, parts: { text: string; assets: string }[], dueAt: string) {
  const thread = parts.length > 1 ? `, metadata: { twitter: { thread: [${parts.map((p) => `{ text: ${q(p.text)}${p.assets} }`).join(', ')}] } }` : '';
  return `mutation { createPost(input: { text: ${q(parts[0].text)}, channelId: ${q(env.channelId)}, schedulingType: automatic, mode: customScheduled, dueAt: ${q(dueAt)}${parts.length === 1 ? parts[0].assets : ''}${thread}${env.draftOnly ? ', saveToDraft: true' : ''} }) { ... on PostActionSuccess { post { id status dueAt } } ... on MutationError { message } } }`;
}

export async function sendViaBuffer(env: BufferEnv, parts: Part[], now = new Date()) {
  const prepared: { text: string; assets: string }[] = [];
  for (const [i, p] of parts.entries()) {
    const ids: { kind: string; id: string }[] = [];
    for (const [k, m] of (p.media ?? []).entries()) ids.push({ kind: m.kind, id: await uploadByUrl(env, m.url, `degenwild-${i}-${k}.${m.kind === 'video' ? 'mp4' : 'png'}`) });
    prepared.push({ text: p.text, assets: ids.length ? `, assets: [${ids.map((a) => `{ ${a.kind}: { id: ${q(a.id)} } }`).join(', ')}]` : '' });
  }
  const dueAt = new Date(now.getTime() + 2 * 60_000).toISOString();
  const d = await gql<{ createPost: { post?: { id: string; status: string }; message?: string } }>(env, createPostMutation(env, prepared, dueAt));
  if (!d.createPost.post) throw new Error(`buffer refused: ${d.createPost.message ?? 'unknown'}`);
  return { id: d.createPost.post.id, url: null as string | null };
}

/** Buffer's view of a post we handed over: 'sent', 'error', 'buffer' (scheduled)… */
export async function bufferStatus(env: BufferEnv, id: string) {
  const d = await gql<{ post: { status: string; error?: string | null } | null }>(env, `query { post(input: { id: ${q(id)} }) { status } }`);
  return d.post?.status ?? 'unknown';
}

/** Read-only health check: is the key valid and is the configured X channel in the organization? */
export async function bufferCheck(env: BufferEnv) {
  const d = await gql<{ channels: { id: string; name: string; service: string }[] }>(env, `query { channels(input: { organizationId: ${q(env.organizationId)} }) { id name service } }`);
  const ch = d.channels.find((c) => c.id === env.channelId);
  return ch ? { ok: true, channel: `${ch.service}:${ch.name}` } : { ok: false, error: `channel ${env.channelId} not in organization (${d.channels.length} channels)` };
}

/** Per-post metrics (impressions, likes, reposts…) for the analyst. Personal API key only; updated daily by Buffer. */
export async function bufferMetrics(env: BufferEnv, id: string) {
  const d = await gql<{ post: { metrics: { name: string; value: number }[] | null } | null }>(env, `query { post(input: { id: ${q(id)} }) { metrics { name value } } }`);
  return Object.fromEntries((d.post?.metrics ?? []).map((m) => [m.name, m.value]));
}

/** X's own share link: opens the composer with the text filled in (media must be attached by hand). */
export const xIntent = (text: string) => `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
