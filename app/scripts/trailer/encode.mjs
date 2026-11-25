// DegenWild trailer, step 2: frames + cues -> MP4 (1080p30, H.264) with a synthesized soundtrack.
//   node scripts/trailer/encode.mjs <outDir> [output.mp4]
// Everything in the audio is generated here with ffmpeg (no samples, no licensed music).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const OUT = process.argv[2] ?? 'trailer-out';
const MP4 = process.argv[3] ?? join(OUT, 'degenwild-trailer.mp4');
const ff = (...args) => execFileSync(ffmpegPath, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });

const frames = JSON.parse(readFileSync(join(OUT, 'frames.json'), 'utf8'));
const events = JSON.parse(readFileSync(join(OUT, 'events.json'), 'utf8'));
const t0 = frames[0][1];
const total = frames[frames.length - 1][1] - t0 + 0.5;

// ---- video: variable-rate screencast frames -> constant 30 fps
const list = frames
  .map(([f, ts], i) => `file 'frames/${f}'\nduration ${((frames[i + 1]?.[1] ?? ts + 0.5) - ts).toFixed(4)}`)
  .join('\n');
writeFileSync(join(OUT, 'list.txt'), `${list}\nfile 'frames/${frames[frames.length - 1][0]}'\n`);
ff('-f', 'concat', '-safe', '0', '-i', join(OUT, 'list.txt'),
  '-vf', 'fps=30,eq=contrast=1.06:saturation=1.12,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-movflags', '+faststart', '-an', join(OUT, 'video.mp4'));

// ---- sound effects (each rendered once)
const SR = 48000;
const fx = {
  // Deep trailer boom: falling sub sine + short noise crack.
  boom: ['aevalsrc', `'0.95*sin(2*PI*(32+110*exp(-9*t))*t)*exp(-2.2*t)+0.35*(random(0)*2-1)*exp(-18*t)':s=${SR}:d=2.8`],
  // Bright win hit: major chord with shimmer.
  win: ['aevalsrc', `'(0.28*sin(2*PI*523.25*t)+0.22*sin(2*PI*659.25*t)+0.2*sin(2*PI*783.99*t)+0.12*sin(2*PI*1046.5*t))*exp(-1.6*t)+0.4*sin(2*PI*(45+80*exp(-10*t))*t)*exp(-3*t)':s=${SR}:d=2.4`],
  // Whoosh: noise swell.
  whoosh: ['aevalsrc', `'0.5*(random(0)*2-1)*sin(PI*t/0.7)^2':s=${SR}:d=0.7`],
  click: ['aevalsrc', `'0.5*sin(2*PI*1800*t)*exp(-60*t)+0.3*(random(0)*2-1)*exp(-90*t)':s=${SR}:d=0.15`],
};
for (const [name, [src, expr]] of Object.entries(fx)) {
  const filt = name === 'whoosh' ? ',highpass=f=600,lowpass=f=5000' : name === 'boom' ? ',lowpass=f=4000' : '';
  ff('-f', 'lavfi', '-i', `${src}=${expr}`, '-af', `aformat=channel_layouts=stereo${filt}`, join(OUT, `${name}.wav`));
}

// ---- beds: drone for the whole film, a 120 bpm trailer pulse under the footage
const firstFootage = (events.find(([l]) => l === 'logo')?.[1] ?? 0) / 1000 + 3.3;
const endCard = (events.filter(([l]) => l === 'card').at(-1)?.[1] ?? total * 1000) / 1000;
ff('-f', 'lavfi', '-i',
  `aevalsrc='0.16*sin(2*PI*55*t)+0.1*sin(2*PI*82.41*t+sin(2*PI*0.13*t))+0.06*sin(2*PI*110.3*t)+0.04*sin(2*PI*164.8*t)*(0.5+0.5*sin(2*PI*0.25*t))':s=${SR}:d=${total.toFixed(2)}`,
  '-af', `aformat=channel_layouts=stereo,lowpass=f=900,afade=t=in:d=2,afade=t=out:st=${(total - 2.5).toFixed(2)}:d=2.5`,
  join(OUT, 'drone.wav'));
const pulseLen = Math.max(1, endCard - firstFootage);
ff('-f', 'lavfi', '-i',
  `aevalsrc='0.7*sin(2*PI*(48+140*exp(-35*mod(t,0.5)))*mod(t,0.5))*exp(-9*mod(t,0.5))+0.12*(random(0)*2-1)*exp(-40*mod(t+0.25,0.5))*gte(mod(t,1),0.5)':s=${SR}:d=${pulseLen.toFixed(2)}`,
  '-af', `aformat=channel_layouts=stereo,lowpass=f=3000,afade=t=in:d=1.5,afade=t=out:st=${(pulseLen - 1).toFixed(2)}:d=1`,
  join(OUT, 'pulse.wav'));

// ---- mix: beds + one effect per cue
const cueFx = { card: 'boom', logo: 'boom', win: 'win', lower: 'whoosh', sweep: 'whoosh', click: 'click' };
const cues = events.filter(([l]) => cueFx[l]);
const inputs = ['-i', join(OUT, 'drone.wav'), '-i', join(OUT, 'pulse.wav')];
const parts = ['[0:a]volume=1[d]', `[1:a]adelay=${Math.round(firstFootage * 1000)}:all=1,volume=0.8[p]`];
const labels = ['[d]', '[p]'];
cues.forEach(([l, ms], i) => {
  inputs.push('-i', join(OUT, `${cueFx[l]}.wav`));
  const vol = l === 'logo' ? 1.2 : l === 'click' ? 0.6 : l === 'lower' ? 0.5 : 0.9;
  parts.push(`[${i + 2}:a]adelay=${Math.max(0, ms)}:all=1,volume=${vol}[c${i}]`);
  labels.push(`[c${i}]`);
});
parts.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=first,alimiter=limit=0.89,loudnorm=I=-14:TP=-1.2:LRA=9[out]`);
ff(...inputs, '-filter_complex', parts.join(';'), '-map', '[out]', '-t', total.toFixed(2), '-c:a', 'pcm_s16le', join(OUT, 'mix.wav'));

// ---- mux
ff('-i', join(OUT, 'video.mp4'), '-i', join(OUT, 'mix.wav'), '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-b:a', '256k', '-shortest', '-movflags', '+faststart', MP4);
// Small copy for Discord (free uploads are capped at 10 MB): 720p, two-pass-free CRF tuned to land around 8 MB.
const small = MP4.replace(/\.mp4$/, '-discord.mp4');
ff('-i', MP4, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-maxrate', '800k', '-bufsize', '1600k',
  '-c:a', 'aac', '-ar', '48000', '-b:a', '128k', '-movflags', '+faststart', small);
console.log('wrote', MP4, `${total.toFixed(1)}s`, `${cues.length} sound cues`);
