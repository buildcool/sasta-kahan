import { readFileSync, readdirSync } from 'node:fs';
import { createElement as h, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getConfig } from '../src/core/config.ts';
import { EMPTY_WALLET } from '../src/core/effectivePrice.ts';
import { makeReference } from '../src/core/matcher.ts';
import { parseOfferText } from '../src/core/offers.ts';
import { priceFor, readSearch, sortResults } from '../src/core/search.ts';
import type { SiteResult, Wallet } from '../src/core/types.ts';
import { applyCheck, priceChange, type WatchItem } from '../src/core/watchLogic.ts';
import { LangContext, translate, type Key, type Lang } from '../src/i18n.ts';
import type { Comparison } from '../src/state/compare.ts';
import { DEFAULT_SETTINGS } from '../src/storage.ts';
import { MyCards } from '../src/ui/cards/MyCards.tsx';
import { Home, type HomeProps } from '../src/ui/home/Home.tsx';
import { SearchScreen } from '../src/ui/home/SearchScreen.tsx';
import { Results, type ResultsProps } from '../src/ui/results/Results.tsx';
import { ShopDetails } from '../src/ui/results/ShopSheet.tsx';
import { PlacePicker } from '../src/ui/settings/PlaceSheet.tsx';
import { Backup, Credits, Logins, Privacy, Settings } from '../src/ui/settings/Settings.tsx';
import { Watch } from '../src/ui/watch/Watch.tsx';
import { WatchDetail } from '../src/ui/watch/WatchDetail.tsx';
import { fixture, parseHtml, site } from './helpers.ts';

// Every screen, drawn with real search results in all three languages, so a crash or a missing text shows up here.

