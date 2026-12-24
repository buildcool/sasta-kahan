// Taps around the app at random and reports anything that crashes, goes blank or gets stuck.
//   node scripts/ui/monkey.cjs [seconds] [first seed]     
//   on the built app: APP=http://localhost:5174, see harness.cjs
// A failure prints the seed and the last steps, so it can be replayed.
const { open, SEED } = require('./harness.cjs');
const seconds = +(process.argv[2] ?? 60);
const first = +(process.argv[3] ?? 1);
const WORDS = ['lakme sunscreen spf 50', 'amul butter 500g', 'iphone 16', '   ', '🙂🙂', 'a', 'x'.repeat(300), 'https://www.flipkart.com/x/p/itm1', 'http://', '<b>hi</b>', '८९०', '-5', '0', '26000', '560034', '110001'];
const SETUPS = [
  { lang: 'en', theme: 'light', width: 360, seed: SEED },
  { lang: 'hi', theme: 'dark', width: 320, seed: {} },
  { lang: 'hinglish', theme: 'light', width: 412, seed: SEED, sites: 'quick' },
  { lang: 'en', theme: 'dark', width: 390, seed: SEED, sites: () => undefined, delay: [50, 4000] },
];
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** What must be true at any moment. */
const check = () => {
  const text = document.body.innerText.trim();
  if (text.length < 15) return 'blank screen';
  const crash = document.querySelector('.crash');
  if (crash && !crash.closest('[inert]')) return `crash screen: ${crash.innerText.slice(0, 200)}`;
  if (/\{\w+\}|undefined|NaN|\[object/.test(text)) return `odd text: ${text.match(/.{0,30}(\{\w+\}|undefined|NaN|\[object).{0,30}/)[0]}`;
  if (document.documentElement.scrollWidth > innerWidth) return `page too wide by ${document.documentElement.scrollWidth - innerWidth}px`;
  // Something must answer a tap: the thing in the middle of some button, not covered and not switched off.
  const live = [...document.querySelectorAll('button:not(:disabled)')].some((b) => {
    if (b.closest('[inert]')) return false;
    const r = b.getBoundingClientRect();
    if (!r.width || r.top < 0 || r.bottom > innerHeight) return false;
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!hit && b.contains(hit);
  });
  return live ? '' : 'nothing can be tapped';
};

async function run(seed) {
  const rnd = random(seed);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const { b, p, problems } = await open({ height: 760, dsf: 1, inset: 32, delay: [50, 1500], ...SETUPS[seed % SETUPS.length] });
  p.on('dialog', (d) => d.dismiss());
  p.on('popup', (x) => x.close().catch(() => {}));
  const log = [];
  const found = new Set();
  const until = Date.now() + seconds * 1000;
  let steps = 0;
  let stuck = 0;
  while (Date.now() < until && found.size < 5) {
    steps++;
    const dice = rnd();
    let did = '';
    try {
      if (dice < 0.62) {
        did = await p.evaluate((n) => {
          const all = [...document.querySelectorAll('button:not(:disabled), a, [role="slider"], summary')].filter((e) => { const r = e.getBoundingClientRect(); return !e.closest('[inert]') && r.width && r.top >= 0 && r.bottom <= innerHeight; });
          const e = all[Math.floor(n * all.length)];
          if (!e) return 'tap: nothing to tap';
          const name = `${e.className} "${(e.innerText || e.getAttribute('aria-label') || '').slice(0, 30).replace(/\n/g, ' ')}"`;
          if (e.tagName !== 'A') e.click();
          return `tap ${name}`;
        }, rnd());
      } else if (dice < 0.72) {
        const input = p.locator('input:visible, textarea:visible').last();
        const word = pick(WORDS);
        did = `type ${word.slice(0, 20)}`;
        if (await input.count()) { await input.fill(word, { timeout: 500 }); if (rnd() < 0.7) await input.press('Enter', { timeout: 500 }); }
      } else if (dice < 0.84) { did = 'back'; await p.keyboard.press('Escape'); }
      else if (dice < 0.92) { did = 'scroll'; await p.mouse.move(150, 400); await p.mouse.wheel(0, (rnd() - 0.4) * 1500); }
      else if (dice < 0.95) { did = 'offline'; await p.context().setOffline(true); }
      else if (dice < 0.98) { did = 'online'; await p.context().setOffline(false); }
      else { did = 'restart'; await p.context().setOffline(false); await p.reload(); await p.waitForTimeout(500); }
    } catch (e) { did += ` (${e.message.split('\n')[0].slice(0, 80)})`; }
    log.push(did);
    await p.waitForTimeout(rnd() < 0.3 ? 5 : 40 + rnd() * 260);
    let bad = await p.evaluate(check).catch(() => '');
    // A sheet sliding in covers everything for a moment: only trouble that lasts counts.
    if (bad) { await p.waitForTimeout(700); bad = await p.evaluate(check).catch(() => ''); }
    if (bad) stuck++; else stuck = 0;
    const news = [...problems.splice(0), ...(stuck ? [bad] : [])].filter((x) => !found.has(x));
    for (const x of news) { found.add(x); console.log(`seed ${seed} step ${steps}: ${x.slice(0, 600)}\n    after: ${log.slice(-7).join(' → ')}`); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/monkey-${seed}-${steps}.png` }); }
    if (stuck > 2) { await p.context().setOffline(false); await p.reload(); await p.waitForTimeout(500); stuck = 0; }
  }
  console.log(`seed ${seed}: ${steps} steps, ${found.size ? `${found.size} problems` : 'nothing wrong'}`);
  await b.close();
}
(async () => { await Promise.all([0, 1, 2, 3].map((i) => run(first + i))); })();
