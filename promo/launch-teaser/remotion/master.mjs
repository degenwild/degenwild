// Final master: loudness-normalise the Remotion renders (-14 LUFS, -1 dBTP: X/YouTube/Discord level) and copy
// the finished files to ../ (promo/launch-teaser/). Also writes a <10 MB Discord copy of the landscape cut.
//   node master.mjs
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ffmpeg = createRequire(join(here, '../../../app/scripts/trailer/package.json'))('ffmpeg-static');
const ff = (...a) => execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const LN = 'loudnorm=I=-14:TP=-1.0:LRA=11';

const master = (src, dst) => {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-i', src, '-vn', '-af', `${LN}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const e = r.stderr, a = e.lastIndexOf('{');
  const m = JSON.parse(e.slice(a, e.indexOf('}', a) + 1));
  const af = `${LN}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`;
  ff('-i', src, '-map', '0:v', '-map', '0:a', '-c:v', 'copy', '-af', af, '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart', dst);
  console.log(dst, 'from', m.input_i, 'LUFS');
};

const only = process.argv[2]; // 'land' | 'vert' | undefined (both)
if (only !== 'vert') master(join(here, 'out/degenwild-teaser-16x9.mp4'), join(here, '../DEGENWILD-teaser-16x9.mp4'));
if (only !== 'land') master(join(here, 'out/degenwild-teaser-9x16.mp4'), join(here, '../DEGENWILD-teaser-9x16.mp4'));
if (only === 'vert') process.exit(0);
// Discord (free tier uploads max 10 MB): 1280x720, two-pass-free CRF with a bitrate cap.
ff('-i', join(here, '../DEGENWILD-teaser-16x9.mp4'), '-vf', 'scale=1280:720:flags=lanczos', '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '22',
  '-maxrate', '2600k', '-bufsize', '5200k', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', join(here, '../DEGENWILD-teaser-16x9-discord.mp4'));
console.log('done');
