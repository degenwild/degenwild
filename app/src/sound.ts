import { useSyncExternalStore } from 'react';

export type SoundName =
  | 'flipCreated'
  | 'flipJoined'
  | 'countBeat'
  | 'countLast'
  | 'coinSpin'
  | 'coinLand'
  | 'flipWin'
  | 'jpJoin'
  | 'jpCountdown'
  | 'jpTick'
  | 'jpSpin'
  | 'jpReplaySpin'
  | 'jpWin';

const KEY = 'dw-sound';
const MASTER = 0.35;
const MAX_VOICES = 3;

// On by default; only an explicit "off" from the toggle is remembered as off.
let enabled = true;
try {
  enabled = localStorage.getItem(KEY) !== '0';
} catch {
  /* storage unavailable */
}

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function soundEnabled(): boolean {
  return enabled;
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribe, soundEnabled, () => false);
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function getCtx(): AudioContext | null {
  try {
    if (ctx) return ctx;
    const AC: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = MASTER;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp);
    comp.connect(ctx.destination);
    return ctx;
  } catch {
    return null;
  }
}

// Browsers keep audio locked until the visitor interacts with the page: unlock it on the first click/tap/key.
if (typeof window !== 'undefined') {
  const unlock = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    if (!enabled) return;
    try {
      void getCtx()?.resume().catch(() => {});
    } catch {
      /* ignore */
    }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (on) {
    const c = getCtx();
    try {
      void c?.resume().catch(() => {});
    } catch {
      /* ignore */
    }
  }
  emit();
}

// ---------- offline synthesis ----------
//
// Every sound is rendered sample-by-sample into a fresh stereo AudioBuffer on each play (a few ms
// of CPU), then played through MASTER. Physical models instead of oscillator beeps:
//  - metal: sums of exponentially decaying inharmonic partials (coin / thin disc modes),
//  - impacts: very short filtered-noise transients + one or two damped body modes (clay, wood),
//  - thumps: sines with a fast downward pitch sweep (table, heartbeat, punch).
// Each play re-randomizes pitches, timings and levels so repeats never sound identical.

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const jit = (v: number, amt: number) => v * (1 + (Math.random() * 2 - 1) * amt);

type FType = 'lp' | 'hp' | 'bp';

/** RBJ biquad, direct form I. bp = constant 0 dB peak gain. */
class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(
    private sr: number,
    private type: FType,
    f: number,
    q: number,
  ) {
    this.set(f, q);
  }
  set(f: number, q: number): void {
    const w = (TAU * Math.min(f, this.sr * 0.45)) / this.sr;
    const cw = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    const a0 = 1 + al;
    let b0: number, b1: number, b2: number;
    if (this.type === 'lp') {
      b0 = (1 - cw) / 2;
      b1 = 1 - cw;
      b2 = b0;
    } else if (this.type === 'hp') {
      b0 = (1 + cw) / 2;
      b1 = -(1 + cw);
      b2 = b0;
    } else {
      b0 = al;
      b1 = 0;
      b2 = -al;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cw) / a0;
    this.a2 = (1 - al) / a0;
  }
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Coin / thin metal disc partial ratios (inharmonic). */
const COIN = [1, 2.76, 5.4, 8.9];
const LN1000 = Math.log(1000); // t60: time to decay by 60 dB

class Synth {
  readonly n: number;
  readonly L: Float32Array;
  readonly R: Float32Array;
  constructor(
    readonly sr: number,
    readonly dur: number,
  ) {
    this.n = Math.ceil(sr * dur);
    this.L = new Float32Array(this.n);
    this.R = new Float32Array(this.n);
  }

  private gains(pan: number): [number, number] {
    const a = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
    return [Math.cos(a), Math.sin(a)];
  }

