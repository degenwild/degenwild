// DEGENWILD launch teaser: 24 s, 60 fps. One timeline, two layouts (16:9 and a recomposed 9:16).
// Real site footage (captured by ../capture) on 3D planes + motion graphics + synthesised sound design.
import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile } from 'remotion';
import {
  BARLOW, Coin, Embers, F, FPS, Flash, GOLD, Glitch, Grain, LightLeak, Logo, RED, Shockwave, Slam, Smoke, Sparks, Vignette, WHITE,
  clamp, easeInOut, easeOut, shakeAt, useLayout, useT,
} from './fx';
import { CAMS, Cam, Key } from './cams';
import landTakes from '../public/frames/land/takes.json';
import vertTakes from '../public/frames/vert/takes.json';

export const DUR = 24;
export const TOTAL = DUR * FPS;

type TakeInfo = { dur: number; n: number; marks: Record<string, number> };
type Takes = Record<string, TakeInfo>;
const TAKES: Record<'land' | 'vert', Takes> = { land: landTakes as Takes, vert: vertTakes as Takes };

// ---------- timeline (seconds; 120 BPM grid, the music drop lands on 3.0) ----------
const T_LOGO = 1.0, T_LINE = 1.75, T_DROP = 3.0, T_HERO = 4.5, T_FLIP = 5.0, T_FLIPWIN = 7.5;
const T_JP = 8.0, T_SPIN = 9.0, T_JPWIN = 12.5, T_ECO = 13.0, T_MONT = 16.25, T_BUILD = 17.5, T_FINAL = 20.0;
const HITS = [T_LOGO, T_DROP, T_HERO, T_FLIPWIN, T_JP, T_JPWIN, T_ECO, 14.5, 15.5, T_FINAL];

// ---------- footage ----------
const SRC = { land: { w: 1920, h: 1080 }, vert: { w: 540, h: 960 } };

/** Integrate a piecewise-linear speed curve [[videoT, speed]...] from t0 to t: source seconds elapsed. */
const remap = (t: number, t0: number, pts: [number, number][]) => {
  const speed = (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) return interpolate(x, [pts[i - 1][0], pts[i][0]], [pts[i - 1][1], pts[i][1]]);
    return pts[pts.length - 1][1];
  };
  let s = 0;
  const steps = Math.max(0, Math.round((t - t0) * FPS * 2));
  for (let k = 0; k < steps; k++) s += speed(t0 + (k + 0.5) / (FPS * 2)) / (FPS * 2);
  return s;
};

const camAt = (keys: Key[], t: number): Cam => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const p = easeInOut((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]));
      const a = keys[i - 1][1], b = keys[i][1];
      const mix = (u?: number, v?: number) => (u ?? 0) + ((v ?? 0) - (u ?? 0)) * p;
      return { cx: mix(a.cx, b.cx), cy: mix(a.cy, b.cy), w: a.w * Math.pow(b.w / a.w, p), rx: mix(a.rx, b.rx), ry: mix(a.ry, b.ry), rz: mix(a.rz, b.rz) };
    }
  }
  return keys[keys.length - 1][1];
};

