// The glitches from docs/UI-PLAN.md (G1–G17), each acted out in the running app. Needs `npm run dev -- --port 5173`.
const { open, SEED } = require('./harness.cjs');
const results = [];
const test = async (name, opts, fn) => {
  const { b, p, problems } = await open({ width: 360, height: 800, dsf: 1, seed: SEED, inset: 32, ...opts });
  let bad;
  try { bad = await fn(p); } catch (e) { bad = e.message.split('\n')[0]; }
  if (problems.length) bad = [bad, ...problems].filter(Boolean).join(' | ');
  results.push(`${bad ? 'FAIL' : 'ok  '} ${name}${bad ? `: ${bad}` : ''}`);
  await b.close();
};
const search = async (p, text = 'lakme sunscreen spf 50') => { await p.locator('.hero-input').click(); await p.locator('.find input').fill(text); await p.keyboard.press('Enter'); };
const done = (p) => p.waitForSelector('.progress.done', { timeout: 45000 });
const nap = (p, ms = 400) => p.waitForTimeout(ms);
const text = (p, sel) => p.locator(sel).first().innerText();
const tab = async (p, n) => { await p.locator('.tabs button').nth(n).click(); await nap(p, 250); };
/** A finger: down, moves, up. */
const slide = async (p, sel, from, to, dy = 0) => {
  const cdp = await p.context().newCDPSession(p);
  const r = await p.locator(sel).boundingBox();
  const at = (f, i = 0) => [{ x: r.x + r.width * f, y: r.y + r.height / 2 + (dy * i) / 6 }];
  const seen = [];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  await nap(p, 60); seen.push(await p.evaluate(() => document.querySelector('.page .readout, .page .chart-top, .page [aria-valuetext]')?.getAttribute('aria-valuetext') ?? ''));
  for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 6, i) }); await nap(p, 40); seen.push(await p.evaluate(() => document.querySelector('.page [aria-valuetext]')?.getAttribute('aria-valuetext') ?? '')); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await nap(p, 100);
  return [...new Set(seen.filter(Boolean))];
};