  /** Exponentially decaying sinusoid (one vibrational mode), computed by complex rotation. */
  mode(t: number, f: number, amp: number, t60: number, pan = 0, attack = 0.0006): void {
    if (f >= this.sr * 0.45 || amp <= 0) return;
    const i0 = Math.max(0, Math.floor(t * this.sr));
    const len = Math.min(this.n - i0, Math.ceil(t60 * this.sr));
    if (len <= 0) return;
    const [gl, gr] = this.gains(pan);
    const r = Math.exp(-LN1000 / (t60 * this.sr));
    const w = (TAU * f) / this.sr;
    const cr = r * Math.cos(w);
    const ci = r * Math.sin(w);
    let re = Math.cos(Math.random() * TAU);
    let im = Math.sin(Math.random() * TAU);
    const atk = Math.max(1, attack * this.sr);
    for (let k = 0; k < len; k++) {
      const v = im * amp * (k < atk ? k / atk : 1);
      this.L[i0 + k] += v * gl;
      this.R[i0 + k] += v * gr;
      const nr = re * cr - im * ci;
      im = re * ci + im * cr;
      re = nr;
    }
  }

  /** A struck metal disc: inharmonic partials, higher ones quieter and shorter. */
  metal(t: number, f0: number, amp: number, t60: number, pan = 0, ratios = COIN): void {
    ratios.forEach((ra, i) => {
      const f = jit(f0 * ra, 0.012);
      this.mode(t, f, amp * [1, 0.55, 0.32, 0.14][i] * rnd(0.75, 1.2), t60 * [1, 0.62, 0.36, 0.2][i] * rnd(0.85, 1.15), pan);
    });
  }

  /** Filtered noise transient: linear attack, exponential decay. */
  hit(
    t: number,
    amp: number,
    t60: number,
    filters: [FType, number, number][],
    pan = 0,
    attack = 0.0008,
  ): void {
    const i0 = Math.max(0, Math.floor(t * this.sr));
    const len = Math.min(this.n - i0, Math.ceil((t60 + attack) * this.sr));
    if (len <= 0) return;
    const [gl, gr] = this.gains(pan);
    const fs = filters.map(([ty, f, q]) => new Biquad(this.sr, ty, f, q));
    const r = Math.exp(-LN1000 / (t60 * this.sr));
    const atk = Math.max(1, attack * this.sr);
    let e = 1;
    for (let k = 0; k < len; k++) {
      let x = Math.random() * 2 - 1;
      for (const f of fs) x = f.run(x);
      let g: number;
      if (k < atk) g = k / atk;
      else {
        g = e;
        e *= r;
      }
      const v = x * g * amp;
      this.L[i0 + k] += v * gl;
      this.R[i0 + k] += v * gr;
    }
  }

  /** Sine with a fast exponential pitch drop: table thud, heartbeat, low punch. */
  thump(t: number, fHi: number, fLo: number, amp: number, t60: number, sweep = 0.04, pan = 0): void {
    const i0 = Math.max(0, Math.floor(t * this.sr));
    const len = Math.min(this.n - i0, Math.ceil(t60 * this.sr));
    if (len <= 0) return;
    const [gl, gr] = this.gains(pan);
    const r = Math.exp(-LN1000 / (t60 * this.sr));
    const atk = 0.002 * this.sr;
    let ph = 0;
    let e = 1;
    for (let k = 0; k < len; k++) {
      const tt = k / this.sr;
      const f = fLo + (fHi - fLo) * Math.exp(-tt / sweep);
      ph += (TAU * f) / this.sr;
      // soft saturation adds a touch of 2nd/3rd harmonic so it reads on small speakers
      const s = Math.sin(ph);
      const v = Math.tanh(1.6 * s) * 0.75 * amp * e * (k < atk ? k / atk : 1);
      e *= r;
      this.L[i0 + k] += v * gl;
      this.R[i0 + k] += v * gr;
    }
  }

