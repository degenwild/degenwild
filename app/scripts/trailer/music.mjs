// DegenWild trailer v3 soundtrack, synthesized sample by sample (no samples, no licensed audio).
// Cinematic electronic at 125 bpm: intro pad + riser, a drop on the logo, a rolling 16th bass groove with kick, clap and
// hats, a one-beat break + impact on each big hit (coin win, jackpot win), whooshes on the transitions, and a final hit
// on the end card that rings out. renderMusic() writes a 48 kHz stereo 16-bit WAV (unnormalized; edit-v3 masters it).
import { writeFileSync } from 'node:fs';

const SR = 48000;

class Biquad {
  constructor() { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set('lp', 1000, 0.7); }
  set(type, f, q) {
    const w = (2 * Math.PI * Math.min(f, SR * 0.45)) / SR, c = Math.cos(w), a = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    else { b0 = a; b1 = 0; b2 = -a; } // band-pass, 0 dB peak
    const a0 = 1 + a;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = (-2 * c) / a0; this.a2 = (1 - a) / a0;
    return this;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Schroeder reverb, mono in, stereo out. */
function reverb(input, decay = 0.82, mix = 1) {
  const n = input.length;
  const outL = new Float32Array(n), outR = new Float32Array(n);
  const run = (out, combs, aps) => {
    const bufs = combs.map((d) => ({ d, b: new Float32Array(d), i: 0, lp: 0 }));
    const ab = aps.map((d) => ({ d, b: new Float32Array(d), i: 0 }));
    for (let t = 0; t < n; t++) {
      let s = 0;
      for (const c of bufs) {
        const y = c.b[c.i];
        c.lp = y * 0.7 + c.lp * 0.3; // damping
        c.b[c.i] = input[t] + c.lp * decay;
        c.i = (c.i + 1) % c.d;
        s += y;
      }
      s /= bufs.length;
      for (const a of ab) {
        const y = a.b[a.i];
        const v = s + y * 0.5;
        a.b[a.i] = v;
        a.i = (a.i + 1) % a.d;
        s = y - v * 0.5;
      }
      out[t] = s * mix;
    }
  };
  run(outL, [1557, 1617, 1491, 1422], [225, 556]);
  run(outR, [1277, 1356, 1188, 1116], [341, 441]);
  return [outL, outR];
}

const noise = () => Math.random() * 2 - 1;
const saw = (ph) => 2 * (ph - Math.floor(ph + 0.5));
const midi = (m) => 440 * 2 ** ((m - 69) / 12);

/**
 * plan: { dur, bpm, drop, hits: [s...] (coin win, jackpot win), end, whooshes: [s...] }
 * All times in output seconds. The groove runs from drop to end; each hit gets a one-beat break before it.
 */
export function renderMusic(path, plan) {
  const { dur, bpm = 125, drop, hits, end, whooshes = [] } = plan;
  const B = 60 / bpm, N = Math.ceil(dur * SR);
  const L = new Float32Array(N), R = new Float32Array(N), send = new Float32Array(N);
  const add = (i, l, r = l, s = 0) => { if (i >= 0 && i < N) { L[i] += l; R[i] += r; send[i] += s; } };
  const breaks = hits.map((h) => [h - B, h]);
  const inBreak = (t) => breaks.some(([a, b]) => t >= a && t < b);
  const grooveOn = (t) => t >= drop && t < end && !inBreak(t);
  // Chords per bar (4 beats) from the drop: Am, F, Dm, E (A minor, dark and driving).
  const prog = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
  const roots = [33, 29, 26, 28];
  const barOf = (t) => (((Math.floor((t - drop) / (4 * B)) % 4) + 4) % 4);
  // Sidechain envelope: duck after each kick.
  const duck = (t) => {
    if (!grooveOn(t)) return 1;
    const k = (t - drop) % B;
    return 0.35 + 0.65 * Math.min(1, k / (B * 0.55)) ** 1.5;
  };

  // --- pad (whole track, swells in during the intro, rings out after the end hit)
  {
    const lp = new Biquad(), lp2 = new Biquad();
    const phases = new Float64Array(9).map(() => Math.random());
    for (let i = 0; i < N; i++) {
      const t = i / SR;
      const chord = t < drop ? [57, 60, 64] : t >= end ? [57, 60, 64] : prog[barOf(t)];
      let s = 0;
      for (let v = 0; v < 9; v++) {
        const f = midi(chord[v % 3]) * (1 + (Math.floor(v / 3) - 1) * 0.006);
        phases[v] += f / SR;
        s += saw(phases[v]);
      }
      if (i % 64 === 0) {
        const cut = t < drop ? 400 + 1800 * (t / drop) ** 2 : t >= end ? Math.max(300, 2400 * Math.exp(-(t - end) * 0.8)) : 1500;
        lp.set('lp', cut, 0.8); lp2.set('lp', cut, 0.6);
      }
      s = lp2.run(lp.run(s)) / 9;
      let g = t < drop ? 0.25 + 0.5 * (t / drop) : t >= end ? Math.exp(-(t - end) * 0.9) : 0.55;
      g *= duck(t);
      add(i, s * g * 0.9, s * g * 0.9, s * g * 0.6);
    }
  }

  // --- intro pulse (muted 8th ticks on the pad root) to keep the hook moving
  for (let k = 0; k * B / 2 < drop; k++) {
    const t0 = k * B / 2, i0 = Math.round(t0 * SR);
    const amp = 0.08 + 0.12 * (t0 / drop);
    for (let j = 0; j < SR * 0.12; j++) {
      const t = j / SR;
      add(i0 + j, Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t * 30) * amp);
    }
  }

  // --- risers: into the drop, and short ones into each hit
  const riser = (from, to, amp) => {
    const bp = new Biquad();
    let ph = 0;
    for (let i = Math.round(from * SR); i < Math.round(to * SR) && i < N; i++) {
      const t = i / SR, k = (t - from) / (to - from);
      if (i % 32 === 0) bp.set('bp', 500 + 7000 * k * k, 1.4);
      ph += (200 + 900 * k * k) / SR;
      const s = bp.run(noise()) * 0.9 + saw(ph) * 0.12 * k;
      add(i, s * amp * k * k, s * amp * k * k * 0.9, s * amp * 0.5 * k * k);
    }
  };
  riser(Math.max(0, drop - 2.3), drop, 0.55);
  for (const h of hits) riser(h - 2 * B, h, 0.35);

  // --- kick (four on the floor), clap (2 and 4), hats
  const kick = (t0, amp = 1) => {
    const i0 = Math.round(t0 * SR);
    let ph = 0;
    for (let j = 0; j < SR * 0.45; j++) {
      const t = j / SR;
      ph += (44 + 130 * Math.exp(-t * 32)) / SR;
      add(i0 + j, (Math.sin(2 * Math.PI * ph) * Math.exp(-t * 7) + (j < 60 ? noise() * 0.3 : 0)) * 0.95 * amp);
    }
  };
  const clap = (t0) => {
    const bp = new Biquad().set('bp', 1500, 0.9), i0 = Math.round(t0 * SR);
    for (let j = 0; j < SR * 0.3; j++) {
      const t = j / SR;
      const env = Math.exp(-t * 22) + 0.6 * Math.exp(-Math.abs(t - 0.012) * 300) + 0.5 * Math.exp(-Math.abs(t - 0.024) * 300);
      const s = bp.run(noise()) * env * 0.75 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30) * 0.25;
      add(i0 + j, s, s, s * 0.8);
    }
  };
  const hat = (t0, amp, decay, pan = 0) => {
    const hp = new Biquad().set('hp', 7500, 0.7), i0 = Math.round(t0 * SR);
    for (let j = 0; j < SR * 0.15; j++) {
      const s = hp.run(noise()) * Math.exp(-(j / SR) * decay) * amp;
      add(i0 + j, s * (1 - pan), s * (1 + pan));
    }
  };
  for (let k = 0; drop + k * B / 4 < end; k++) {
    const t = drop + k * B / 4;
    if (inBreak(t)) continue;
    const sub = k % 4;
    if (sub === 0) kick(t);
    if (sub === 0 && Math.floor(k / 4) % 2 === 1) clap(t);
    if (sub === 2) hat(t, 0.22, 18, 0.2);
    else hat(t, 0.07, 60, (k % 2 ? -0.3 : 0.3));
  }

