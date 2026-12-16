import { describe, expect, it } from 'vitest';
import { condenseTitle, makeReference } from '../src/core/matcher.ts';
import { checkSiteWith, type Net } from '../src/core/search.ts';
import { parseHtml, site } from './helpers.ts';

// Reliance answers JSON: {items: [...]}; a site that needs every word finds nothing for a long query.
const item = (name: string, price: number) => ({ name, slug: name.toLowerCase().replace(/\W+/g, '-'), price: { effective: { min: price }, marked: { min: price + 500 } } });

function fakeNet(answer: (q: string) => unknown[]): Net & { queries: string[] } {
  const queries: string[] = [];
  return {
    queries,
    fetch: async (req) => {
      const q = decodeURIComponent(req.url.match(/[?&]q=([^&]+)/)?.[1] ?? '').replace(/\+/g, ' ');
      queries.push(q);
      return { status: 200, body: JSON.stringify({ items: answer(q) }) };
    },
  };
}

describe('query ladder', () => {
  const title = 'Samsung Galaxy S24 Ultra 5G AI Smartphone (Titanium Gray, 12GB, 256GB Storage)';
  const ref = makeReference(title, 'product');
  const query = condenseTitle(title);

  it('tries brand + model when the full search finds nothing', async () => {
    const net = fakeNet((q) => (q.split(' ').length > 4 ? [] : [item('Samsung Galaxy S24 Ultra 5G (12GB RAM, 256GB, Titanium Gray)', 129999)]));
    const check = await checkSiteWith(site('reliance'), query, ref, { net, parseHtml });
    expect(net.queries).toEqual([query, 'samsung galaxy s24 ultra']);
    expect(check.status).toBe('ok');
    expect(check.best?.match).toBe('exact');
    expect(check.best?.price).toBe(129999);
  });

  it('does not search again when the first search found the product', async () => {
    const net = fakeNet(() => [item('Samsung Galaxy S24 Ultra 5G (12GB RAM, 256GB, Titanium Gray)', 129999)]);
    await checkSiteWith(site('reliance'), query, ref, { net, parseHtml });
    expect(net.queries).toHaveLength(1);
  });

  it('keeps the first answer when the second finds only other products', async () => {
    const net = fakeNet((q) => (q.split(' ').length > 4 ? [] : [item('Samsung Galaxy S24 FE 5G (8GB RAM, 128GB)', 49999)]));
    const check = await checkSiteWith(site('reliance'), query, ref, { net, parseHtml });
    expect(net.queries).toHaveLength(2);
    expect(check.best?.match).not.toBe('exact');
  });
});
