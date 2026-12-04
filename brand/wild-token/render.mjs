// Tones brand/wild-token/wild-logo-original.webp -> wild-logo.png (and 512/200 px). Run: node brand/wild-token/render.mjs
import { chromium } from '../../app/scripts/trailer/node_modules/playwright/index.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const P = { r: 0.475, feather: 10, knee: 0.62, hl: 0.35, desat: 0.38, redshift: 1, gain: 0.95, gamma: 1.12, ...JSON.parse(process.argv[2] ?? '{}') };
const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const p = await b.newPage();
await p.goto('file://' + join(here, 'tone.html'));
for (const size of [0, 512, 200]) {
  const url = await p.evaluate(async ([P, size]) => {
    const src = await window.run(P);
    if (!size) return src;
    const i = new Image(); i.src = src; await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, size, size);
    return c.toDataURL('image/png');
  }, [P, size]);
  writeFileSync(join(here, size ? `wild-logo-${size}.png` : 'wild-logo.png'), Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
console.log('ok', JSON.stringify(P));
