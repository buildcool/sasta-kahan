import { describe, expect, it, vi } from 'vitest';
import type { ScoredListing, SiteResult } from '../src/core/types.ts';
import type { PricePoint, WatchItem } from '../src/core/watchLogic.ts';
import { billOf, commonUnit, groupRows, viewOf } from '../src/state/view.ts';
import { newDrops, priceDrops } from '../src/state/watching.ts';
import { cobrandCard, hasCard, toggleApp, toggleCard } from '../src/ui/cards/wallet.ts';
import { closeTop, modalOpen, openLayer } from '../src/ui/parts/layers.ts';
import { columnPath, nearest, niceTicks, shortRupees, stepPath } from '../src/ui/parts/scale.ts';
import { dotsIn, lowestIndex, niceTarget, priceRange, rangesFor } from '../src/ui/watch/history.ts';
import { EMPTY_WALLET } from '../src/core/effectivePrice.ts';
import { site } from './helpers.ts';

const row = (id: string, price: number, best: Partial<ScoredListing> = {}, more: Partial<SiteResult> = {}): SiteResult => ({
  site: site(id),
  status: 'ok',
  listings: [],
  manualUrl: '',
  checkedAt: 1000,
  best: { title: id, price, url: `https://${id}.example`, score: 1, match: 'exact', ...best } as ScoredListing,
  ...more,
});
const ids = (rows: SiteResult[]) => rows.map((r) => r.site.id);

describe('what the results page shows', () => {
  it('the winner is in stock and believable', () => {
    const v = viewOf([row('meesho', 5, {}, { outlier: true }), row('amazon', 100, { inStock: false }), row('nykaa', 120), row('flipkart', 150)]);
    expect(v.winner!.site.id).toBe('nykaa');
    expect(ids(v.buyable)).toEqual(['nykaa', 'flipkart']);
    expect(v.saves).toBe(30);
  });
  it('counts shops asked and answered; links and shops without a place are not "asked"', () => {
    const v = viewOf([
      row('amazon', 100),
      { ...row('nykaa', 1), status: 'loading', best: undefined },
      { ...row('zepto', 1), status: 'manual', error: 'needs-location', best: undefined },
      { ...row('purplle', 1), status: 'manual', best: undefined },
      { ...row('croma', 1), status: 'blocked', best: undefined },
      { ...row('myntra', 1), status: 'empty', best: undefined },
    ]);
    expect([v.asked, v.answered]).toEqual([4, 3]);
    expect([ids(v.needPlace), ids(v.self), ids(v.failed), ids(v.none)]).toEqual([['zepto'], ['purplle'], ['croma'], ['myntra']]);
  });
  it('sorts by the unit most prices share, with pack sizes in one list', () => {
    const rows = [
      row('amazon', 100, { unitPrice: { value: 20, per: '100g' } }),
      row('nykaa', 180, { match: 'size', unitPrice: { value: 18, per: '100g' } }),
      row('ajio', 90, { unitPrice: { value: 90, per: 'pc' } }),
    ] as SiteResult[];
    const none = { same: false, stock: false, quick: false };
    expect(commonUnit(rows)).toBe('100g');
    expect(groupRows(rows, 'unit', none, '100g').map((g) => [g.id, ids(g.rows)])).toEqual([['same', ['nykaa', 'amazon', 'ajio']]]);
    expect(groupRows(rows, 'best', { ...none, same: true }).map((g) => ids(g.rows))).toEqual([['amazon', 'ajio']]);
  });
  it('sold-out shops stay last in every order', () => {
    const rows = [row('amazon', 100), row('nykaa', 50, { inStock: false }), row('ajio', 90)];
    expect(ids(groupRows(rows, 'list', { same: false, stock: false, quick: false })[0].rows)).toEqual(['ajio', 'amazon', 'nykaa']);
  });
  it('the bill adds up to what you pay', () => {
    const b = { ...row('amazon', 300).best!, effective: { price: 300, base: 280, mine: 250, mineLater: 0, any: 250, anyLater: 0, fees: 40 } } as unknown as ScoredListing;
    const bill = billOf(b);
    expect(bill.lines).toEqual([
      { kind: 'price', amount: 300 },
      { kind: 'coupon', amount: -20 },
      { kind: 'offer', amount: -30 },
      { kind: 'fees', amount: 40 },
    ]);
    expect(bill.lines.reduce((n, l) => n + l.amount, 0)).toBe(bill.total);
  });
});

