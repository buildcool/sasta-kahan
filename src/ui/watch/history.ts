import type { PricePoint } from '../../core/watchLogic.ts';

// What the price graph draws, worked out from the stored checks. Pure, so it can be tested.

const DAY = 86_400_000;
export type Range = 'week' | 'month' | 'quarter' | 'all';
const DAYS: Record<Range, number> = { week: 7, month: 30, quarter: 90, all: Infinity };

/** Ranges that would show less than everything; none when the history is short. */
export function rangesFor(points: PricePoint[], now = Date.now()): Range[] {
  const span = (now - (points[0]?.t ?? now)) / DAY;
  const some = (['week', 'month', 'quarter'] as const).filter((r) => span > DAYS[r] + 1);
  return some.length ? [...some, 'all'] : [];
}

/** A check on the graph. `x` is where it is drawn: the price in force when the range starts sits on its left edge. */
export interface Dot {
  p: PricePoint;
  x: number;
}

export function dotsIn(points: PricePoint[], range: Range, now = Date.now()): Dot[] {
  const from = now - DAYS[range] * DAY;
  const first = points.findIndex((p) => p.t >= from);
  if (first < 0) return points.slice(-1).map((p) => ({ p, x: p.t }));
  const dots = points.slice(first).map((p) => ({ p, x: p.t }));
  return first > 0 && points[first].t > from ? [{ p: points[first - 1], x: from }, ...dots] : dots;
}

/** Lowest and highest price to draw, with some air. The alert price is included unless it would squash the line. */
export function priceRange(prices: number[], target?: number): [number, number] {
  let lo = Math.min(...prices);
  let hi = Math.max(...prices);
  if (target && target < lo && lo - target <= Math.max((hi - lo) * 1.5, lo * 0.3)) lo = target;
  if (target && target > hi) hi = target;
  const air = Math.max((hi - lo) * 0.14, hi * 0.02, 1);
  return [Math.max(0, lo - air), hi + air];
}

/** The last time the price was at its lowest. */
export const lowestIndex = (dots: Dot[]) => dots.reduce((best, d, i) => (d.p.price <= dots[best].p.price ? i : best), 0);

/** A price a bit lower than now, as a number people would pick: 10% off ₹1,087 → ₹975, not ₹978. */
export function niceTarget(price: number, off: number): number {
  const v = price * (1 - off / 100);
  const step = v >= 20_000 ? 500 : v >= 5000 ? 100 : v >= 1000 ? 25 : v >= 200 ? 5 : 1;
  return Math.max(1, Math.floor(v / step) * step);
}