  // --- bass: sub sine + rolling 16th saw, sidechained
  {
    const lp = new Biquad();
    let ph1 = 0, ph2 = 0;
    for (let i = Math.round(drop * SR); i < N; i++) {
      const t = i / SR;
      if (t >= end + 0.05) break;
      const on = grooveOn(t);
      const r = roots[barOf(t)];
      const f = midi(r + 12);
      ph1 += f / SR; ph2 += (f * 2.005) / SR;
      const s16 = ((t - drop) % (B / 4)) / (B / 4);
      if (i % 32 === 0) lp.set('lp', 220 + 900 * Math.exp(-s16 * 4), 1.1);
      const roll = lp.run(saw(ph2) * 0.6 + saw(ph2 * 0.999) * 0.4) * (0.55 + 0.45 * Math.exp(-s16 * 3));
      const sub = Math.sin(2 * Math.PI * ph1);
      const g = on ? duck(t) : 0;
      add(i, (sub * 0.42 + roll * 0.5) * g);
    }
  }

  // --- impacts: drop, hits, end
  const impact = (t0, amp, tail = 1.6) => {
    const i0 = Math.round(t0 * SR), hp = new Biquad().set('hp', 2500, 0.7), lp = new Biquad().set('lp', 9000, 0.7);
    let ph = 0;
    for (let j = 0; j < SR * (tail + 1); j++) {
      const t = j / SR;
      ph += (32 + 110 * Math.exp(-t * 9)) / SR;
      const boom = Math.sin(2 * Math.PI * ph) * Math.exp(-t * (2.2 / tail));
      const crash = lp.run(hp.run(noise())) * Math.exp(-t * (3 / tail)) * 0.55;
      const s = (boom * 0.95 + crash) * amp;
      add(i0 + j, s, s, crash * amp * 1.2 + boom * 0.1);
    }
    kick(t0, 1.1 * amp);
  };
  impact(drop, 1);
  for (const h of hits) impact(h, 0.95);
  impact(end, 1.05, 2.4);

