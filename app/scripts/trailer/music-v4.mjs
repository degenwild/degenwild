// DegenWild teaser v4 soundtrack: an esports / trap-EDM hype cue, synthesized sample by sample in Node (no samples,
// no downloads, no licensed audio). A minor, i-VI-III-VII (Am F C G).
//   build (hook card): filtered teaser of the lead hook, accelerating snare roll, white-noise riser, 808 dive
//   drop (logo hit): supersaw lead hook (4-bar motif, varied on the repeat), 16th pluck arp, sidechained pads,
//                    punchy kick, clap, hats with 32nd rolls, gliding 808
//   coin win: one-beat break + impact; jackpot: wider chorus with an octave layer, two-beat breakdown/fill + impact
//   end card: final hit, then the hook's last note, pad and reverb ring out.
// renderMusic(path, plan) writes 48 kHz stereo 16-bit (unmastered; the editor masters to -14 LUFS).
import { writeFileSync } from 'node:fs';

const SR = 48000;
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
const noise = () => Math.random() * 2 - 1;

class Biquad {
  constructor(type = 'lp', f = 1000, q = 0.707) { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(type, f, q); }
  set(type, f, q) {
    const w = (2 * Math.PI * Math.min(Math.max(f, 10), SR * 0.45)) / SR, c = Math.cos(w), a = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
    else { b0 = a; b1 = 0; b2 = -a; }
    const a0 = 1 + a;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = (-2 * c) / a0; this.a2 = (1 - a) / a0;
    this.type = type; this.q = q;
    return this;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Band-limited saw (polyBLEP). */
class Saw {
  constructor(phase = Math.random()) { this.p = phase; }
  next(f) {
    const dt = f / SR;
    this.p += dt; if (this.p >= 1) this.p -= 1;
    const t = this.p;
    let v = 2 * t - 1;
    if (t < dt) { const x = t / dt; v -= x + x - x * x - 1; }
    else if (t > 1 - dt) { const x = (t - 1) / dt; v -= x * x + x + x + 1; }
    return v;
  }
}

const adsr = (t, len, a, d, s, r) => {
  if (t < 0) return 0;
  let v = t < a ? t / a : t < a + d ? 1 - (1 - s) * ((t - a) / d) : s;
  if (t > len) v *= Math.max(0, 1 - (t - len) / r);
  return v;
};

/** Schroeder/Freeverb-ish stereo reverb. */
function reverb(inp, room = 0.86, damp = 0.35) {
  const n = inp.length, out = [new Float32Array(n), new Float32Array(n)];
  const sets = [[1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], [1139, 1211, 1300, 1379, 1445, 1514, 1580, 1640]];
  sets.forEach((combs, ch) => {
    const cs = combs.map((d) => ({ b: new Float32Array(d), i: 0, lp: 0 }));
    const aps = [556, 441, 341, 225].map((d) => ({ b: new Float32Array(d + ch * 23), i: 0 }));
    const o = out[ch];
    for (let t = 0; t < n; t++) {
      const x = inp[t] * 0.015;
      let s = 0;
      for (const c of cs) {
        const y = c.b[c.i];
        c.lp = y * (1 - damp) + c.lp * damp;
        c.b[c.i] = x + c.lp * room;
        if (++c.i >= c.b.length) c.i = 0;
        s += y;
      }
      for (const a of aps) {
        const y = a.b[a.i];
        a.b[a.i] = s + y * 0.5;
        if (++a.i >= a.b.length) a.i = 0;
        s = y - s * 0.5;
      }
      o[t] = s;
    }
  });
  return out;
}

/** Stereo chorus: two modulated short delays. */
function chorus(L, R, depthMs = 3.5, baseMs = 14, rate = 0.6, mix = 0.45) {
  const n = L.length, size = SR / 10, bl = new Float32Array(size), br = new Float32Array(size);
  const oL = new Float32Array(n), oR = new Float32Array(n);
  const read = (b, w, dSamp) => { let p = w - dSamp; while (p < 0) p += size; const i = Math.floor(p), f = p - i; return b[i % size] * (1 - f) + b[(i + 1) % size] * f; };
  for (let t = 0; t < n; t++) {
    const w = t % size;
    bl[w] = L[t]; br[w] = R[t];
    const m = Math.sin((2 * Math.PI * rate * t) / SR);
    const dl = ((baseMs + depthMs * m) * SR) / 1000, dr = ((baseMs - depthMs * m + 3) * SR) / 1000;
    oL[t] = L[t] * (1 - mix) + read(br, w, dr) * mix; // cross-feed for width
    oR[t] = R[t] * (1 - mix) + read(bl, w, dl) * mix;
  }
  return [oL, oR];
}

/** Ping-pong delay (time in s), returns wet only. */
function pingpong(L, R, time, fb = 0.35, tone = 3500) {
  const n = L.length, d = Math.round(time * SR), bl = new Float32Array(d), br = new Float32Array(d);
  const oL = new Float32Array(n), oR = new Float32Array(n), lp1 = new Biquad('lp', tone), lp2 = new Biquad('lp', tone);
  for (let t = 0; t < n; t++) {
    const i = t % d, yl = bl[i], yr = br[i];
    bl[i] = lp1.run((L[t] + R[t]) * 0.5 + yr * fb);
    br[i] = lp2.run(yl * fb);
    oL[t] = yl; oR[t] = yr;
  }
  return [oL, oR];
}

// Hook: [beat, length, midi] over 4 bars; a variation for the repeat lifts the last bar.
const MOTIF = [
  [0, 0.75, 76], [0.75, 0.75, 76], [1.5, 0.5, 74], [2, 1, 72], [3, 0.5, 69], [3.5, 0.5, 72],
  [4, 0.75, 74], [4.75, 0.75, 72], [5.5, 0.5, 69], [6, 1.5, 72], [7.5, 0.5, 67],
  [8, 0.75, 76], [8.75, 0.75, 76], [9.5, 0.5, 79], [10, 1, 77], [11, 0.5, 76], [11.5, 0.5, 74],
  [12, 0.75, 74], [12.75, 0.75, 72], [13.5, 0.5, 71], [14, 2, 69],
];
const MOTIF_B = MOTIF.slice(0, -1).concat([[14, 0.5, 76], [14.5, 0.5, 79], [15, 1, 81]]);
const CHORDS = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]]; // Am, F, C(/G), G
const ROOTS = [33, 29, 36, 31]; // 808 roots: A1, F1, C2, G1

