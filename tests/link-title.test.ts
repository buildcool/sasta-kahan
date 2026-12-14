import { describe, expect, it, vi } from 'vitest';
import { titleFromUrl } from '../src/core/engine.ts';

const pages: Record<string, string> = {
  'https://x/levis': `<html><head><meta content="Levi's Men 511 Slim Fit Jeans | Myntra" property="og:title"><title>Myntra</title></head></html>`,
  'https://x/ld': `<script type="application/ld+json">{"@type":"Product","name":"Dabur \\"Red\\" Paste 200 g"}</script><title>Shop</title>`,
  'https://x/entities': `<meta property='og:title' content='Tom &amp; Jerry Mug &#x2013; 350 ml'>`,
};
vi.mock('../src/core/fetcher.ts', () => ({ UA: 'test', fetchText: async (r: { url: string }) => (pages[r.url] ? { status: 200, body: pages[r.url] } : { status: 404, body: '' }) }));

describe('titleFromUrl', () => {
  it("keeps the apostrophe in og:title, whatever the attribute order", async () => {
    expect(await titleFromUrl('https://x/levis')).toBe("Levi's Men 511 Slim Fit Jeans");
  });
  it('reads escaped quotes in JSON-LD names', async () => {
    expect(await titleFromUrl('https://x/ld')).toBe('Dabur "Red" Paste 200 g');
  });
  it('decodes hex entities once', async () => {
    expect(await titleFromUrl('https://x/entities')).toBe('Tom & Jerry Mug – 350 ml');
  });
});
