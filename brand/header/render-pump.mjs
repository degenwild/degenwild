// $WILD coin image for pump.fun: the X avatar art (x-assets.html #avatar) with the logo filling the square.
// Run: LD_LIBRARY_PATH=$HOME/.cache/ms-playwright/libs/root/usr/lib/x86_64-linux-gnu node render-pump.mjs [logoWidthPx of 400]
import { chromium } from '../../app/scripts/trailer/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const W = Number(process.argv[2] ?? 352);
const b = await chromium.launch();
for (const [scale, name] of [[2.5, 'pump-coin-1000.png'], [5, 'pump-coin-2000.png']]) {
  const p = await b.newPage({ viewport: { width: 1500, height: 960 }, deviceScaleFactor: scale });
  await p.goto('file://' + join(here, 'x-assets.html'), { waitUntil: 'networkidle' });
  await p.evaluate((w) => {
    const l = document.querySelector('#avatar .logo');
    l.style.width = `${w}px`;
    l.style.transform = 'translate(-50%,-50%)';
    l.style.imageRendering = 'high-quality';
  }, W);
  await p.locator('#avatar').screenshot({ path: join(here, name) });
  await p.close();
}
await b.close();
console.log('ok', W);
