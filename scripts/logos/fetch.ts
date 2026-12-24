// Downloads each brand's official icon (its own web icon first, its Play listing icon second) for the
// app's shop, bank and UPI logos. Runs on GitHub (.github/workflows/logos.yml), where these sites open.
// Every candidate is kept, so the best one can be picked by eye before it goes into src/assets/logos.
// Usage: node scripts/logos/fetch.ts <out-dir> [shops|banks|pay]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

interface Brand {
  name: string;
  web?: string[];
  play?: string | string[];
  /** Not sure of the app's Play address: look it up by this name, and keep the first two for picking by eye. */
  search?: string;
  /** Its icons are too small: also take the logo picture shown on this page. */
  logo?: string;
}
const out = process.argv[2] ?? 'logos-out';
const list = JSON.parse(readFileSync(new URL('./brands.json', import.meta.url), 'utf8')) as Record<'shops' | 'banks' | 'pay', Record<string, Brand>>;
const only = process.argv[3];
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
mkdirSync(out, { recursive: true });

async function get(url: string, accept: string) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'en-IN,en;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { url: res.url, body: Buffer.from(await res.arrayBuffer()) };
}
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find((x) => x !== undefined);
const text = (s: string) => s.replace(/&amp;/g, '&');

/** Icon links in a page's <head> and its web manifest, biggest first. */
async function webIcons(page: string): Promise<{ url: string; size: number; from: string }[]> {
  const { url: base, body } = await get(page, 'text/html');
  const html = body.toString('utf8');
  const found: { url: string; size: number; from: string }[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(tag, 'rel') ?? '').toLowerCase();
    const href = attr(tag, 'href');
    if (!href) continue;
    const size = Number(attr(tag, 'sizes')?.match(/\d+/)?.[0] ?? 0);
    if (/apple-touch-icon/.test(rel)) found.push({ url: new URL(text(href), base).href, size: size || 180, from: 'apple' });
    else if (/\bicon\b/.test(rel)) found.push({ url: new URL(text(href), base).href, size: size || 32, from: 'icon' });
    else if (rel === 'manifest') {
      try {
        const m = await get(new URL(text(href), base).href, 'application/manifest+json,application/json,*/*');
        for (const i of (JSON.parse(m.body.toString('utf8')).icons ?? []) as { src: string; sizes?: string }[])
          found.push({ url: new URL(i.src, m.url).href, size: Number(i.sizes?.match(/\d+/)?.[0] ?? 0), from: 'manifest' });
      } catch {
        // no readable manifest
      }
    }
  }
  if (!found.length) for (const p of ['/apple-touch-icon.png', '/favicon.ico']) found.push({ url: new URL(p, base).href, size: 1, from: 'guess' });
  return found.filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i).sort((a, b) => b.size - a.size);
}

