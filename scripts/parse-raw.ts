// Parse one saved page with a site's config: node scripts/parse-raw.ts <site-id> <file> [query]
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { makeReference, scoreListings } from '../src/core/matcher.ts';
import { parseResponse } from '../src/core/parse.ts';
import { withBrand } from '../src/core/search.ts';
import type { SiteConfig } from '../src/core/types.ts';
const [id, file, query] = process.argv.slice(2);
const site = (JSON.parse(readFileSync('config/sites.json', 'utf8')).sites as SiteConfig[]).find((s) => s.id === id)!;
const r = parseResponse(site, readFileSync(file, 'utf8'), (h) => parseHTML(h).document as unknown as Document);
console.log(r.status, r.reason ?? '', r.listings.length);
const list = query ? scoreListings(makeReference(query, 'query'), withBrand(site, r.listings)) : r.listings;
for (const l of list.slice(0, 40)) console.log(`₹${l.price}${l.mrp ? ` (mrp ${l.mrp})` : ''} ${'match' in l ? `[${(l as { match: string }).match}]` : ''} ${l.title.slice(0, 90)} ${l.url.slice(0, 70)}`);