/** One take on a tilted 3D plane, framed by a camera (source-space centre + visible width). */
const Screen: React.FC<{ take: string; srcT: number; cam: Cam; punch?: number; grade?: number }> = ({ take, srcT, cam, punch = 0, grade = 1 }) => {
  const { W, H, vert } = useLayout();
  const set = vert ? 'vert' : 'land';
  const info = TAKES[set][take];
  const src = SRC[set];
  const s = (W / cam.w) * (1 + punch);
  const idx = Math.max(1, Math.min(info.n, Math.round(srcT * FPS) + 1));
  const file = staticFile(`frames/${set}/${take}/${String(idx).padStart(5, '0')}.jpg`);
  return (
    <AbsoluteFill style={{ perspective: vert ? 2600 : 2200 }}>
      <AbsoluteFill style={{ transformStyle: 'preserve-3d', transform: `rotateX(${cam.rx ?? 0}deg) rotateY(${cam.ry ?? 0}deg) rotateZ(${cam.rz ?? 0}deg)` }}>
        <div
          style={{
            position: 'absolute', left: W / 2 - cam.cx * s, top: H / 2 - cam.cy * s, width: src.w * s, height: src.h * s,
            boxShadow: `0 0 ${50 * s}px rgba(255,30,45,.45), 0 0 0 ${Math.max(1.5, 1.2 * s)}px rgba(255,70,70,.55)`, background: '#000',
          }}
        >
          <Img src={file} style={{ width: '100%', height: '100%', display: 'block', filter: `contrast(${1 + 0.12 * grade}) saturate(${1 + 0.2 * grade}) brightness(${1 + 0.04 * grade})` }} />
          {/* glass reflection across the plane */}
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(125deg, rgba(255,255,255,.07), transparent 38%, transparent 70%, rgba(255,40,50,.08))', pointerEvents: 'none' }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Dark arena backdrop with red light and smoke (behind the screens). */
const Arena: React.FC<{ heat?: number; gold?: number }> = ({ heat = 1, gold = 0 }) => {
  const t = useT();
  const pulse = 0.85 + 0.15 * Math.sin(t * Math.PI * 4);
  return (
    <AbsoluteFill style={{ background: '#040203' }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 55%, rgba(150,8,16,${0.55 * heat * pulse}), transparent 62%)` }} />
      {gold > 0 && <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 45%, rgba(246,197,68,${0.35 * gold}), transparent 55%)` }} />}
      <Smoke opacity={0.42 * heat} />
    </AbsoluteFill>
  );
};

/** Darkening band so text over footage always reads. */
const TextShade: React.FC<{ from: number; to: number; side: 'bottom' | 'top' | 'left' }> = ({ from, to, side }) => {
  const t = useT();
  const o = interpolate(t, [from, from + 0.1, to, to + 0.1], [0, 1, 1, 0], clamp);
  if (o <= 0) return null;
  const dir = side === 'bottom' ? 'to top' : side === 'top' ? 'to bottom' : 'to right';
  return <AbsoluteFill style={{ opacity: o, background: `linear-gradient(${dir}, rgba(0,0,0,.88), rgba(0,0,0,.55) 30%, transparent 58%)`, pointerEvents: 'none' }} />;
};

// ---------- scenes ----------
const Intro: React.FC = () => {
  const t = useT();
  const { W, H, vert } = useLayout();
  const lw = vert ? 820 : 760;
  const pop = interpolate(t, [T_LOGO, T_LOGO + 0.12], [2.1, 1], { ...clamp, easing: easeOut });
  const lo = interpolate(t, [T_LOGO - 0.01, T_LOGO], [0, 1], clamp);
  const drift = 1 + 0.05 * Math.max(0, t - T_LOGO);
  const glitchOut = t > 2.55 ? (Math.round(t * FPS) % 3 === 0 ? 0.25 : 1) * interpolate(t, [2.55, 2.95], [1, 0], clamp) : 1;
  // pre-logo: a red slit of light opens in the dark
  const slit = interpolate(t, [0.05, 0.95], [0, 1], { ...clamp, easing: Easing2 });
  return (
    <AbsoluteFill style={{ background: '#020101' }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% ${vert ? 42 : 45}%, rgba(170,10,20,${0.25 + 0.4 * slit}), transparent ${30 + 30 * slit}%)` }} />
      <Smoke opacity={0.25 + 0.35 * slit} drift={2} />
      {t < T_LOGO && (
        <div style={{ position: 'absolute', left: 0, top: H * (vert ? 0.42 : 0.45) - 2, width: W, height: 4, transform: `scaleX(${slit})`, background: `linear-gradient(90deg, transparent, ${RED}, #fff, ${RED}, transparent)`, boxShadow: `0 0 40px ${RED}`, opacity: 0.4 + 0.6 * slit }} />
      )}
      <Sparks at={0.15} y={H * 0.45} count={26} speed={700} seed="i0" life={1.2} />
      <Embers count={30} seed="ie" opacity={slit} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: lo * glitchOut }}>
        <div style={{ transform: `translateY(${vert ? -H * 0.08 : -H * 0.05}px) scale(${pop * drift})` }}>
          <Logo width={lw} sweep={interpolate(t, [T_LOGO + 0.15, T_LOGO + 0.9], [-20, 130], clamp)} glow={1.2} />
        </div>
      </AbsoluteFill>
      <Shockwave at={T_LOGO} y={H * (vert ? 0.42 : 0.45)} />
      <Sparks at={T_LOGO} y={H * (vert ? 0.42 : 0.45)} count={90} speed={2000} seed="i1" />
      <Flash at={T_LOGO} color="#ff3a3a" peak={0.85} />
      <div style={{ opacity: glitchOut }}>
        <Slam lines={[['The game is about to']]} at={T_LINE} out={2.9} size={vert ? 84 : 84} y={H * (vert ? 0.64 : 0.76)} tracking={0.03} />
        <Slam lines={[['change.', RED]]} at={T_LINE + 0.25} out={2.9} size={vert ? 210 : 190} y={H * (vert ? 0.71 : 0.875)} />
      </div>
      <Glitch at={2.55} dur={0.4} seed="ig" />
    </AbsoluteFill>
  );
};
const Easing2 = (x: number) => 1 - Math.pow(1 - x, 3);

