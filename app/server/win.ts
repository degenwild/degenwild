// Vercel function: the share page for a win, at /w/<payout signature> (rewrite in vercel.json).
// X (and Discord, Telegram…) read the meta tags (title kept short: X lays it over the bottom of the image) and show the win card as a large image under the post;
// people who click are sent on to the site.
//
//   GET /api/win?tx=<payout signature>   -> HTML with og:/twitter: tags, then a redirect to the home page
import { loadWin, winTitle } from './winData.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const tx = url.searchParams.get('tx') ?? '';
  const w = await loadWin(tx).catch(() => null);
  const origin = url.origin;
  const title = w ? winTitle(w) : 'DegenWild: provably fair PvP on Solana';
  const desc = 'Coinflip battles and the jackpot wheel. Every stake, flip and payout is on-chain and provably fair.';
  const image = `${origin}/api/card${w ? `?tx=${encodeURIComponent(tx)}` : ''}`;
  const page = `${origin}/w/${encodeURIComponent(tx)}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="DegenWild">
<meta property="og:url" content="${esc(page)}">
<meta property="og:title" content="DegenWild">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@DegenWild">
<meta name="twitter:title" content="DegenWild">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(origin)}/">
</head><body style="background:#0a0808;color:#fff;font-family:sans-serif">
<script>location.replace('/')</script>
<a href="/" style="color:#ff7a80">Continue to DegenWild</a>
</body></html>`;
  return new Response(html, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': w ? 'public, max-age=86400' : 'public, max-age=60' },
  });
}