const source = readFileSync('src/strings.ts', 'utf8');
const KEYS = [...source.matchAll(/^ {2}'([a-z0-9]+(?:\.[A-Za-z0-9]+)+)': \[/gm)].map((m) => m[1]);
const LANGS: Lang[] = ['en', 'hinglish', 'hi'];
const noop = () => {};

const html = (lang: Lang, el: ReactElement): string => {
  const out = renderToStaticMarkup(h(LangContext.Provider, { value: lang }, el));
  const text = out.replace(/<[^>]*>/g, ' ');
  // A key on screen means its text is missing; braces mean a value was not filled in.
  expect(KEYS.filter((k) => text.includes(k))).toEqual([]);
  expect(text).not.toMatch(/\{\w+\}|undefined|NaN|\[object/);
  return out;
};

const wallet: Wallet = { ...EMPTY_WALLET, cards: [{ bank: 'axis', type: 'credit', card: 'flipkart-axis' }, { bank: 'axis', type: 'credit' }], apps: ['cred'] };
const ref = makeReference('lakme sunscreen spf 50', 'query');
const rows: SiteResult[] = sortResults(
  ['amazon', 'flipkart', 'nykaa', 'myntra', 'meesho', 'ajio', 'tatacliq'].map((id): SiteResult => {
    const s = site(id);
    const check = readSearch(s, { status: 200, body: fixture(`search-${id}`) }, ref, parseHtml);
    const offers = [parseOfferText('10% off up to ₹100 on Axis Bank Credit Card', id)!, parseOfferText('Flat ₹50 off on your first CRED UPI transaction', id)!];
    return { site: s, status: check.status, listings: check.listings, best: check.best && priceFor(check.best, offers, wallet, s), offers, manualUrl: s.search, checkedAt: Date.now() };
  }),
);
const row = (id: string, status: SiteResult['status'], error?: string, listings: SiteResult['listings'] = []): SiteResult => ({ site: site(id), status, error, listings, manualUrl: 'https://example.com' });
const mixed: SiteResult[] = [
  ...rows,
  row('croma', 'nomatch', undefined, rows[0].listings.slice(0, 3)),
  row('reliance', 'blocked', 'empty-page'),
  row('blinkit', 'error', 'timeout'),
  row('jiomart', 'error', 'offline'),
  row('zepto', 'manual', 'needs-location'),
  row('dmart', 'empty', 'no-delivery'),
  row('purplle', 'manual'),
];

const comparison = (patch: Partial<Comparison> = {}): Comparison => ({ id: 1, text: 'lakme sunscreen spf 50', query: 'lakme sunscreen spf 50', label: 'lakme sunscreen spf 50', ref, phase: 'done', results: mixed, ...patch });
const results = (c: Comparison, patch: Partial<ResultsProps> = {}) =>
  h(Results, {
    c,
    wallet,
    version: '1.4.0',
    watched: false,
    canScan: true,
    membershipName: (x: string) => x,
    onBack: noop,
    onSearch: noop,
    onStop: noop,
    onRefresh: noop,
    onRetry: noop,
    onRetryAll: noop,
    onWatch: noop,
    onShare: noop,
    onCompare: noop,
    onPlace: noop,
    onCards: noop,
    onScan: noop,
    ...patch,
  });

let watched: WatchItem = { id: 'a', query: 'a', title: 'Lakme Sunscreen', history: [], lastChecked: 0, target: 300, url: 'https://www.amazon.in/dp/x' };
for (const p of [420, 400, 380, 390]) watched = applyCheck(watched, { low: { price: p, site: 'Amazon', url: 'https://www.amazon.in/dp/x' }, anyExact: true }, Date.now() - (500 - p) * 86400000).item;
const soldOut: WatchItem = { id: 'b', query: 'b', title: 'Out', history: [], lastChecked: 1, inStock: false };

const home: HomeProps = {
  ready: true,
  online: true,
  shops: getConfig().sites,
  recent: [{ query: 'a', label: 'Amul Butter', price: 280, site: 'amazon', at: Date.now() - 60_000, image: 'https://example.com/a.jpg' }, { query: 'b', label: 'b' }],
  drops: [{ item: watched, now: 390, diff: -30 }],
  setup: { cards: true, place: true },
  clip: 'https://www.flipkart.com/some-product/p/itm123',
  update: { version: '9.9.9', build: 99, url: 'https://example.com' } as HomeProps['update'],
  canScan: true,
  onSearch: noop,
  onScan: noop,
  onQuery: noop,
  onRecent: noop,
  onWatched: noop,
  onPlace: noop,
  onCards: noop,
  onSetupClose: noop,
  onClip: noop,
  onClipClose: noop,
  onUpdate: noop,
};
const search = { start: '', recent: home.recent, suggestions: false, canScan: true, onSubmit: noop, onRecent: noop, onForget: noop, onForgetAll: noop, onScan: noop, onPaste: async () => undefined, onClose: noop };

describe.each(LANGS)('screens (%s)', (lang) => {
  it('home: logos, setup, copied link, update, drops, recents', () => {
    const out = html(lang, h(Home, home));
    for (const part of ['hero-search', 'hero-scan', 'setup', 'card-note', 'drops', 'recent-price', 'cats', 'how-list', '9.9.9']) expect(out).toContain(part);
    expect(out.match(/class="logo"/g)!.length).toBeGreaterThan(20);
  });
  it('home before the saved data is read: only the top, so nothing appears and vanishes', () => {
    const out = html(lang, h(Home, { ...home, ready: false }));
    expect(out).toContain('hero-search');
    expect(out).not.toContain('setup');
  });
  it('home offline says so', () => expect(html(lang, h(Home, { ...home, online: false }))).toContain('offline'));
  it('search screen: empty, words, and a link', () => {
    expect(html(lang, h(SearchScreen, search))).toContain('find-ways');
    expect(html(lang, h(SearchScreen, { ...search, start: 'amul' }))).toContain('Amul Butter');
    expect(html(lang, h(SearchScreen, { ...search, start: 'https://www.amazon.in/dp/B0' }))).toContain('amazon.in/dp/B0');
  });
  it('results: the answer, every shop, and what went wrong elsewhere', () => {
    const out = html(lang, results(comparison()));
    for (const part of ['best-price', 'btn wide gold', 'class="shop', 'need-place', 'aria-expanded', 'fine']) expect(out).toContain(part);
    expect(out).toContain('₹');
  });
  it('results while shops are being asked, before and after the first price', () => {
    const loading = mixed.map((r): SiteResult => (r.status === 'manual' ? r : { ...r, status: 'loading', best: undefined, listings: [], error: undefined }));
    const first = html(lang, results(comparison({ phase: 'searching', results: loading })));
    expect(first).toContain('best wait');
    expect(first).toContain('wait-grid');
    const some = html(lang, results(comparison({ phase: 'searching', results: [rows[0], ...loading.slice(1)] })));
    expect(some).toContain('best-price');
    expect(some).toContain('waiting-logos');
  });
  it('results when nothing was found, nobody answered, or the user stopped it', () => {
    const none = mixed.map((r): SiteResult => (r.status === 'ok' ? { ...r, status: 'nomatch', best: undefined } : r));
    expect(html(lang, results(comparison({ results: none })))).toContain('magnifier');
    const failed = mixed.map((r): SiteResult => (r.status === 'manual' ? r : { ...r, status: 'error', best: undefined, listings: [], error: 'timeout' }));
    expect(html(lang, results(comparison({ results: failed })))).toContain('satellite');
    expect(html(lang, results(comparison({ results: failed, stopped: true })))).toContain('hourglass');
  });
  it('results when it is sold out everywhere', () => {
    const out = html(lang, results(comparison({ results: rows.map((r) => ({ ...r, best: r.best && { ...r.best, inStock: false } })) })));
    expect(out).toContain('best unsure sold');
    expect(out).not.toContain('btn wide gold');
  });
  it('reading a link or a barcode, and every way it can fail', () => {
    expect(html(lang, results(comparison({ phase: 'reading', reading: 'link', label: '', results: [] })))).toContain('spin big');
    expect(html(lang, results(comparison({ phase: 'reading', reading: 'barcode', label: '', detail: '8901', results: [] })))).toContain('8901');
    for (const problem of ['offline', 'no-title', 'barcode', 'generic'] as const) {
      const out = html(lang, results(comparison({ phase: 'failed', problem, label: '', text: 'https://www.flipkart.com/x', detail: 'oops', results: [] })));
      expect(out).toContain('class="empty"');
      expect(out).toContain('flipkart.com/x'); // the bar says what was tried, not "Reading…"
    }
  });
  it('one shop: bill, offers, other packs, and why', () => {
    for (const r of rows.filter((x) => x.best)) {
      const out = html(lang, h(ShopDetails, { r: { ...r, outlier: true, stale: true }, wallet, query: 'x', version: '1', membershipName: (x: string) => x, onCompare: noop, onCards: noop, close: noop }));
      expect(out).toContain('bill-total');
    }
  });
  it('watchlist: empty, filled, and one product with its graph', () => {
    const props = { checking: {}, failed: {}, background: false, online: true, onOpen: noop, onCheckAll: noop, onStopAll: noop, onSearch: noop, onBackground: noop };
    expect(html(lang, h(Watch, { ...props, items: [] }))).toContain('class="empty"');
    const list = html(lang, h(Watch, { ...props, items: [watched, soldOut], all: { done: 1, total: 2 }, failed: { b: true as const } }));
    expect(list).toContain('class="spark"');
    const one = { busy: false, failed: false, onBack: noop, onCheck: noop, onRemove: noop, onTarget: noop, onCompare: noop, onBuy: noop };
    const detail = html(lang, h(WatchDetail, { ...one, item: watched }));
    for (const part of ['role="slider"', 'class="goal"', 'stats', 'goal-set', 'btn gold']) expect(detail).toContain(part);
    expect(html(lang, h(WatchDetail, { ...one, item: { ...watched, target: undefined } }))).toContain('class="goals"');
    expect(html(lang, h(WatchDetail, { ...one, item: soldOut }))).not.toContain('role="slider"');
  });
  it('my cards: none yet, and some', () => {
    const props = { memberships: [{ id: 'prime', name: 'Amazon Prime', site: 'amazon' }], offersUpdated: '2026-10-22', onChange: noop };
    expect(html(lang, h(MyCards, { ...props, wallet: EMPTY_WALLET }))).toContain('ghost-card');
    const out = html(lang, h(MyCards, { ...props, wallet, onBack: noop }));
    expect(out).toContain('Flipkart Axis');
    expect(out).toContain('CRED');
    expect(out.match(/class="tile on"/g)).toHaveLength(2); // Axis Bank and CRED
  });
  it('settings and the sheets it opens', () => {
    const place = { lat: 12.9352, lng: 77.6245, pincode: '560034', label: 'Koramangala, Bengaluru 560034', source: 'pincode' as const };
    const out = html(lang, h(Settings, { settings: { ...DEFAULT_SETTINGS, lang, logins: ['amazon'] }, onSettings: noop, version: { version: '1.4.0', build: 5 }, shops: getConfig().sites, place, canScan: true, onPlace: noop, onRestored: noop }));
    expect(out).toContain('Koramangala');
    expect(out).toContain('1.4.0');
    expect(html(lang, h(Logins, { logins: ['amazon'], onSettings: noop }))).toContain('Amazon');
    html(lang, h(Backup, { onRestored: noop }));
    html(lang, h(Privacy));
    expect(html(lang, h(Credits))).toContain('SIL OPEN FONT LICENSE');
  });
  it('delivery place: asks for a missing pincode', () => {
    const shops = getConfig().sites.filter((s) => s.location);
    const out = html(lang, h(PlacePicker, { value: { lat: 12.93, lng: 77.62, label: 'Koramangala, Bengaluru', source: 'search' }, shops, onSave: noop, close: noop }));
    expect(out).toContain('placeholder="560034"');
    expect(html(lang, h(PlacePicker, { shops, onSave: noop, close: noop }))).not.toContain('placeholder="560034"');
  });
});

describe('texts', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : /\.tsx?$/.test(f.name) && f.name !== 'strings.ts' ? [`${dir}/${f.name}`] : []));
  const code = files('src').map((f) => readFileSync(f, 'utf8')).join('\n');

  it('every text is used somewhere', () => {
    // `t(`sort.${x}`)` uses every key that starts with "sort."
    const families = [...code.matchAll(/`([a-z]+\.(?:[A-Za-z]+\.)?)\$\{/g)].map((m) => m[1]);
    expect(KEYS.filter((k) => !code.includes(`'${k}'`) && !families.some((f) => k.startsWith(f)))).toEqual([]);
  });
  it('the three languages fill in the same values', () => {
    const vars = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((v) => v !== 's'))].sort().join();
    for (const k of KEYS) {
      const [en, hinglish, hi] = LANGS.map((l) => vars(translate(l, k as Key)));
      expect([k, hinglish, hi]).toEqual([k, en, en]);
    }
  });
  it('English plurals follow the count', () => {
    expect(translate('en', 'cmp.failed', { n: 1 })).toBe('Couldn’t check 1 shop');
    expect(translate('en', 'cmp.failed', { n: 3 })).toBe('Couldn’t check 3 shops');
    expect(translate('en', 'ago.day', { n: 1 })).toBe('1 day ago');
    expect(translate('hi', 'cmp.failed', { n: 1 })).not.toContain('{');
    expect(translate('hinglish', 'cmp.none', { n: 1 })).toBe('1 shop pe nahi mila');
    expect(translate('hinglish', 'cmp.none', { n: 3 })).toBe('3 shops pe nahi mila');
  });
});

describe('share summary', () => {
  it('lists the same product first, cheapest first, and labels similar items', async () => {
    const { summaryText } = await import('../src/ui/format.ts');
    const t = ((k: Key, v?: Parameters<typeof translate>[2]) => translate('en', k, v)) as Parameters<typeof summaryText>[2];
    const mk = (id: string, price: number, match: 'exact' | 'similar' | 'size' | 'different', title: string): SiteResult => ({
      site: site(id),
      status: 'ok',
      listings: [],
      best: { title, price, url: `https://${id}.example/p`, score: 1, match } as SiteResult['best'],
      manualUrl: '',
    });
    const text = summaryText('lakme sunscreen', [mk('amazon', 400, 'exact', 'A'), mk('flipkart', 200, 'similar', 'Lakme Sun Expert Tinted'), mk('nykaa', 350, 'exact', 'N'), mk('myntra', 100, 'different', 'X')], t);
    const lines = text.split('\n').filter((l) => l.startsWith('•'));
    expect(lines.map((l) => l.split(':')[0])).toEqual(['• Nykaa', '• Amazon', '• Flipkart']);
    expect(lines[2]).toContain('Lakme Sun Expert Tinted');
    expect(text).not.toContain('Myntra');
  });
});

describe('watchlist price change', () => {
  const pt = (price: number, v?: 2) => ({ t: 0, price, site: 'Amazon', v });
  it('compares now with when watching started', () => expect(priceChange([pt(500, 2), pt(450, 2), pt(420, 2)])).toEqual({ from: 500, now: 420, diff: -80 }));
  it('needs two prices', () => expect(priceChange([pt(500, 2)])).toBeUndefined());
  it('ignores the older after-card prices once there are site prices', () => expect(priceChange([pt(300), pt(500, 2), pt(520, 2)])?.diff).toBe(20));
});

describe('discount badge', () => {
  it('shows real discounts and hides impossible ones', async () => {
    const { discountPct } = await import('../src/ui/format.ts');
    expect(discountPct(217, 395)).toBe(45);
    expect(discountPct(108, 18100)).toBe(0);
    expect(discountPct(300, 250)).toBe(0);
  });
});