  // --- whooshes on transitions (centred on the cut)
  for (const w of whooshes) {
    const bp = new Biquad(), from = w - 0.3, to = w + 0.15;
    for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) {
      const t = i / SR, k = (t - from) / (to - from);
      if (i % 32 === 0) bp.set('bp', 600 + 5000 * Math.sin(Math.PI * k * 0.9), 1.2);
      const env = Math.sin(Math.PI * Math.min(1, k)) ** 2;
      const s = bp.run(noise()) * env * 0.45;
      add(i, s * (1 - k), s * k, s * 0.4);
    }
  }

  // --- reverb bus + master
  const [rl, rr] = reverb(send, 0.84);
  const pcm = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const fade = t > dur - 0.4 ? Math.max(0, (dur - t) / 0.4) : 1;
    const l = Math.tanh((L[i] + rl[i] * 0.55) * 0.7) * fade, r = Math.tanh((R[i] + rr[i] * 0.55) * 0.7) * fade;
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l)) * 32000), i * 4);
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r)) * 32000), i * 4 + 2);
  }
  const hdr = Buffer.alloc(44);
  hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + pcm.length, 4); hdr.write('WAVE', 8); hdr.write('fmt ', 12);
  hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22); hdr.writeUInt32LE(SR, 24);
  hdr.writeUInt32LE(SR * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(pcm.length, 40);
  writeFileSync(path, Buffer.concat([hdr, pcm]));
}