  /** Brass-like swell: band-limited saw stack whose brightness follows its own envelope. */
  brass(t: number, f: number, dur: number, amp: number, attack: number, pan = 0, detune = 0.004): void {
    const i0 = Math.max(0, Math.floor(t * this.sr));
    const len = Math.min(this.n - i0, Math.ceil(dur * this.sr));
    if (len <= 0) return;
    const [gl, gr] = this.gains(pan);
    const H = Math.min(14, Math.floor((this.sr * 0.4) / f));
    const fr = [f * (1 - detune), f * (1 + detune)];
    const ph = [Math.random() * TAU, Math.random() * TAU];
    for (let k = 0; k < len; k++) {
      const tt = k / this.sr;
      const x = tt / dur;
      // swell up, hold, fall: smooth and slow-attack like a horn section
      const env = tt < attack ? Math.pow(tt / attack, 1.5) : Math.pow(Math.max(0, 1 - (tt - attack) / (dur - attack)), 1.8);
      const bright = 1.2 + 6 * env * (1 - 0.4 * x);
      const q = Math.exp(-1 / bright); // harmonic h weighted by q^h / h
      let v = 0;
      for (let o = 0; o < 2; o++) {
        ph[o] += (TAU * fr[o]) / this.sr;
        const p = ph[o];
        // sin(h·p) by recurrence: s_h = 2cos(p)·s_(h-1) − s_(h-2)
        const c2 = 2 * Math.cos(p);
        let s1 = Math.sin(p);
        let s0 = 0;
        let w = q;
        for (let h = 1; h <= H; h++) {
          v += (s1 / h) * w;
          const s2 = c2 * s1 - s0;
          s0 = s1;
          s1 = s2;
          w *= q;
        }
      }
      v *= 0.5 * amp * env;
      this.L[i0 + k] += v * gl;
      this.R[i0 + k] += v * gr;
    }
  }

  /** Tame top end, block DC, normalize to `peak`, de-click the tail; returns an AudioBuffer. */
  finish(c: AudioContext, peak: number, lp = 10500): AudioBuffer {
    let max = 1e-9;
    for (const ch of [this.L, this.R]) {
      const lo = new Biquad(this.sr, 'lp', lp, 0.707);
      const hi = new Biquad(this.sr, 'hp', 30, 0.707);
      for (let k = 0; k < this.n; k++) {
        const v = hi.run(lo.run(ch[k]));
        ch[k] = v;
        const a = v < 0 ? -v : v;
        if (a > max) max = a;
      }
    }
    const g = (peak * rnd(0.9, 1.04)) / max;
    const fade = Math.min(this.n, Math.floor(0.015 * this.sr));
    const buf = c.createBuffer(2, this.n, this.sr);
    const outs = [buf.getChannelData(0), buf.getChannelData(1)];
    [this.L, this.R].forEach((ch, ci) => {
      const o = outs[ci];
      for (let k = 0; k < this.n; k++) {
        const tail = this.n - k;
        o[k] = ch[k] * g * (tail < fade ? tail / fade : 1);
      }
    });
    return buf;
  }
}

// ---------- building blocks ----------

/** Clay/ceramic casino chip clack: sharp noise transient + two short body modes, often a micro double-hit. */
function chip(s: Synth, t: number, amp: number, bright = 1, pan = 0): void {
  const b = bright * rnd(0.92, 1.08);
  s.hit(t, amp, 0.011 * rnd(0.8, 1.2), [['hp', 1100, 0.7], ['bp', 3300 * b, 2.2]], pan);
  s.hit(t, amp * 0.35, 0.004, [['bp', 6200 * b, 1.2]], pan);
  s.mode(t, 1250 * b, amp * 0.22, 0.03 * rnd(0.8, 1.2), pan);
  s.mode(t, 2850 * b, amp * 0.14, 0.018, pan);
  s.mode(t, 430 * rnd(0.9, 1.1), amp * 0.1, 0.025, pan);
  if (Math.random() < 0.75) {
    // chip edge settling against the chip below
    s.hit(t + rnd(0.005, 0.012), amp * rnd(0.25, 0.45), 0.007, [['bp', 3800 * b, 2.5]], pan);
  }
}