describe('graph maths', () => {
  it('has two to four round lines for any prices', () => {
    expect(niceTicks(0, 1240)).toEqual([0, 500, 1000]);
    expect(niceTicks(306, 457)).toEqual([350, 400, 450]);
    for (const [lo, hi] of [[0, 7], [0, 485], [348, 352], [26_430, 29_550], [0, 184_900], [99, 101], [0, 1], [1.2, 3.9]]) {
      const ticks = niceTicks(lo, hi);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(4);
      expect(ticks[0]).toBeGreaterThanOrEqual(lo);
      expect(ticks.at(-1)).toBeLessThanOrEqual(hi);
    }
    expect(niceTicks(5, 5)).toEqual([5]);
  });
  it('finds the point under the finger', () => {
    expect(nearest([0, 10, 30], 4)).toBe(0);
    expect(nearest([0, 10, 30], 21)).toBe(2);
    expect(nearest([0, 10, 30], -50)).toBe(0);
  });
  it('short labels', () => expect([850, 1500, 25_000, 120_000].map(shortRupees)).toEqual(['₹850', '₹1.5k', '₹25k', '₹1.2L']));
  it('draws valid shapes even for a price of 0', () => {
    expect(columnPath(0, 100, 20, 0)).not.toContain('NaN');
    expect(stepPath([{ x: 0, y: 5 }, { x: 10, y: 8 }])).toBe('M0.0,5.0H10.0V8.0');
  });
});

describe('price history', () => {
  const DAY = 86_400_000;
  const now = 100 * DAY;
  const at = (daysAgo: number, price: number): PricePoint => ({ t: now - daysAgo * DAY, price, site: 'Amazon', v: 2 });
  it('offers only ranges that hide something', () => {
    expect(rangesFor([at(3, 1), at(0, 1)], now)).toEqual([]);
    expect(rangesFor([at(40, 1), at(0, 1)], now)).toEqual(['week', 'month', 'all']);
  });
  it('a range starts with the price that was in force then', () => {
    const dots = dotsIn([at(30, 500), at(3, 450), at(0, 400)], 'week', now);
    expect(dots.map((d) => d.p.price)).toEqual([500, 450, 400]);
    expect(dots[0].x).toBe(now - 7 * DAY);
  });
  it('marks the latest lowest price', () => expect(lowestIndex([at(3, 400), at(2, 450), at(1, 400)].map((p) => ({ p, x: p.t })))).toBe(2));
  it('shows the alert price unless that would squash the line', () => {
    expect(priceRange([400, 450], 380)[0]).toBeLessThan(380);
    expect(priceRange([400, 450], 50)[0]).toBeGreaterThan(300);
  });
  it('suggests prices people would pick', () => expect([niceTarget(1087, 10), niceTarget(349, 5), niceTarget(28_990, 10)]).toEqual([975, 330, 26_000]));

  const item = (id: string, history: PricePoint[], inStock = true): WatchItem => ({ id, query: id, title: id, history, lastChecked: now, inStock }) as WatchItem;
  it('home shows drops, biggest first, and only what can be bought', () => {
    const items = [item('a', [at(3, 500), at(0, 480)]), item('b', [at(3, 500), at(0, 300)]), item('c', [at(3, 500), at(0, 100)], false), item('d', [at(3, 500), at(0, 600)])];
    expect(priceDrops(items).map((d) => [d.item.id, d.diff])).toEqual([['b', -200], ['a', -20]]);
  });
  it('the badge counts drops since the watchlist was opened', () => {
    const items = [item('a', [at(3, 500), at(1, 480)])];
    expect(newDrops(items, now - 2 * DAY)).toBe(1);
    expect(newDrops(items, now)).toBe(0);
  });
});

describe('cards and Back', () => {
  it('a bank card and that bank’s shop card are two cards', () => {
    let w = toggleCard(EMPTY_WALLET, { bank: 'icici', type: 'credit' });
    w = toggleCard(w, cobrandCard('amazon-pay-icici'));
    expect(w.cards).toHaveLength(2);
    w = toggleCard(w, { bank: 'icici', type: 'credit' });
    expect(hasCard(w, cobrandCard('amazon-pay-icici'))).toBe(true);
    expect(hasCard(w, { bank: 'icici', type: 'credit' })).toBe(false);
    expect(toggleApp(toggleApp(w, 'cred'), 'cred').apps).toEqual([]);
  });
  it('Back closes what was opened last', () => {
    const page = vi.fn();
    const sheet = vi.fn();
    const closePage = openLayer(page);
    const closeSheet = openLayer(sheet, true);
    expect(modalOpen()).toBe(true);
    expect(closeTop()).toBe(true);
    expect([page, sheet].map((f) => f.mock.calls.length)).toEqual([0, 1]);
    closeSheet();
    closeTop();
    expect(page).toHaveBeenCalledOnce();
    closePage();
    expect(closeTop()).toBe(false);
  });
});
