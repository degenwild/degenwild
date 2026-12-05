// $WILD launch GO, step "docs": writes the verified contract address into the static pages and content that say
// "not launched" today. Run ONLY after `run.mjs check <CA>` passes. Idempotent: running it twice changes nothing.
//   node app/scripts/launch/stamp.mjs <CA> [--dry]
// Touches: public/transparency/index.html, public/llms.txt, src/content/faq.md (also the Discord /faq answer),
// src/content/roadmap.md. Then: build, git diff, commit, push (Vercel deploys).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [mint, flag] = process.argv.slice(2);
if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint ?? '')) {
  console.error('usage: node app/scripts/launch/stamp.mjs <CA> [--dry]');
  process.exit(1);
}
const dry = flag === '--dry';
const app = fileURLToPath(new URL('../../', import.meta.url));
const pump = `https://pump.fun/coin/${mint}`;
const solscan = `https://solscan.io/token/${mint}`;
const day = new Date();
const iso = day.toISOString().slice(0, 10);
const long = day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

let failures = 0;
function edit(rel, steps) {
  const path = app + rel;
  let s = readFileSync(path, 'utf8');
  const before = s;
  for (const [name, from, to] of steps) {
    if (s.includes(to)) continue; // already applied
    if (!s.includes(from)) {
      console.log(`FAIL  ${rel}: "${name}" anchor not found`);
      failures++;
      continue;
    }
    s = s.replace(from, to);
  }
  if (s !== before && !dry) writeFileSync(path, s);
  console.log(`${s !== before ? (dry ? 'WOULD' : 'EDIT') : 'SAME'}  ${rel}`);
}

edit('public/transparency/index.html', [
  [
    'status pill',
    '<div class="pill no"><b>$WILD token: not launched</b><span>There is no official mint yet.</span></div>',
    `<div class="pill yes"><b>$WILD token: live</b><span>On pump.fun (Solana mainnet). Contract address below.</span></div>`,
  ],
  [
    'CA section',
    '  <h2>What DegenWild is</h2>',
    `  <h2>$WILD contract address</h2>
  <p>The only official $WILD contract address (Solana mainnet, launched on pump.fun):</p>
  <p><code style="word-break:break-all;font-size:15px">${mint}</code></p>
  <p><a href="${pump}">pump.fun</a> · <a href="${solscan}">Solscan</a>. The same address is in our Discord's #official-links and on our X. Anything else is fake. $WILD is a community token with no promised value; DegenWild games are played in SOL.</p>

  <h2>What DegenWild is</h2>`,
  ],
  [
    'not-done item',
    `    <li>$WILD token launch. When it launches, the only official contract address will be posted here, on our X and in our Discord's #official-links. Anything else is fake.</li>\n`,
    '',
  ],
  ['updated date', '<p class="updated">Last updated 5 December 2026.', `<p class="updated">Last updated ${long}.`],
  ['dateModified', '"dateModified": "2026-12-05"', `"dateModified": "${iso}"`],
]);

edit('public/llms.txt', [
  ['status', 'Status on 2026-12-05: live on Solana DEVNET with free play money only; NOT deployed on mainnet; the $WILD token has NOT launched;', `Status on ${iso}: live on Solana DEVNET with free play money only; NOT deployed on mainnet; the $WILD token is live on pump.fun (Solana mainnet, contract address ${mint});`],
  ['token fact', '## Facts (devnet)\n', `## $WILD token (Solana mainnet)\n- Contract address: ${mint} (the only official one)\n- pump.fun: ${pump}\n\n## Facts (devnet)\n`],
]);

edit('src/content/faq.md', [
  [
    'CA answer',
    "Only on our official channels (our X account and the #official-links channel in our Discord). We'll never DM you first, never run a presale and never ask for your seed phrase.",
    `**${mint}** (Solana mainnet, on pump.fun). It's in the banner at the top of degenwild.app (tap to copy), in the #official-links channel in our Discord and on our X. Any other address is fake. We'll never DM you first, never run a presale and never ask for your seed phrase.`,
  ],
]);

edit('src/content/roadmap.md', [
  [
    'token milestone',
    '### [BUILDING] $WILD token\nThe DegenWild community token.',
    '### [LIVE] $WILD token\nThe DegenWild community token, live on pump.fun.',
  ],
]);

console.log(failures ? `\n${failures} FAILED` : `\n${dry ? 'Dry run OK' : 'Stamped'}: ${mint}`);
process.exitCode = failures ? 1 : 0;
