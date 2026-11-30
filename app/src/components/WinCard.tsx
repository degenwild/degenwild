import { useEffect, useRef, useState } from 'react';
import { fmtSol } from '../format';
import { fmtUsd, useSolPrice } from '../price';

export type WinCardData = {
  game: 'coinflip' | 'jackpot';
  name: string;
  /** Pot won, before fees (same number the feeds show). */
  amount: bigint;
  /** Winner's chance in percent, e.g. 8 or 50. */
  chance: number;
  /** Jackpot round number. */
  round?: bigint;
  /** Coinflip: the side the coin landed on. */
  landed?: 'HEADS' | 'TAILS';
  /** SOL price in USD, for the "≈ $…" line under the amount. */
  solUsd?: number;
  /** Payout transaction: when known, "Post on X" links the share page (/w/<tx>) and X shows the card itself. */
  tx?: string;
};

const W = 1200;
const H = 675;
const RED = '#ff3038';
const LOGO = `${import.meta.env.BASE_URL}degenwild-logo-t.png`;

const chanceText = (c: number) => (c < 1 ? c.toFixed(2) : c < 10 ? c.toFixed(2) : c.toFixed(1)).replace(/\.0+$/, '');
const amountText = (l: bigint) => fmtSol(l, 2);

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Draws the share card (1200×675, X's large-image size) and returns it as a PNG blob. */
export async function renderWinCard(d: WinCardData): Promise<Blob> {
  await Promise.all([
    document.fonts.load("900 200px 'Barlow Condensed'"),
    document.fonts.load("800 40px 'Barlow Condensed'"),
    document.fonts.load("700 24px Inter"),
    document.fonts.load("800 20px Inter"),
  ]).catch(() => undefined);
  const logo = await loadImage(LOGO);

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;

  // background: near-black with a red glow from the right and a darker floor
  g.fillStyle = '#0a0808';
  g.fillRect(0, 0, W, H);
  let rg = g.createRadialGradient(W * 0.92, H * 0.18, 10, W * 0.92, H * 0.18, W * 0.75);
  rg.addColorStop(0, '#5a0f16');
  rg.addColorStop(0.45, '#21090c');
  rg.addColorStop(1, '#0a080800');
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);
  rg = g.createRadialGradient(W * 0.25, H * 0.62, 10, W * 0.25, H * 0.62, 520);
  rg.addColorStop(0, '#3a2a0a55');
  rg.addColorStop(1, '#0a080800');
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);

  // faint diagonal hatching on the right, like the site's hero panels
  g.save();
  g.beginPath();
  g.rect(W * 0.55, 0, W * 0.45, H);
  g.clip();
  g.strokeStyle = '#ffffff08';
  g.lineWidth = 2;
  for (let x = -H; x < W; x += 22) {
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x + H, 0);
    g.stroke();
  }
  g.restore();

  // red edge bar + thin frame
  const bar = g.createLinearGradient(0, 0, 0, H);
  bar.addColorStop(0, RED);
  bar.addColorStop(1, '#8d080f');
  g.fillStyle = bar;
  g.fillRect(0, 0, 10, H);
  g.strokeStyle = '#ff303833';
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);

  const L = 70;

  // logo top-left
  if (logo) {
    const lh = 104;
    const lw = (logo.width / logo.height) * lh;
    g.drawImage(logo, L - 6, 40, lw, lh);
  } else {
    g.fillStyle = '#fff';
    g.font = "900 64px 'Barlow Condensed'";
    g.fillText('DEGENWILD', L, 110);
  }

  // game tag top-right
  const tag = d.game === 'jackpot' ? `JACKPOT${d.round !== undefined ? `  #${d.round}` : ''}` : 'COINFLIP';
  g.font = "800 22px Inter";
  const tw = g.measureText(tag).width + 44;
  roundRect(g, W - 60 - tw, 62, tw, 48, 10);
  g.fillStyle = '#ff303822';
  g.fill();
  g.strokeStyle = '#ff303899';
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#ff8a90';
  g.textBaseline = 'middle';
  g.fillText(tag, W - 60 - tw + 22, 87);
  g.textBaseline = 'alphabetic';

  // name + WON
  g.font = "800 46px 'Barlow Condensed'";
  const nm = d.name.length > 18 ? `${d.name.slice(0, 17)}…` : d.name;
  g.fillStyle = '#fff';
  g.fillText(nm.toUpperCase(), L, 262);
  const nw = g.measureText(nm.toUpperCase()).width;
  g.fillStyle = RED;
  g.fillText('  WON', L + nw, 262);

  // the amount, big and gold
  const amt = amountText(d.amount);
  g.font = "900 220px 'Barlow Condensed'";
  g.save();
  g.shadowColor = '#f5c54266';
  g.shadowBlur = 50;
  const ag = g.createLinearGradient(0, 290, 0, 470);
  ag.addColorStop(0, '#ffe39a');
  ag.addColorStop(1, '#f0b53a');
  g.fillStyle = ag;
  g.fillText(amt, L - 6, 460);
  g.restore();
  const aw = g.measureText(amt).width;
  g.font = "800 64px 'Barlow Condensed'";
  g.fillStyle = '#c9a95a';
  g.fillText('SOL', L + aw + 14, 460);
  const sw = g.measureText('SOL').width;
  if (d.solUsd) {
    const usd = fmtUsd((Number(d.amount) / 1e9) * d.solUsd);
    g.font = "700 34px Inter";
    g.fillStyle = '#8e8181';
    g.fillText(`≈ ${usd}`, L + aw + 14 + sw + 22, 460);
  }

  // chance pill (jackpot) or landed side (coinflip)
  const ch = d.game === 'coinflip' ? `LANDED ${d.landed ?? 'HEADS'}` : `${chanceText(d.chance)}% CHANCE`;
  g.font = "800 26px Inter";
  const cw = g.measureText(ch).width + 48;
  roundRect(g, L, 505, cw, 58, 12);
  g.fillStyle = RED;
  g.fill();
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(ch, L + 24, 535);
  g.textBaseline = 'alphabetic';

  // footer
  g.fillStyle = '#ffffff14';
  g.fillRect(L, 600, W - L - 60, 2);
  g.font = "800 20px Inter";
  g.fillStyle = '#fff';
  g.fillText('DEGENWILD', L, 640);
  g.font = "700 18px Inter";
  g.fillStyle = '#8e8181';
  const right = 'PROVABLY FAIR  ·  ON SOLANA';
  g.fillText(right, W - 60 - g.measureText(right).width, 640);

  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'));
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function postText(d: WinCardData) {
  const amt = amountText(d.amount);
  return d.game === 'jackpot'
    ? `hit the DegenWild jackpot for ${amt} SOL on a ${chanceText(d.chance)}% chance`
    : `won ${amt} SOL on a coinflip battle at DegenWild`;
}
/** Share page for this win: X reads its card tags and shows the win card under the post (server/win.ts). */
const shareUrl = (d: WinCardData) => (d.tx ? `${location.origin}/w/${d.tx}` : null);
/**
 * Post text when the share page carries the card. X hides the link it turns into the card, so the site name is
 * written out ("at degenwild.app", which X links too) and the share link goes last, on its own line.
 */
