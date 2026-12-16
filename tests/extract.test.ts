import { describe, expect, it } from 'vitest';
import { dedupe } from '../src/core/extract.ts';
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
