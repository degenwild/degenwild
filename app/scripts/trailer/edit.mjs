// DegenWild trailer, step 2: cut the raw takes into a ~24 s beat-synced trailer with a synthesized 150 bpm track.
//   npm run edit   (or: node edit.mjs <outDir>)
// Edit decision list below: every shot lands on the 0.4 s beat grid. FX are pure ffmpeg:
// punch (fast zoom-in that settles), shake, flash, glitch (RGB split + noise), speed-ups.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const OUT = process.argv[2] ?? 'out';
const MP4 = join(OUT, 'degenwild-trailer.mp4');
const ff = (...args) => execFileSync(ffmpegPath, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const frames = JSON.parse(readFileSync(join(OUT, 'frames.json'), 'utf8'));
const events = JSON.parse(readFileSync(join(OUT, 'events.json'), 'utf8'));
const t0 = frames[0][1];
const cue = (name) => {
  const e = events.find(([l]) => l === name);
  if (!e) throw new Error(`missing cue ${name}`);
  return e[2] - t0;
};

// ---- 1. raw takes -> constant 30 fps
const list = frames.map(([f, ts], i) => `file 'frames/${f}'\nduration ${((frames[i + 1]?.[1] ?? ts + 0.5) - ts).toFixed(4)}`).join('\n');
writeFileSync(join(OUT, 'list.txt'), `${list}\nfile 'frames/${frames.at(-1)[0]}'\n`);
ff('-f', 'concat', '-safe', '0', '-i', join(OUT, 'list.txt'), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', join(OUT, 'raw.mp4'));

// ---- 2. edit decision list. [source cue, offset s, output duration s, speed, fx...]
const B = 0.4; // one beat at 150 bpm
const EDL = [
  ['card-hook1:in', 0.02, B, 1, 'shake'],
  ['card-hook2:in', 0.02, 2 * B, 1, 'shake'],
  ['cf:flip', 1.2, B / 4, 1, 'glitch'],
  ['jp:spin', 2.5, B / 4, 1, 'glitch'],
  ['pots:in', 0.1, B / 4, 1, 'glitch'],
  ['vs:in', 0.1, B / 4, 1, 'glitch'],
  // DROP (1.6 s)
  ['logo:in', 0.0, 3 * B, 1, 'punch', 'flash', 'shake'],
  ['lobby:in', 0.1, B, 1, 'punch'],
  ['card-pick:in', 0.02, B, 1, 'shake'],
  ['pick:in', 0.1, 3 * B, 1.33, 'punch'],
  ['card-flip:in', 0.02, B, 1, 'shake'],
  ['cf:count', 0.0, 2 * B, 3.5, 'punch'],
  ['cf:flip', 0.0, 4 * B, 2.3, 'drift'],
  ['cf:result', 0.0, 2 * B, 1, 'punch', 'flash', 'shake'],
  ['card-spin:in', 0.02, B, 1, 'shake'],
  ['jp:spin', 0.0, 4 * B, 4.2, 'drift'],
  ['jp:result', 0.0, 2 * B, 1, 'punch', 'flash', 'shake'],
  ['card-win:in', 0.02, B, 1, 'shake'],
  ['rows:in', 0.1, B, 1, 'punch'],
  ['hero:in', 0.1, B, 1, 'punch'],
  ['prev:in', 0.1, B, 1, 'punch'],
  ['podium:in', 0.1, B, 1, 'punch'],
  ['race:in', 0.1, B, 1, 'punch'],
  ['jpage:in', 0.1, B, 1, 'punch'],
  ['cf:result', 0.4, 2 * B, 1, 'punch'],
  ['card-fair:in', 0.02, 2 * B, 1, 'shake'],
  ['card-chain:in', 0.02, 2 * B, 1, 'shake'],
  ['cf:flip', 0.6, B / 2, 1, 'glitch'],
  ['jp:spin', 1.0, B / 2, 1, 'punch'],
  ['pots:in', 0.1, B / 2, 1, 'glitch'],
  ['vs:in', 0.1, B / 2, 1, 'punch'],
  ['cf:result', 0.2, B / 2, 1, 'glitch'],
  ['jp:result', 0.2, B / 2, 1, 'punch'],
  ['podium:in', 0.1, B / 2, 1, 'glitch'],
  ['rows:in', 0.3, B / 2, 1, 'punch'],
  ['card-best1:in', 0.02, B, 1, 'shake'],
  ['card-best2:in', 0.02, B, 1, 'shake'],
  ['card-best3:in', 0.02, 2 * B, 1, 'shake'],
  ['end:in', 0.0, 8 * B, 1, 'punch', 'flash', 'shake'],
];

const FX = {
  // Fast zoom-in that settles in ~0.2 s.
  punch: "scale=w='trunc(1920*(1+0.22*max(0\\,1-t/0.2))/2)*2':h=-2:eval=frame,crop=1920:1080",
  // Slow push during the long action shots so they never sit still.
  drift: "scale=w='trunc(1920*(1.04+0.05*t)/2)*2':h=-2:eval=frame,crop=1920:1080",
  shake: "scale=2016:1134,crop=1920:1080:x='48+34*sin(t*91)*max(0\\,1-t/0.45)':y='27+22*sin(t*77)*max(0\\,1-t/0.45)'",
  flash: "eq=brightness='0.75*max(0\\,1-t/0.16)':eval=frame",
  glitch: 'rgbashift=rh=-16:bh=16:gv=5,noise=alls=26:allf=t,eq=contrast=1.3',
};
rmSync(join(OUT, 'seg'), { recursive: true, force: true });
mkdirSync(join(OUT, 'seg'));
let at = 0;
const timeline = []; // [output start, cue] for the sound design
EDL.forEach(([c, off, dur, speed, ...fx], i) => {
  const start = cue(c) + off;
  const vf = [`setpts=(PTS-STARTPTS)/${speed}`, 'fps=30', ...fx.map((f) => FX[f]), 'format=yuv420p'].join(',');
  ff('-ss', start.toFixed(3), '-t', (dur * speed + 0.1).toFixed(3), '-i', join(OUT, 'raw.mp4'), '-vf', vf, '-t', dur.toFixed(3),
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-r', '30', join(OUT, 'seg', `s${String(i).padStart(3, '0')}.mp4`));
  timeline.push([at, c, fx]);
  at += dur;
});
writeFileSync(join(OUT, 'seg.txt'), EDL.map((_, i) => `file 'seg/s${String(i).padStart(3, '0')}.mp4'`).join('\n'));
const total = at;

// Grade + thin letterbox on the joined cut.
ff('-f', 'concat', '-safe', '0', '-i', join(OUT, 'seg.txt'),
  '-vf', 'eq=contrast=1.08:saturation=1.18,vignette=angle=PI/5,drawbox=x=0:y=0:w=iw:h=54:color=black:t=fill,drawbox=x=0:y=ih-54:w=iw:h=54:color=black:t=fill,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-r', '30', join(OUT, 'video.mp4'));

// ---- 3. soundtrack: 150 bpm trap-style beat, riser into the drop, impacts on the big hits
const SR = 48000;
const D = 1.6; // drop
const E = timeline.find(([, c]) => c === 'end:in')[0]; // end card
const gate = `gte(t\\,${D})*lt(t\\,${E})`;
const synth = (name, expr, filt = '') =>
  ff('-f', 'lavfi', '-i', `aevalsrc='${expr}':s=${SR}:d=${(total + 1.5).toFixed(2)}`, '-af', `aformat=channel_layouts=stereo${filt}`, join(OUT, `${name}.wav`));
const tk = `mod(t-${D}\\,0.4)`;
synth('kick', `${gate}*0.95*sin(2*PI*(44+170*exp(-40*${tk}))*${tk})*exp(-6.5*${tk})`);
const tb = `mod(t-${D}\\,0.8)`;
const note = `if(eq(mod(floor((t-${D})/1.6)\\,4)\\,2)\\,49\\,if(eq(mod(floor((t-${D})/1.6)\\,4)\\,3)\\,36.71\\,41.2))`;
synth('bass', `${gate}*0.55*sin(2*PI*${note}*${tb})*exp(-1.7*${tb})`, ',lowpass=f=180');
const tc = `mod(t-${D}-0.4\\,0.8)`;
synth('clap', `${gate}*0.6*(random(0)*2-1)*(exp(-26*${tc})+0.6*exp(-26*abs(${tc}-0.014)))`, ',bandpass=f=1600:w=1.2');
const th = `mod(t-${D}\\,0.1)`;
synth('hats', `${gate}*(0.16+0.1*eq(mod(floor((t-${D})/0.1)\\,2)\\,0))*(random(0)*2-1)*exp(-75*${th})`, ',highpass=f=7000');
synth('riser', `lt(t\\,${D})*(0.35*sin(2*PI*(180*t+420*t*t))*(t/${D})^2+0.3*(random(0)*2-1)*(t/${D})^3)`, ',highpass=f=300');
synth('boom', `0.95*sin(2*PI*(30+120*exp(-9*t))*t)*exp(-1.6*t)+0.4*(random(0)*2-1)*exp(-16*t)`, ',lowpass=f=5000');
// Short whoosh into each title card.
synth('whoosh', `0.4*(random(0)*2-1)*(t/0.22)^2*lt(t\\,0.22)`, ',highpass=f=900,lowpass=f=6000');

const impacts = timeline.filter(([, , fx]) => fx.includes('flash')).map(([s]) => s);
const cardCuts = timeline.filter(([, c]) => c.startsWith('card-')).map(([s]) => Math.max(0, s - 0.22));
const inputs = ['kick', 'bass', 'clap', 'hats', 'riser'].flatMap((n) => ['-i', join(OUT, `${n}.wav`)]);
const parts = ['[0:a]volume=1[a0]', '[1:a]volume=1.1[a1]', '[2:a]volume=0.8[a2]', '[3:a]volume=0.7[a3]', '[4:a]volume=0.9[a4]'];
const labels = ['[a0]', '[a1]', '[a2]', '[a3]', '[a4]'];
let k = 5;
for (const s of impacts) {
  inputs.push('-i', join(OUT, 'boom.wav'));
  parts.push(`[${k}:a]atrim=0:3,adelay=${Math.round(s * 1000)}:all=1,volume=1.1[b${k}]`);
  labels.push(`[b${k++}]`);
}
for (const s of cardCuts) {
  inputs.push('-i', join(OUT, 'whoosh.wav'));
  parts.push(`[${k}:a]atrim=0:0.25,adelay=${Math.round(s * 1000)}:all=1,volume=0.6[w${k}]`);
  labels.push(`[w${k++}]`);
}
parts.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=first,afade=t=out:st=${(total - 1.2).toFixed(2)}:d=1.2,alimiter=limit=0.9,loudnorm=I=-12:TP=-1:LRA=8,aresample=48000[out]`);
ff(...inputs, '-filter_complex', parts.join(';'), '-map', '[out]', '-t', total.toFixed(2), '-c:a', 'pcm_s16le', join(OUT, 'mix.wav'));

// ---- 4. mux + a <10 MB copy for Discord
ff('-i', join(OUT, 'video.mp4'), '-i', join(OUT, 'mix.wav'), '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-b:a', '256k', '-shortest', '-movflags', '+faststart', MP4);
ff('-i', MP4, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-maxrate', '2400k', '-bufsize', '4800k',
  '-c:a', 'aac', '-ar', '48000', '-b:a', '160k', '-movflags', '+faststart', MP4.replace(/\.mp4$/, '-discord.mp4'));
console.log('wrote', MP4, `${total.toFixed(1)}s`, `${EDL.length} shots`, `${impacts.length} impacts`);
