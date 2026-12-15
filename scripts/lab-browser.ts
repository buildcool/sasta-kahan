// The lab's stand-in for the app's hidden WebView (android/.../PageReader.java): open the shop's page in a real
// browser with the same cookies, keep the page's own responses whose URL matches `capture`, or run one request
// inside the loaded page (`run`), and report the page's title and first text. Same timings as the app.
// Uses the runner's Google Chrome (GitHub's ubuntu image has it), or LAB_CHROME_PATH.
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import type { PageRequest, PageResult } from '../src/core/search.ts';

const MAX_BYTES = 6_000_000;
let browser: Promise<Browser> | undefined;

function launch(): Promise<Browser> {
  const path = process.env.LAB_CHROME_PATH;
  return chromium.launch({ headless: true, ...(path ? { executablePath: path } : { channel: 'chrome' }) });
}

/** "name=value; path=/; domain=.swiggy.com" for a URL → a browser cookie. */
export function toCookie(url: string, line: string) {
  const [pair, ...attrs] = line.split(';');
  const eq = pair.indexOf('=');
  const domain = attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a))?.slice(7).trim();
  return { name: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim(), domain: domain ?? new URL(url).hostname, path: '/' };
}

const utf8 = new TextDecoder('utf-8', { fatal: true });
/** The body as text, or "base64:…" when it isn't text. */
export function asText(bytes: Uint8Array): string {
  try {
    return utf8.decode(bytes);
  } catch {
    return `base64:${Buffer.from(bytes).toString('base64')}`;
  }
}

/** `waitAll`: keep capturing until the timeout (probes), instead of stopping soon after the first answer. */
export async function readPage(req: PageRequest, userAgent: string, waitAll = false): Promise<PageResult> {
  browser ??= launch();
  let ctx: BrowserContext | undefined;
  try {
    ctx = await (await browser).newContext({ userAgent, locale: 'en-IN', viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    await ctx.addCookies(req.cookies.map((c) => toCookie(c.url, c.value)));
    // Prices only: skip images, media and fonts, as the app does.
    await ctx.route('**/*', (r) => (['image', 'media', 'font'].includes(r.request().resourceType()) ? r.abort() : r.continue()));
    const page = await ctx.newPage();
    const captures: PageResult['captures'] = [];
    let bytes = 0;
    let finish!: (reason: string) => void;
    const done = new Promise<string>((res) => (finish = res));
    const keep = (url: string, status: number, body: string) => {
      if (bytes + body.length > MAX_BYTES) return;
      bytes += body.length;
      captures.push({ url, status, body });
    };
    const re = req.capture ? new RegExp(req.capture) : undefined;
    if (re) {
      page.on('response', async (r) => {
        if (!re.test(r.url())) return;
        try {
          // Binary answers (Swiggy's protobuf menus) go as base64, so no byte is lost to text decoding.
          keep(r.url(), r.status(), asText(await r.body()));
          // The page's own search answered; a moment more catches a second batch.
          if (r.status() === 200 && !waitAll) setTimeout(() => finish('done'), 800);
        } catch {
          // a redirect or a body the browser dropped
        }
      });
    }
    const timer = setTimeout(() => finish('timeout'), req.timeoutMs);
    let stopped = false;
    void done.then(() => (stopped = true));
    const loaded = page.goto(req.url, { waitUntil: 'load', timeout: req.timeoutMs }).catch(() => undefined);
    if (req.run) {
      const run = req.run;
      void (async () => {
        await loaded;
        await page.waitForTimeout(1500);
        while (!stopped) {
          const r = await page
            .evaluate(async (o) => {
              try {
                const res = await fetch(o.url, { method: o.method, headers: o.headers, body: o.body, credentials: 'include' });
                return { status: res.status, body: await res.text() };
              } catch (e) {
                return { status: 0, body: String(e) };
              }
            }, { url: run.url, method: run.method ?? 'GET', headers: run.headers ?? {}, body: run.body })
            .catch(() => ({ status: 0, body: '' }));
          if (stopped) break;
          keep(run.url, r.status, r.body);
          if (r.status === 200) return finish('done');
          // Still behind the bot check: try again shortly.
          await page.waitForTimeout(3000).catch(() => undefined);
        }
      })();
    }
    const reason = await done;
    clearTimeout(timer);
    const seen = await page
      .evaluate(() => ({ t: document.title, x: (document.body?.innerText ?? '').slice(0, 1500) }))
      .catch(() => ({ t: undefined, x: undefined }));
    return { captures, reason, title: seen.t, text: seen.x };
  } catch (e) {
    return { captures: [], reason: `crash: ${(e as Error).message.slice(0, 80)}` };
  } finally {
    await ctx?.close().catch(() => undefined);
  }
}

export async function closeBrowser() {
  if (browser) await (await browser).close().catch(() => undefined);
  browser = undefined;
}
