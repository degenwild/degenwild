// Shared motion-graphics pieces: text slams, sparks, smoke, flashes, the 3D coin, the logo.
import React from 'react';
import { AbsoluteFill, Img, interpolate, Easing, random, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont } from '@remotion/google-fonts/BarlowCondensed';

export const { fontFamily: BARLOW } = loadFont('italic', { weights: ['800', '900'] });
loadFont('normal', { weights: ['600', '700', '800'] });

export const FPS = 60;
export const RED = '#ff2a32';
export const RED_DEEP = '#b3000a';
export const GOLD = '#f6c544';
export const WHITE = '#f6f4f2';
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const easeOut = Easing.out(Easing.cubic);
export const easeInOut = Easing.inOut(Easing.cubic);
export const F = (s: number) => Math.round(s * FPS);

export const useT = () => useCurrentFrame() / FPS;
export const useLayout = () => {
  const { width, height } = useVideoConfig();
  return { W: width, H: height, vert: height > width };
};

/** Decaying camera shake from a list of impact times (s). */
export const shakeAt = (t: number, hits: number[], amp = 16, decay = 7) => {
  let x = 0, y = 0, r = 0;
  for (const h of hits) {
    const d = t - h;
    if (d < 0 || d > 0.6) continue;
    const k = amp * Math.exp(-d * decay);
    const fr = Math.round(t * FPS);
    x += (random(`sx${h}${fr}`) - 0.5) * 2 * k;
    y += (random(`sy${h}${fr}`) - 0.5) * 2 * k;
    r += (random(`sr${h}${fr}`) - 0.5) * 0.12 * k;
  }
  return `translate(${x}px, ${y}px) rotate(${r}deg)`;
};

/** Full-frame flash (white or coloured) decaying after `at`. */
export const Flash: React.FC<{ at: number; dur?: number; color?: string; peak?: number }> = ({ at, dur = 0.22, color = '#fff', peak = 0.9 }) => {
  const t = useT();
  const o = interpolate(t, [at - 0.001, at, at + dur], [0, peak, 0], { ...clamp, easing: Easing.out(Easing.quad) });
  if (o <= 0) return null;
  return <AbsoluteFill style={{ background: color, opacity: o, mixBlendMode: 'screen', pointerEvents: 'none' }} />;
};

/** Expanding ring from the centre (or x,y). */
export const Shockwave: React.FC<{ at: number; x?: number; y?: number; color?: string; max?: number; dur?: number }> = ({ at, x, y, color = RED, max = 2200, dur = 0.55 }) => {
  const t = useT();
  const { W, H } = useLayout();
  const p = (t - at) / dur;
  if (p < 0 || p > 1) return null;
  const e = easeOut(p);
  const d = 80 + e * max;
  return (
    <div
      style={{
        position: 'absolute', left: (x ?? W / 2) - d / 2, top: (y ?? H / 2) - d / 2, width: d, height: d, borderRadius: '50%',
        border: `${Math.max(2, 26 * (1 - p))}px solid ${color}`, opacity: 1 - p, boxShadow: `0 0 80px ${color}, inset 0 0 60px ${color}`,
        mixBlendMode: 'screen',
      }}
    />
  );
};

