// DEGENWILD launch teaser, step 2: turn the slow-motion takes into real-time 60 fps frame sequences for Remotion
// (frames, not video, so the composition can speed-ramp them frame-accurately).
//   node build.mjs <rawDir> <outDir>   -> <outDir>/<take>/%05d.jpg + <outDir>/takes.json ({take: {dur, n, marks}})
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ffmpeg = createRequire(join(here, '../../../app/scripts/trailer/package.json'))('ffmpeg-static');
const RAW = resolve(process.argv[2] ?? join(here, 'raw'));
const OUT = resolve(process.argv[3] ?? join(here, '../remotion/public/frames/land'));
mkdirSync(OUT, { recursive: true });
const { warps, takes } = JSON.parse(readFileSync(join(RAW, 'takes.json'), 'utf8'));

// wall clock -> content clock (the page ran k times slower from each warp change on)
const content = (wall, from0) => {
  let c = 0, from = from0;
  for (let i = 0; i < warps.length; i++) {
    const k = warps[i][0], until = Math.min(wall, warps[i + 1]?.[1] ?? Infinity);
    if (until > from && k < 1e5) c += (until - from) / k;
    if (until > from) from = until;
  }
  return c;
};

const prev = join(OUT, 'takes.json');
const index = existsSync(prev) ? JSON.parse(readFileSync(prev, 'utf8')) : {}; // re-shot takes replace, others stay
for (const [name, t] of Object.entries(takes)) {
  const f = t.frames, w0 = f[0][1];
  const at = (w) => content(w, w0);
  const lines = f.map(([file, ts], i) => {
    const d = Math.max(0.0005, at(f[i + 1]?.[1] ?? t.stopped) - at(ts));
    return `file '${join(RAW, name, 'frames', file)}'\nduration ${d.toFixed(5)}`;
  });
  const list = join(RAW, name, 'list.txt');
  writeFileSync(list, `${lines.join('\n')}\nfile '${join(RAW, name, 'frames', f.at(-1)[0])}'\n`);
  mkdirSync(join(OUT, name), { recursive: true });
  execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', 'fps=60', '-q:v', '3', join(OUT, name, '%05d.jpg')]);
  const nFrames = Math.round(at(t.stopped) * 60);
  index[name] = { dur: +at(t.stopped).toFixed(3), n: nFrames, marks: Object.fromEntries(Object.entries(t.marks).map(([k, v]) => [k, +at(v).toFixed(3)])) };
  console.log(name, index[name]);
}
writeFileSync(join(OUT, 'takes.json'), JSON.stringify(index, null, 1));
