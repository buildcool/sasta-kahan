// Run the generic product extractor over a lab probe run's raw pages: which sites are readable as-is?
// Usage: node scripts/inspect-raw.ts <dir from lab-fetch.ts>
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseResponse } from '../src/core/parse.ts';
import { parseHTML } from 'linkedom';
const dir = process.argv[2];
const rows = readdirSync(dir).filter(d=>!d.endsWith('.tgz')).flatMap(d => readFileSync(`${dir}/${d}/results.jsonl`,'utf8').trim().split('\n').map(l=>({...JSON.parse(l), d})));
for (const r of rows.sort((a,b)=>a.i-b.i)) {
  if (r.http !== 200) continue;
  const body = gunzipSync(readFileSync(`${dir}/${r.d}/${r.raw}`)).toString();
  const base = r.url.match(/^https?:\/\/[^/]+/)[0];
  const site = { id: 'x', name: 'x', base, search: r.url, categories: ['general'] } as any;
  const p = parseResponse(site, body, (h) => parseHTML(h).document as any);
  console.log(r.i, base, p.status, p.listings.length, p.listings.slice(0,3).map(l=>`${l.title.slice(0,50)} ₹${l.price} ${l.url.slice(0,60)}`).join(' || '));
}