const Lobby: React.FC = () => {
  const t = useT();
  const { W, H, vert } = useLayout();
  const lt = t - T_DROP;
  const cam = camAt(CAMS[vert ? 'vert' : 'land'].lobby, lt);
  const punch = 0.06 * Math.exp(-lt * 6);
  return (
    <AbsoluteFill>
      <Arena />
      <Screen take="lobby" srcT={0.85 + lt} cam={cam} punch={punch} />
      <TextShade from={T_DROP} to={T_HERO} side={vert ? 'top' : 'bottom'} />
      {vert ? (
        <Slam lines={[['Call your'], ['flip.', RED]]} at={T_DROP} out={T_HERO - 0.05} size={170} y={H * 0.17} stagger={0.1} />
      ) : (
        <Slam lines={[['Call your'], ['flip.', RED]]} at={T_DROP} out={T_HERO - 0.05} size={175} x={110} y={H * 0.74} align="left" stagger={0.1} />
      )}
      <Flash at={T_DROP} color="#ff2030" peak={0.7} dur={0.3} />
      <LightLeak at={T_DROP - 0.05} dur={0.45} />
    </AbsoluteFill>
  );
};

const CoinHero: React.FC = () => {
  const t = useT();
  const { W, H, vert } = useLayout();
  const lt = t - T_HERO;
  const p = interpolate(lt, [0, 0.5], [0, 1], clamp);
  const rotY = -40 + 580 * easeOut(p);
  const size = (vert ? 760 : 600) * (1 + 0.12 * p);
  return (
    <AbsoluteFill>
      <Arena heat={1.3} gold={0.5} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ transform: `translateY(${-20 + 30 * (1 - easeOut(p))}px)`, filter: 'drop-shadow(0 30px 60px rgba(0,0,0,.8)) drop-shadow(0 0 50px rgba(246,197,68,.35))' }}>
          <Coin size={size} rotY={rotY} rotX={14 - 10 * p} sweep={interpolate(lt, [0.1, 0.45], [-20, 130], clamp)} />
        </div>
      </AbsoluteFill>
      <Sparks at={T_HERO} count={60} speed={1700} seed="h" color={GOLD} />
      <Flash at={T_HERO} color={GOLD} peak={0.5} dur={0.18} />
    </AbsoluteFill>
  );
};

const Flip: React.FC = () => {
  const t = useT();
  const { H, vert } = useLayout();
  const set = vert ? 'vert' : 'land';
  const m = TAKES[set].flip.marks;
  const src0 = m.flip - 0.6;
  const v = (m.win - src0) / (T_FLIPWIN - T_FLIP);
  const srcT = src0 + remap(t, T_FLIP, [[T_FLIP, v], [T_FLIPWIN - 0.001, v], [T_FLIPWIN, 1]]);
  const cam = camAt(CAMS[set].flip, t - T_FLIP);
  const land = t >= T_FLIPWIN ? 0.07 * Math.exp(-(t - T_FLIPWIN) * 5) : 0;
  return (
    <AbsoluteFill>
      <Arena heat={1.1} gold={t > T_FLIPWIN ? 0.6 : 0} />
      <Screen take="flip" srcT={srcT} cam={cam} punch={land} />
      <Flash at={T_FLIPWIN} color={GOLD} peak={0.65} dur={0.3} />
      <Sparks at={T_FLIPWIN} y={H * (vert ? 0.45 : 0.5)} count={80} speed={1800} seed="fw" color={GOLD} />
      <Shockwave at={T_FLIPWIN} y={H * (vert ? 0.45 : 0.5)} color={GOLD} max={1600} />
    </AbsoluteFill>
  );
};

