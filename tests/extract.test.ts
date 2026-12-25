import { describe, expect, it } from 'vitest';
import { dedupe, cleanTitle } from '../src/core/extract.ts';
import type { Listing } from '../src/core/types.ts';

const item = (title: string, url: string): Listing => ({ title, price: 1001, url }) as Listing;

describe('dedupe', () => {
  it('drops a search page price filter read as a product', () => {
    const out = dedupe([
      item('₹1,001-₹2,000', 'https://www.tatacliq.com/search/page-1?q=x%3Aprice%3A1'),
      item('Under ₹500', 'https://example.com/a'),
      item('₹5,000 & Above', 'https://example.com/b'),
      item('boAt Wave Sigma 3 Smartwatch', 'https://www.tatacliq.com/boat-wave-sigma-3/p-mp1'),
    ]);
    expect(out.map((l) => l.title)).toEqual(['boAt Wave Sigma 3 Smartwatch']);
  });
});

describe('listing cleanup', () => {
  const l = (title: string, price: number, url = 'https://x.in/p/1'): Listing => ({ site: 'x', title, price, url });
  it('decodes twice-encoded entities and extra spaces', () => {
    expect(cleanTitle('Car Mattress with Pump &amp;amp; 2 Pillows')).toBe('Car Mattress with Pump & 2 Pillows');
    expect(cleanTitle('  Parachute  Pure Coconut Oil,\n200 ml ')).toBe('Parachute Pure Coconut Oil, 200 ml');
  });
  it('drops placeholder prices and search-filter links', () => {
    const out = dedupe([
      l('Real product 100 ml', 199, 'https://x.in/p/1'),
      l('1 Million', 1, 'https://www.tatacliq.com/search/page-{pageNo}?q=fogg'),
      l('Pac Med 30Mg Dry Vial', 0.09, 'https://x.in/p/2'),
    ]);
    expect(out.map((x) => x.title)).toEqual(['Real product 100 ml']);
  });
});
