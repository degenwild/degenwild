// Vercel function: the win card as a PNG (1200×630, X's large-card size), drawn from the payout transaction.
// X shows it under a post that links /w/<tx> (see server/win.ts). Same look as the in-browser card (components/WinCard.tsx).
//
//   GET /api/card?tx=<payout signature>   -> image/png (cached for good: a settled transaction never changes)
//   GET /api/card                          -> the generic DegenWild card
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { type Win, chanceText, loadWin, solText } from './winData.ts';

const W = 1200;
const H = 630;
const RED = '#ff3038';
/** Content width: the card minus its left bar (10) and side padding (70 + 60). */
const INNER = W - 10 - 70 - 60;

type El = { type: string; key: null; props: Record<string, unknown> };
/** Minimal element builder (satori takes React-like objects; no React needed on the server). */
const h = (type: string, style: Record<string, unknown>, ...children: unknown[]): El => ({
  type,
  key: null,
  props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children },
});
const img = (src: string, style: Record<string, unknown>): El => ({ type: 'img', key: null, props: { src, style } });

/** Google Fonts as TTF (satori can't read woff2); fetched once per instance. */
let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 700 | 800 | 900; style: 'normal' }[]> | null = null;
async function font(family: string, weight: number): Promise<ArrayBuffer> {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${weight}`)).text();
  const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error(`font ${family} ${weight}`);
  return (await fetch(url)).arrayBuffer();
}
function loadFonts() {
  fonts ??= Promise.all([
    font('Barlow Condensed', 900).then((data) => ({ name: 'Barlow', data, weight: 900 as const, style: 'normal' as const })),
    font('Barlow Condensed', 800).then((data) => ({ name: 'Barlow', data, weight: 800 as const, style: 'normal' as const })),
    font('Inter', 700).then((data) => ({ name: 'Inter', data, weight: 700 as const, style: 'normal' as const })),
    font('Inter', 800).then((data) => ({ name: 'Inter', data, weight: 800 as const, style: 'normal' as const })),
  ]).catch((e) => {
    fonts = null;
    throw e;
  });
  return fonts;
}

let solUsd: { at: number; v: number | null } = { at: 0, v: null };
async function price(): Promise<number | null> {
  if (Date.now() - solUsd.at < 10 * 60_000) return solUsd.v;
  try {
    const j = (await (await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd')).json()) as { solana?: { usd?: number } };
    solUsd = { at: Date.now(), v: j.solana?.usd ?? null };
  } catch {
    solUsd = { at: Date.now(), v: solUsd.v };
  }
  return solUsd.v;
}
const usd = (v: number) => `$${v < 1000 ? v.toFixed(2) : Math.round(v).toLocaleString('en-US')}`;

function card(origin: string, w: Win | null, sol: number | null): El {
  const tag = !w ? 'PVP ON SOLANA' : w.game === 'jackpot' ? `${w.whale ? 'WHALE ' : ''}JACKPOT${w.round !== undefined ? `  #${w.round}` : ''}` : 'COINFLIP';
  const name = w ? (w.name.length > 18 ? `${w.name.slice(0, 17)}…` : w.name).toUpperCase() : '';
  const amount = w ? solText(w.amount) : '';
  const pill = !w ? 'COINFLIP BATTLES · JACKPOT WHEEL' : w.game === 'coinflip' ? `LANDED ${w.landed}` : `${chanceText(w.chance)}% CHANCE`;

  const inner = (...children: unknown[]) =>
    h(
      'div',
      { width: W, height: H, position: 'relative', backgroundColor: '#0a0808', backgroundImage:
          'radial-gradient(circle at 92% 18%, #5a0f16 0%, #21090c 34%, rgba(10,8,8,0) 72%), radial-gradient(circle at 25% 62%, rgba(58,42,10,0.33) 0%, rgba(10,8,8,0) 45%)', color: '#fff', fontFamily: 'Inter' },
      h('div', { position: 'absolute', left: 0, top: 0, width: 10, height: H, backgroundImage: `linear-gradient(180deg, ${RED}, #8d080f)` }, ''),
      h('div', { position: 'absolute', left: 80, top: 34, width: INNER, height: H - 34 - 28, flexDirection: 'column' }, ...children),
    );

  return inner(
    // top row: logo + game tag
    h(
      'div',
      { justifyContent: 'space-between', alignItems: 'center', width: INNER },
      img(`${origin}/degenwild-logo-t.png`, { height: 100, marginLeft: -6 }),
      h(
        'div',
        { padding: '10px 22px', borderRadius: 10, border: '2px solid rgba(255,48,56,0.6)', backgroundColor: 'rgba(255,48,56,0.13)', color: '#ff8a90', fontSize: 22, fontWeight: 800 },
        tag,
      ),
    ),
    w
      ? h(
          'div',
          { flexDirection: 'column', marginTop: 22 },
          h('div', { fontFamily: 'Barlow', fontWeight: 800, fontSize: 46, letterSpacing: 1 }, h('span', { color: '#fff' }, name), h('span', { color: RED, marginLeft: 16 }, 'WON')),
          h(
            'div',
            { alignItems: 'flex-end', marginTop: -6 },
            h('span', { fontFamily: 'Barlow', fontWeight: 900, fontSize: 196, lineHeight: 1, color: '#f7cf5e', textShadow: '0 0 40px rgba(245,197,66,0.45)', marginLeft: -6 }, amount),
            h('span', { fontFamily: 'Barlow', fontWeight: 800, fontSize: 64, color: '#c9a95a', marginLeft: 14, marginBottom: 22 }, 'SOL'),
            sol ? h('span', { fontSize: 34, fontWeight: 700, color: '#8e8181', marginLeft: 22, marginBottom: 30 }, `≈ ${usd((Number(w.amount) / 1e9) * sol)}`) : h('span', {}, ''),
          ),
        )
      : h(
          'div',
          { flexDirection: 'column', marginTop: 60 },
          h('span', { fontFamily: 'Barlow', fontWeight: 900, fontSize: 150, lineHeight: 1, color: '#fff' }, 'DEGENWILD'),
          h('span', { fontSize: 32, fontWeight: 700, color: '#c9b6b8', marginTop: 10 }, 'Provably fair PvP games on Solana'),
        ),
    h(
      'div',
      { marginTop: w ? 12 : 30 },
      h('div', { padding: '14px 24px', borderRadius: 12, backgroundColor: RED, fontSize: 26, fontWeight: 800, color: '#fff' }, pill),
    ),
    // footer, pushed to the bottom
    h(
      'div',
      { marginTop: 'auto', width: INNER, justifyContent: 'space-between', borderTop: '2px solid rgba(255,255,255,0.08)', paddingTop: 18 },
      h('span', { fontSize: 20, fontWeight: 800 }, 'DEGENWILD'),
      h('span', { fontSize: 18, fontWeight: 700, color: '#8e8181' }, 'PROVABLY FAIR  ·  ON SOLANA'),
    ),
  );
}

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const tx = url.searchParams.get('tx') ?? '';
  const [w, f, sol] = await Promise.all([tx ? loadWin(tx).catch(() => null) : null, loadFonts(), price()]);
  const svg = await satori(card(url.origin, w, sol) as never, { width: W, height: H, fonts: f });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
  return new Response(new Uint8Array(png), {
    headers: {
      'content-type': 'image/png',
      // A settled payout never changes: let X and the CDN keep the image. Unknown/unsettled: retry later.
      'cache-control': w ? 'public, max-age=31536000, immutable' : 'public, max-age=60',
    },
  });
}