/** Wooden clock / ratchet tick. */
function woodTick(s: Synth, t: number, amp: number, pitch = 1): void {
  s.hit(t, amp, 0.008, [['bp', 2300 * pitch, 3]]);
  s.mode(t, 920 * pitch, amp * 0.42, 0.035);
  s.mode(t, 2140 * pitch, amp * 0.16, 0.018);
  s.mode(t, 360 * pitch, amp * 0.14, 0.03);
}

/** Wheel pointer flap smacking a peg: plastic/wood clack, louder and with a flap-back when slow. */
function pegClack(s: Synth, t: number, amp: number, slow: number): void {
  // Stiff plastic flapper snapping off a metal peg: bright, short, almost no low end.
  const p = rnd(0.95, 1.05);
  s.hit(t, amp, 0.006, [['hp', 1800, 0.7], ['bp', 3800 * p, 1.8]]);
  s.mode(t, 3100 * p, amp * 0.32, 0.018);
  s.mode(t, 1750 * p, amp * 0.14, 0.028 + 0.02 * slow);
  if (slow > 0.55) s.hit(t + rnd(0.025, 0.035), amp * 0.25 * slow, 0.004, [['bp', 3400 * p, 2]]);
}

/** Win punch: deep pitch-dropping hit + low body noise. */
function punch(s: Synth, t: number, amp: number): void {
  s.thump(t, 150, 46, amp, 0.55, 0.035);
  s.hit(t, amp * 0.35, 0.09, [['lp', 420, 0.8]]);
  s.hit(t, amp * 0.12, 0.012, [['bp', 2600, 0.9]]); // the "snap" on top
}

/** Coins / chips raining down: many tiny metallic clinks, densest at the start. */
function cascade(s: Synth, t: number, span: number, count: number, amp: number): void {
  for (let i = 0; i < count; i++) {
    const x = Math.pow(Math.random(), 1.7); // bias towards the beginning
    const at = t + x * span;
    const a = amp * rnd(0.35, 1) * (1 - 0.55 * x);
    const pan = rnd(-0.7, 0.7);
    if (Math.random() < 0.7) {
      s.metal(at, rnd(1700, 3400), a, rnd(0.12, 0.32), pan);
    } else {
      chip(s, at, a * 0.9, rnd(0.95, 1.2), pan);
    }
  }
}

// ---------- sound definitions ----------

type Def = { dur: number; peak: number; lp?: number; render: (s: Synth) => void };

let tickCount = 0;

/** Keep in sync with JackpotPage.tsx: free spin ramps 0→420°/s at 360°/s², then a 6 s easeOut
 *  (quartic) landing over ~4–5 extra turns. The wait for the on-chain result is unknown, so the
 *  cruise segment is a fixed guess. */
const JP_ACC = 360;
const JP_MAX = 420;
const JP_CRUISE = 2.5;
const JP_LAND = 6;
const JP_ACC_T = JP_MAX / JP_ACC;
const JP_TOTAL = JP_ACC_T + JP_CRUISE + JP_LAND;

