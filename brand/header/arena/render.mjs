// Renders x-header-arena.html -> x-header-arena.png (1500x500), @2x (3000x1000) and a safe-zone preview.
// Run from the repo root: node brand/header/arena/render.mjs
import { chromium } from '../../../app/scripts/trailer/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const page = join(here, 'x-header-arena.html');
const b = await chromium.launch();
for (const scale of [1, 2]) {
  const p = await b.newPage({ viewport: { width: 1500, height: 500 }, deviceScaleFactor: scale });
  await p.goto('file://' + page, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.locator('#h').screenshot({ path: join(here, scale === 1 ? 'x-header-arena.png' : 'x-header-arena@2x.png') });
  if (scale === 1) {
    // X: profile picture over the bottom-left on desktop; phones crop a band top and bottom.
    await p.evaluate(() => document.getElementById('h').insertAdjacentHTML('beforeend',
      '<div style="position:absolute;left:30px;top:330px;width:250px;height:250px;border-radius:50%;border:4px dashed #0f0;z-index:9"></div><div style="position:absolute;left:0;right:0;top:0;height:60px;background:#0f03;z-index:9"></div><div style="position:absolute;left:0;right:0;bottom:0;height:60px;background:#0f03;z-index:9"></div>'));
    await p.locator('#h').screenshot({ path: join(here, 'x-header-arena-safezones.png') });
  }
}
await b.close();
console.log('ok');
