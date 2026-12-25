// Shared harness: opens the app against saved site answers, with stand-in product pictures.
// The app to open. The built app (`npm run build && npx vite preview --port 5174`, APP=http://localhost:5174) is the
// better one for anything about going offline: the dev server reloads the page by itself when the connection returns.
const APP = process.env.APP ?? 'http://localhost:5173';
const { chromium } = require('playwright');
const fs = require('fs');
const FX = require('path').join(__dirname, '../../tests/fixtures/');
const BEAUTY = { 'amazon.in': 'search-amazon.html', 'flipkart.com': 'search-flipkart.html', 'nykaa.com': 'search-nykaa.html',
  'myntra.com': 'search-myntra.html', 'meesho.com': 'search-meesho.json', 'ajio.com': 'search-ajio.html', 'tatacliq.com': 'search-tatacliq.html',
  'thedermaco.com': 'search-dermaco.json' };
// A simple drawn product (tube / bottle / box) so cards look like real ones; product image hosts are blocked here.
const hues = [12, 38, 160, 205, 265, 330];
function productSvg(seed) {
  const h = hues[seed % hues.length], k = seed % 3;
  const body = k === 0
    ? `<path d="M150 70h100l14 40v170a14 14 0 0 1-14 14H150a14 14 0 0 1-14-14V110z" fill="hsl(${h} 70% 62%)"/><rect x="160" y="40" width="80" height="34" rx="6" fill="hsl(${h} 40% 35%)"/>`
    : k === 1
      ? `<rect x="130" y="90" width="140" height="220" rx="26" fill="hsl(${h} 60% 58%)"/><rect x="172" y="46" width="56" height="48" rx="8" fill="hsl(${h} 30% 30%)"/>`
      : `<path d="M120 60h160l-12 250a16 16 0 0 1-16 14H148a16 16 0 0 1-16-14z" fill="hsl(${h} 65% 66%)"/><rect x="116" y="44" width="168" height="26" rx="8" fill="hsl(${h} 45% 40%)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#fff"/>${body}<rect x="158" y="150" width="84" height="70" rx="6" fill="#ffffffcc"/><rect x="168" y="164" width="64" height="8" rx="4" fill="hsl(${h} 40% 40%)"/><rect x="168" y="182" width="46" height="6" rx="3" fill="hsl(${h} 25% 60%)"/></svg>`;
}
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
async function open({ width = 390, height = 844, theme = 'light', lang = 'en', dsf = 2, seed = {}, sites = 'beauty', delay = [200, 900], images = true, inset = 0, log = false } = {}) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width, height }, colorScheme: theme, deviceScaleFactor: dsf, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const problems = [];
  p.on('pageerror', (e) => problems.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) problems.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.route('**/__proxy**', async (r) => {
    const u = new URL(new URL(r.request().url()).searchParams.get('url'));
    let f;
    if (sites === 'beauty') f = BEAUTY[Object.keys(BEAUTY).find((h) => u.hostname.endsWith(h))];
    else if (sites === 'quick') {
      if (/pincodes\/details/.test(u.href)) f = 'dmart-pincode.json';
      else if (u.hostname.endsWith('dmart.in')) f = 'search-dmart.json';
      else if (u.hostname.endsWith('jiomart.com')) f = 'search-jiomart.json';
      else if (u.hostname.endsWith('blinkit.com')) f = 'search-blinkit.json';
      else if (u.hostname.endsWith('bigbasket.com')) f = 'search-bigbasket.json';
      else if (u.hostname.endsWith('amazon.in')) f = 'search-amazon.html';
      else if (u.hostname.endsWith('flipkart.com') && /page\/fetch/.test(u.href)) f = 'search-fkminutes.json';
    } else if (typeof sites === 'function') f = sites(u);
    if (log) console.log('fetch', u.href.slice(0, 110), f || 404);
    const wait = Array.isArray(delay) ? delay[0] + Math.random() * (delay[1] - delay[0]) : delay(u);
    await new Promise((res) => setTimeout(res, wait));
    if (!f) return r.fulfill({ status: 404, body: 'nope' }).catch(() => {});
    r.fulfill({ status: 200, body: fs.readFileSync(FX + f, 'utf8'), contentType: f.endsWith('json') ? 'application/json' : 'text/html' }).catch(() => {});
  });
  // In the app these files are on the phone, so they must also be there when the test cuts the internet.
  await p.route(/localhost:\d+\/.*(assets\/.*\.webp|assets\/.*\.js|\.css)$/, (r) => {
    const { pathname } = new URL(r.request().url());
    if (!/\.webp$/.test(pathname) && !pathname.startsWith('/assets/')) return r.continue();
    const file = require('path').join(__dirname, '../..', pathname.startsWith('/assets/') ? 'dist' : '', pathname);
    r.fulfill({ status: 200, contentType: { webp: 'image/webp', js: 'text/javascript', css: 'text/css' }[file.split('.').pop()], body: fs.readFileSync(file) });
  });
  await p.route(/jsdelivr|api\.github\.com|nominatim|openstreetmap/, (r) => r.fulfill({ status: 404, body: '' }));
  await p.route((u) => !u.href.startsWith('http://localhost') && /\.(jpg|jpeg|png|webp|avif)|images|media|rukminim|assets/i.test(u.href), (r) =>
    images ? r.fulfill({ status: 200, contentType: 'image/svg+xml', body: productSvg(hash(r.request().url())) }) : r.abort());
  await p.addInitScript(({ seed, lang, inset }) => {
    if (!localStorage.getItem('seeded')) {
      localStorage.setItem('seeded', '1');
      localStorage.setItem('sk.look', JSON.stringify({ lang, theme: (seed.settings || {}).theme, introDone: (seed.settings || {}).introDone }));
      localStorage.setItem('CapacitorStorage.settings', JSON.stringify({ lang, ...(seed.settings || {}) }));
      for (const k of ['recent', 'watch', 'wallet', 'location']) if (seed[k]) localStorage.setItem('CapacitorStorage.' + k, JSON.stringify(seed[k]));
    }
    if (inset) document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--safe-area-inset-top', inset + 'px'); document.documentElement.style.setProperty('--safe-area-inset-bottom', '24px'); });
  }, { seed, lang, inset });
  await p.goto(APP);
  await p.waitForTimeout(600);
  return { b, p, problems };
}
const day = 86400000;
const now = Date.now();
const hist = (prices, site = 'Amazon') => prices.map((price, i) => ({ t: now - (prices.length - 1 - i) * day * 2, price, site: ['Amazon', 'Flipkart', 'Nykaa', 'Myntra'][i % 4], v: 2 }));
const SEED = {
  settings: { introDone: true },
  recent: [{ query: 'lakme sunscreen spf 50', label: 'lakme sunscreen spf 50' }, { query: 'iphone 16 128gb', label: 'iphone 16 128gb' }, { query: 'boat airdopes 141', label: 'boAt Airdopes 141 Bluetooth TWS Earbuds with 42H Playtime', refTitle: 'boAt Airdopes 141 Bluetooth TWS Earbuds with 42H Playtime' }, { query: 'amul butter 500g', label: 'amul butter 500g' }],
  watch: [
    { id: 'lakme sun expert', query: 'lakme sun expert spf 50', refTitle: 'Lakme Sun Expert SPF 50 PA+++ Ultra Matte Lotion Sunscreen, 50 ml', title: 'Lakme Sun Expert SPF 50 PA+++ Ultra Matte Lotion Sunscreen, 50 ml', image: 'https://m.media-amazon.com/images/I/1.jpg', history: hist([449, 449, 430, 420, 435, 399, 399, 379, 360, 349]), lastChecked: now - 3600000, inStock: true, target: 330 },
    { id: 'sony xm5', query: 'sony wh-1000xm5', title: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones', image: 'https://m.media-amazon.com/images/I/2.jpg', history: hist([26990, 26990, 27990, 27990, 28990]), lastChecked: now - 7200000, inStock: true },
    { id: 'new item', query: 'milton thermosteel 1l', title: 'Milton Thermosteel Flip Lid Flask 1 L', image: 'https://m.media-amazon.com/images/I/3.jpg', history: hist([899]), lastChecked: now - 7200000, inStock: true },
  ],
  wallet: { cards: [{ bank: 'hdfc', type: 'credit' }, { bank: 'icici', type: 'credit', card: 'amazon-pay-icici' }], apps: ['cred', 'gpay'], memberships: ['prime'], newUser: false },
  location: { lat: 12.9352, lng: 77.6245, pincode: '560034', label: 'Koramangala, Bengaluru 560034', source: 'pincode' },
};
module.exports = { open, SEED, hist, productSvg };
