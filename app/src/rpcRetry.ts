// Retries a read when the public RPC rate-limits (HTTP 429) or drops the connection, with growing pauses.
// Verify and jackpot replay read many transactions in a row; skipping one silently gave wrong results.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const transient = (e: unknown) => /\b429\b|too many requests|rate.?limit|fetch failed|ECONNRESET|ETIMEDOUT|network/i.test(String((e as Error)?.message ?? e) + String((e as { context?: { statusCode?: number } })?.context?.statusCode ?? ''));

export async function withRetry<T>(read: () => Promise<T>, tries = 7): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await read();
    } catch (e) {
      if (i >= tries - 1 || !transient(e)) throw e;
      await sleep(Math.min(8000, 600 * 2 ** i) + Math.random() * 400); // ~0.6 s up to 8 s, ~25 s in all
    }
  }
}