const JackpotPage: React.FC = () => {
  const t = useT();
  const { vert } = useLayout();
  const lt = t - T_JP;
  return (
    <AbsoluteFill>
      <Arena gold={0.25} />
      <Screen take="jackpot" srcT={0.3 + lt} cam={camAt(CAMS[vert ? 'vert' : 'land'].jackpot, lt)} punch={0.06 * Math.exp(-lt * 6)} />
      <LightLeak at={T_JP - 0.05} dur={0.45} color={GOLD} />
    </AbsoluteFill>
  );
};

const Spin: React.FC = () => {
  const t = useT();
  const { W, H, vert } = useLayout();
  const set = vert ? 'vert' : 'land';
  const m = TAKES[set].spin.marks;
  const src0 = m.spin - 0.35;
  // fast through the long spin, easing to real speed for the last turns; the winner lands on T_JPWIN.
  const a = T_SPIN, b = 10.6, c = 11.4;
  const vh = (m.win - src0 - (c - b) / 2 - (T_JPWIN - c)) / (b - a + (c - b) / 2);
  const srcT = src0 + remap(t, T_SPIN, [[a, vh], [b, vh], [c, 1], [T_JPWIN + 1, 1]]);
  const cam = camAt(CAMS[set].spin, t - T_SPIN);
  const win = t >= T_JPWIN;
  return (
    <AbsoluteFill>
      <Arena heat={1.1} gold={win ? 0.9 : 0.3} />
      <Screen take="spin" srcT={srcT} cam={cam} punch={win ? 0.07 * Math.exp(-(t - T_JPWIN) * 5) : 0} />
      <TextShade from={9.4} to={13} side={vert ? 'top' : 'left'} />
      {vert ? (
        <>
          <Slam lines={[['One winner.']]} at={9.4} out={12.95} size={150} y={H * 0.1} />
          <Slam lines={[['The entire pot.', GOLD]]} at={T_JPWIN} out={12.95} size={150} y={H * 0.9} glow="#c98a00" />
        </>
      ) : (
        <>
          <Slam lines={[['One']]} at={9.4} out={12.95} size={190} x={110} y={H * 0.2} align="left" />
          <Slam lines={[['winner.', RED]]} at={9.55} out={12.95} size={190} x={110} y={H * 0.37} align="left" />
          <Slam lines={[['The entire'], ['pot.', GOLD]]} at={T_JPWIN} out={12.95} size={150} x={110} y={H * 0.7} align="left" glow="#c98a00" stagger={0.08} />
        </>
      )}
      <Flash at={T_JPWIN} color={GOLD} peak={0.75} dur={0.35} />
      <Shockwave at={T_JPWIN} color={GOLD} max={2400} />
      <Sparks at={T_JPWIN} count={110} speed={2200} seed="jw" color={GOLD} />
      <Sparks at={T_JPWIN + 0.08} count={60} speed={1500} seed="jw2" color="#fff3c0" />
    </AbsoluteFill>
  );
};

const Eco: React.FC = () => {
  const t = useT();
  const { W, H, vert } = useLayout();
  const set = vert ? 'vert' : 'land';
  const C = CAMS[set];
  let shot: React.ReactNode;
  if (t < 14.0) shot = <Screen take="whale" srcT={0.3 + (t - 13)} cam={camAt(C.whale, t - 13)} punch={0.06 * Math.exp(-(t - 13) * 6)} />;
  else if (t < 14.5) shot = <Screen take="wagers" srcT={0.2 + (t - 14)} cam={camAt(C.wagers, t - 14)} punch={0.05 * Math.exp(-(t - 14) * 8)} />;
  else if (t < 15.5) shot = <Screen take="board" srcT={0.3 + (t - 14.5)} cam={camAt(C.board, t - 14.5)} punch={0.06 * Math.exp(-(t - 14.5) * 6)} />;
  else shot = <Screen take="leaderboard" srcT={0.3 + (t - 15.5)} cam={camAt(C.leaderboard, t - 15.5)} punch={0.06 * Math.exp(-(t - 15.5) * 6)} />;
  const size = vert ? 200 : 230;
  const pos = vert ? { y: H * 0.14 } : { x: 110, y: H * 0.8, align: 'left' as const };
  return (
    <AbsoluteFill>
      <Arena />
      {shot}
      <TextShade from={13} to={16.25} side={vert ? 'top' : 'bottom'} />
      <Slam lines={[['Compete.']]} at={13.0} out={14.45} size={size} {...pos} />
      <Slam lines={[['Climb.']]} at={14.5} out={15.45} size={size} {...pos} />
      <Slam lines={[['Dominate.', RED]]} at={15.5} out={16.2} size={size} {...pos} />
      <Glitch at={14.0} dur={0.08} seed="e1" />
      <Glitch at={15.5} dur={0.12} seed="e2" />
      <Flash at={13.0} peak={0.4} />
      <Flash at={14.5} peak={0.35} />
      <Flash at={15.5} color="#ff2030" peak={0.55} />
    </AbsoluteFill>
  );
};