const DEFS: Record<SoundName, Def> = {
  // Chip pushed out onto the felt and set down: soft slide, then two clacks.
  flipCreated: {
    dur: 0.32,
    peak: 0.55,
    render(s) {
      s.hit(0.0, 0.1, 0.06, [['bp', 1900, 0.8]], 0, 0.035);
      const t1 = rnd(0.055, 0.07);
      chip(s, t1, 1, 1, -0.05);
      chip(s, t1 + rnd(0.05, 0.07), 0.6, 1.05, 0.05);
    },
  },
  // Opponent matches the bet: a short stack of chips landing, three quick clacks.
  flipJoined: {
    dur: 0.34,
    peak: 0.6,
    render(s) {
      let t = 0.005;
      [1, 0.8, 0.62].forEach((a, i) => {
        chip(s, t, a, 1 - i * 0.04, rnd(-0.15, 0.15));
        t += rnd(0.038, 0.062);
      });
    },
  },
  // 3-2-1 before a flip / replay spin: a tight low hit like an arena countdown drum, with a dry snap on top.
  countBeat: {
    dur: 0.45,
    peak: 0.55,
    render(s) {
      s.thump(0, 140, 58, 0.38, 0.22, 0.03);
      s.mode(0, 330, 0.6, 0.16); // tom body: what laptop speakers actually play
      s.mode(0, 520, 0.16, 0.09);
      s.hit(0, 0.75, 0.012, [['bp', 1900, 1.1]]); // rim click
    },
  },
  // The last count ("1"): same drum, pitched up, with a short bright metallic accent so it reads as "go".
  countLast: {
    dur: 0.7,
    peak: 0.62,
    render(s) {
      s.thump(0, 200, 72, 0.4, 0.26, 0.03);
      s.mode(0, 495, 0.65, 0.2);
      s.mode(0, 780, 0.18, 0.12);
      s.hit(0, 0.8, 0.014, [['bp', 2600, 1.1]]);
      s.metal(0.004, rnd(1350, 1450), 0.3, 0.4);
    },
  },
  // Coin flip, synced to the animation (MatchScreen: 5 turns in FLIP_MS 3.4 s, CSS cubic-bezier(.15,.7,.2,1)).
  // Thumb flick ting, then a short bright "shing" every time the coin turns face-on (twice per turn),
  // fast at first and spacing out as it slows, so you hear each flip you see.
  coinSpin: {
    dur: 3.55,
    peak: 0.4,
    render(s) {
      s.hit(0, 0.45, 0.005, [['bp', 3400, 1.2]]); // thumbnail on the coin edge
      s.mode(0, 240, 0.1, 0.035); // thumb knock
      s.metal(0.002, rnd(1900, 2200), 0.55, 0.7); // the flick ring
      const bez = (a: number, b: number, t: number) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
      const progress = (x: number) => {
        // solve x(t) = x for the CSS curve, then return y(t)
        let lo = 0;
        let hi = 1;
        for (let i = 0; i < 30; i++) {
          const m = (lo + hi) / 2;
          if (bez(0.15, 0.2, m) < x) lo = m;
          else hi = m;
        }
        return bez(0.7, 1, (lo + hi) / 2);
      };
      const FLIP = 3.4;
      const TURNS = 5;
      let next = 0.5; // half turns
      let prevT = 0;
      for (let t = 0.04; t < FLIP; t += 0.001) {
        const halfTurns = progress(t / FLIP) * TURNS * 2;
        if (halfTurns >= next) {
          const speed = 0.5 / Math.max(0.001, t - prevT); // half turns per second
          prevT = t;
          const fast = Math.min(1, speed / 6);
          const amp = (0.16 + 0.2 * fast) * rnd(0.85, 1.1);
          s.metal(t, rnd(3300, 3900), amp, 0.05 + 0.05 * (1 - fast), (next % 1 === 0 ? 0.15 : -0.15));
          s.hit(t, amp * 0.5, 0.01 + 0.02 * (1 - fast), [['bp', rnd(2400, 3000), 1.3]]); // air flick
          next += 1;
        }
      }
    },
  },
  // Coin slaps the table: dull thud + short damped clink + a few shrinking bounces and a chatter.
  coinLand: {
    dur: 0.8,
    peak: 0.75,
    render(s) {
      const f0 = rnd(1900, 2500);
      s.thump(0, 190, 62, 0.9, 0.17, 0.02);
      s.hit(0, 0.55, 0.045, [['lp', 520, 0.7]]);
      s.hit(0, 0.35, 0.005, [['bp', 4800, 1]]);
      s.metal(0.002, f0, 0.42, 0.42);
      let t = 0.002;
      let gap = rnd(0.06, 0.08);
      let a = 0.3;
      for (let i = 0; i < 5; i++) {
        t += gap;
        s.metal(t, jit(f0, 0.01), a, 0.16 - i * 0.02);
        s.hit(t, a * 0.6, 0.004, [['bp', 4200, 1.2]]);
        s.thump(t, 160, 70, a * 0.5, 0.05, 0.01);
        gap *= rnd(0.62, 0.74);
        a *= rnd(0.55, 0.68);
      }
      // final edge chatter as it settles flat
      for (let i = 0; i < 6; i++) {
        t += rnd(0.007, 0.014);
        s.hit(t, a * 0.5 * (1 - i / 7), 0.003, [['bp', jit(3600, 0.15), 1.5]]);
      }
    },
  },
  // Win: deep punch, a short low brass swell (root + fifth, no jingle) and a coin/chip shower.
  flipWin: {
    dur: 1.25,
    peak: 0.82,
    render(s) {
      punch(s, 0, 1);
      const root = rnd(108, 114);
      s.brass(0.01, root, 0.75, 0.16, 0.1, -0.15);
      s.brass(0.01, root * 1.5, 0.7, 0.1, 0.12, 0.15);
      cascade(s, 0.04, 0.75, 22, 0.26);
    },
  },
  // Chip tossed onto the pot: one bright clack and the chips underneath rattling.
  jpJoin: {
    dur: 0.26,
    peak: 0.5,
    render(s) {
      chip(s, 0.004, 1, 1.08, rnd(-0.1, 0.1));
      chip(s, rnd(0.04, 0.05), 0.42, 1.15, rnd(-0.3, 0.3));
      chip(s, rnd(0.07, 0.09), 0.25, 1.2, rnd(-0.3, 0.3));
    },
  },
  // Countdown armed: low muffled heartbeat (lub-dub).
  jpCountdown: {
    dur: 0.7,
    peak: 0.6,
    lp: 4000,
    render(s) {
      s.thump(0, 100, 46, 1, 0.24, 0.03);
      s.hit(0, 0.32, 0.06, [['lp', 340, 0.8]]);
      s.hit(0, 0.08, 0.02, [['bp', 900, 1]]);
      const t = rnd(0.22, 0.26);
      s.thump(t, 118, 52, 0.72, 0.2, 0.025);
      s.hit(t, 0.24, 0.05, [['lp', 380, 0.8]]);
      s.hit(t, 0.06, 0.02, [['bp', 1000, 1]]);
    },
  },
  // Last seconds: woody clock tick, alternating tick / tock.
  jpTick: {
    dur: 0.09,
    peak: 0.32,
    render(s) {
      const tock = tickCount++ % 2 === 1;
      woodTick(s, 0.002, 1, (tock ? 0.84 : 1) * rnd(0.98, 1.02));
    },
  },
  // Prize wheel: pointer clacking over 12 pegs per turn, following the wheel's own motion
  // (spin-up, cruise, then the 6 s quartic easeOut to a stop), plus a faint bearing rumble.
  jpSpin: {
    dur: JP_TOTAL + 0.25,
    peak: 0.4,
    render(s) {
      const landDeg = rnd(4.2, 4.8) * 360;
      const angle = (t: number): number => {
        if (t < JP_ACC_T) return 0.5 * JP_ACC * t * t;
        const a1 = 0.5 * JP_ACC * JP_ACC_T * JP_ACC_T;
        if (t < JP_ACC_T + JP_CRUISE) return a1 + JP_MAX * (t - JP_ACC_T);
        const a2 = a1 + JP_MAX * JP_CRUISE;
        const k = Math.min(1, (t - JP_ACC_T - JP_CRUISE) / JP_LAND);
        return a2 + landDeg * (1 - Math.pow(1 - k, 4));
      };
      const PEG = 30;
      const step = 0.0005;
      const vMax = (4 * landDeg) / JP_LAND; // fastest point: start of the landing
      let next = PEG * rnd(0.3, 1);
      let prev = 0;
      for (let t = 0; t < JP_TOTAL; t += step) {
        const a = angle(t);
        if (a >= next) {
          const v = (a - prev) / step;
          const slow = 1 - Math.min(1, v / 500);
          pegClack(s, t, rnd(0.85, 1) * (0.7 + 0.3 * slow), slow);
          next += PEG;
        }
        prev = a;
      }
      // bearing rumble, proportional to speed
      const { sr, n, L, R } = s;
      const lo = new Biquad(sr, 'lp', 180, 0.8);
      let pa = 0;
      for (let k = 0; k < n; k++) {
        const t = k / sr;
        const a = angle(t);
        const v = k === 0 ? 0 : (a - pa) * sr;
        pa = a;
        const r = lo.run(Math.random() * 2 - 1) * 0.12 * Math.min(1, v / vMax);
        L[k] += r;
        R[k] += r;
      }
    },
  },
  // Replay wheel (JackpotReplay): no waiting for the chain, just a 6.5 s quartic ease-out over
  // about 5.5 turns, so the pointer clacks start fast and slow down with the wheel.
  jpReplaySpin: {
    dur: 6.75,
    peak: 0.4,
    render(s) {
      const SPIN = 6.5;
      const deg = 360 * 5 + rnd(60, 300);
      const PEG = 30;
      const step = 0.0005;
      let next = PEG * rnd(0.3, 1);
      let prev = 0;
      for (let t = 0; t < SPIN; t += step) {
        const a = deg * (1 - Math.pow(1 - t / SPIN, 4));
        if (a >= next) {
          const v = (a - prev) / step;
          const slow = 1 - Math.min(1, v / 500);
          pegClack(s, t, rnd(0.85, 1) * (0.7 + 0.3 * slow), slow);
          next += PEG;
        }
        prev = a;
      }
    },
  },
  // Jackpot win: bigger punch, wide low brass swell and a long coin/chip shower.
  jpWin: {
    dur: 2.1,
    peak: 0.88,
    render(s) {
      punch(s, 0, 1);
      punch(s, 0.012, 0.35);
      const root = rnd(96, 102);
      s.brass(0.02, root, 1.5, 0.15, 0.28, -0.3);
      s.brass(0.02, root * 1.5, 1.45, 0.1, 0.32, 0.3);
      s.brass(0.03, root * 2, 1.4, 0.06, 0.36, 0);
      cascade(s, 0.03, 1.7, 55, 0.24);
    },
  },
};

