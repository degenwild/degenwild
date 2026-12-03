// DegenWild showcase v5, step 2: cut the raw takes into a ~21 s beat-cut showcase.
//   MUSIC=track.mp3 MUSIC_DROP=<s> MUSIC_BPM=<bpm> npm run edit:v5   (no MUSIC = temporary synth beat, preview only)
// Shots fill slots measured in beats, so the hits (logo drop, coin win, jackpot win, end card) land on the beat.
// Music: music-v4.mjs renders the cue to fit those hits. To use a licensed track instead, put it at <outDir>/music.wav
// or pass MUSIC=/path/track.(wav|mp3); MUSIC_DROP=<s> is where the track's drop is (it is shifted to land on the
// logo hit) and MUSIC_BPM=<bpm> re-times the whole edit to the track's tempo so the later hits stay on its beats.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { renderMusic } from './music-v4.mjs';

const OUT = process.argv[2] ?? 'out5';
const FINAL = process.argv[3] ?? OUT;
const NAME = process.env.MUSIC ? 'degenwild-showcase-v5' : 'degenwild-showcase-v5-temp-music';
if (process.env.MUSIC_BPM === undefined) process.env.MUSIC_BPM = '120';
const MUSIC = process.env.MUSIC ?? (existsSync(join(OUT, 'music.wav')) ? join(OUT, 'music.wav') : null);
const ff = (...args) => execFileSync(ffmpegPath, ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const ffOut = (...args) => spawnSync(ffmpegPath, ['-hide_banner', ...args], { encoding: 'utf8' }).stderr; // ffmpeg reports on stderr
const frames = JSON.parse(readFileSync(join(OUT, 'frames.json'), 'utf8'));
const events = JSON.parse(readFileSync(join(OUT, 'events.json'), 'utf8'));
// The page ran in slow motion: factor k from each wall time on (record-v3 logs the changes). Map wall -> content.
const { warps, stopped } = JSON.parse(readFileSync(join(OUT, 'meta.json'), 'utf8'));
const t0 = frames[0][1];
const content = (wall) => {
  let c = 0, from = t0;
  for (let i = 0; i < warps.length; i++) {
    const k = warps[i][0], until = Math.min(wall, warps[i + 1]?.[1] ?? Infinity);
    if (until > from) { c += (until - from) / k; from = until; }
  }
  return c;
};
const cue = (name) => {
  const e = events.find(([l]) => l === name);
  if (!e) throw new Error(`missing cue ${name}`);
  return content(e[1]);
};

// ---- 1. raw takes -> constant 30 fps in content time
const list = frames.map(([f, ts], i) => `file 'frames/${f}'\nduration ${(content(frames[i + 1]?.[1] ?? stopped ?? ts + 2) - content(ts)).toFixed(5)}`).join('\n');
writeFileSync(join(OUT, 'list.txt'), `${list}\nfile 'frames/${frames.at(-1)[0]}'\n`);
ff('-f', 'concat', '-safe', '0', '-i', join(OUT, 'list.txt'), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', join(OUT, 'raw.mp4'));

// ---- 2. shots. Each fills `beats`; parts play back to back (speed ramps inside a take). The first part's start is
// derived so the shot fills its slot exactly, which pins `hit` (offset of a cue inside the shot) to the beat grid.
const BPM = Number(process.env.MUSIC_BPM ?? 128), B = 60 / BPM;
const shots = [
  // Cold open: "CALL IT." slam, then the coin flip at real speed and the win. The drop hits on the logo.
  { name: 'hook', beats: 4, parts: [['hook:in', 0.05, 'hook:in', 0.05 + 4 * B, 1]] },
  { name: 'coin', beats: 12, flashCue: 'cf:win', parts: [['cf:flip', -0.2, 'cf:win', 0, 'fit'], ['cf:win', 0, 'cf:win', 4 * B, 1]] },
  { name: 'logo', beats: 6, flashAt: 0, parts: [['logo:in', 0.18, 'logo:in', 6 * B + 0.8, 1]] },
  { name: 'lobby', beats: 6, flashAt: 0, parts: [['lb:in', 0.05, 'lb:out', 0, 'fit']] },
  // Jackpot: the tag reads at near real speed, 3-2-1, only the long spin-down is sped up, then the winner.
  { name: 'jackpot', beats: 16, flashCue: 'jp:win', parts: [['jpg:in', 0.05, 'jp:in', 0, 1.3], ['jp:in', 0, 'jp:spin', 0, 'fit'], ['jp:spin', 0, 'jp:win', 0, 3], ['jp:win', 0, 'jp:win', 3 * B, 1]] },
  { name: 'whale', beats: 5, flashAt: 0, parts: [['wh:in', 0.05, 'wh:out', 0, 'fit']] },
  { name: 'verify', beats: 7, flashCue: 'vf:ok', parts: [['vf:click', -0.2, 'vf:ok', 0, 'fit'], ['vf:ok', 0, 'vf:ok', 2.4, 1]] },
  { name: 'wagers', beats: 5, flashAt: 0, parts: [['tw:in', 0.05, 'tw:out', 0, 'fit']] },
  { name: 'end', beats: 7, flashAt: 0, parts: [['end:in', 0.18, 'end:in', 7 * B + 0.8, 1]] },
];
// Transition into shot i (from shot i-1): [xfade type | 'cut', duration s]. Centred on the slot boundary.
const trans = [null, ['cut', 0], ['cut', 0], ['smoothleft', 0.3], ['cut', 0], ['cut', 0], ['cut', 0], ['cut', 0], ['fadeblack', 0.35]];

let at = 0;
const timeline = [];
for (const [i, s] of shots.entries()) {
  const slot = s.beats * B;
  const tin = trans[i]?.[1] ?? 0, tout = trans[i + 1]?.[1] ?? 0;
  // Resolve parts to content-time ranges; 'fit' speed fills what the fixed-speed parts leave.
  const ps = s.parts.map(([ca, oa, cb, ob, sp]) => ({ a: cue(ca) + oa, b: cue(cb) + ob, sp }));
  const fixed = ps.filter((p) => p.sp !== 'fit').reduce((n, p) => n + (p.b - p.a) / p.sp, 0);
  const fit = ps.find((p) => p.sp === 'fit');
  if (fit) fit.sp = (fit.b - fit.a) / (slot - fixed);
  // Shot out-point: the last part ends `slot` after the shot start -> trim the first part / last part to fit exactly.
  const lens = ps.map((p) => (p.b - p.a) / p.sp);
  const total = lens.reduce((x, y) => x + y, 0);
  if (!fit && s.anchorEnd) ps[0].a = ps[0].b - (slot - (total - lens[0])) * ps[0].sp;
  else if (!fit) ps.at(-1).b = ps.at(-1).a + (slot - (total - lens.at(-1))) * ps.at(-1).sp;
  // Transition handles: extend the first part back by tin/2 and the last part forward by tout/2.
  ps[0].a -= (tin / 2) * ps[0].sp;
  ps.at(-1).b += (tout / 2) * ps.at(-1).sp;
  s.ps = ps;
  s.len = slot + tin / 2 + tout / 2;
  s.start = at;
  // Offset of the hit inside the rendered shot (for the flash).
  if (s.flashCue) {
    let o = 0;
    for (const p of ps) { const c = cue(s.flashCue); if (c >= p.a && c <= p.b + 1e-6) { o += (c - p.a) / p.sp; break; } o += (p.b - p.a) / p.sp; }
    s.hit = o;
  } else if (s.flashAt !== undefined) s.hit = s.flashAt + tin / 2;
  timeline.push({ name: s.name, start: +(at).toFixed(3), slot: +slot.toFixed(3), hit: s.hit !== undefined ? +(at - tin / 2 + s.hit).toFixed(3) : null, speeds: ps.map((p) => +p.sp.toFixed(2)) });
  at += slot;
}
const TOTAL = at;
console.log(JSON.stringify(timeline));

const fg = [];
const n = shots.reduce((x, s) => x + s.ps.length, 0);
fg.push(`[0:v]split=${n}${Array.from({ length: n }, (_, i) => `[r${i}]`).join('')}`);
let k = 0;
for (const [i, s] of shots.entries()) {
  const lbl = [];
  for (const p of s.ps) {
    fg.push(`[r${k}]trim=start=${p.a.toFixed(4)}:end=${p.b.toFixed(4)},setpts=(PTS-STARTPTS)/${p.sp.toFixed(5)},fps=30[p${k}]`);
    lbl.push(`[p${k++}]`);
  }
  const flash = s.hit !== undefined && (s.flashCue || s.flashAt !== undefined)
    ? `,eq=gamma='1+1.1*max(0\\,1-(t-${s.hit.toFixed(3)})/0.2)*gte(t\\,${s.hit.toFixed(3)})':contrast='1+0.25*max(0\\,1-(t-${s.hit.toFixed(3)})/0.2)*gte(t\\,${s.hit.toFixed(3)})':eval=frame` : '';
  fg.push(`${lbl.join('')}concat=n=${lbl.length}:v=1:a=0,fps=30,trim=duration=${s.len.toFixed(4)},setpts=PTS-STARTPTS${flash},fps=30[s${i}]`);
}
let acc = '[s0]', accLen = shots[0].len;
for (let i = 1; i < shots.length; i++) {
  const [type, d] = trans[i];
  const o = `[x${i}]`;
  if (type === 'cut') fg.push(`${acc}[s${i}]concat=n=2:v=1:a=0,fps=30${o}`);
  else fg.push(`${acc}[s${i}]xfade=transition=${type}:duration=${d}:offset=${(accLen - d).toFixed(4)}${o}`);
  accLen += shots[i].len - d;
  acc = o;
}
// Grade: a touch of contrast/saturation, soft vignette, fade out at the very end.
fg.push(`${acc}eq=contrast=1.06:saturation=1.12,vignette=angle=PI/5.5,fade=t=out:st=${(TOTAL - 0.45).toFixed(3)}:d=0.45,format=yuv420p[v]`);
ff('-i', join(OUT, 'raw.mp4'), '-filter_complex', fg.join(';'), '-map', '[v]', '-t', TOTAL.toFixed(3), '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-r', '30', join(OUT, 'video.mp4'));

// ---- 3. soundtrack: synth cue, or a licensed track shifted so its drop lands on the logo hit
const hit = (name) => timeline.find((t) => t.name === name);
const SRC = join(OUT, 'music-src.wav');
if (MUSIC) {
  const shift = hit('logo').start - Number(process.env.MUSIC_DROP ?? hit('logo').start);
  const af = shift >= 0 ? `adelay=${Math.round(shift * 1000)}:all=1` : `atrim=start=${(-shift).toFixed(3)},asetpts=PTS-STARTPTS`;
  ff('-i', MUSIC, '-af', `${af},apad,afade=t=out:st=${(TOTAL - 0.6).toFixed(3)}:d=0.6,aresample=48000`, '-ac', '2', '-t', TOTAL.toFixed(3), '-c:a', 'pcm_s16le', SRC);
  console.log('music: external', MUSIC, 'shift', shift.toFixed(3));
} else {
  const plan = { dur: TOTAL, bpm: BPM, drop: hit('logo').start, hits: [hit('coin').hit, hit('jackpot').hit], jackpot: hit('jackpot').start, end: hit('end').start };
  console.log('music', JSON.stringify(plan));
  renderMusic(SRC, plan);
}
// Two-pass loudnorm to -14 LUFS, true peak -1.5 dBTP.
const m = ffOut('-i', SRC, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-');
const j = JSON.parse(m.slice(m.lastIndexOf('{'), m.lastIndexOf('}') + 1));
ff('-i', SRC, '-af',
  `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,alimiter=limit=0.89:level=false,aresample=48000`,
  '-c:a', 'pcm_s16le', join(OUT, 'mix.wav'));

// ---- 4. mux, Discord copy, contact sheet
mkdirSync(FINAL, { recursive: true });
const MP4 = join(FINAL, `${NAME}.mp4`), DISCORD = join(FINAL, `${NAME}-discord.mp4`);
ff('-i', join(OUT, 'video.mp4'), '-i', join(OUT, 'mix.wav'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', TOTAL.toFixed(3), '-movflags', '+faststart', MP4);
ff('-i', MP4, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '2800k', '-bufsize', '5600k',
  '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', DISCORD);
const rows = Math.ceil((TOTAL * 2) / 6);
ff('-i', MP4, '-vf', `fps=2,scale=480:-2,tile=6x${rows}:padding=4`, '-frames:v', '1', '-q:v', '3', join(FINAL, `${NAME}-sheet.jpg`));
console.log('wrote', MP4, `${TOTAL.toFixed(2)}s`, 'discord MB', (statSync(DISCORD).size / 1e6).toFixed(2));