function postTextWithLink(d: WinCardData, url: string) {
  const amt = amountText(d.amount);
  const site = location.hostname.replace(/^www\./, '');
  const line = d.game === 'jackpot' ? `hit the jackpot for ${amt} SOL on a ${chanceText(d.chance)}% chance at ${site}` : `won ${amt} SOL on a coinflip battle at ${site}`;
  return `${line}\n\n${url}`;
}

/** "Share win" button that opens the card preview with Post on X / Copy / Download. */
export function ShareWin({ data, className = '' }: { data: WinCardData; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`share-win-btn ${className}`} onClick={() => setOpen(true)}>
        <XLogo /> Share win
      </button>
      {open && <ShareDialog data={data} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ data: raw, onClose }: { data: WinCardData; onClose: () => void }) {
  const price = useSolPrice();
  const data: WinCardData = { ...raw, solUsd: raw.solUsd ?? price?.usd };
  const dialog = useRef<HTMLDialogElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    let u = '';
    let alive = true;
    renderWinCard(data)
      .then((b) => {
        if (!alive) return;
        u = URL.createObjectURL(b);
        setBlob(b);
        setUrl(u);
      })
      .catch(() => setNote('Could not draw the card in this browser.'));
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
    // redraw once the SOL price comes in, so the USD value shows up
  }, [data.solUsd]); // eslint-disable-line react-hooks/exhaustive-deps

  const file = () => `degenwild-win-${data.game}${data.round !== undefined ? `-${data.round}` : ''}.png`;
  const download = () => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = file();
    a.click();
  };
  const copy = async (): Promise<boolean> => {
    if (!blob || !('ClipboardItem' in window) || !navigator.clipboard?.write) return false;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  };
  const post = async () => {
    const link = shareUrl(data);
    // Phones: the share sheet can hand the image straight to the X app.
    const f = blob ? new File([blob], file(), { type: 'image/png' }) : null;
    if (f && navigator.canShare?.({ files: [f] }) && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
      try {
        await navigator.share({ files: [f], text: link ? postTextWithLink(data, link) : postText(data) });
        return;
      } catch {
        /* cancelled: fall through to the web intent */
      }
    }
    // The payout is known: link the share page, X shows the card under the post by itself.
    if (link) {
      setNote('X shows your win card under the post.');
      window.open(`https://x.com/intent/post?text=${encodeURIComponent(postTextWithLink(data, link))}`, '_blank', 'noopener,noreferrer');
      return;
    }
    // Desktop: X's web intent can't take an image, so put it on the clipboard first.
    const copied = await copy();
    if (!copied) download();
    setNote(copied ? 'Card copied. Paste it into the post with Ctrl+V / ⌘V.' : 'Card downloaded. Attach it to the post.');
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(postText(data))}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <dialog ref={dialog} className="share-dialog" onClose={onClose} aria-label="Share your win">
      <button className="match-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <div className="share-kicker">SHARE YOUR WIN</div>
      <div className="share-preview">{url ? <img src={url} alt="Your win card" /> : <div className="share-loading">Drawing your card…</div>}</div>
      <div className="share-actions">
        <button className="primary-btn" disabled={!blob} onClick={post}>
          <XLogo /> Post on X
        </button>
        <button
          className="ghost-btn"
          disabled={!blob}
          onClick={async () => setNote((await copy()) ? 'Card copied to your clipboard.' : 'Copy is blocked here: use Download.')}
        >
          Copy image
        </button>
        <button className="ghost-btn" disabled={!blob} onClick={download}>
          Download
        </button>
      </div>
      <p className="share-note" aria-live="polite">
        {note}
      </p>
    </dialog>
  );
}

function XLogo() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor">
      <path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.8-6.3L6.4 22H3.3l7.3-8.3L1 2h6.3l4.4 5.8zm-1.1 18h1.7L6.3 3.9H4.5z" />
    </svg>
  );
}
