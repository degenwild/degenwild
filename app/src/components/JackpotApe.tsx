// The DegenWild ape mascot on the jackpot page: a layered 2.5D rig (body + head behind the two jackpot widgets,
// arms + hands in front of them). Purely visual: it only reads the wheel's phase, it never touches the game.
//
// Layout is measured from the real DOM (the wheel and the Enter-the-pot panel), so the pushing hand sits on the
// actual wheel rim and the other hand on the panel's top edge at any width. Arms are two-bone IK chains.
import { useEffect, useRef, type RefObject } from 'react';

type Phase = 'live' | 'spinning' | 'landing' | 'result';
type P = { x: number; y: number };

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

/** Two-bone IK: elbow position for a shoulder→hand chain. `bend` = +1 / -1 picks which side the elbow goes. */
function elbow(s: P, h: P, l1: number, l2: number, bend: number): P {
  const dx = h.x - s.x,
    dy = h.y - s.y;
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
  const a = Math.atan2(dy, dx);
  const c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const t = a + bend * Math.acos(c);
  return { x: s.x + l1 * Math.cos(t), y: s.y + l1 * Math.sin(t) };
}

/** Point on the wheel rim; angle 0 = top, clockwise in degrees (same direction the wheel spins). */
const rim = (c: P, r: number, deg: number): P => ({ x: c.x + r * Math.sin((deg * Math.PI) / 180), y: c.y - r * Math.cos((deg * Math.PI) / 180) });

const PUSH_MS = 1500; // lean in, press, drag with the rim, lift back
const REPUSH_MS = 4200; // while the wheel free-spins waiting for the result, another shove now and then

