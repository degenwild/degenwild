// The DegenWild ape on the jackpot page (two-column layout): his body rises from behind the wheel panel and the
// Enter panel, the pointing arm comes over the wheel (its finger is the wheel's pointer, at the top) and the other
// hand grips the Enter panel's top edge. Purely visual: it reads the phase, never the game.
//
// The layers are cut from the owner's art sheet. They are placed from the real DOM (wheel + Enter panel), so the
// finger stays on the wheel's top and the hand on the panel edge at any width.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

type Phase = 'live' | 'spinning' | 'landing' | 'result';
const ART = (import.meta.env?.BASE_URL ?? '/') + 'jackpot/';

// Art-sheet pixel coordinates of the layers.
const BODY = { w: 955, handX: 840, bottom: 455, shoulder: [70, 270] as const, head: [480, 150] as const };
const GRIP = { x: 700, y: 430, w: 255 }; // the gripping hand, cut from the body below its flat bottom edge
const ARM = { w: 260, cuff: [215, 55] as const, tip: [235, 300] as const };
/** SVG wheel (viewBox 400): the fingertip touches the top segment just inside its outer edge (R_OUT = 182), above
 *  the avatars (centre radius 139, up to 23 tall), so it points at the winner without covering their avatar. */
const TIP_R = 170;

type Geo = {
  body: { x: number; y: number; w: number };
  grip: { x: number; y: number; w: number };
  arm: { x: number; y: number; w: number; rot: number; ox: number; oy: number };
  glow: { x: number; y: number; r: number };
};

function measure(wrap: HTMLElement, wheel: HTMLElement, panel: HTMLElement): Geo | null {
  const svg = wheel.querySelector('svg.jp-wheel');
  if (!svg) return null;
  const W = wrap.getBoundingClientRect();
  const sr = svg.getBoundingClientRect();
  const pr = panel.getBoundingClientRect();
  if (sr.width < 50 || pr.width < 50) return null;
  const s = sr.width / 400;
  const cx = sr.left - W.left + sr.width / 2;
  const cy = sr.top - W.top + sr.height / 2;
  const pl = pr.left - W.left;
  const pt = pr.top - W.top;
  const k = 0.8 * (sr.width / 460); // ape scale follows the wheel size

  // Body: the gripping hand sits on the panel's top edge; the body's flat bottom hides just below that edge.
  const hx = pl + Math.min(pr.width * 0.42, 240);
  const bx = hx - BODY.handX * k;
  const by = pt + 12 - BODY.bottom * k;

  // Arm: fingertip on the wheel top, rotated about the tip so the cuff swings towards the shoulder.
  const T = [cx, cy - TIP_R * s];
  const S = [bx + BODY.shoulder[0] * k, by + BODY.shoulder[1] * k];
  const dx = T[0] - S[0],
    dy = T[1] - S[1];
  const ax = ARM.tip[0] - ARM.cuff[0],
    ay = ARM.tip[1] - ARM.cuff[1];
  const sa = Math.max(0.8 * k, Math.min(1.3 * k, Math.hypot(dx, dy) / Math.hypot(ax, ay)));
  const deg = ((Math.atan2(dy, dx) - Math.atan2(ay, ax)) * 180) / Math.PI;
  const rot = Math.max(-40, Math.min(40, deg));

  return {
    body: { x: bx, y: by, w: BODY.w * k },
    grip: { x: bx + GRIP.x * k, y: by + GRIP.y * k, w: GRIP.w * k },
    arm: { x: T[0] - ARM.tip[0] * sa, y: T[1] - ARM.tip[1] * sa, w: ARM.w * sa, rot, ox: ARM.tip[0] * sa, oy: ARM.tip[1] * sa },
    glow: { x: bx + BODY.head[0] * k, y: by + BODY.head[1] * k, r: 420 * k },
  };
}

export function ApeScene(props: {
  phase: Phase;
  winColor?: string;
  heat: number;
  wheelRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLElement | null>;
}) {
  const { wheelRef, panelRef } = props;
  // Our own root: its parent (.jp-ape-wrap) is the coordinate space. (A parent's ref isn't attached yet when
  // this child's layout effect runs, so we don't take it as a prop.)
  const root = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);

  useLayoutEffect(() => {
    const wrap = root.current?.parentElement,
      wheel = wheelRef.current,
      panel = panelRef.current;
    if (!wrap || !wheel || !panel) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const g = measure(wrap, wheel, panel);
        setGeo((old) => (g && JSON.stringify(g) !== JSON.stringify(old) ? g : old));
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    ro.observe(wheel);
    ro.observe(panel);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [wheelRef, panelRef]);

  if (!geo) return <div ref={root} className="jp-ape-scene" aria-hidden="true" />;
  const px = (v: number) => `${Math.round(v * 10) / 10}px`;
  return (
    <div
      ref={root}
      className={`jp-ape-scene ${props.phase}`}
      aria-hidden="true"
      style={{ ['--win' as string]: props.winColor ?? '#ffd166', ['--jp-i' as string]: props.heat.toFixed(3) } as React.CSSProperties}
    >
      <div className="jp-ape-glow" style={{ left: px(geo.glow.x - geo.glow.r), top: px(geo.glow.y - geo.glow.r), width: px(geo.glow.r * 2), height: px(geo.glow.r * 2) }} />
      <img className="jp-ape-body" src={`${ART}jp-ape-body.webp`} alt="" draggable={false} style={{ left: px(geo.body.x), top: px(geo.body.y), width: px(geo.body.w) }} />
      <div
        className="jp-ape-arm"
        style={{ left: px(geo.arm.x), top: px(geo.arm.y), width: px(geo.arm.w), transform: `rotate(${geo.arm.rot.toFixed(2)}deg)`, transformOrigin: `${px(geo.arm.ox)} ${px(geo.arm.oy)}` }}
      >
        <img src={`${ART}jp-ape-arm.webp`} alt="" draggable={false} />
      </div>
      <img className="jp-ape-grip" src={`${ART}jp-ape-grip.webp`} alt="" draggable={false} style={{ left: px(geo.grip.x), top: px(geo.grip.y), width: px(geo.grip.w) }} />
    </div>
  );
}
