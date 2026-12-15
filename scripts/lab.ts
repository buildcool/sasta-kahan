// Accuracy lab: run the app's own search code (request builder, parsers, matcher) against real
// sites for many queries, and save everything for offline analysis.
// Runs on GitHub Actions (.github/workflows/lab.yml) or anywhere with Node 24 and network access.
//
// Usage: node scripts/lab.ts --job=lab/jobs/<name>.json [--out=lab-out]
//
// A job file:
// {
//   "mode": "query" | "product",   query = typed words; product = full product titles (the Share flow)
//   "input": "lab/queries/x.txt",   one query / title per line ("#" comments; "title<TAB>site" allowed)
//   "sites": ["amazon", ...],       optional: only these sites (default: every fetchable site for the category)
//   "allSites": true,               optional: ask every fetchable site, whatever the category
//   "limit": 500, "offset": 0,      optional: slice of the input
//   "delayMs": 1500,                optional: wait between two requests to the same site
//   "raw": "fail" | "all" | "none", optional: which raw responses to keep (default fail)
//   "productPages": false,          optional: also open the best listing's product page (offers, facts)
//   "location": {pincode, lat, lng, area, city, state}   optional, for quick-commerce sites
//   "browser": true                optional: a real browser for the sites the app reads in its hidden browser
// }
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { parseHTML } from 'linkedom';
import { chooseConfig } from '../src/core/configData.ts';
import type { UserLocation } from '../src/core/location.ts';
import { condenseTitle, makeReference } from '../src/core/matcher.ts';
import { checkSiteWith, canCheck, readProductPage, siteWanted, type Net, type PageRequest, type SiteCheck } from '../src/core/search.ts';
import type { ScoredListing, SiteConfig } from '../src/core/types.ts';
import { closeBrowser, readPage } from './lab-browser.ts';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const jobFile = arg('job') ?? 'lab/jobs/default.json';
const outDir = arg('out') ?? 'lab-out';
const shard = arg('shard'); // "i/n": this runner takes sites i, i+n, …

interface Job {
  /** probe: just fetch the URLs in `input` (one per line, "{q}" filled from `probeQuery`) and keep the raw answers. */
  mode: 'query' | 'product' | 'probe';
  probeQuery?: string;
  input: string;
  sites?: string[];
  allSites?: boolean;
  limit?: number;
  offset?: number;
  delayMs?: number;
  raw?: 'fail' | 'all' | 'none';
  productPages?: boolean;
  location?: Omit<UserLocation, 'label' | 'source'>;
  browser?: boolean;
  /** Probe in the browser: keep the page's responses whose URL matches this, with these cookies. */
  probeCapture?: string;
  probeCookies?: { url: string; value: string }[];
}
const job = JSON.parse(readFileSync(jobFile, 'utf8')) as Job;
const config = chooseConfig({ at: Date.now(), sites: JSON.parse(readFileSync('config/sites.json', 'utf8')), offers: JSON.parse(readFileSync('config/offers.json', 'utf8')) });
const lines = readFileSync(job.input, 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));
const inputs = lines.slice(job.offset ?? 0, (job.offset ?? 0) + (job.limit ?? lines.length)).map((l) => {
  const [text, from] = l.split('\t');
  return { text, from };
});
const location: UserLocation | undefined = job.location ? { ...job.location, label: 'lab', source: 'pincode' } : undefined;

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const baseHeaders = { 'User-Agent': UA, 'Accept-Language': 'en-IN,en;q=0.9', Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8' };
const parseHtml = (h: string) => parseHTML(h).document as unknown as Document;

/** One cookie jar per site, like a fresh phone. */
function makeNet(onBody: (url: string, status: number, body: string) => void): Net {
  const jar = new Map<string, Map<string, string>>();
  const cookiesFor = (url: string): Record<string, string> => {
    const host = new URL(url).hostname;
    const out: Record<string, string> = {};
    for (const [domain, values] of jar) if (host === domain || host.endsWith(`.${domain}`)) Object.assign(out, Object.fromEntries(values));
    return out;
  };
  return {
    // The page's title, text and what it captured go with the raw bodies, to see why a page gave nothing.
    ...(job.browser
      ? {
          readPage: async (req: PageRequest) => {
            const res = await readPage(req, UA);
            onBody(req.url, -1, JSON.stringify({ reason: res.reason, title: res.title, text: res.text, captures: res.captures.map((c) => ({ url: c.url, status: c.status, bytes: c.body.length, head: c.body.slice(0, 300) })) }));
            return res;
          },
        }
      : {}),
    cookies: async (url) => cookiesFor(url),
    fetch: async (req) => {
      const cookie = Object.entries(cookiesFor(req.url)).map(([k, v]) => `${k}=${v}`).join('; ');
      try {
        const r = await fetch(req.url, {
          method: req.method,
          headers: { ...baseHeaders, ...(cookie ? { Cookie: cookie } : {}), ...req.headers },
          body: req.body,
          signal: AbortSignal.timeout(20000),
        });
        for (const line of r.headers.getSetCookie()) {
          const [pair, ...attrs] = line.split(';');
          const eq = pair.indexOf('=');
          const domain = (attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a))?.slice(7) ?? new URL(req.url).hostname).replace(/^\./, '');
          if (!jar.has(domain)) jar.set(domain, new Map());
          jar.get(domain)!.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
        }
        const body = await r.text();
        onBody(req.url, r.status, body);
        return { status: r.status, body };
      } catch (e) {
        onBody(req.url, 0, String(e));
        return { status: 0, body: '' };
      }
    },
  };
}