export function JackpotApe({ phase, wrapRef }: { phase: Phase; wrapRef: RefObject<HTMLDivElement | null> }) {
  const back = useRef<SVGSVGElement>(null);
  const front = useRef<SVGSVGElement>(null);
  const g = useRef<Record<string, SVGGElement | SVGLineElement | SVGPathElement | null>>({});
  const reg = (k: string) => (el: SVGGElement | SVGLineElement | SVGPathElement | null) => {
    g.current[k] = el;
  };
  const phaseRef = useRef(phase);
  const pushAt = useRef(-1e9);
  const reactAt = useRef(-1e9);

  // phase → animation cues
  useEffect(() => {
    const prev = phaseRef.current;
    phaseRef.current = phase;
    const now = performance.now();
    if (phase === 'spinning' && prev !== 'spinning') pushAt.current = now;
    if (phase === 'landing' && prev !== 'spinning' && now - pushAt.current > 3000) pushAt.current = now;
    if (phase === 'result' && prev !== 'result') reactAt.current = now;
  }, [phase]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let L: { w: number; h: number; c: P; r: number; enter: { x: number; y: number; w: number }; top: number } | null = null;

    const measure = () => {
      const wr = wrap.getBoundingClientRect();
      const wheel = wrap.querySelector('.jp-stage .jp-wheel-wrap')?.getBoundingClientRect();
      const enter = wrap.querySelector('.jp-enter')?.getBoundingClientRect();
      const stage = wrap.querySelector('.jp-stage')?.getBoundingClientRect();
      if (!wheel || !enter || !stage || wheel.width < 50) return (L = null);
      L = {
        w: wr.width,
        h: wr.height,
        c: { x: wheel.left - wr.left + wheel.width / 2, y: wheel.top - wr.top + wheel.height / 2 },
        r: (wheel.width / 2) * 0.93,
        enter: { x: enter.left - wr.left, y: enter.top - wr.top, w: enter.width },
        top: stage.top - wr.top,
      };
      for (const svg of [back.current, front.current]) {
        if (!svg) continue;
        svg.setAttribute('viewBox', `0 0 ${wr.width} ${wr.height}`);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    const remeasure = window.setInterval(measure, 1500); // pot/players changes can shift the panels

    const tf = (k: string, v: string) => g.current[k]?.setAttribute('transform', v);
    const line = (k: string, a: P, b: P) => {
      const el = g.current[k] as SVGLineElement | null;
      if (!el) return;
      el.setAttribute('x1', a.x.toFixed(1));
      el.setAttribute('y1', a.y.toFixed(1));
      el.setAttribute('x2', b.x.toFixed(1));
      el.setAttribute('y2', b.y.toFixed(1));
    };
    const deg = (a: P, b: P) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

    let raf = 0;
    let lastDev: Phase | undefined;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!L) return;
      const t = reduce ? 0 : now / 1000;
      // dev only: window.__apePhase lets a test drive the phases without a real round (stripped from prod builds)
      const dev = import.meta.env.DEV ? (window as unknown as { __apePhase?: Phase }).__apePhase : undefined;
      if (dev && dev !== lastDev) {
        if (dev === 'spinning') pushAt.current = now;
        if (dev === 'result') reactAt.current = now;
        lastDev = dev;
      }
      const ph = dev ?? phaseRef.current;
      const S = Math.max(0.7, Math.min(1.35, L.r / 175)); // ape scale follows the wheel size

      // keep shoving while the wheel free-spins
      if (ph === 'spinning' && now - pushAt.current > REPUSH_MS) pushAt.current = now;
      const pk = clamp01((now - pushAt.current) / PUSH_MS); // 0..1 through a push, 1 = done
      const pushing = pk < 1;
      // lean: in during the first 35%, hold, back out over the last 30%
      const lean = pushing ? (pk < 0.35 ? ease(pk / 0.35) : pk > 0.7 ? 1 - ease((pk - 0.7) / 0.3) : 1) : 0;
      const rk = clamp01((now - reactAt.current) / 1800);
      const reacting = ph === 'result' && rk < 1;

      // idle life
      const breath = Math.sin(t * 1.6) * 2.2 * S;
      const sway = Math.sin(t * 0.55) * 3 * S;
      const grinIdle = !reduce && Math.sin(t * 0.9) > 0.93; // a confident grin every few seconds
      const grin = grinIdle || reacting || ph === 'result';

      // body anchor: between the wheel and the enter panel, behind the widgets' top edge
      const hx = lerp(L.c.x + L.r * 0.62, L.enter.x + 40 * S, 0.5) + sway - lean * 26 * S;
      const hy = L.top - 178 * S + breath * 0.6 + lean * 34 * S;
      const shY = L.top - 62 * S + breath + lean * 30 * S;
      const shL = { x: hx - 170 * S - lean * 18 * S, y: shY }; // viewer-left shoulder (pushing arm)
      const shR = { x: hx + 170 * S, y: shY + 4 * S };

      tf('body', `translate(${hx.toFixed(1)} ${(shY + 8 * S).toFixed(1)}) rotate(${(-lean * 6).toFixed(2)}) scale(${S.toFixed(3)})`);
      const nod = reacting ? Math.sin(rk * Math.PI * 3) * 6 * (1 - rk) : 0;
      const tilt = Math.sin(t * 0.8) * 2.5 - lean * 9 + nod;
      tf('head', `translate(${hx.toFixed(1)} ${hy.toFixed(1)}) rotate(${tilt.toFixed(2)}) scale(${S.toFixed(3)})`);
      const head = g.current.head;
      if (head) head.classList.toggle('grin', grin);

      // pushing hand: rests on the rim at ~22°, presses down, rides the rim clockwise with the spin, lifts back
      const restDeg = 42;
      let handA: P;
      let press = 0;
      if (pushing) {
        const contact = rim(L.c, L.r * 0.97, restDeg + 4);
        if (pk < 0.3) {
          const k = ease(pk / 0.3);
          const lifted = rim(L.c, L.r + 34 * S, restDeg - 6);
          handA = { x: lerp(lifted.x, contact.x, k), y: lerp(lifted.y, contact.y, k) };
          press = k;
        } else if (pk < 0.72) {
          const k = ease((pk - 0.3) / 0.42);
          handA = rim(L.c, L.r * 0.97, restDeg + 4 + 62 * k); // drag along with the wheel
          press = 1;
        } else {
          const k = ease((pk - 0.72) / 0.28);
          const from = rim(L.c, L.r * 0.97, restDeg + 66);
          const to = rim(L.c, L.r + 16 * S, restDeg);
          handA = { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 50 * S };
          press = 1 - k;
        }
      } else {
        const r0 = rim(L.c, L.r + 16 * S, restDeg + Math.sin(t * 0.7) * 1.5);
        handA = { x: r0.x, y: r0.y + breath * 0.5 };
      }

      // resting hand on the enter panel's top edge (a little tap of the fingers on result)
      const tap = reacting ? Math.abs(Math.sin(rk * Math.PI * 4)) * 8 * S * (1 - rk) : 0;
      const handB = { x: L.enter.x + L.enter.w * 0.56 + sway * 0.3, y: L.enter.y + 6 * S - tap + breath * 0.3 };

      const l1 = 160 * S,
        l2 = 165 * S;
      const eA = elbow(shL, handA, l1, l2, 1);
      const eB = elbow(shR, handB, 150 * S, 150 * S, -1);
      for (const [k, s, e, h] of [
        ['A', shL, eA, handA],
        ['B', shR, eB, handB],
      ] as const) {
        line(`up${k}`, s, e);
        line(`upHi${k}`, s, e);
        line(`fo${k}`, e, h);
        line(`foHi${k}`, e, h);
        const a = deg(e, h);
        tf(`hand${k}`, `translate(${h.x.toFixed(1)} ${h.y.toFixed(1)}) rotate(${a.toFixed(1)}) scale(${S.toFixed(3)})`);
        const wrist = { x: lerp(e.x, h.x, 0.8), y: lerp(e.y, h.y, 0.8) };
        const bi = { x: lerp(s.x, e.x, 0.5), y: lerp(s.y, e.y, 0.5) };
        tf(`bicep${k}`, `translate(${bi.x.toFixed(1)} ${bi.y.toFixed(1)}) rotate(${deg(s, e).toFixed(1)}) scale(${S.toFixed(3)})`);
        const fm = { x: lerp(e.x, h.x, 0.38), y: lerp(e.y, h.y, 0.38) };
        tf(`fore${k}`, `translate(${fm.x.toFixed(1)} ${fm.y.toFixed(1)}) rotate(${a.toFixed(1)}) scale(${S.toFixed(3)})`);
        tf(`cuff${k}`, `translate(${wrist.x.toFixed(1)} ${wrist.y.toFixed(1)}) rotate(${a.toFixed(1)}) scale(${S.toFixed(3)})`);
      }
      const hA = g.current.handA;
      if (hA) hA.classList.toggle('press', press > 0.5);
      for (const el of [back.current, front.current]) el?.style.setProperty('--ape-s', S.toFixed(3));
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.clearInterval(remeasure);
    };
  }, [wrapRef]);

  return (
    <>
      {/* behind the widgets: torso + head */}
      <svg ref={back} className="jp-ape jp-ape-back" aria-hidden="true">
        <ApeDefs />
        <g ref={reg('body')}>
          <Torso />
        </g>
        <g ref={reg('head')} className="ape-head">
          <Head />
        </g>
      </svg>
      {/* in front of the widgets: arms + hands (never catches clicks) */}
      <svg ref={front} className="jp-ape jp-ape-front" aria-hidden="true">
        <ApeDefs id="f" />
        {(['A', 'B'] as const).map((k) => (
          <g key={k}>
            <line ref={reg(`up${k}`)} className="ape-sleeve" />
            <line ref={reg(`upHi${k}`)} className="ape-sleeve-hi" />
            <line ref={reg(`fo${k}`)} className="ape-forearm" />
            <line ref={reg(`foHi${k}`)} className="ape-forearm-hi" />
            <g ref={reg(`bicep${k}`)}>
              <Bicep />
            </g>
            <g ref={reg(`fore${k}`)}>
              <Forearm />
            </g>
            <g ref={reg(`cuff${k}`)}>{k === 'A' ? <Watch /> : <Cuff />}</g>
            <g ref={reg(`hand${k}`)} className="ape-hand">
              {k === 'A' ? <PushHand /> : <RestHand />}
            </g>
          </g>
        ))}
      </svg>
    </>
  );
}

