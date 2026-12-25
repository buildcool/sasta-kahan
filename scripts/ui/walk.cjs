// Walks through every screen and every "something went wrong" state, takes a picture of each, and checks what it sees.
//   npm run dev -- --port 5173          (in another window)
//   node scripts/ui/walk.cjs <out dir> <group> [lang] [theme] [width] [text size %]
// Groups: main, first, fail, more, detail. Prints one line per problem, or "no problems".
const fs = require('fs');
const { open, SEED } = require('./harness.cjs');
const [dir, group = 'main', lang = 'en', theme = 'light', width = '360', zoom = '100'] = process.argv.slice(2);
if (!dir) throw new Error('say where the pictures go');
fs.mkdirSync(dir, { recursive: true });
const base = `${dir}/${group}-${lang}-${theme}-${width}${zoom === '100' ? '' : `-${zoom}`}-`;
const all = [];
const axe = process.env.AXE && fs.readFileSync(process.env.AXE, 'utf8');

/** What a person would notice: things cut off, too small to tap, without a name, or pictures that didn't load. */
const look = () => {
  const out = [];
  const name = (e) => `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).trim().replace(/\s+/g, '.')} "${(e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 30).replace(/\n/g, ' ')}"`;
  const box = (e) => e.getBoundingClientRect();
  const top = document.querySelector('[role="dialog"]') ?? document.body;
  const seen = (e) => {
    const r = box(e);
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || e.closest('[inert]') || getComputedStyle(e).visibility === 'hidden') return false;
    return top.contains(e);
  };
  const scrollsX = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth + 1 && !x.classList.contains('scroll')) return true; return false; };
  if (document.documentElement.scrollWidth > innerWidth) out.push(`page is ${document.documentElement.scrollWidth - innerWidth}px too wide`);
  for (const s of document.querySelectorAll('.scroll, .home, .sheet-body')) if (seen(s) && s.scrollWidth > s.clientWidth + 1) out.push(`${name(s).slice(0, 40)} scrolls sideways by ${s.scrollWidth - s.clientWidth}px`);
  for (const e of top.querySelectorAll('button, a, input, [role="slider"], summary')) {
    if (!seen(e)) continue;
    const r = box(e);
    const label = e.innerText?.trim() || e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.labels?.[0]?.innerText || e.getAttribute('aria-labelledby');
    if (!label) out.push(`no name: ${name(e)}`);
    if (e.closest('p, .fine')) continue; // a link inside a sentence
    const pad = getComputedStyle(e, '::after');
    const extra = pad.content !== 'none' && pad.position === 'absolute' ? Math.max(0, -parseFloat(pad.top) || 0) * 2 : 0;
    if (r.height + extra < 36 || r.width < 36) out.push(`small to tap ${Math.round(r.width)}×${Math.round(r.height)}: ${name(e)}`);
    if (!scrollsX(e) && (r.right > innerWidth + 1 || r.left < -1)) out.push(`off the screen: ${name(e)}`);
  }
  for (const e of top.querySelectorAll('*')) {
    if (!seen(e) || e.children.length || !e.textContent.trim() || e.closest('svg, .sr, pre')) continue;
    const c = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && c.overflowX !== 'visible' && c.textOverflow !== 'ellipsis' && !c.webkitLineClamp.match(/\d/)) out.push(`text cut off: ${name(e)}`);
    const r = box(e);
    if (!scrollsX(e) && r.right > innerWidth + 1) out.push(`text off the screen: ${name(e)}`);
    const parent = e.closest('button, .group, .card, .best');
    if (parent && !scrollsX(e) && r.right > box(parent).right + 1) out.push(`text out of its box: ${name(e)} in ${name(parent)}`);
  }
  for (const i of top.querySelectorAll('img')) if (seen(i) && i.complete && !i.naturalWidth) out.push(`broken picture: ${i.src.slice(-60)}`);
  return [...new Set(out)];
};