/**
 * plan: { dur, bpm, drop, hits: [coinWin, jackpotWin], jackpot (section start), end }  (output seconds)
 */
export function renderMusic(path, plan) {
  const { dur, bpm, drop, hits: [cfWin, jpWin], jackpot, end } = plan;
  const B = 60 / bpm, BAR = 4 * B, N = Math.ceil(dur * SR);
  const bus = () => [new Float32Array(N), new Float32Array(N)];
  const drums = bus(), bass = bus(), lead = bus(), arp = bus(), pad = bus(), fx = bus();
  const send = new Float32Array(N); // reverb send (mono)
  const put = (b, i, l, r = l, s = 0) => { if (i >= 0 && i < N) { b[0][i] += l; b[1][i] += r; send[i] += s; } };

  const breaks = [[cfWin - B, cfWin], [jpWin - 2 * B, jpWin]];
  const inBreak = (t) => breaks.some(([a, b]) => t >= a && t < b);
  const groove = (t) => t >= drop && t < end && !inBreak(t);
  const bar = (t) => Math.floor((t - drop) / BAR);
  const chordAt = (t) => (t < drop ? 0 : (((bar(t) % 4) + 4) % 4));

  // ---- kick times -> sidechain envelope (pads, arp, lead, bass duck under every kick)
  const kicks = [];
  for (let t = drop; t < end; t += B) if (!inBreak(t)) kicks.push(t);
  const duckArr = new Float32Array(N).fill(1);
  for (const k of kicks) {
    const i0 = Math.round(k * SR);
    for (let j = 0; j < B * SR && i0 + j < N; j++) {
      const x = j / SR / (B * 0.62);
      duckArr[i0 + j] = Math.min(duckArr[i0 + j], x >= 1 ? 1 : 0.18 + 0.82 * Math.sin((x * Math.PI) / 2) ** 2);
    }
  }

  // ---- drums
  const kick = (t0, amp = 1) => {
    const i0 = Math.round(t0 * SR);
    let ph = 0;
    for (let j = 0; j < SR * 0.5; j++) {
      const t = j / SR;
      ph += (46 + 190 * Math.exp(-t * 38) + 40 * Math.exp(-t * 300)) / SR;
      const body = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 10);
      const click = j < 90 ? noise() * 0.5 * (1 - j / 90) : 0;
      const s = Math.tanh((body * 1.6 + click) * 1.3) * 0.85 * amp;
      put(drums, i0 + j, s);
    }
  };
  const clap = (t0, amp = 1) => {
    const bp = new Biquad('bp', 1700, 0.8), hp = new Biquad('hp', 400), i0 = Math.round(t0 * SR);
    for (let j = 0; j < SR * 0.35; j++) {
      const t = j / SR;
      const env = Math.exp(-t * 18) + 0.8 * Math.exp(-Math.abs(t - 0.011) * 400) + 0.7 * Math.exp(-Math.abs(t - 0.022) * 400);
      const s = (bp.run(noise()) * env * 0.9 + Math.sin(2 * Math.PI * 205 * t) * Math.exp(-t * 35) * 0.35) * amp;
      const v = hp.run(s);
      put(drums, i0 + j, v * 0.95, v, v * 0.6);
    }
  };
  const snare = (t0, amp, pitch = 1) => {
    const bp = new Biquad('bp', 2400 * pitch, 0.7), i0 = Math.round(t0 * SR);
    for (let j = 0; j < SR * 0.12; j++) {
      const t = j / SR;
      const s = (bp.run(noise()) * 0.8 + Math.sin(2 * Math.PI * 230 * pitch * t) * 0.4) * Math.exp(-t * 32) * amp;
      put(drums, i0 + j, s, s, s * 0.5);
    }
  };
  const hat = (t0, amp, decay = 70, pan = 0) => {
    const hp = new Biquad('hp', 8000, 0.8), i0 = Math.round(t0 * SR);
    for (let j = 0; j < SR * 0.12; j++) {
      const s = hp.run(noise()) * Math.exp(-(j / SR) * decay) * amp;
      put(drums, i0 + j, s * (1 - pan), s * (1 + pan));
    }
  };
  for (const k of kicks) kick(k);
  for (let t = drop; t < end - 1e-6; t += B / 4) {
    if (inBreak(t)) continue;
    const step = Math.round((t - drop) / (B / 4)), inBar = step % 16;
    if (inBar === 4 || inBar === 12) clap(t);
    const open = inBar % 4 === 2;
    hat(t, open ? 0.28 : 0.12, open ? 22 : 75, step % 2 ? -0.35 : 0.35);
    // Trap-style 32nd roll at the end of every second bar.
    if (inBar === 14 && Math.floor(step / 16) % 2 === 1) for (let r = 1; r < 4; r++) hat(t + (r * B) / 8, 0.07 + r * 0.02, 90, 0.2);
  }
  // Build: snare roll speeding up (quarters -> 8ths -> 16ths -> 32nds), rising in pitch and level.
  const roll = (from, to, steps) => {
    for (const [a, b, div] of steps) {
      for (let t = from + a * B; t < from + b * B - 1e-6 && t < to; t += B / div) {
        const k = (t - from) / (to - from);
        snare(t, 0.25 + 0.65 * k * k, 0.9 + 0.5 * k);
      }
    }
  };
  roll(0, drop - B / 4, [[0, 2, 1], [2, 4, 2], [4, 5, 4], [5, 6, 8]]);
  roll(jpWin - 2 * B, jpWin, [[0, 1, 4], [1, 2, 8]]);

  // ---- 808: sine + drive, gliding between notes; dives into the drop
  {
    const notes = [];
    for (let b0 = drop; b0 < end - 1e-6; b0 += BAR) {
      const r = ROOTS[chordAt(b0 + 0.01)];
      notes.push([b0, 1.25, r], [b0 + 1.5 * B, 0.9, r], [b0 + 2.5 * B, 0.45, r + 12], [b0 + 3 * B, 0.9, r + 7]);
    }
    let ph = 0, f = midi(45), target = f;
    const lp = new Biquad('lp', 900, 0.7);
    for (let i = Math.round((drop - B) * SR); i < N; i++) {
      const t = i / SR;
      let amp = 0;
      if (t < drop) { // dive: A2 sliding down to A1 under the build's last beat
        const k = (t - (drop - B)) / B;
        target = midi(45 - 12 * k * k);
        amp = 0.5 * k * (t < drop - B / 4 ? 1 : 0);
      } else if (t < end) {
        const nt = notes.findLast((n) => n[0] <= t);
        if (nt && groove(t)) {
          target = midi(nt[2]);
          const age = t - nt[0];
          amp = age < nt[1] * B ? Math.min(1, age / 0.004) * Math.exp(-age * 2.2) : Math.max(0, 1 - (age - nt[1] * B) / 0.04) * Math.exp(-age * 2.2);
        }
      } else {
        const age = t - end; target = midi(33); amp = Math.exp(-age * 1.4) * (age < 1.6 ? 1 : 0);
      }
      f += (target - f) * (1 - Math.exp(-1 / (0.035 * SR))); // ~35 ms portamento
      ph += f / SR;
      const s = lp.run(Math.tanh(Math.sin(2 * Math.PI * ph) * 2.2) * 0.62 + Math.sin(2 * Math.PI * ph) * 0.4) * amp;
      put(bass, i, s * 0.5 * duckArr[i] ** 0.5);
    }
  }

  // ---- lead: 7-voice supersaw, stereo-spread, per-note filter; build plays a filtered teaser of the hook
  const leadNote = (t0, lenB, m, vel, cutoffAt, octave = 0) => {
    const len = lenB * B, i0 = Math.round(t0 * SR), f0 = midi(m + octave);
    const det = [-0.19, -0.11, -0.05, 0, 0.05, 0.11, 0.19], pan = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9];
    const saws = det.map(() => new Saw());
    const fl = new Biquad('lp', 3000, 0.9), fr = new Biquad('lp', 3000, 0.9);
    for (let j = 0; j < (len + 0.25) * SR; j++) {
      const t = j / SR, i = i0 + j;
      if (i >= N) break;
      const e = adsr(t, len, 0.004, 0.12, 0.72, 0.18) * vel;
      if (e <= 0 && t > len) break;
      if (j % 32 === 0) { const c = cutoffAt(t0 + t) * (0.6 + 0.8 * Math.exp(-t * 9)); fl.set('lp', c, 0.9); fr.set('lp', c, 0.9); }
      let l = 0, r = 0;
      for (let v = 0; v < 7; v++) {
        const x = saws[v].next(f0 * 2 ** (det[v] / 12)) * (v === 3 ? 1.2 : 0.8);
        l += x * (1 - pan[v]) * 0.5; r += x * (1 + pan[v]) * 0.5;
      }
      const d = i < N ? duckArr[i] ** 0.6 : 1;
      const ol = fl.run(l) * e * 0.32 * d, or = fr.run(r) * e * 0.32 * d;
      put(lead, i, ol, or, (ol + or) * 0.5);
    }
  };
  const buildCut = (t) => 250 * (6500 / 250) ** Math.min(1, Math.max(0, t / drop) ** 1.6);
  for (const [b, l, m] of MOTIF) if (b < 6) leadNote(b * B, l, m, 0.45 + 0.4 * (b / 6), buildCut);
  const chorusCut = (t) => (t >= jpWin - 2 * B && t < jpWin ? 1400 : 7000);
  for (let start = drop, rep = 0; start < end - 1e-6; start += 4 * BAR, rep++) {
    const motif = rep % 2 ? MOTIF_B : MOTIF;
    for (const [b, l, m] of motif) {
      const t = start + b * B;
      if (t >= end) break;
      if (t >= cfWin - B && t < cfWin) continue; // let the break breathe
      leadNote(t, Math.min(l, (end - t) / B), m, 0.9, chorusCut);
      if (t >= jackpot) leadNote(t, Math.min(l, (end - t) / B), m, 0.35, chorusCut, 12); // jackpot: octave layer
    }
  }
  // Ending: the hook's home note rings out over the final hit.
  leadNote(end, 3.5, 69, 0.85, () => 5000);
  leadNote(end, 3.5, 57, 0.5, () => 3000);

  // ---- arp: 16th plucks on chord tones, ping-pong panned
  {
    const pat = [0, 1, 2, 3, 2, 1, 2, 3];
    for (let t = drop, s = 0; t < end - 1e-6; t += B / 4, s++) {
      if (inBreak(t)) continue;
      const ch = CHORDS[chordAt(t + 1e-4)], tones = [ch[0], ch[1], ch[2], ch[0] + 12];
      const m = tones[pat[s % 8]] + (t >= jackpot ? 12 : 0);
      const i0 = Math.round(t * SR), saw = new Saw(0), saw2 = new Saw(0.5), fl = new Biquad('lp', 2500, 1.2);
      const pan = s % 2 ? -0.55 : 0.55, w = t >= jackpot ? 0.75 : 0.55;
      for (let j = 0; j < SR * 0.16; j++) {
        const tt = j / SR, i = i0 + j;
        if (i >= N) break;
        if (j % 32 === 0) fl.set('lp', 700 + 4200 * Math.exp(-tt * 22), 1.2);
        const x = fl.run(saw.next(midi(m)) + saw2.next(midi(m) * 1.004)) * Math.exp(-tt * 16) * 0.17 * duckArr[i];
        put(arp, i, x * (1 - pan * w), x * (1 + pan * w), x * 0.6);
      }
    }
  }

  // ---- pad: wide supersaw chords, slow attack, heavily sidechained in the groove
  {
    const voices = [];
    for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) voices.push({ k, det: (d - 1) * 0.12, pan: (d - 1) * 0.8, saw: new Saw() });
    const fl = new Biquad('lp', 800, 0.7), fr = new Biquad('lp', 800, 0.7);
    for (let i = 0; i < N; i++) {
      const t = i / SR;
      const ch = t >= end ? CHORDS[0] : CHORDS[chordAt(t)];
      if (i % 64 === 0) {
        const c = t < drop ? 300 + 1700 * (t / drop) ** 2 : t >= end ? Math.max(250, 2600 * Math.exp(-(t - end) * 1.1)) : t >= jpWin - 2 * B && t < jpWin ? 900 : 2600;
        fl.set('lp', c, 0.7); fr.set('lp', c, 0.7);
      }
      let l = 0, r = 0;
      for (const v of voices) { const x = v.saw.next(midi(ch[v.k]) * 2 ** (v.det / 12)); l += x * (1 - v.pan); r += x * (1 + v.pan); }
      const g = (t < drop ? 0.08 + 0.12 * (t / drop) : t >= end ? 0.22 * Math.exp(-(t - end) * 0.9) : 0.17) * (t >= drop - B / 4 && t < drop ? 0 : 1);
      const d = duckArr[i];
      const ol = fl.run(l) * g * 0.12 * d, or = fr.run(r) * g * 0.12 * d;
      put(pad, i, ol, or, (ol + or) * 0.8);
    }
  }

  // ---- fx: white-noise risers, reverse swell into the coin hit, impacts, a low drone under the build
  const riser = (from, to, amp) => {
    const bp = new Biquad('bp', 500, 1.1), hp = new Biquad('hp', 200);
    for (let i = Math.round(Math.max(0, from) * SR); i < Math.round(to * SR) && i < N; i++) {
      const k = (i / SR - from) / (to - from);
      if (i % 32 === 0) bp.set('bp', 400 * (9000 / 400) ** k, 1.1);
      const x = hp.run(bp.run(noise())) * amp * k * k * 1.6;
      put(fx, i, x * (1 - 0.3 * Math.sin(k * 20)), x * (1 + 0.3 * Math.sin(k * 20)), x * 0.5);
    }
  };
  riser(0, drop - B / 4, 0.42);
  riser(cfWin - 2 * B, cfWin, 0.28);
  riser(jpWin - 2 * B, jpWin, 0.4);
  const impact = (t0, amp, tail = 1.6) => {
    const i0 = Math.round(t0 * SR), hp = new Biquad('hp', 2800), lp = new Biquad('lp', 11000);
    let ph = 0;
    for (let j = 0; j < SR * (tail + 0.8); j++) {
      const t = j / SR;
      ph += (30 + 120 * Math.exp(-t * 10)) / SR;
      const boom = Math.tanh(Math.sin(2 * Math.PI * ph) * 1.5) * Math.exp(-t * (2.4 / tail));
      const crash = lp.run(hp.run(noise())) * Math.exp(-t * (3.2 / tail)) * 0.42;
      put(fx, i0 + j, (boom * 0.8 + crash) * amp, (boom * 0.8 + crash * 0.9) * amp, crash * amp * 1.4 + boom * 0.08);
    }
    kick(t0, amp);
  };
  impact(drop, 1);
  impact(cfWin, 0.9);
  impact(jpWin, 1);
  impact(end, 1.05, 2.6);

  // ---- mix: per-bus effects, reverb return, glue, soft clip
  const [lcL, lcR] = chorus(lead[0], lead[1], 3.5, 14, 0.5, 0.4);
  const [ldL, ldR] = pingpong(lcL, lcR, 0.75 * B, 0.33, 4200);
  const [adL, adR] = pingpong(arp[0], arp[1], 0.75 * B, 0.28, 3000);
  const [pcL, pcR] = chorus(pad[0], pad[1], 5, 18, 0.25, 0.5);
  const [rvL, rvR] = reverb(send, 0.87, 0.3);
  const out = Buffer.alloc(N * 4);
  const subHP = [new Biquad('hp', 28), new Biquad('hp', 28)];
  let env = 0;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    let l = drums[0][i] * 0.95 + bass[0][i] + lcL[i] + ldL[i] * 0.3 + arp[0][i] + adL[i] * 0.35 + pcL[i] + fx[0][i] * 0.85 + rvL[i] * 0.9;
    let r = drums[1][i] * 0.95 + bass[1][i] + lcR[i] + ldR[i] * 0.3 + arp[1][i] + adR[i] * 0.35 + pcR[i] + fx[1][i] * 0.85 + rvR[i] * 0.9;
    // Punch-in: a short silence just before the drop.
    if (t >= drop - B / 4 && t < drop) { l *= 0.05; r *= 0.05; }
    l = subHP[0].run(l); r = subHP[1].run(r);
    const lvl = Math.max(Math.abs(l), Math.abs(r));
    env = lvl > env ? env + (lvl - env) * 0.01 : env + (lvl - env) * 0.0002; // gentle glue compressor
    const g = env > 0.7 ? 0.7 / env : 1;
    const fade = t > dur - 0.5 ? Math.max(0, (dur - t) / 0.5) : 1;
    const ol = Math.tanh(l * g * 0.9) * fade, or = Math.tanh(r * g * 0.9) * fade;
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ol)) * 32000), i * 4);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, or)) * 32000), i * 4 + 2);
  }
  const hdr = Buffer.alloc(44);
  hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + out.length, 4); hdr.write('WAVE', 8); hdr.write('fmt ', 12);
  hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22); hdr.writeUInt32LE(SR, 24);
  hdr.writeUInt32LE(SR * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(out.length, 40);
  writeFileSync(path, Buffer.concat([hdr, out]));
}
