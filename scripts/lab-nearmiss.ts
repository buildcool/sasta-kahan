// Product-mode lab rows with no exact match where a same-brand listing still scores ≥ 0.6: the
// likely misses to review. Usage: node scripts/lab-nearmiss.ts <dir from lab-fetch.ts>
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { makeReference, scoreListings, tokens } from '../src/core/matcher.ts';
const dir = process.argv[2];
for (const d of readdirSync(dir)) {
  if (!existsSync(`${dir}/${d}/results.jsonl`)) continue;
  for (const l of readFileSync(`${dir}/${d}/results.jsonl`, 'utf8').trim().split('\n')) {
    const r = JSON.parse(l);
    if (!r.listings?.length) continue;
    const ref = makeReference(r.input, 'product');
    const brand = tokens(r.input)[0];
    const s = scoreListings(ref, r.listings.map((x: any) => ({ ...x, url: x.url ?? '' })));
    if (s.some((x) => x.match === 'exact')) continue;
    const near = s.filter((x) => x.score >= 0.6 && tokens(x.title).includes(brand)).sort((a, b) => b.score - a.score)[0];
    if (near) console.log(`${r.site.padEnd(8)} ${r.input.slice(0, 80)}\n         → ${near.match} ${near.score.toFixed(2)} ${near.title.slice(0, 90)} ${JSON.stringify({ m: near.why?.missing, v: near.why?.variant, sz: near.why?.size })}`);
  }
}