const run = async (name, opts, fn) => {
  const { b, p, problems } = await open({ lang, theme, width: +width, height: 800, dsf: 1, seed: SEED, inset: 32, ...opts });
  if (zoom !== '100') await p.evaluate((z) => (document.documentElement.style.fontSize = z + '%'), zoom);
  const shot = async (n) => {
    await p.waitForTimeout(350);
    const at = `${name}-${n}`;
    await p.screenshot({ path: `${base}${at}.png` });
    problems.push(...(await p.evaluate(look)).map((x) => `${n}: ${x}`));
    if (axe) {
      await p.evaluate(axe);
      const bad = await p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], resultTypes: ['violations'] }).then((r) => r.violations.flatMap((v) => v.nodes.slice(0, 3).map((x) => `${v.id}: ${x.target.join(' ').slice(0, 90)} ${(x.any[0]?.message ?? '').slice(0, 130)}`))));
      problems.push(...bad.map((x) => `${n}: ${x}`));
    }
  };
  try {
    await fn(p, shot);
  } catch (e) {
    problems.push(`STEP ${e.message.split('\n').slice(0, 3).join(' ')}`);
  }
  all.push(...problems.map((x) => `${name} ${x}`));
  await b.close();
};

const search = async (p, text) => {
  await p.locator('.hero-input').click();
  await p.locator('.find input').fill(text);
  await p.keyboard.press('Enter');
};
const done = (p) => p.waitForSelector('.progress.done', { timeout: 45000 });
const nap = (p, ms = 450) => p.waitForTimeout(ms);
const tab = async (p, n) => { await p.locator('.tabs button').nth(n).click(); await nap(p, 250); };
const end = (p, sel = '.page > .scroll') => p.evaluate((s) => { const e = document.querySelector(s); e.scrollTo(0, e.scrollHeight); }, sel);
const show = (p, sel) => p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'start' }), sel);
const back = async (p) => { await p.keyboard.press('Escape'); await nap(p); };
const hover = async (p, sel, at) => { const r = await p.locator(sel).boundingBox(); await p.mouse.move(r.x + r.width * at, r.y + 70); };

