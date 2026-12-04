// Runs cli.ts: bundles it (same code as the server) with esbuild into a temp file, then runs it.
//   node app/scripts/marketing/queue.mjs check marketing/queue/<file>.json
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = join(mkdtempSync(join(tmpdir(), 'dw-mkt-')), 'cli.mjs');
await build({
  entryPoints: [join(here, 'cli.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: out,
  loader: { '.md': 'text' },
  logLevel: 'error',
  banner: { js: `import { createRequire } from "node:module"; const require = createRequire(import.meta.url); const __cliUrl = ${JSON.stringify(pathToFileURL(join(here, 'cli.ts')).href)};` },
  define: { 'import.meta.url': '__cliUrl' },
});
await import(pathToFileURL(out).href);