const short = (l: ScoredListing) => ({
  title: l.title,
  price: l.price,
  mrp: l.mrp,
  url: l.url,
  match: l.match,
  score: Math.round(l.score * 1000) / 1000,
  why: l.why,
  inStock: l.inStock,
  coupon: l.coupon?.price,
  sponsored: l.sponsored || undefined,
});

mkdirSync(`${outDir}/raw`, { recursive: true });
const resultsFile = `${outDir}/results.jsonl`;
writeFileSync(resultsFile, ''); // a shard whose sites all skip still uploads a (empty) results file

let sites = config.sites.filter((s) => s.fetch !== false && (!job.sites || job.sites.includes(s.id)));
if (shard) {
  const [i, n] = shard.split('/').map(Number);
  sites = sites.filter((_, k) => k % n === i);
}
const delay = job.delayMs ?? 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stats = new Map<string, Record<string, number>>();

async function runSite(site: SiteConfig) {
  let blockedInARow = 0;
  const st: Record<string, number> = {};
  stats.set(site.id, st);
  for (let i = 0; i < inputs.length; i++) {
    const { text, from } = inputs[i];
    const ref = job.mode === 'product' ? makeReference(text, 'product') : makeReference(text, 'query');
    const query = job.mode === 'product' ? condenseTitle(text) : text;
    if (!job.allSites && !siteWanted(site, ref)) continue; // the app's own choice of sites
    if (from === site.id) continue; // a seed isn't compared with the site it came from
    const can = canCheck(site, { fetch: async () => ({ status: 0, body: '' }), cookies: async () => ({}), ...(job.browser ? { readPage: async () => ({ captures: [] }) } : {}) }, location);
    if (can !== 'yes') {
      st[can] = (st[can] ?? 0) + 1;
      continue;
    }
    if (blockedInARow >= 6) {
      // Being blocked: rest for a while instead of hammering the site.
      await sleep(60_000);
      blockedInARow = 3;
    }
    const bodies: { url: string; status: number; body: string }[] = [];
    const net = makeNet((url, status, body) => bodies.push({ url, status, body }));
    const t0 = Date.now();
    let check: SiteCheck;
    try {
      check = await checkSiteWith(site, query, ref, { net, location, parseHtml });
    } catch (e) {
      check = { status: 'error', listings: [], error: (e as Error).message.slice(0, 80) };
    }
    const ms = Date.now() - t0;
    blockedInARow = check.status === 'blocked' ? blockedInARow + 1 : 0;
    const key = check.reason ?? check.status;
    st[key] = (st[key] ?? 0) + 1;

    let page: ReturnType<typeof readProductPage> | undefined;
    if (job.productPages && check.best && site.productOffers !== false && !site.quick) {
      await sleep(delay);
      const r = await net.fetch({ url: check.best.url, method: 'GET', headers: {} });
      if (r.status === 200) page = readProductPage(r.body, site.id);
    }

    const last = bodies[bodies.length - 1];
    const keepRaw = job.raw === 'all' || ((job.raw ?? 'fail') === 'fail' && check.status !== 'ok' && (check.status !== 'blocked' || !!job.browser));
    let raw: string | undefined;
    if (keepRaw && last?.body) {
      raw = `raw/${site.id}-${i}.${last.body.trimStart().startsWith('{') || last.body.trimStart().startsWith('[') ? 'json' : 'html'}.gz`;
      writeFileSync(`${outDir}/${raw}`, gzipSync(last.body));
    }
    const row = {
      i: i + (job.offset ?? 0),
      site: site.id,
      input: text,
      mode: job.mode,
      from,
      query,
      http: last?.status,
      status: check.status,
      reason: check.reason,
      error: check.error,
      ms,
      count: check.listings.length,
      best: check.best && short(check.best),
      listings: check.listings.slice(0, 25).map(short),
      page: page && { facts: page.facts, offers: page.offers.map((o) => o.text).slice(0, 12) },
      raw,
    };
    appendFileSync(resultsFile, JSON.stringify(row) + '\n');
    await sleep(delay);
  }
}