const GROUPS = {
  main: () => run('main', {}, async (p, shot) => {
    await shot('01-home');
    await p.evaluate(() => document.querySelector('.home').scrollTo(0, 620)); await shot('02-home-down');
    await end(p, '.home'); await shot('03-home-end');
    await p.evaluate(() => document.querySelector('.cats').scrollIntoView({ block: 'center' }));
    await p.locator('.cat').first().click(); await shot('04-category'); await back(p);
    await p.evaluate(() => document.querySelector('.home').scrollTo(0, 0));
    await p.locator('.hero-input').click(); await shot('05-find');
    await p.locator('.find input').fill('lakme sunscreen spf 50'); await p.keyboard.press('Enter'); await shot('06-loading');
    await done(p); await nap(p, 700); await shot('07-results');
    await p.evaluate(() => document.querySelector('.page > .scroll').scrollTo(0, 520)); await shot('08-list');
    await end(p); await shot('09-end');
    await show(p, '.prices'); await p.locator('.prices .seg button').nth(1).click(); await nap(p); await hover(p, '.plot', 0.5); await shot('10-chart');
    await p.locator('.prices .seg button').first().click(); await p.locator('.chips .chip').first().click(); await shot('11-sort'); await back(p);
    await p.locator('.shop').first().click(); await shot('12-shop'); await back(p);
    await p.locator('.page .bar .icon-btn').first().click(); await nap(p);
    await tab(p, 1); await shot('13-watch');
    await p.locator('.watch-row').first().click(); await nap(p); await hover(p, '.page .plot', 0.4); await shot('14-history'); await back(p);
    await tab(p, 2); await shot('15-cards');
    await p.locator('.screen:not(.off) .tile').nth(1).click(); await shot('16-bank'); await back(p);
    await end(p, '.tabbed:not(.off) > .scroll'); await shot('17-cards-end');
    await tab(p, 3); await shot('18-settings');
  }),
  first: async () => {
    await run('first', { seed: {} }, async (p, shot) => { await shot('home'); await tab(p, 1); await shot('watch'); await tab(p, 2); await shot('cards'); });
    await run('link', { sites: () => undefined }, async (p, shot) => { await search(p, 'https://www.flipkart.com/some-product/p/itm123'); await shot('reading'); await p.waitForSelector('.empty', { timeout: 40000 }); await shot('failed'); });
    await run('offline', {}, async (p, shot) => {
      await p.context().setOffline(true); await shot('home');
      await search(p, 'lakme sunscreen spf 50'); await shot('search');
      await p.context().setOffline(false); await done(p); await shot('back');
      await p.context().setOffline(true); await p.locator('.status .icon-btn, .status .btn').first().click(); await shot('refresh');
    });
  },
  fail: async () => {
    await run('failed', { sites: () => undefined }, async (p, shot) => { await search(p, 'some thing'); await done(p); await shot('all'); });
    await run('none', {}, async (p, shot) => {
      await search(p, 'milton thermosteel 1l flask'); await done(p); await shot('top'); await end(p); await shot('end');
      await p.locator('.none-shop .textbtn').first().click(); await shot('see');
    });
    await run('stop', { delay: (u) => (/amazon|nykaa/.test(u.hostname) ? 300 : 9000) }, async (p, shot) => {
      await search(p, 'lakme sunscreen spf 50'); await p.waitForSelector('.best-price', { timeout: 15000 }); await shot('some');
      await p.locator('.status .btn').click(); await shot('stopped');
      const again = p.locator('.section .btn.sm').first(); await again.scrollIntoViewIfNeeded(); await shot('failed-list');
      await again.click(); await nap(p, 300); await shot('again');
    });
  },
  more: async () => {
    await run('noplace', { seed: { ...SEED, location: undefined, wallet: undefined } }, async (p, shot) => { await search(p, 'lakme sunscreen spf 50'); await done(p); await shot('top'); await show(p, '.need-place'); await shot('need'); });
    await run('quick', { sites: 'quick' }, async (p, shot) => {
      await search(p, 'amul taaza toned milk 500 ml'); await done(p); await shot('top'); await show(p, '.prices'); await shot('list');
      await p.locator('.prices .seg button').nth(1).click(); await shot('chart');
    });
    await run('watch', {}, async (p, shot) => {
      await search(p, 'lakme sunscreen spf 50'); await done(p); await p.locator('.bar .icon-btn').nth(1).click(); await shot('snack');
      await p.locator('.snack button').click(); await nap(p, 500); await shot('new');
    });
  },
  detail: async () => {
    await run('target', {}, async (p, shot) => {
      await tab(p, 1); await p.locator('.watch-row').nth(1).click(); await nap(p); await end(p); await shot('stats');
      await p.locator('.goals button').last().click(); await shot('sheet'); await back(p);
      await p.locator('.page .bar .icon-btn').last().click(); await shot('removed');
      await p.locator('.snack button').click(); await shot('undone');
    });
    await run('set', {}, async (p, shot) => {
      await tab(p, 3); await end(p, '.tabbed:not(.off) > .scroll'); await shot('end');
      const rows = p.locator('.screen:not(.off) .group > button.item:not([role="switch"])');
      for (let i = 0; i < (await rows.count()); i++) {
        if (/bug|problem|version|दिक|वर्ज|dikkat/i.test(await rows.nth(i).innerText())) continue;
        await rows.nth(i).click(); await shot(`sheet${i}`); await back(p);
      }
    });
  },
};

(async () => {
  await GROUPS[group]();
  console.log(all.length ? all.join('\n') : 'no problems');
})();
