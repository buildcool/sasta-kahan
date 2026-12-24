import { totalPrice } from '../../core/search.ts';
import type { EffectivePrice, ScoredListing, SiteResult } from '../../core/types.ts';

// What the results page shows, worked out from the raw rows. Pure, so it can be tested.

export type SortBy = 'best' | 'unit' | 'list' | 'rating';

export interface Filters {
  same: boolean;
  stock: boolean;
  quick: boolean;
}

export interface ResultsView {
  /** Shops that have this product or something like it. */
  found: SiteResult[];
  /** The one to buy: in stock, believable, cheapest in the end. */
  winner?: SiteResult;
  /** Buyable prices for the same product, cheapest first (chart, savings). */
  buyable: SiteResult[];
  /** Still being asked. */
  waiting: SiteResult[];
  /** Couldn't be checked: these get "Try again". */
  failed: SiteResult[];
  /** Answered, and don't have it. */
  none: SiteResult[];
  /** Need a delivery location first. */
  needPlace: SiteResult[];
  /** Only a link: we don't read these shops. */
  self: SiteResult[];
  /** Shops asked, and how many answered so far. */
  asked: number;
  answered: number;
  /** Shops that have exactly this product. */
  have: number;
  /** When the oldest price on screen was checked. */
  checkedAt?: number;
  /** What the costliest shop charges more than the cheapest. */
  saves: number;
}

/** In stock and not suspiciously cheap. */
export const isBuyable = (r: SiteResult) => r.best?.inStock !== false && !r.outlier;
export const pays = (r: SiteResult) => totalPrice(r.best!);

export function viewOf(rows: SiteResult[]): ResultsView {
  const found = rows.filter((r) => r.status === 'ok' && r.best);
  // Rows arrive sorted: same product first, then by what you pay in the end.
  const winner = found.find(isBuyable);
  const buyable = found.filter((r) => r.best!.match === 'exact' && isBuyable(r)).sort((a, b) => pays(a) - pays(b));
  const asked = rows.filter((r) => r.status !== 'manual');
  const waiting = rows.filter((r) => r.status === 'loading' || r.updating);
  const checked = found.map((r) => r.checkedAt).filter((x): x is number => !!x);
  return {
    found,
    winner,
    buyable,
    waiting,
    failed: rows.filter((r) => r.status === 'error' || r.status === 'blocked'),
    none: rows.filter((r) => r.status === 'nomatch' || r.status === 'empty'),
    needPlace: rows.filter((r) => r.error === 'needs-location'),
    self: rows.filter((r) => r.status === 'manual' && r.error !== 'needs-location'),
    asked: asked.length,
    answered: asked.length - waiting.length,
    have: found.filter((r) => r.best!.match === 'exact').length,
    checkedAt: checked.length ? Math.min(...checked) : undefined,
    saves: buyable.length > 1 ? pays(buyable.at(-1)!) - pays(buyable[0]) : 0,
  };
}

/** The unit most prices share ("100 ml"), when at least two shops can be compared by it. */
export function commonUnit(found: SiteResult[]): string | undefined {
  const count = new Map<string, number>();
  for (const r of found) {
    const per = r.best!.unitPrice?.per;
    if (per) count.set(per, (count.get(per) ?? 0) + 1);
  }
  const [unit, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [];
  return n && n >= 2 ? unit : undefined;
}

export interface Group {
  id: 'same' | 'size' | 'similar';
  rows: SiteResult[];
}

/** The list: filtered, sorted and grouped, the same product always first. */
export function groupRows(found: SiteResult[], sortBy: SortBy, f: Filters, unit?: string): Group[] {
  const keep = found.filter((r) => (!f.same || r.best!.match === 'exact') && (!f.stock || r.best!.inStock !== false) && (!f.quick || r.site.quick));
  const per = (r: SiteResult) => (r.best!.unitPrice?.per === unit ? r.best!.unitPrice!.value : Infinity);
  // Out of stock and "too cheap to be true" stay at the end of their group whatever the order.
  const rank = (r: SiteResult) => (r.best!.inStock === false ? 2 : r.outlier ? 1 : 0);
  const by: Record<SortBy, (a: SiteResult, b: SiteResult) => number> = {
    best: () => 0, // already in this order
    list: (a, b) => a.best!.price - b.best!.price,
    unit: (a, b) => per(a) - per(b) || 0,
    rating: (a, b) => (b.best!.rating ?? 0) - (a.best!.rating ?? 0) || (b.best!.ratingCount ?? 0) - (a.best!.ratingCount ?? 0),
  };
  const rows = sortBy === 'best' ? keep : [...keep].sort((a, b) => rank(a) - rank(b) || by[sortBy](a, b));
  const pick = (id: Group['id'], test: (r: SiteResult) => boolean): Group => ({ id, rows: rows.filter(test) });
  const groups =
    sortBy === 'unit'
      ? // By weight or volume, other pack sizes belong in one list with this one.
        [pick('same', (r) => r.best!.match === 'exact' || r.best!.match === 'size'), pick('similar', (r) => r.best!.match === 'similar' || r.best!.match === 'different')]
      : [pick('same', (r) => r.best!.match === 'exact'), pick('size', (r) => r.best!.match === 'size'), pick('similar', (r) => r.best!.match === 'similar' || r.best!.match === 'different')];
  return groups.filter((g) => g.rows.length);
}

export type BillLine = { kind: 'price' | 'coupon' | 'offer' | 'fees'; amount: number };

export interface Bill {
  lines: BillLine[];
  /** What you pay in the end, cashback included. */
  total: number;
  /** Cashback that comes later: you pay `total + later` now. */
  later: number;
}

/** How the price is worked out: shop price − coupon − your offer + delivery. */
export function billOf(b: ScoredListing): Bill {
  const e: EffectivePrice | undefined = b.effective;
  if (!e) return { lines: [{ kind: 'price', amount: b.price }], total: b.price, later: 0 };
  const lines: BillLine[] = [{ kind: 'price', amount: b.price }];
  if (e.base < e.price) lines.push({ kind: 'coupon', amount: -(e.price - e.base) });
  if (e.mine < e.base) lines.push({ kind: 'offer', amount: -(e.base - e.mine) });
  if (e.fees > 0) lines.push({ kind: 'fees', amount: e.fees });
  return { lines, total: totalPrice(b), later: e.mineLater };
}

/** Other listings of the shop worth showing: not the picked one, not another product. */
export const otherOptions = (r: SiteResult): ScoredListing[] =>
  r.listings
    .filter((l) => l.match !== 'different' && l.url !== r.best?.url)
    .sort((x, y) => y.score - x.score || x.price - y.price)
    .slice(0, 6);

export const closest = (r: SiteResult): ScoredListing[] => [...r.listings].sort((a, b) => b.score - a.score).slice(0, 3);