/** The first pictures on a page that call themselves its logo, in their full size where the shop system allows it. */
async function pageLogos(page: string): Promise<string[]> {
  const { url: base, body } = await get(page, 'text/html');
  const urls: string[] = [];
  for (const [tag] of body.toString('utf8').matchAll(/<img\b[^>]*>/gi)) {
    if (!/logo/i.test(tag)) continue;
    const src = attr(tag, 'src') ?? attr(tag, 'data-src') ?? attr(tag, 'srcset')?.split(/[\s,]+/)[0];
    if (!src || src.startsWith('data:')) continue;
    const u = new URL(text(src), base);
    if (/\/cdn\/shop\//.test(u.pathname)) for (const k of ['width', 'height', 'crop']) u.searchParams.delete(k);
    urls.push(u.href);
  }
  return [...new Set(urls)].slice(0, 4);
}

async function playSearch(name: string): Promise<string[]> {
  const { body } = await get(`https://play.google.com/store/search?q=${encodeURIComponent(name)}&c=apps&hl=en_IN&gl=IN`, 'text/html');
  return [...new Set([...body.toString('utf8').matchAll(/\/store\/apps\/details\?id=([\w.]+)/g)].map((m) => m[1]))].slice(0, 2);
}

async function playIcon(id: string) {
  const { body } = await get(`https://play.google.com/store/apps/details?id=${id}&hl=en_IN&gl=IN`, 'text/html');
  const html = body.toString('utf8');
  const meta = (p: string) => text(html.match(new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]+)"`))?.[1] ?? '');
  return { url: meta('og:image'), title: meta('og:title') };
}

/** The picture's type from its first bytes: servers often send the wrong one, and ImageMagick goes by file name. */
function kindOf(b: Buffer): string {
  if (b.subarray(0, 4).toString('hex') === '89504e47') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif';
  if (b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (b.subarray(0, 4).toString('hex') === '00000100') return 'ico';
  if (/<svg[\s>]/.test(b.subarray(0, 2000).toString('utf8'))) return 'svg';
  return '';
}

/** Save as a 192 px picture; says how big the original was. */
function save(name: string, body: Buffer): string {
  const kind = kindOf(body);
  if (!kind) return `not a picture: ${JSON.stringify(body.subarray(0, 40).toString('latin1'))}`;
  const raw = `${out}/${name}-original.${kind}`;
  writeFileSync(raw, body);
  try {
    const dims = execFileSync('identify', ['-format', '%wx%h\n', `${kind}:${raw}`], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n');
    const areas = dims.map((d) => d.split('x').map(Number)).map(([w, h]) => w * h);
    const best = areas.indexOf(Math.max(...areas)); // an .ico holds several sizes
    execFileSync('convert', ['-background', 'none', ...(kind === 'svg' ? ['-density', '600'] : []), `${kind}:${raw}[${best}]`, '-resize', '192x192', '-gravity', 'center', '-extent', '192x192', '-strip', '-define', 'webp:lossless=true', `webp:${out}/${name}.webp`], { stdio: 'pipe' });
    return `${dims[best]} ${kind}`;
  } catch (e) {
    return `unreadable ${kind} (${String((e as { stderr?: Buffer }).stderr ?? e).split('\n')[0].slice(0, 120)})`;
  } finally {
    rmSync(raw, { force: true });
  }
}

async function one(kind: string, id: string, b: Brand): Promise<string[]> {
  const log: string[] = [];
  let n = 0;
  for (const page of b.web ?? []) {
    try {
      const icons = await webIcons(page);
      for (const icon of icons.slice(0, 4)) {
        try {
          const { body } = await get(icon.url, 'image/*,*/*');
          const name = `${kind}-${id}-${n++}`;
          log.push(`${name}\t${icon.from}\t${save(name, body)}\t${icon.url.slice(0, 160)}`);
        } catch (e) {
          log.push(`${kind}-${id}\t${icon.from}\tfailed ${(e as Error).message}\t${icon.url.slice(0, 160)}`);
        }
      }
      if (n) break; // the first of its addresses that answers is enough
    } catch (e) {
      log.push(`${kind}-${id}\tpage\tfailed ${(e as Error).message}\t${page}`);
    }
  }
  for (const id2 of [b.play ?? []].flat()) {
    try {
      const p = await playIcon(id2);
      const { body } = await get(p.url.replace(/=[^/]*$/, '') + '=w384', 'image/*');
      const name = `${kind}-${id}-play`;
      log.push(`${name}\tplay\t${save(name, body)}\t${id2} "${p.title}"`);
      break;
    } catch (e) {
      log.push(`${kind}-${id}-play\tplay\tfailed ${(e as Error).message}\t${id2}`);
    }
  }
  if (b.logo) {
    try {
      for (const [i, url] of (await pageLogos(b.logo)).entries()) {
        try {
          const { body } = await get(url, 'image/*');
          const name = `${kind}-${id}-l${i}`;
          log.push(`${name}\tlogo\t${save(name, body)}\t${url.slice(0, 160)}`);
        } catch (e) {
          log.push(`${kind}-${id}-l${i}\tlogo\tfailed ${(e as Error).message}\t${url.slice(0, 160)}`);
        }
      }
    } catch (e) {
      log.push(`${kind}-${id}\tlogo\tfailed ${(e as Error).message}\t${b.logo}`);
    }
  }
  if (b.search) {
    const ids = await playSearch(b.search).catch(() => []);
    for (const [i, id2] of ids.entries()) {
      try {
        const p = await playIcon(id2);
        const { body } = await get(p.url.replace(/=[^/]*$/, '') + '=w384', 'image/*');
        const name = `${kind}-${id}-s${i}`;
        log.push(`${name}\tsearch\t${save(name, body)}\t${id2} "${p.title}"`);
      } catch (e) {
        log.push(`${kind}-${id}-s${i}\tsearch\tfailed ${(e as Error).message}\t${id2}`);
      }
    }
  }
  return log;
}

const jobs = (['shops', 'banks', 'pay'] as const).filter((k) => !only || k === only).flatMap((kind) => Object.entries(list[kind]).map(([id, b]) => ({ kind, id, b })));
const lines: string[] = [];
let next = 0;
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      lines.push(...(await one(j.kind, j.id, j.b)));
    }
  }),
);
writeFileSync(`${out}/index.tsv`, lines.sort().join('\n') + '\n');
console.log(lines.join('\n'));
