import { describe, expect, it, vi } from 'vitest';
import { EMPTY_WALLET } from '../src/core/effectivePrice.ts';
import { runSearch } from '../src/core/engine.ts';
import { makeReference } from '../src/core/matcher.ts';
import { flagOutliers, sortResults } from '../src/core/search.ts';
import type { MatchLabel, SiteResult } from '../src/core/types.ts';
import { site } from './helpers.ts';

const result = (id: string, price: number, match: MatchLabel): SiteResult => ({
  site: site(id),
  status: 'ok',
  listings: [],
  manualUrl: '',
  best: { site: id, title: id, price, url: '', score: 1, match },
});

describe('sortResults', () => {
  it('a cheaper "similar" item never beats the same product', () => {
    const sorted = sortResults([result('flipkart', 13599, 'exact'), result('myntra', 6299, 'similar'), result('ajio', 10837, 'exact')]);
    expect(sorted.map((r) => r.site.id)).toEqual(['ajio', 'flipkart', 'myntra']);
  });
});

describe('flagOutliers', () => {
  it('a "same product" far cheaper than the other sites is flagged and sorted after them', () => {
    const r = flagOutliers([result('tatacliq', 499, 'exact'), result('flipkart', 67999, 'exact'), result('croma', 72490, 'exact'), result('reliance', 59900, 'exact')]);
    expect(r.find((x) => x.site.id === 'tatacliq')?.outlier).toBe(true);
    expect(sortResults(r).map((x) => x.site.id)).toEqual(['reliance', 'flipkart', 'croma', 'tatacliq']);
  });
  it('needs at least three sites to judge', () => {
    expect(flagOutliers([result('tatacliq', 499, 'exact'), result('flipkart', 67999, 'exact')]).some((x) => x.outlier)).toBe(false);
  });
});

describe('sortResults (fees and sizes)', () => {
  it('delivery fees count: ₹250 + ₹70 delivery is dearer than ₹280 delivered free', () => {
    const nykaa = result('nykaa', 250, 'exact');
    nykaa.best!.effective = { price: 250, base: 250, fees: 70, mine: 250, mineLater: 0, any: 250 };
    expect(sortResults([nykaa, result('amazon', 280, 'exact')]).map((x) => x.site.id)).toEqual(['amazon', 'nykaa']);
  });
  it('other sizes are ranked by price per 100 g', () => {
    const big = result('bigbasket', 400, 'size');
    big.best!.unitPrice = { value: 40, per: '100g' };
    const small = result('zepto', 100, 'size');
    small.best!.unitPrice = { value: 50, per: '100g' };
    expect(sortResults([small, big]).map((x) => x.site.id)).toEqual(['bigbasket', 'zepto']);
  });
});

describe('sortResults (stock)', () => {
  it('out of stock goes after in-stock', () => {
    const oos = result('flipkart', 100, 'exact');
    oos.best!.inStock = false;
    expect(sortResults([oos, result('amazon', 200, 'exact')]).map((x) => x.site.id)).toEqual(['amazon', 'flipkart']);
  });
});

// No network in tests: every site answers 404.
vi.mock('../src/core/fetcher.ts', () => ({ UA: 'test', fetchText: async () => ({ status: 404, body: '' }) }));

describe('runSearch and the delivery location', () => {
  const ids = (results: SiteResult[]) => Object.fromEntries(results.map((r) => [r.site.id, r]));
  it('quick-commerce sites wait for a location', async () => {
    const r = ids(await runSearch({ query: 'amul taaza toned milk 500 ml', wallet: EMPTY_WALLET, onUpdate: () => {} }));
    for (const id of ['blinkit', 'zepto', 'instamart', 'bigbasket', 'fkminutes', 'jiomart', 'dmart']) expect(r[id], id).toMatchObject({ status: 'manual', error: 'needs-location' });
    expect(r.amazonnow.status).toBe('manual');
    expect(r.amazon.status).toBe('error');
  });
  it('with a location, sites needing the app browser or cookie store wait for the app', async () => {
    const location = { lat: 12.9352, lng: 77.6245, pincode: '560034', label: 'Koramangala', source: 'pincode' as const };
    const r = ids(await runSearch({ query: 'amul taaza toned milk 500 ml', wallet: EMPTY_WALLET, onUpdate: () => {}, location }));
    expect(r.zepto).toMatchObject({ status: 'manual', error: 'app-only' });
    expect(r.bigbasket).toMatchObject({ status: 'manual', error: 'app-only' });
    expect(r.blinkit.status).toBe('error'); // checked (the fake network said 404)
    expect(r.jiomart.status).toBe('error');
  });
});

describe('runSearch and a shared link', () => {
  it("the shared product's own shop shows it from its page, even when that shop's search fails", async () => {
    const title = 'Lakme Sun Expert SPF 50 PA+++ Super Matte Lotion Sunscreen 50 ml';
    const updates: SiteResult[][] = [];
    const out = await runSearch({
      query: 'lakme sun expert spf 50 matte lotion 50 ml',
      ref: makeReference(title, 'product'),
      wallet: EMPTY_WALLET,
      onUpdate: (r) => updates.push(r),
      source: { url: 'https://www.amazon.in/dp/B06WRQQXF5', title, price: 217, inStock: true },
    });
    const amazon = out.find((r) => r.site.id === 'amazon')!;
    expect(amazon.status).toBe('ok');
    expect(amazon.best).toMatchObject({ price: 217, match: 'exact', url: 'https://www.amazon.in/dp/B06WRQQXF5' });
    // shown in the very first update, before any site has answered
    expect(updates[0].find((r) => r.site.id === 'amazon')?.best?.price).toBe(217);
  });
  it('a link from a shop we do not check changes nothing', async () => {
    const out = await runSearch({ query: 'x', wallet: EMPTY_WALLET, onUpdate: () => {}, source: { url: 'https://shop.example.com/p/1', title: 'X', price: 5 } });
    expect(out.some((r) => r.best?.price === 5)).toBe(false);
  });
});