const TESTS = {
  a: async () => {
    await test('G1 a finger on the comparison graph shows each shop and price', {}, async (p) => {
      await search(p); await done(p); await nap(p); await p.evaluate(() => document.querySelector('.prices').scrollIntoView()); await p.locator('.prices .seg button').nth(1).click(); await nap(p);
      const seen = await slide(p, '.plot', 0.05, 0.85);
      return seen.length >= 3 && seen.every((s) => /₹/.test(s)) ? '' : `only saw ${JSON.stringify(seen)}`;
    });
    await test('G1 a finger on the price history shows dates and prices', {}, async (p) => {
      await tab(p, 1); await p.locator('.watch-row').first().click(); await nap(p, 600);
      const seen = await slide(p, '.page .plot', 0.05, 0.85);
      return seen.length >= 4 && seen.every((s) => /₹/.test(s)) ? '' : `only saw ${JSON.stringify(seen)}`;
    });
    await test('G1 the page still scrolls when a finger moves up over the graph', {}, async (p) => {
      await tab(p, 1); await p.locator('.watch-row').first().click(); await nap(p, 600);
      await slide(p, '.page .plot', 0.5, 0.5, -240);
      return (await p.evaluate(() => document.querySelector('.page > .scroll').scrollTop)) > 60 ? '' : 'did not scroll';
    });
    await test('G2 internet drops during a search, search again: it ends', {}, async (p) => {
      await search(p); await nap(p, 300); await p.context().setOffline(true); await nap(p, 300);
      await p.locator('.pill').click(); await p.locator('.find input').fill('amul butter'); await p.keyboard.press('Enter'); await nap(p, 1000);
      if (await p.locator('.spin, .status .btn').count()) return 'still busy';
      return (await p.locator('.page .empty').count()) ? '' : 'no message';
    });
  },
  b: async () => {
    await test('G3 shops that never answer: the search ends by itself', { delay: () => 600000 }, async (p) => {
      await search(p); const t = Date.now(); await p.waitForSelector('.progress.done', { timeout: 80000 });
      return Date.now() - t < 60000 ? '' : `took ${Date.now() - t} ms`;
    });
  },
  c: async () => {
    await test('G4 the keyboard closes after a search', {}, async (p) => { await search(p); await nap(p); return (await p.evaluate(() => /INPUT|TEXTAREA/.test(document.activeElement.tagName))) ? 'an input still has the focus' : ''; });
    await test('G5 the tab bar hides while the keyboard is open', {}, async (p) => {
      await tab(p, 2); await p.locator('.screen:not(.off) .field input').click(); await p.setViewportSize({ width: 360, height: 460 }); await nap(p);
      const shown = await p.locator('.tabs').isVisible(); await p.setViewportSize({ width: 360, height: 800 }); await nap(p);
      return shown ? 'still shown' : (await p.locator('.tabs').isVisible()) ? '' : 'did not come back';
    });
    await test('G6 results stay where they were scrolled to after opening a shop or My cards', {}, async (p) => {
      await search(p); await done(p); await nap(p); const at = () => p.evaluate(() => Math.round(document.querySelector('.page > .scroll').scrollTop));
      await p.evaluate(() => document.querySelector('.page > .scroll').scrollTo(0, 700)); await p.locator('.shop').nth(1).scrollIntoViewIfNeeded(); await nap(p); const before = await at();
      await p.locator('.shop').nth(1).click(); await nap(p); await p.keyboard.press('Escape'); await nap(p);
      return before > 300 && Math.abs((await at()) - before) < 3 ? '' : `${before} → ${await at()}`;
    });
    await test('G6 a tab stays where it was scrolled to', {}, async (p) => {
      const at = () => p.evaluate(() => document.querySelector('.home').scrollTop); await p.evaluate(() => document.querySelector('.home').scrollTo(0, 400)); const before = await at(); await tab(p, 3); await tab(p, 0);
      return before > 100 && (await at()) === before ? '' : `${before} → ${await at()}`;
    });
    await test('G7 refresh keeps the prices on screen', { delay: [700, 1800] }, async (p) => {
      await search(p); await done(p); const n = await p.locator('.shop').count(); await p.locator('.status .icon-btn, .status .btn').first().click(); await nap(p, 300);
      const m = await p.locator('.shop').count(); if (m < n) return `${n} → ${m} rows`; await p.waitForSelector('.progress:not(.done)'); await done(p); return (await p.locator('.shop').count()) >= n ? '' : 'rows lost after refresh';
    });
  },
  d: async () => {
    await test('G8 "Check all" goes on when you leave the tab', { delay: [600, 1500] }, async (p) => {
      await tab(p, 1); await p.locator('.screen:not(.off) .head .btn').click(); await nap(p, 300); const before = await text(p, '.screen:not(.off) .head'); await tab(p, 0); await tab(p, 1); const after = await text(p, '.screen:not(.off) .head');
      return /\d/.test(before) && /check all/i.test(after) ? `"${after}"` : '';
    });
    await test('G9 remove can be undone, with the price history', {}, async (p) => {
      await tab(p, 1); const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('CapacitorStorage.watch')).map((x) => `${x.id}:${x.history.length}:${x.target}`).join()); const before = await saved();
      await p.locator('.watch-row').first().click(); await nap(p); await p.locator('.page .bar .icon-btn').last().click(); await nap(p); if ((await saved()) === before) return 'not removed'; await p.locator('.snack button').click(); await nap(p);
      return (await saved()) === before ? '' : `${before} → ${await saved()}`;
    });
    await test('G10 back to a comparison that was still loading: it finishes', { delay: [500, 3000] }, async (p) => {
      await search(p); await p.waitForSelector('.best-price', { timeout: 20000 }); await p.locator('.pill').click(); await p.locator('.find input').fill('nivea cream'); await p.keyboard.press('Enter'); await nap(p, 500); await p.locator('.bar .icon-btn').first().click(); await nap(p, 300);
      if (!/lakme/i.test(await text(p, '.pill'))) return `shows ${await text(p, '.pill')}`;
      await p.waitForFunction(() => !document.querySelector('.waiting-logos') && !document.querySelector('.page .spin'), null, { timeout: 40000 }); return '';
    });
    await test('G13 one failed shop can be tried again', {}, async (p) => {
      await search(p); await done(p); const row = p.locator('.section .btn.sm').first(); await row.scrollIntoViewIfNeeded(); const n = await p.locator('.section .btn.sm').count(); await row.click(); await nap(p, 100);
      return n && (await p.locator('.progress.done').count()) ? '' : 'asked every shop';
    });
  },
  e: async () => {
    await test('G11 dark and Hindi from the very first frame', { lang: 'hi', seed: { ...SEED, settings: { introDone: true, theme: 'dark' } } }, async (p) => {
      await p.reload({ waitUntil: 'commit' }); await p.waitForSelector('.hero', { timeout: 10000 });
      const [bg, t, l] = await p.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('.hero').innerText, document.documentElement.lang]);
      return /कहाँ/.test(t) && l.startsWith('hi') && !/255, 255, 255/.test(bg) ? '' : `${bg} ${l} ${t.slice(0, 40)}`;
    });
    await test('G12 broken saved data does not blank the app', { seed: { ...SEED, watch: [{ id: 'x' }], recent: [null, 5, { query: 'ok', label: 'ok' }], wallet: { cards: 'no' } } }, async (p) => {
      await nap(p, 600); for (let i = 0; i < 4; i++) { await tab(p, i); if ((await p.locator('.screen:not(.off)').innerText()).trim().length < 20) return `tab ${i} is blank`; if (await p.locator('.screen:not(.off) .crash').count()) return `tab ${i} crashed`; } return '';
    });
    await test('G15 the page language follows the app language', { lang: 'hi' }, async (p) => ((await p.evaluate(() => document.documentElement.lang)).startsWith('hi') ? '' : 'not hi'));
  },
};
(async () => {
  const only = process.argv[2];
  await Promise.all(Object.entries(TESTS).filter(([k]) => !only || only.includes(k)).map(([, f]) => f()));
  console.log(results.join('\n'));
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})();
