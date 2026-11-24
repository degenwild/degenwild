import { useEffect, useRef, useState } from 'react';
import { SITE_URL } from '../config';
import { fmtSol } from '../format';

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

  // right side. Jackpot: an odds gauge (ring with the winner's slice lit red around a gold coin).
  // Coinflip is always 50/50, so it shows the coin itself, on the side it landed.
  if (d.game === 'coinflip') drawCoin(g, 935, 360, d.landed === 'TAILS');
  else {
    const cx = 935;
    const cy = 370;
    const r = 165;
    const frac = Math.max(0.01, Math.min(1, d.chance / 100));
    const a0 = -Math.PI / 2;
    g.save();
    g.shadowColor = '#ff303855';
    g.shadowBlur = 60;
    g.beginPath();
    g.arc(cx, cy, r + 26, 0, Math.PI * 2);
    g.fillStyle = '#120b0b';
    g.fill();
    g.restore();
    g.lineCap = 'butt';
    g.lineWidth = 30;
    g.strokeStyle = '#2a1416';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
    // tick marks around the track
    g.strokeStyle = '#ffffff10';
    g.lineWidth = 2;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * (r - 15), cy + Math.sin(a) * (r - 15));
      g.lineTo(cx + Math.cos(a) * (r + 15), cy + Math.sin(a) * (r + 15));
      g.stroke();
    }
    g.save();
    g.shadowColor = RED;
    g.shadowBlur = 24;
    g.strokeStyle = RED;
    g.lineWidth = 30;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, r, a0, a0 + frac * Math.PI * 2);
    g.stroke();
    g.restore();
    // gold coin
    const cg = g.createRadialGradient(cx - 40, cy - 50, 10, cx, cy, 120);
    cg.addColorStop(0, '#ffe7a6');
    cg.addColorStop(0.55, '#e9a92e');
    cg.addColorStop(1, '#8a5a12');
    g.save();
    g.shadowColor = '#f5c54266';
    g.shadowBlur = 40;
    g.beginPath();
    g.arc(cx, cy, 118, 0, Math.PI * 2);
    g.fillStyle = cg;
    g.fill();
    g.restore();
    g.lineWidth = 5;
    g.strokeStyle = '#fff1c466';
    g.beginPath();
    g.arc(cx, cy, 102, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#3a2405';
    g.textAlign = 'center';
    g.font = "900 78px 'Barlow Condensed'";
    g.fillText(`${chanceText(d.chance)}%`, cx, cy + 22);
    g.font = "800 18px Inter";
    g.fillText('ODDS', cx, cy + 52);
    g.textAlign = 'left';
  }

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
  if (d.game === 'coinflip') {
    g.font = "700 24px Inter";
    g.fillStyle = '#b9a8a8';
    g.fillText('Double or nothing', L + cw + 22, 535);
  }
  g.textBaseline = 'alphabetic';

  // footer
  g.fillStyle = '#ffffff14';
  g.fillRect(L, 600, W - L - 60, 2);
  g.font = "800 20px Inter";
  g.fillStyle = '#fff';
  g.fillText(SITE_URL.replace(/^https?:\/\//, '').toUpperCase(), L, 640);
  g.font = "700 18px Inter";
  g.fillStyle = '#8e8181';
  const right = 'PROVABLY FAIR  ·  ON SOLANA';
  g.fillText(right, W - 60 - g.measureText(right).width, 640);

  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'));
}

/** A big coin seen slightly from above: thick edge, ridged rim, H or T in the middle. Gold heads, silver tails. */
function drawCoin(g: CanvasRenderingContext2D, cx: number, cy: number, tails: boolean) {
  const R = 168;
  const sy = 0.9; // slight tilt
  const edge = 26;
  const pal = tails
    ? { hi: '#f4f6fa', mid: '#b9c0cc', lo: '#5f6672', edgeTop: '#9aa1ad', edgeBot: '#3d424b', ink: '#2b2f36', glow: '#cfd6e266' }
    : { hi: '#ffe7a6', mid: '#e9a92e', lo: '#8a5a12', edgeTop: '#c98a1c', edgeBot: '#5a3a08', ink: '#3a2405', glow: '#f5c54277' };

  // red halo behind the coin
  g.save();
  const halo = g.createRadialGradient(cx, cy, 40, cx, cy, R + 120);
  halo.addColorStop(0, '#ff303840');
  halo.addColorStop(1, '#ff303800');
  g.fillStyle = halo;
  g.fillRect(cx - R - 140, cy - R - 140, (R + 140) * 2, (R + 140) * 2);
  g.restore();

  g.save();
  g.translate(cx, cy);
  g.scale(1, sy);
  // edge (the coin's thickness), drawn as a stack under the face
  const eg = g.createLinearGradient(-R, 0, R, 0);
  eg.addColorStop(0, pal.edgeBot);
  eg.addColorStop(0.5, pal.edgeTop);
  eg.addColorStop(1, pal.edgeBot);
  g.fillStyle = eg;
  g.beginPath();
  g.ellipse(0, edge / sy, R, R, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(-R, 0, R * 2, edge / sy);
  // edge reeding
  g.strokeStyle = '#00000033';
  g.lineWidth = 2;
  for (let i = -R + 6; i < R; i += 9) {
    const y0 = Math.sqrt(Math.max(0, R * R - i * i));
    g.beginPath();
    g.moveTo(i, y0);
    g.lineTo(i, y0 + edge / sy);
    g.stroke();
  }
  // face
  g.save();
  g.shadowColor = pal.glow;
  g.shadowBlur = 50;
  const fg = g.createRadialGradient(-R * 0.35, -R * 0.4, 10, 0, 0, R);
  fg.addColorStop(0, pal.hi);
  fg.addColorStop(0.55, pal.mid);
  fg.addColorStop(1, pal.lo);
  g.fillStyle = fg;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // ridged rim
  g.strokeStyle = '#ffffff30';
  g.lineWidth = 3;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    g.beginPath();
    g.moveTo(Math.cos(a) * (R - 6), Math.sin(a) * (R - 6));
    g.lineTo(Math.cos(a) * (R - 20), Math.sin(a) * (R - 20));
    g.stroke();
  }
  g.lineWidth = 4;
  g.strokeStyle = '#00000030';
  g.beginPath();
  g.arc(0, 0, R - 24, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = '#ffffff40';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, R - 30, 0, Math.PI * 2);
  g.stroke();
  // shine
  const sh = g.createLinearGradient(-R, -R, R * 0.3, R * 0.3);
  sh.addColorStop(0, '#ffffff00');
  sh.addColorStop(0.45, '#ffffff38');
  sh.addColorStop(0.55, '#ffffff00');
  g.fillStyle = sh;
  g.beginPath();
  g.arc(0, 0, R - 26, 0, Math.PI * 2);
  g.fill();
  // letter, embossed
  g.textAlign = 'center';
  g.font = "900 190px 'Barlow Condensed'";
  g.fillStyle = '#ffffff55';
  g.fillText(tails ? 'T' : 'H', 2, 66);
  g.fillStyle = pal.ink;
  g.fillText(tails ? 'T' : 'H', 0, 62);
  g.font = "800 20px Inter";
  g.fillText(tails ? 'TAILS' : 'HEADS', 0, 104);
  g.textAlign = 'left';
  g.restore();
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
    ? `hit the DegenWild jackpot for ${amt} SOL on a ${chanceText(d.chance)}% chance\n\n${SITE_URL}`
    : `won ${amt} SOL on a coinflip at DegenWild\n\n${SITE_URL}`;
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

function ShareDialog({ data, onClose }: { data: WinCardData; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    let u = '';
    renderWinCard(data)
      .then((b) => {
        u = URL.createObjectURL(b);
        setBlob(b);
        setUrl(u);
      })
      .catch(() => setNote('Could not draw the card in this browser.'));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
    // Phones: the share sheet can hand the image straight to the X app.
    const f = blob ? new File([blob], file(), { type: 'image/png' }) : null;
    if (f && navigator.canShare?.({ files: [f] }) && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
      try {
        await navigator.share({ files: [f], text: postText(data) });
        return;
      } catch {
        /* cancelled: fall through to the web intent */
      }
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