// ---------- playback guards ----------

const played = new Set<string>();
const lastAt = new Map<SoundName, number>();
let voices = 0;

export function play(name: SoundName, eventId?: string): void {
  try {
    if (!enabled) return;
    const key = eventId != null ? `${name}:${eventId}` : null;
    if (key && played.has(key)) return;

    const now = performance.now();
    const gap = name === 'jpTick' ? 300 : 120;
    const last = lastAt.get(name);
    if (last !== undefined && now - last < gap) return;
    if (voices >= MAX_VOICES) return;

    const c = getCtx();
    if (!c || !master) return;
    if (c.state !== 'running') {
      void c.resume().catch(() => {});
      // resume() is async; if it isn't running yet, skip this sound rather than queue it late.
      if ((c.state as AudioContextState) !== 'running') return;
    }

    if (key) {
      played.add(key);
      if (played.size > 500) {
        const first = played.values().next().value;
        if (first !== undefined) played.delete(first);
      }
    }
    lastAt.set(name, now);

    const def = DEFS[name];
    const s = new Synth(c.sampleRate, def.dur);
    def.render(s);
    const src = c.createBufferSource();
    src.buffer = s.finish(c, def.peak, def.lp);
    src.connect(master);
    src.start(c.currentTime + 0.005);

    voices++;
    window.setTimeout(() => {
      voices = Math.max(0, voices - 1);
    }, Math.ceil(def.dur * 1000) + 40);
  } catch {
    /* never throw */
  }
}