async function probe() {
  const net = makeNet(() => {});
  const [si, sn] = (shard ?? '0/1').split('/').map(Number);
  for (let i = 0; i < inputs.length; i++) {
    if (i % sn !== si) continue;
    const [url, ...hdr] = inputs[i].text.split(' ');
    const full = url.replace(/\{q\}/g, encodeURIComponent(job.probeQuery ?? 'boat airdopes 141'));
    const headers = Object.fromEntries(hdr.filter((h) => h.includes(':')).map((h) => [h.slice(0, h.indexOf(':')), h.slice(h.indexOf(':') + 1)]));
    const t0 = Date.now();
    if (job.browser) {
      const res = await readPage({ url: full, cookies: job.probeCookies ?? [], capture: job.probeCapture ?? '.', origins: [], timeoutMs: 30000 }, UA, true);
      const raw = `raw/probe-${i}.json.gz`;
      writeFileSync(`${outDir}/${raw}`, gzipSync(JSON.stringify(res).slice(0, 12_000_000)));
      appendFileSync(resultsFile, JSON.stringify({ i, url: full, reason: res.reason, title: res.title, captures: res.captures.map((c) => ({ url: c.url, status: c.status, bytes: c.body.length })), ms: Date.now() - t0, raw }) + '\n');
      await sleep(delay);
      continue;
    }
    const r = await net.fetch({ url: full, method: 'GET', headers });
    const isJson = /^\s*[[{]/.test(r.body);
    const raw = `raw/probe-${i}.${isJson ? 'json' : 'html'}.gz`;
    writeFileSync(`${outDir}/${raw}`, gzipSync(r.body.slice(0, 8_000_000)));
    const title = r.body.match(/<title[^>]*>([^<]{0,120})/i)?.[1]?.trim();
    appendFileSync(resultsFile, JSON.stringify({ i, url: full, http: r.status, bytes: r.body.length, ms: Date.now() - t0, title, raw }) + '\n');
    await sleep(delay);
  }
}

if (job.mode === 'probe') {
  console.log(`probe: ${inputs.length} urls`);
  await probe();
  await closeBrowser();
} else {
  console.log(`lab: ${inputs.length} inputs × ${sites.length} sites (${sites.map((s) => s.id).join(', ')})`);
  await Promise.all(sites.map(runSite));
  await closeBrowser();
}

const summary = ['| Site | ' + 'results |', '|---|---|', ...[...stats].map(([id, st]) => `| ${id} | ${Object.entries(st).map(([k, v]) => `${k}: ${v}`).join(', ')} |`)].join('\n');
console.log(summary);
writeFileSync(`${outDir}/summary.md`, `Job: \`${jobFile}\`, ${inputs.length} inputs\n\n${summary}\n`);