/** Burst of hot sparks (streaks with gravity) from x,y at `at`. */
export const Sparks: React.FC<{ at: number; x?: number; y?: number; count?: number; speed?: number; seed?: string; color?: string; spread?: number; life?: number }> = ({
  at, x, y, count = 70, speed = 1500, seed = 's', color = '#ffb070', spread = 1, life = 1.1,
}) => {
  const t = useT();
  const { W, H } = useLayout();
  const d = t - at;
  if (d < 0 || d > life + 0.2) return null;
  const ox = x ?? W / 2, oy = y ?? H / 2;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
      {Array.from({ length: count }, (_, i) => {
        const a = random(`${seed}a${i}`) * Math.PI * 2 * spread - (spread < 1 ? Math.PI / 2 + Math.PI * spread : 0);
        const v = speed * (0.25 + random(`${seed}v${i}`) * 0.9);
        const l = life * (0.45 + random(`${seed}l${i}`) * 0.55);
        if (d > l) return null;
        const drag = Math.exp(-d * 2.2);
        const vx = Math.cos(a) * v * drag, vy = Math.sin(a) * v * drag + 900 * d;
        const px = ox + (Math.cos(a) * v * (1 - Math.exp(-d * 2.2))) / 2.2;
        const py = oy + (Math.sin(a) * v * (1 - Math.exp(-d * 2.2))) / 2.2 + 450 * d * d;
        const sp = Math.hypot(vx, vy);
        const len = Math.min(140, 6 + sp * 0.045);
        const ang = (Math.atan2(vy, vx) * 180) / Math.PI;
        const o = 1 - d / l;
        return (
          <div
            key={i}
            style={{
              position: 'absolute', left: px, top: py, width: len, height: 3, borderRadius: 2, transformOrigin: '0 50%',
              transform: `rotate(${ang + 180}deg)`, background: `linear-gradient(90deg, #fff, ${color} 35%, transparent)`, opacity: o,
              boxShadow: `0 0 10px ${color}`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/** Slow embers drifting up through the frame. */
export const Embers: React.FC<{ count?: number; seed?: string; opacity?: number; speed?: number }> = ({ count = 46, seed = 'e', opacity = 1, speed = 1 }) => {
  const t = useT();
  const { W, H } = useLayout();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen', opacity }}>
      {Array.from({ length: count }, (_, i) => {
        const r = (k: string) => random(`${seed}${k}${i}`);
        const period = 3 + r('p') * 4;
        const p = ((t * speed + r('o') * period) % period) / period;
        const x = r('x') * W + Math.sin(t * (0.6 + r('w')) + i) * 40;
        const y = H * 1.05 - p * H * (0.8 + r('h') * 0.5);
        const s = 2 + r('s') * 5;
        const fl = 0.55 + 0.45 * Math.sin(t * (8 + r('f') * 10) + i);
        return (
          <div
            key={i}
            style={{
              position: 'absolute', left: x, top: y, width: s, height: s, borderRadius: '50%',
              background: r('c') > 0.75 ? GOLD : '#ff5a2a', opacity: Math.sin(Math.PI * p) * fl,
              boxShadow: `0 0 ${s * 3}px ${r('c') > 0.75 ? GOLD : RED}`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/** Smoke: low-res SVG turbulence, scaled up (it is soft anyway), drifting in two layers. */
const SmokeLayer: React.FC<{ seed: number; freq: number; tint: string }> = ({ seed, freq, tint }) => (
  <svg width={480} height={480} style={{ position: 'absolute', left: 0, top: 0 }}>
    <filter id={`sm${seed}`} x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves={4} seed={seed} />
      <feColorMatrix type="matrix" values={`0 0 0 0 ${tint === 'red' ? 0.55 : 0.5}  0 0 0 0 ${tint === 'red' ? 0.05 : 0.45}  0 0 0 0 ${tint === 'red' ? 0.06 : 0.45}  0 0 0 1.6 -0.62`} />
    </filter>
    <rect width="480" height="480" filter={`url(#sm${seed})`} />
  </svg>
);

export const Smoke: React.FC<{ opacity?: number; tint?: 'red' | 'grey'; drift?: number }> = ({ opacity = 0.5, tint = 'red', drift = 1 }) => {
  const t = useT();
  const { W, H } = useLayout();
  const big = Math.max(W, H) / 480;
  return (
    <AbsoluteFill style={{ opacity, pointerEvents: 'none', mixBlendMode: 'screen', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: -W * 0.25, top: -H * 0.25, transformOrigin: '0 0', transform: `scale(${big * 1.6}) translate(${t * 6 * drift}px, ${-t * 3 * drift}px)`, filter: 'blur(2px)' }}>
        <SmokeLayer seed={3} freq={0.009} tint={tint} />
      </div>
      <div style={{ position: 'absolute', left: -W * 0.2, top: -H * 0.2, transformOrigin: '0 0', transform: `scale(${big * 1.3}) translate(${-t * 9 * drift}px, ${-t * 5 * drift}px)`, opacity: 0.7, filter: 'blur(1px)' }}>
        <SmokeLayer seed={11} freq={0.014} tint={tint} />
      </div>
    </AbsoluteFill>
  );
};

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.85 }) => (
  <AbsoluteFill style={{ pointerEvents: 'none', background: `radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(0,0,0,${strength}) 100%)` }} />
);

/** Film grain: a static noise tile shifted every frame (cheap). */
export const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.07 }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity, mixBlendMode: 'overlay', overflow: 'hidden' }}>
      <svg width="200%" height="200%" style={{ position: 'absolute', left: -(random(`gx${f}`) * 300), top: -(random(`gy${f}`) * 300) }}>
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={7} /></filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};

/**
 * Text slam: punches in (scale + blur + RGB split + shake), holds, then snaps out.
 * `lines`: [[text, colour]] stacked; `at`/`out` in seconds.
 */
export const Slam: React.FC<{
  lines: [string, string?][]; at: number; out?: number; size: number; x?: number; y?: number; align?: 'left' | 'center' | 'right';
  stagger?: number; tracking?: number; italic?: boolean; glow?: string; weight?: number;
}> = ({ lines, at, out = 99, size, x, y, align = 'center', stagger = 0, tracking = 0.01, italic = true, glow = RED, weight = 900 }) => {
  const t = useT();
  const { W, H } = useLayout();
  if (t < at || t > out + 0.12) return null;
  const outP = interpolate(t, [out, out + 0.1], [0, 1], clamp);
  const ax = x ?? W / 2, ay = y ?? H / 2;
  const tx = align === 'center' ? '-50%' : align === 'right' ? '-100%' : '0%';
  return (
    <div style={{ position: 'absolute', left: ax, top: ay, transform: `translate(${tx}, -50%)`, textAlign: align, pointerEvents: 'none' }}>
      {lines.map(([text, color = WHITE], i) => {
        const a = at + i * stagger;
        const d = t - a;
        if (d < 0) return <div key={i} style={{ height: size * 0.98 }} />;
        const p = interpolate(d, [0, 0.12], [0, 1], { ...clamp, easing: easeOut });
        const sc = interpolate(d, [0, 0.12], [1.45, 1], { ...clamp, easing: easeOut }) * (1 + 0.035 * d);
        const blur = interpolate(d, [0, 0.1], [14, 0], clamp);
        const split = interpolate(d, [0, 0.25], [18, 0], clamp) + outP * 30;
        const jx = d < 0.2 ? (random(`j${text}${Math.round(t * FPS)}`) - 0.5) * 14 * (1 - d / 0.2) : 0;
        const style: React.CSSProperties = {
          fontFamily: BARLOW, fontWeight: weight, fontStyle: italic ? 'italic' : 'normal', fontSize: size, lineHeight: 0.98,
          letterSpacing: `${tracking}em`, textTransform: 'uppercase', whiteSpace: 'nowrap',
        };
        return (
          <div
            key={i}
            style={{
              position: 'relative', opacity: p * (1 - outP), transform: `translateX(${jx}px) scale(${sc}, ${sc * (1 - outP * 0.7)})`,
              transformOrigin: align === 'left' ? '0% 50%' : align === 'right' ? '100% 50%' : '50% 50%', filter: blur ? `blur(${blur}px)` : undefined,
            }}
          >
            {split > 0.5 && (
              <>
                <div style={{ ...style, position: 'absolute', inset: 0, color: '#ff0030', opacity: 0.8, transform: `translateX(${-split}px)`, mixBlendMode: 'screen' }}>{text}</div>
                <div style={{ ...style, position: 'absolute', inset: 0, color: '#00e5ff', opacity: 0.6, transform: `translateX(${split}px)`, mixBlendMode: 'screen' }}>{text}</div>
              </>
            )}
            <div style={{ ...style, position: 'relative', color, textShadow: `0 0 ${size * 0.35}px ${glow}aa, 0 0 ${size * 0.08}px ${glow}, 0 ${size * 0.04}px ${size * 0.02}px rgba(0,0,0,.6)` }}>{text}</div>
          </div>
        );
      })}
    </div>
  );
};

/** Gold/silver coin with a real rim, using the site's own coin art. */
export const Coin: React.FC<{ size: number; rotY: number; rotX?: number; sweep?: number; dark?: number }> = ({ size, rotY, rotX = 0, sweep, dark = 0 }) => {
  const layers = 16, thick = size * 0.085;
  const c = Math.cos((rotY * Math.PI) / 180) * Math.cos((rotX * Math.PI) / 180);
  const heads = c >= 0;
  const rim = heads ? ['#8a5e12', '#d9a63c'] : ['#6d6f76', '#c9ccd3'];
  return (
    <div style={{ width: size, height: size, perspective: size * 4 }}>
      <div style={{ position: 'relative', width: '100%', height: '100%', transformStyle: 'preserve-3d', transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)` }}>
        {Array.from({ length: layers }, (_, i) => (
          <div
            key={i}
            style={{
              position: 'absolute', inset: size * 0.01, borderRadius: '50%', boxSizing: 'border-box',
              border: `${size * 0.07}px solid ${i % 2 ? rim[0] : rim[1]}`,
              transform: `translateZ(${-thick / 2 + (thick * i) / (layers - 1)}px)`,
            }}
          />
        ))}
        <Img
          src={staticFile(heads ? 'brand/heads.webp' : 'brand/tails.webp')}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%', borderRadius: '50%',
            transform: heads ? `translateZ(${thick / 2 + 0.5}px)` : `translateZ(${-thick / 2 - 0.5}px) rotateY(180deg)`,
            filter: `brightness(${1 - dark}) contrast(1.08)`,
          }}
        />
        {sweep !== undefined && (
          <div
            style={{
              position: 'absolute', inset: 0, borderRadius: '50%', mixBlendMode: 'screen', pointerEvents: 'none',
              transform: heads ? `translateZ(${thick / 2 + 1}px)` : `translateZ(${-thick / 2 - 1}px) rotateY(180deg)`,
              background: `linear-gradient(115deg, transparent ${sweep - 14}%, rgba(255,250,225,.85) ${sweep}%, transparent ${sweep + 14}%)`,
            }}
          />
        )}
      </div>
    </div>
  );
};

/** The DEGENWILD logo with a light sweep clipped to its shape. */
export const Logo: React.FC<{ width: number; sweep?: number; glow?: number }> = ({ width, sweep, glow = 1 }) => {
  const src = staticFile('brand/degenwild-logo-t.png');
  const h = (width * 751) / 1212;
  return (
    <div style={{ position: 'relative', width, height: h }}>
      <Img src={src} style={{ width, height: h, filter: `drop-shadow(0 0 ${30 * glow}px rgba(255,40,50,${0.75 * glow})) drop-shadow(0 0 ${90 * glow}px rgba(255,20,30,${0.45 * glow}))` }} />
      {sweep !== undefined && (
        <div
          style={{
            position: 'absolute', inset: 0, mixBlendMode: 'screen',
            WebkitMaskImage: `url(${src})`, WebkitMaskSize: '100% 100%', maskImage: `url(${src})`, maskSize: '100% 100%',
            background: `linear-gradient(105deg, transparent ${sweep - 12}%, rgba(255,255,255,.95) ${sweep}%, transparent ${sweep + 12}%)`,
          }}
        />
      )}
    </div>
  );
};

/** Hard light leak: a big soft coloured blob that sweeps across (transitions). */
export const LightLeak: React.FC<{ at: number; dur?: number; color?: string }> = ({ at, dur = 0.5, color = RED }) => {
  const t = useT();
  const { W, H } = useLayout();
  const p = (t - at) / dur;
  if (p < 0 || p > 1) return null;
  const x = -0.4 * W + p * 1.8 * W;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen', opacity: Math.sin(Math.PI * p) }}>
      <div style={{ position: 'absolute', left: x - W * 0.4, top: -H * 0.2, width: W * 0.8, height: H * 1.4, background: `radial-gradient(ellipse at center, ${color}cc, transparent 65%)`, transform: 'rotate(18deg)' }} />
    </AbsoluteFill>
  );
};

/** Horizontal glitch slices over everything for a few frames. */
export const Glitch: React.FC<{ at: number; dur?: number; seed?: string }> = ({ at, dur = 0.2, seed = 'g' }) => {
  const t = useT();
  const { W, H } = useLayout();
  const d = t - at;
  if (d < 0 || d > dur) return null;
  const f = Math.round(t * FPS);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
      {Array.from({ length: 9 }, (_, i) => {
        const y = random(`${seed}y${i}${f}`) * H;
        const h = 4 + random(`${seed}h${i}${f}`) * 60;
        return <div key={i} style={{ position: 'absolute', left: 0, top: y, width: W, height: h, background: i % 3 ? 'rgba(255,40,60,.35)' : 'rgba(255,255,255,.25)', transform: `translateX(${(random(`${seed}x${i}${f}`) - 0.5) * 200}px)` }} />;
      })}
    </AbsoluteFill>
  );
};