/** 0.25 s punch cuts through everything, ends on black. */
const Montage: React.FC = () => {
  const t = useT();
  const { vert } = useLayout();
  const set = vert ? 'vert' : 'land';
  const C = CAMS[set];
  const fm = TAKES[set].flip.marks, sm = TAKES[set].spin.marks;
  const i = Math.floor((t - T_MONT) / 0.25);
  const lt = t - (T_MONT + i * 0.25);
  const punch = 0.12 * Math.exp(-lt * 10);
  const shots: React.ReactNode[] = [
    <Screen key="a" take="flip" srcT={fm.flip + 1.2 + lt} cam={C.montage.flip} punch={punch} />,
    <Screen key="b" take="spin" srcT={sm.spin + 1.0 + lt * 2} cam={C.montage.spin} punch={punch} />,
    <Screen key="c" take="lobby" srcT={2.6 + lt} cam={C.montage.lobby} punch={punch} />,
    <Screen key="d" take="board" srcT={1 + lt} cam={C.montage.board} punch={punch} />,
    <Screen key="e" take="spin" srcT={sm.win + 0.5 + lt} cam={C.montage.win} punch={punch} />,
  ];
  return (
    <AbsoluteFill>
      <Arena heat={1.3} />
      {shots[Math.min(i, shots.length - 1)]}
      {[0, 1, 2, 3, 4].map((k) => <Flash key={k} at={T_MONT + k * 0.25} peak={0.45} dur={0.1} />)}
      <Glitch at={T_MONT + 1.0} dur={0.25} seed="m" />
    </AbsoluteFill>
  );
};

