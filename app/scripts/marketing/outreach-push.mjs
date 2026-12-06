// Loads a researched influencer shortlist into #admin → Marketing → Influencer outreach (as drafts to review).
//   MARKETING_SECRET=... node app/scripts/marketing/outreach-push.mjs marketing/outreach/<file>.json
// Existing entries (same platform + handle) are left alone. Nothing is sent to anyone.
import { readFileSync } from 'node:fs';

const [file] = process.argv.slice(2);
const secret = process.env.MARKETING_SECRET;
if (!file || !secret) {
  console.error('usage: MARKETING_SECRET=... node app/scripts/marketing/outreach-push.mjs <shortlist.json>');
  process.exit(1);
}
const items = JSON.parse(readFileSync(file, 'utf8'));
const r = await fetch('https://www.degenwild.app/api/marketing?task=outreach-enqueue', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-marketing-secret': secret },
  body: JSON.stringify({ items }),
});
console.log(r.status, await r.text());
process.exitCode = r.ok ? 0 : 1;
