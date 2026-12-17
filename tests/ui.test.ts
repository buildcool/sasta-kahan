import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EMPTY_WALLET } from '../src/core/effectivePrice.ts';
import { makeReference } from '../src/core/matcher.ts';
import { parseOfferText } from '../src/core/offers.ts';
import { priceFor, readSearch, sortResults } from '../src/core/search.ts';
import type { SiteResult, Wallet } from '../src/core/types.ts';
import { applyCheck, priceChange, type WatchItem } from '../src/core/watchLogic.ts';
import { LangContext, translate, type Lang } from '../src/i18n.ts';
import { DEFAULT_SETTINGS } from '../src/storage.ts';
import { Cards } from '../src/ui/Cards.tsx';
import { LocationSheet } from '../src/ui/LocationSheet.tsx';
import { More } from '../src/ui/More.tsx';
import { Results } from '../src/ui/Results.tsx';
import { Watch } from '../src/ui/Watch.tsx';
import { fixture, parseHtml, site } from './helpers.ts';

// Render each screen with real search results so runtime errors and missing strings show up in CI.
const wallet: Wallet = { ...EMPTY_WALLET, cards: [{ bank: 'axis', type: 'credit', card: 'flipkart-axis' }, { bank: 'axis', type: 'credit' }], apps: ['cred'] };
const ref = makeReference('lakme sunscreen spf 50', 'query');
const results: SiteResult[] = sortResults(
  ['amazon', 'flipkart', 'nykaa', 'myntra', 'meesho', 'ajio', 'tatacliq'].map((id): SiteResult => {
    const s = site(id);
    const check = readSearch(s, { status: 200, body: fixture(`search-${id}`) }, ref, parseHtml);
    const offers = [parseOfferText('10% off up to ₹100 on Axis Bank Credit Card', id)!, parseOfferText('Flat ₹50 off on your first CRED UPI transaction', id)!];
    return { site: s, status: check.status, listings: check.listings, best: check.best && priceFor(check.best, offers, wallet, s), offers, manualUrl: s.search, checkedAt: Date.now() };
  }),
);
results.push({ site: site('croma'), status: 'nomatch', listings: results[0].listings.slice(0, 3), manualUrl: 'https://www.croma.com' });
results.push({ site: site('reliance'), status: 'blocked', listings: [], error: 'empty-page', manualUrl: 'https://www.reliancedigital.in' });
// Quick commerce: a live Blinkit result, Zepto waiting for a location, DMart not delivering here.
const milk = makeReference('amul taaza toned milk 500 ml', 'query');
const blinkit = readSearch(site('blinkit'), { status: 200, body: fixture('search-blinkit') }, milk);
results.unshift({ site: site('blinkit'), status: blinkit.status, listings: blinkit.listings, best: blinkit.best, manualUrl: 'https://blinkit.com' });
results.push({ site: site('zepto'), status: 'manual', listings: [], error: 'needs-location', manualUrl: 'https://www.zepto.com' });
results.push({ site: site('dmart'), status: 'empty', listings: [], error: 'no-delivery', manualUrl: 'https://www.dmart.in' });

const render = (lang: Lang, el: ReturnType<typeof h>) => renderToStaticMarkup(h(LangContext.Provider, { value: lang }, el));
const noop = () => {};

