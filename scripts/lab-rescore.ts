// Re-score saved lab listings with the current matcher: what would the app pick now?
// Usage: node scripts/lab-rescore.ts <dir from lab-fetch.ts> [--site=id] [--all] [--product]
// (--product: rows from a product-mode job, for runs from before rows recorded their mode)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { makeReference, pickBest, scoreListings } from '../src/core/matcher.ts';

const dir = process.argv[2];
const siteArg = process.argv.find((a) => a.startsWith('--site='))?.slice(7);
const all = process.argv.includes('--all');
const productArg = process.argv.includes('--product');
const rows = readdirSync(dir)
  .filter((d) => existsSync(`${dir}/${d}/results.jsonl`))
  .flatMap((d) => readFileSync(`${dir}/${d}/results.jsonl`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)))
  .filter((r) => r.listings?.length && (!siteArg || r.site === siteArg))
  .sort((a, b) => a.i - b.i || a.site.localeCompare(b.site));
let changed = 0;
for (const r of rows) {
  const ref = makeReference(r.input, r.mode === 'product' || productArg ? 'product' : 'query');
  const scored = scoreListings(ref, r.listings.map((l: any) => ({ ...l, url: l.url ?? '' })));
  const best = pickBest(scored, ref);
  const was = r.best ? `${r.best.match} ${r.best.title}` : 'none';
  const now = best ? `${best.match} ${best.title}` : 'none';
  if (was !== now) changed++;
  if (all || was !== now) console.log(`${r.site.padEnd(10)} ${r.input.slice(0, 34).padEnd(34)} | ${best ? best.match.padEnd(8) + ' ₹' + best.price + ' ' + best.title.slice(0, 80) : 'none'}${was !== now ? `   (was ${was.slice(0, 60)})` : ''}`);
}
console.error(`${rows.length} rows, ${changed} changed`);