/** Riser: darkness, the coin spinning up in silhouette, heartbeat pulses, subliminal UI flashes. */
const Build: React.FC = () => {
  const t = useT();
  const { W, H, vert } = useLayout();
  const set = vert ? 'vert' : 'land';
  const C = CAMS[set];
  const p = interpolate(t, [T_BUILD, T_FINAL], [0, 1], clamp);
  const beats = [18.0, 18.5, 18.9, 19.2, 19.45, 19.65, 19.8, 19.9];
  let pulse = 0;
  for (const b of beats) if (t >= b) pulse = Math.max(pulse, Math.exp(-(t - b) * 9));
  // rotation accelerates: angle = integral of a rising speed
  const ang = 360 * (1.2 * (t - T_BUILD) + 2.6 * Math.pow(Math.max(0, t - T_BUILD), 3));
  const sub = [[18.92, 'spin', C.montage.spin], [19.47, 'flip', C.montage.flip], [19.82, 'board', C.montage.board]] as const;
  const fm = TAKES[set].flip.marks, sm = TAKES[set].spin.marks;
  const flash = sub.find(([at]) => t >= at && t < at + 2 / FPS);
  const white = interpolate(t, [19.86, T_FINAL], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: '#010000', transform: `translate(${Math.sin(t * 90) * 6 * p}px, ${Math.cos(t * 77) * 6 * p}px)` }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 50%, rgba(220,10,25,${0.15 + 0.55 * pulse}), transparent ${35 + 20 * p}%)` }} />
      <Smoke opacity={0.25 + 0.3 * p} drift={3} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ opacity: interpolate(t, [T_BUILD, T_BUILD + 0.4], [0, 1], clamp), filter: `drop-shadow(0 0 ${30 + 80 * pulse}px rgba(255,30,40,.9))` }}>
          <Coin size={(vert ? 520 : 420) * (0.8 + 0.5 * p)} rotY={ang} rotX={10} dark={0.55 - 0.4 * pulse} />
        </div>
      </AbsoluteFill>
      <Embers count={60} seed="be" speed={1 + 3 * p} />
      {flash && (
        <AbsoluteFill style={{ opacity: 0.85 }}>
          <Screen take={flash[1]} srcT={flash[1] === 'flip' ? fm.win + 0.2 : flash[1] === 'spin' ? sm.spin + 2 : 1} cam={flash[2]} grade={1.5} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: '#fff', opacity: white }} />
    </AbsoluteFill>
  );
};

const Final: React.FC = () => {
  const t = useT();
  const { W, H, vert } = useLayout();
  const lt = t - T_FINAL;
  const pop = interpolate(lt, [0, 0.14], [2.4, 1], { ...clamp, easing: easeOut });
  const settle = 1 + 0.03 * lt;
  const fadeOut = interpolate(t, [23.35, 23.95], [1, 0], clamp);
  const ly = H * (vert ? 0.38 : 0.4);
  const lw = vert ? 900 : 860;
  const sub = vert ? 64 : 58;
  return (
    <AbsoluteFill style={{ background: '#030102', opacity: fadeOut }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% ${vert ? 38 : 40}%, rgba(190,10,22,.75), transparent 60%)` }} />
      <Smoke opacity={0.55} drift={2.5} />
      <Embers count={70} seed="fe" speed={1.4} />
      <div style={{ position: 'absolute', left: W / 2, top: ly, transform: `translate(-50%, -50%) scale(${pop * settle})` }}>
        <Logo width={lw} sweep={interpolate(lt, [0.35, 1.1], [-20, 130], clamp) + (lt > 2.4 ? interpolate(lt, [2.4, 3.1], [-150, 0], clamp) + 150 : 0)} glow={1.3} />
      </div>
      <Shockwave at={T_FINAL} y={ly} max={2800} dur={0.7} />
      <Shockwave at={T_FINAL + 0.08} y={ly} color={GOLD} max={2000} dur={0.6} />
      <Sparks at={T_FINAL} y={ly} count={140} speed={2600} seed="f1" life={1.5} />
      <Sparks at={T_FINAL + 0.05} y={ly} count={70} speed={1700} seed="f2" color={GOLD} life={1.4} />
      <Slam lines={[['The PvP arena on Solana']]} at={T_FINAL + 0.55} size={sub} y={H * (vert ? 0.6 : 0.69)} italic={false} weight={800} tracking={0.16} />
      <Slam lines={[['$WILD · Live tonight', GOLD]]} at={T_FINAL + 1.0} size={sub * 1.45} y={H * (vert ? 0.67 : 0.78)} glow="#c98a00" />
      <Slam lines={[['degenwild.app']]} at={T_FINAL + 1.5} size={sub * 0.95} y={H * (vert ? 0.75 : 0.88)} italic={false} weight={700} tracking={0.12} glow="#ff2a32" />
      <Flash at={T_FINAL} peak={1} dur={0.35} />
      <Flash at={T_FINAL + 0.02} color="#ff2030" peak={0.6} dur={0.5} />
    </AbsoluteFill>
  );
};