describe.each(['en', 'hinglish', 'hi'] as Lang[])('screens render (%s)', (lang) => {
  it('results', () => {
    const html = render(lang, h(Results, { results, query: 'lakme sunscreen spf 50', wallet, version: '1.1.0', membershipName: (x: string) => x, onCompareExact: noop, onSetLocation: noop }));
    expect(html).toContain('winner');
    expect(html).toContain('₹');
    expect(html).toContain('badge-quick');
    expect(html).toContain('need-loc');
    expect(html).not.toMatch(/\b(res|card|status|match|badge)\.[a-z]+/); // no untranslated keys
    expect(html).toContain('glance-row'); // every price at a glance
    expect(html).toContain('class="buy"');
  });
  it('results while loading, and when nothing matched', () => {
    const loading = results.map((r): SiteResult => ({ ...r, status: 'loading', best: undefined, listings: [] }));
    const props = { query: 'x', wallet, version: '1', membershipName: (x: string) => x, onCompareExact: noop };
    expect(render(lang, h(Results, { ...props, results: loading }))).toContain('skel');
    const none = results.map((r): SiteResult => ({ ...r, status: 'nomatch', best: undefined }));
    const html = render(lang, h(Results, { ...props, results: none }));
    expect(html).toContain('class="no-results"');
    expect(html).not.toContain('glance');
    expect(html).not.toMatch(/\bres\.[a-z]+/);
  });
  it('cards', () => {
    const html = render(lang, h(Cards, { wallet, memberships: [{ id: 'prime', name: 'Amazon Prime', site: 'amazon' }], offersUpdated: '2026-10-22', onChange: noop }));
    expect(html).toContain('CRED');
    expect(html).not.toMatch(/\bcards\.[a-z]+/);
  });
  it('watchlist with history, target and stats', () => {
    let it1: WatchItem = { id: 'a', query: 'a', title: 'Lakme Sunscreen', history: [], lastChecked: 0, target: 300 };
    for (const p of [420, 400, 380, 390]) it1 = applyCheck(it1, { low: { price: p, site: 'Amazon' }, anyExact: true }, Date.now() - (500 - p) * 86400000).item;
    const html = render(lang, h(Watch, { items: [it1, { id: 'b', query: 'b', title: 'Out', history: [], lastChecked: 1, inStock: false }], backgroundOn: false, onCheck: async () => {}, onRemove: noop, onOpen: noop, onTarget: noop }));
    expect(html).toContain('<svg');
    expect(html).not.toMatch(/\bwatch\.[a-z]+/);
  });
  it('more', () => {
    const location = { lat: 12.9352, lng: 77.6245, pincode: '560034', label: 'Koramangala, Bengaluru 560034', source: 'pincode' as const };
    const html = render(lang, h(More, { settings: { ...DEFAULT_SETTINGS, lang, logins: ['amazon'] }, onSettings: noop, version: { version: '1.1.0', build: 5 }, onRestored: noop, location, onEditLocation: noop }));
    expect(html).toContain('Amazon');
    expect(html).toContain('Koramangala');
    expect(html).not.toMatch(/\b(more|privacy)\.[a-z]+/);
  });
  it('location picker', () => {
    const html = render(lang, h(LocationSheet, { value: { lat: 12.93, lng: 77.62, label: 'Koramangala, Bengaluru', source: 'search' }, onSave: noop, onClose: noop }));
    expect(html).toContain('Koramangala');
    expect(html).toContain('placeholder="560034"'); // asks for the missing pincode
    expect(html).not.toMatch(/\bloc\.[a-z]+/);
  });
});

describe('share summary', () => {
  it('lists the same product first, cheapest first, and labels similar items', async () => {
    const { summaryText } = await import('../src/ui/format.ts');
    const { translate } = await import('../src/i18n.ts');
    const t = ((k: Parameters<typeof translate>[1], v?: Parameters<typeof translate>[2]) => translate('en', k, v)) as Parameters<typeof summaryText>[2];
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
    expect(lines[2]).toContain('[Similar — check name: Lakme Sun Expert Tinted]');
    expect(text).not.toContain('Myntra');
  });
});

describe('words', () => {
  it('English plurals follow the count', () => {
    expect(translate('en', 'card.offers', { n: 1 })).toBe('1 offer');
    expect(translate('en', 'card.offers', { n: 3 })).toBe('3 offers');
    expect(translate('en', 'ago.day', { n: 1 })).toBe('1 day ago');
    expect(translate('hi', 'card.offers', { n: 1 })).not.toContain('{');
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