// ---------------------------------------------------------------- artwork (local coords, scale 1 ≈ wheel radius 205px)

function ApeDefs({ id = 'b' }: { id?: string }) {
  return (
    <defs>
      <radialGradient id={`ape-fur-${id}`} cx="45%" cy="35%" r="70%">
        <stop offset="0" stopColor="#7a5236" />
        <stop offset=".55" stopColor="#4a2e1c" />
        <stop offset="1" stopColor="#24150c" />
      </radialGradient>
      <radialGradient id={`ape-skin-${id}`} cx="45%" cy="30%" r="75%">
        <stop offset="0" stopColor="#f6dcb8" />
        <stop offset=".6" stopColor="#dcb48a" />
        <stop offset="1" stopColor="#a9805a" />
      </radialGradient>
      <linearGradient id={`ape-lens-${id}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ff6a4a" />
        <stop offset=".45" stopColor="#e3141c" />
        <stop offset="1" stopColor="#5a0206" />
      </linearGradient>
      <linearGradient id={`ape-cap-${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#3a3434" />
        <stop offset="1" stopColor="#0b0909" />
      </linearGradient>
      <linearGradient id={`ape-hood-${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#2a2222" />
        <stop offset="1" stopColor="#0a0808" />
      </linearGradient>
      <linearGradient id={`ape-gold-${id}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff3b8" />
        <stop offset=".35" stopColor="#f5c542" />
        <stop offset=".7" stopColor="#b9821c" />
        <stop offset="1" stopColor="#fbe08a" />
      </linearGradient>
    </defs>
  );
}

/** Shoulders + hoodie + gold chain. Origin = between the shoulders; everything below ~y 60 sits behind the widgets. */
function Torso() {
  const chain = Array.from({ length: 15 }, (_, i) => {
    const t = (i / 14) * Math.PI;
    return { x: Math.cos(t) * 92, y: -40 + Math.sin(t) * 88, r: -((t * 180) / Math.PI) + 90 };
  });
  return (
    <g>
      {/* hood behind the neck */}
      <path d="M-120 -40 C -110 -120, 110 -120, 120 -40 Z" fill="url(#ape-hood-b)" stroke="#ff2a2a55" strokeWidth="3" />
      {/* shoulders / chest */}
      <path
        d="M-215 40 C -215 -30, -160 -62, -95 -66 C -40 -70, 40 -70, 95 -66 C 160 -62, 215 -30, 215 40 L 230 260 L -230 260 Z"
        fill="url(#ape-hood-b)"
        stroke="#0a0606"
        strokeWidth="4"
      />
      {/* red rim light on the shoulders */}
      <path d="M-212 30 C -210 -28, -158 -58, -96 -63" fill="none" stroke="#ff2b2b" strokeWidth="5" strokeLinecap="round" opacity=".85" />
      <path d="M212 30 C 210 -28, 158 -58, 96 -63" fill="none" stroke="#ff2b2b" strokeWidth="5" strokeLinecap="round" opacity=".85" />
      {/* hoodie red stripes + zip */}
      <path d="M-60 -60 L -40 260 M60 -60 L 40 260" stroke="#c4161f" strokeWidth="9" />
      <path d="M0 -55 L 0 260" stroke="#1d1717" strokeWidth="5" />
      {/* fur at the neck */}
      <path d="M-70 -70 L -55 -48 L -38 -66 L -20 -44 L 0 -64 L 20 -44 L 38 -66 L 55 -48 L 70 -70 Z" fill="url(#ape-fur-b)" />
      {/* gold cuban chain + crown pendant */}
      {chain.map((c, i) => (
        <ellipse key={i} cx={c.x} cy={c.y} rx="13" ry="8.5" transform={`rotate(${c.r} ${c.x} ${c.y})`} fill="url(#ape-gold-b)" stroke="#6b4808" strokeWidth="2" />
      ))}
      <path d="M-18 52 L -13 34 L -4 44 L 0 30 L 4 44 L 13 34 L 18 52 Z" fill="url(#ape-gold-b)" stroke="#6b4808" strokeWidth="2.5" strokeLinejoin="round" />
    </g>
  );
}

/** Head: fur, ears, beige muzzle, red shades, backwards black cap with red band + crown. Origin = head centre. */
function Head() {
  return (
    <g>
      {/* ears */}
      <circle cx="-122" cy="10" r="34" fill="url(#ape-fur-b)" />
      <circle cx="-122" cy="12" r="19" fill="#c98f66" />
      <circle cx="122" cy="10" r="34" fill="url(#ape-fur-b)" />
      <circle cx="122" cy="12" r="19" fill="#c98f66" />
      {/* skull + cheek fur tufts */}
      <path
        d="M-112 -10 C -118 -80, -70 -118, 0 -118 C 70 -118, 118 -80, 112 -10 L 124 18 L 108 22 L 116 48 L 96 50 C 80 92, 40 112, 0 112 C -40 112, -80 92, -96 50 L -116 48 L -108 22 L -124 18 Z"
        fill="url(#ape-fur-b)"
        stroke="#140b06"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* brow ridge */}
      <path d="M-92 -22 C -60 -42, 60 -42, 92 -22 L 88 -8 C 50 -24, -50 -24, -88 -8 Z" fill="#2a190e" />
      {/* muzzle */}
      <path d="M-86 30 C -90 -4, -40 -6, 0 4 C 40 -6, 90 -4, 86 30 C 84 84, 46 104, 0 104 C -46 104, -84 84, -86 30 Z" fill="url(#ape-skin-b)" stroke="#5a3a22" strokeWidth="3" />
      {/* nostrils */}
      <ellipse cx="-14" cy="34" rx="7" ry="5" fill="#3a2214" />
      <ellipse cx="14" cy="34" rx="7" ry="5" fill="#3a2214" />
      {/* smirk (idle) */}
      <path className="ape-smirk" d="M-46 62 C -20 80, 22 80, 52 56" fill="none" stroke="#2a160c" strokeWidth="6" strokeLinecap="round" />
      {/* toothy grin (shown now and then + on results) */}
      <g className="ape-grin">
        <path d="M-58 54 C -30 96, 34 96, 62 50 C 34 66, -30 68, -58 54 Z" fill="#2a0c0c" stroke="#2a160c" strokeWidth="4" strokeLinejoin="round" />
        <path d="M-50 57 C -24 70, 28 70, 56 54 L 52 66 C 26 78, -24 78, -46 68 Z" fill="#fff8ee" />
        <path d="M-30 64 L -30 74 M-10 67 L -10 77 M10 67 L 10 77 M30 64 L 30 74" stroke="#cbbba5" strokeWidth="2" />
      </g>
      {/* shades: black frame + reflective red lenses */}
      <path d="M-108 -14 L 108 -14 L 104 -4 L -104 -4 Z" fill="#0b0909" />
      <path d="M-100 -10 L -10 -10 C -10 22, -24 34, -54 34 C -86 34, -98 20, -100 -10 Z" fill="url(#ape-lens-b)" stroke="#0b0909" strokeWidth="7" strokeLinejoin="round" />
      <path d="M10 -10 L 100 -10 C 98 20, 86 34, 54 34 C 24 34, 10 22, 10 -10 Z" fill="url(#ape-lens-b)" stroke="#0b0909" strokeWidth="7" strokeLinejoin="round" />
      <path d="M-10 -8 L 10 -8" stroke="#0b0909" strokeWidth="8" />
      <path d="M-84 -4 L -48 -4 L -74 26 Z M24 -4 L 58 -4 L 34 26 Z" fill="#ffffff" opacity=".28" />
      <path d="M-40 -4 L -30 -4 L -52 26 L -60 26 Z M66 -4 L 74 -4 L 54 26 L 46 26 Z" fill="#ffffff" opacity=".18" />
      {/* backwards cap: dome, red band at the front, brim to the back, red crown */}
      <path d="M-104 -44 C -104 -118, -50 -150, 6 -150 C 62 -150, 108 -118, 106 -44 C 60 -56, -60 -56, -104 -44 Z" fill="url(#ape-cap-b)" stroke="#000" strokeWidth="4" />
      <path d="M58 -128 L 132 -168 C 146 -174, 156 -160, 146 -150 L 96 -100 Z" fill="#141010" stroke="#000" strokeWidth="4" strokeLinejoin="round" />
      <path d="M-104 -46 C -60 -60, 60 -60, 106 -46 L 104 -30 C 60 -42, -60 -42, -102 -30 Z" fill="#d41a24" stroke="#000" strokeWidth="3" />
      <path d="M-40 -40 L -34 -46 L -28 -40 L -22 -46 L -16 -40" fill="none" stroke="#111" strokeWidth="3" />
      <path d="M-62 -78 L -58 -104 L -46 -90 L -38 -110 L -30 -90 L -18 -104 L -14 -78 Z" fill="none" stroke="#e3262f" strokeWidth="6" strokeLinejoin="round" />
      <path d="M-70 -122 C -40 -140, 20 -142, 60 -128" fill="none" stroke="#ffffff22" strokeWidth="6" strokeLinecap="round" />
      {/* red rim light */}
      <path d="M112 -10 L 124 18 L 108 22 L 116 48 L 96 50" fill="none" stroke="#ff2b2b" strokeWidth="4" opacity=".8" />
    </g>
  );
}

/** Pushing hand, pointing along +x (rotated to the forearm). */
function PushHand() {
  return (
    <g>
      <ellipse cx="0" cy="0" rx="40" ry="34" fill="url(#ape-fur-f)" stroke="#140b06" strokeWidth="3" />
      {[-22, -7, 8, 23].map((y, i) => (
        <g key={i}>
          <rect className="ape-finger" x="22" y={y - 7} width="44" height="15" rx="7.5" fill="url(#ape-skin-f)" stroke="#5a3a22" strokeWidth="2.5" />
          <path d={`M46 ${y - 6} L 46 ${y + 7}`} stroke="#8a6040" strokeWidth="2" />
        </g>
      ))}
      <rect x="-8" y="26" width="34" height="15" rx="7.5" transform="rotate(30 -8 26)" fill="url(#ape-skin-f)" stroke="#5a3a22" strokeWidth="2.5" />
    </g>
  );
}

/** Resting hand: fingers curled over the top edge of the Enter-the-pot panel. */
function RestHand() {
  return (
    <g>
      <ellipse cx="-6" cy="0" rx="38" ry="32" fill="url(#ape-fur-f)" stroke="#140b06" strokeWidth="3" />
      {[-21, -7, 7, 21].map((y, i) => (
        <path
          key={i}
          d={`M18 ${y - 7} C 40 ${y - 8}, 48 ${y - 2}, 48 ${y + 6} C 48 ${y + 12}, 40 ${y + 9}, 34 ${y + 7} L 18 ${y + 7} Z`}
          fill="url(#ape-skin-f)"
          stroke="#5a3a22"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      ))}
    </g>
  );
}

/** Gold watch on the pushing wrist. */
function Watch() {
  return (
    <g>
      <rect x="-14" y="-34" width="28" height="68" rx="9" fill="url(#ape-gold-f)" stroke="#6b4808" strokeWidth="3" />
      <circle cx="0" cy="0" r="17" fill="#141010" stroke="url(#ape-gold-f)" strokeWidth="5" />
      <path d="M0 0 L 0 -10 M0 0 L 7 4" stroke="#f5c542" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  );
}

/** Red hoodie cuff on the resting wrist. */
function Cuff() {
  return <rect x="-12" y="-33" width="24" height="66" rx="8" fill="#c4161f" stroke="#3a0608" strokeWidth="3" />;
}

/** Sleeve over a bulging bicep (drawn along the upper arm, +x = toward the elbow). */
function Bicep() {
  return (
    <g>
      <ellipse cx="0" cy="-4" rx="92" ry="50" fill="url(#ape-hood-f)" stroke="#000" strokeWidth="3" />
      <path d="M-70 -30 C -20 -50, 30 -50, 78 -26" fill="none" stroke="#d41a24" strokeWidth="9" strokeLinecap="round" />
      <path d="M-60 26 C -10 40, 40 40, 76 22" fill="none" stroke="#ff2b2b" strokeWidth="4" strokeLinecap="round" opacity=".55" />
    </g>
  );
}

/** Hairy muscular forearm (+x = toward the hand). */
function Forearm() {
  return (
    <g>
      <path
        d="M-70 -30 C -30 -46, 30 -40, 64 -22 L 60 22 C 30 40, -30 46, -70 30 Z"
        fill="url(#ape-fur-f)"
        stroke="#140b06"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M-50 -30 L -40 -40 L -30 -30 L -18 -42 L -6 -30 L 6 -40 L 18 -30" fill="none" stroke="#7a5236" strokeWidth="3" />
      <path d="M-56 10 C -20 22, 20 20, 50 8" fill="none" stroke="#24150c" strokeWidth="4" opacity=".7" />
    </g>
  );
}