// ---------- sound ----------
// Mixed with headroom; the master is loudness-normalised afterwards (master.mjs).
const MIX_SFX = 0.55, MIX_MUSIC = 0.7;
type Cue = [file: string, at: number, vol: number];
const SFX: Cue[] = [
  ['drone', 0, 0.9], ['revwhoosh', 0.0, 0.75], ['mech', 0.42, 0.5], ['boom', T_LOGO, 1], ['hit', T_LOGO, 0.75],
  ['hit_low', T_LINE, 0.6], ['glitch', 2.55, 0.5], ['revwhoosh_short', 2.5, 0.75],
  ['hit', T_DROP, 0.9], ['whoosh', T_DROP - 0.05, 0.6], ['click', T_DROP + 0.34, 0.5], ['click', T_DROP + 1.44, 0.5],
  ['whoosh_fast', T_HERO - 0.08, 0.7], ['coinspin', T_HERO, 0.65], ['ting', T_HERO + 0.42, 0.45], ['whoosh', T_FLIP - 0.06, 0.5],
  ['coinspin', T_FLIP + 0.35, 0.5], ['land', T_FLIPWIN, 0.95], ['hit', T_FLIPWIN, 0.7], ['shimmer', T_FLIPWIN, 0.35],
  ['whoosh', T_JP - 0.06, 0.65], ['hit_low', T_JP, 0.7], ['whoosh_fast', T_SPIN - 0.06, 0.55], ['mech', T_SPIN + 0.05, 0.35],
  ['wheel_ticks', 9.3, 0.55], ['hit_low', 9.4, 0.6], ['boom_small', T_JPWIN, 1], ['hit', T_JPWIN, 0.7], ['shimmer', T_JPWIN, 0.7],
  ['whoosh', T_ECO - 0.06, 0.6], ['hit', T_ECO, 0.75], ['whoosh_fast', 13.97, 0.5], ['hit', 14.5, 0.75], ['glitch', 15.5, 0.45], ['hit', 15.5, 0.85],
  ['whoosh_fast', 16.22, 0.45], ['whoosh_fast', 16.47, 0.45], ['whoosh_fast', 16.72, 0.45], ['whoosh_fast', 16.97, 0.45], ['whoosh_fast', 17.22, 0.45],
  ['glitch', 17.25, 0.5], ['riser', 17.4, 0.95],
  ['hit_low', 18.0, 0.55], ['hit_low', 18.5, 0.55], ['hit_low', 18.9, 0.6], ['hit_low', 19.2, 0.6], ['hit_low', 19.45, 0.65], ['hit_low', 19.65, 0.65],
  ['revwhoosh', 19.0, 0.85],
  ['boom', T_FINAL, 1], ['hit', T_FINAL, 1], ['shimmer', T_FINAL + 0.1, 0.45], ['hit_low', T_FINAL + 0.55, 0.4], ['ting', T_FINAL + 1.0, 0.45], ['click', T_FINAL + 1.5, 0.4],
];

const Sound: React.FC = () => (
  <>
    {/* CC0 phonk track: 45.0 s in, so its drop (48.0 s) hits on T_DROP; out for the riser, back on the final hit from the next phrase. */}
    <Sequence from={0} durationInFrames={F(18.4)}>
      <Audio
        src={staticFile('audio/music.mp3')}
        startFrom={F(45.0)}
        volume={(f) => interpolate(f / FPS, [0, 0.9, 1.0, 2.4, 2.9, 3.0, 17.3, 18.3], [0, 0.0, 0.3, 0.3, 0.3, 0.85, 0.85, 0], clamp) * MIX_MUSIC}
      />
    </Sequence>
    <Sequence from={F(T_FINAL)} durationInFrames={F(DUR - T_FINAL)}>
      <Audio src={staticFile('audio/music.mp3')} startFrom={F(64.0)} volume={(f) => interpolate(f / FPS, [0, 0.05, 2.9, 3.95], [0, 0.85, 0.85, 0], clamp) * MIX_MUSIC} />
    </Sequence>
    {SFX.map(([file, at, vol], i) => (
      <Sequence key={i} from={F(at)} durationInFrames={F(5)}>
        <Audio src={staticFile(`audio/sfx/${file}.wav`)} volume={vol * MIX_SFX} />
      </Sequence>
    ))}
  </>
);

export const Teaser: React.FC = () => {
  const t = useT();
  let scene: React.ReactNode;
  if (t < T_DROP) scene = <Intro />;
  else if (t < T_HERO) scene = <Lobby />;
  else if (t < T_FLIP) scene = <CoinHero />;
  else if (t < T_JP) scene = <Flip />;
  else if (t < T_SPIN) scene = <JackpotPage />;
  else if (t < T_ECO) scene = <Spin />;
  else if (t < T_MONT) scene = <Eco />;
  else if (t < T_BUILD) scene = <Montage />;
  else if (t < T_FINAL) scene = <Build />;
  else scene = <Final />;
  return (
    <AbsoluteFill style={{ background: '#000', fontFamily: BARLOW, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: shakeAt(t, HITS) }}>{scene}</AbsoluteFill>
      <Vignette />
      <Grain />
      <Sound />
    </AbsoluteFill>
  );
};
