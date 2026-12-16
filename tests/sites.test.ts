import { describe, expect, it } from 'vitest';
import { buildRequest, manualUrl, parseResponse } from '../src/core/parse.ts';
import { fixture, parseHtml, site } from './helpers.ts';

// Saved real search pages. If a site changes its layout, re-save the fixture
// (npm run live) and fix config/sites.json until these pass again.
const cases: [id: string, expectWord: RegExp, min: number][] = [
  ['amazon', /lakme/i, 10],
  ['flipkart', /sunscreen/i, 10],
  ['nykaa', /lakme/i, 10],
  ['myntra', /lakme/i, 10],
  ['meesho', /lakme/i, 10],
  ['ajio', /lakme/i, 10],
  ['tatacliq', /lakme/i, 2],
  ['reliance', /boat|airdopes/i, 10],
  ['croma', /boat|airdopes/i, 10],
];

describe.each(cases)('%s search page', (id, word, min) => {
  const { status, listings } = parseResponse(site(id), fixture(`search-${id}`), parseHtml);

  it('finds listings', () => {
    expect(status).toBe('ok');
    expect(listings.length).toBeGreaterThanOrEqual(min);
  });

  it('listings have sane fields', () => {
    const relevant = listings.filter((l) => word.test(l.title));
    expect(relevant.length).toBeGreaterThanOrEqual(Math.min(min, 2));
    for (const l of relevant) {
      expect(l.price).toBeGreaterThan(0);
      expect(l.url).toMatch(new RegExp(`^${site(id).base.replace(/\./g, '\\.')}/`));
      if (l.mrp) expect(l.mrp).toBeGreaterThanOrEqual(l.price);
    }
  });
});

describe('amazon specifics', () => {
  const { listings } = parseResponse(site('amazon'), fixture('search-amazon'), parseHtml);
  it('strips the "Sponsored Ad" prefix', () => {
    expect(listings.some((l) => /^Sponsored/i.test(l.title))).toBe(false);
  });
  it('handles the layout where brand and title are separate headings', () => {
    const v2 = parseResponse(site('amazon'), fixture('search-amazon-v2'), parseHtml).listings;
    const l = v2.find((x) => x.price === 999 && /Airdopes 141/.test(x.title))!;
    expect(l.title).toMatch(/^boAt Airdopes 141/);
    expect(l.mrp).toBe(3999);
  });
  it('reads MRP separately from price', () => {
    const l = listings.find((x) => x.url.includes('B06WRQQXF5'))!;
    expect(l.price).toBe(217);
    expect(l.mrp).toBe(395);
  });
});

describe('requests', () => {
  it('puts myntra queries in the path', () => {
    expect(buildRequest(site('myntra'), 'Lakme Sunscreen').url).toBe('https://www.myntra.com/lakme-sunscreen');
  });
  it('escapes the query inside JSON bodies', () => {
    const r = buildRequest(site('meesho'), 'kurti "cotton"');
    expect(r.method).toBe('POST');
    expect(JSON.parse(r.body!).query).toBe('kurti "cotton"');
  });
  it('manual link opens the normal site search, not the API', () => {
    expect(manualUrl(site('croma'), 'boat airdopes')).toBe('https://www.croma.com/searchB?q=boat+airdopes');
  });
});

describe('blocked pages', () => {
  it('Myntra "Site Maintenance" page (what it shows bots) is blocked, not "no results"', () => {
    const r = parseResponse(site('myntra'), '<!doctype html><html><head><title>Site Maintenance</title></head><body><h1>Oops! Something went wrong</h1></body></html>', parseHtml);
    expect(r.status).toBe('blocked');
  });
  it('detects amazon captcha', () => {
    const r = parseResponse(site('amazon'), '<html>Enter the characters you see below</html>', parseHtml);
    expect(r.status).toBe('blocked');
  });
});

describe('coupon prices, stock and rating counts', () => {
  const parse = (id: string) => parseResponse(site(id), fixture(`search-${id}`), parseHtml).listings;

  it('Ajio: the price is the real price, offerPrice is the coupon price', () => {
    const l = parse('ajio').find((x) => x.url.includes('4900024890'))!;
    expect(l.price).toBe(331);
    expect(l.coupon?.price).toBe(298);
  });
  it('Myntra: "Best Price ₹348 with coupon"', () => {
    const l = parse('myntra').find((x) => x.coupon?.price === 348)!;
    expect(l.price).toBe(465);
    expect(l.coupon?.text).toBe('Best Price ₹348 with coupon');
  });
  it('Amazon: "Buy for ₹273 with coupon"', () => {
    expect(parse('amazon').some((x) => x.coupon?.price === 273)).toBe(true);
  });
  it('rating counts', () => {
    expect(parse('amazon').some((x) => x.ratingCount === 17974)).toBe(true);
    expect(parse('flipkart').some((x) => x.ratingCount === 34456)).toBe(true);
    expect(parse('myntra').some((x) => x.ratingCount === 12300)).toBe(true);
  });
  it("Nykaa's separate pack size goes into the title (only for single-size items)", () => {
    const titles = parse('nykaa').map((x) => x.title);
    expect(titles).toContain('Lakme Fluid SPF 50 PA++++ In-Vivo Tested Sunscreen With 1% Niacinamide & Ceramide, for Oily Skin, 50ml');
    expect(titles).toContain('Lakme Matte Sunscreen SPF 50 PA+++, Niacinamide,UVA/B Protection,For Normal To Oily Skin');
  });
  it('stock flags', () => {
    expect(parse('nykaa').every((x) => x.inStock === true)).toBe(true);
    expect(parse('tatacliq').some((x) => x.inStock === true)).toBe(true);
    expect(parse('reliance').some((x) => x.inStock === true)).toBe(true);
  });
});

describe('empty pages', () => {
  it('Amazon page with no products and no "No results" message is a failed check, not "not found"', () => {
    const r = parseResponse(site('amazon'), '<html><body><div id="search"></div></body></html>', parseHtml);
    expect(r).toMatchObject({ status: 'blocked', reason: 'empty-page' });
  });
  it('Amazon "No results for" is a real empty result', () => {
    const r = parseResponse(site('amazon'), '<html><body>No results for xyzzy.</body></html>', parseHtml);
    expect(r.status).toBe('empty');
  });
});

describe('Flipkart fashion grid (Dec 2026)', () => {
  const { status, listings } = parseResponse(site('flipkart'), fixture('search-flipkart-fashion'), parseHtml);
  it('reads the products', () => {
    expect(status).toBe('ok');
    expect(listings.length).toBeGreaterThanOrEqual(15);
  });
  it('Levi\'s 511 is the same product as "levis 511 jeans", 512 and 527 are not', async () => {
    const { makeReference, scoreListings, pickBest } = await import('../src/core/matcher.ts');
    const scored = scoreListings(makeReference('levis 511 jeans', 'query'), listings);
    expect(pickBest(scored)?.match).toBe('exact');
    expect(pickBest(scored)?.title).toMatch(/511/);
    expect(scored.filter((l) => /\b(512|527)\b/.test(l.title)).every((l) => l.match !== 'exact')).toBe(true);
  });
});

describe('Poorvika (Dec 2026)', () => {
  const { status, listings } = parseResponse(site('poorvika'), fixture('search-poorvika'), parseHtml);
  it('reads the selling price, not the MRP', () => {
    expect(status).toBe('ok');
    expect(listings.length).toBeGreaterThanOrEqual(10);
    const a213 = listings.find((l) => /Airdopes 213/i.test(l.title))!;
    expect(a213.price).toBe(1499);
    expect(a213.mrp).toBe(3290);
    expect(a213.url).toMatch(/^https:\/\/www\.poorvika\.com\/boat-airdopes-213/);
  });
});

describe('PharmEasy (Dec 2026)', () => {
  const { status, listings } = parseResponse(site('pharmeasy'), fixture('search-pharmeasy'), parseHtml);
  it('reads medicines with price, MRP and link', () => {
    expect(status).toBe('ok');
    const dolo = listings.find((l) => /^Dolo 650/i.test(l.title))!;
    expect(dolo.price).toBe(29.37);
    expect(dolo.mrp).toBe(32.28);
    expect(dolo.url).toBe('https://pharmeasy.in/online-medicine-order/dolo-650mg-strip-of-15-tablets-44140');
  });
  it('"dolo 650" picks Dolo 650, not Dolopar or Calpol', async () => {
    const { makeReference, scoreListings, pickBest } = await import('../src/core/matcher.ts');
    const best = pickBest(scoreListings(makeReference('dolo 650', 'query'), listings));
    expect(best?.match).toBe('exact');
    expect(best?.title).toMatch(/^Dolo 650/);
  });
});

describe('Brand stores (Shopify search suggest)', () => {
  it('boAt store: Airdopes 141 is exact, Gen 2 / Elite are not, link has no tracking', async () => {
    const { readSearch } = await import('../src/core/search.ts');
    const { makeReference } = await import('../src/core/matcher.ts');
    const r = readSearch(site('boat'), { status: 200, body: fixture('search-boat') }, makeReference('boat airdopes 141', 'query'));
    expect(r.best?.price).toBe(999);
    expect(r.best?.mrp).toBe(4490);
    expect(r.best?.url).toBe('https://www.boat-lifestyle.com/products/airdopes-141');
    expect(r.listings.filter((l) => /gen 2|elite/i.test(l.title)).every((l) => l.match !== 'exact')).toBe(true);
  });
  it('The Derma Co titles get the brand back, so they can match', async () => {
    const { readSearch } = await import('../src/core/search.ts');
    const { makeReference } = await import('../src/core/matcher.ts');
    const ref = makeReference('the derma co pore minimizing sunscreen gel spf 50', 'query');
    const r = readSearch(site('dermaco'), { status: 200, body: fixture('search-dermaco') }, ref);
    expect(r.best?.title).toMatch(/^The Derma Co Pore Minimizing/);
    expect(r.best?.match).toBe('exact');
    expect(r.best?.price).toBe(449);
  });
  it('a brand store is asked only when the search starts with its brand', async () => {
    const { siteWanted } = await import('../src/core/search.ts');
    const { makeReference } = await import('../src/core/matcher.ts');
    const q = (t: string) => makeReference(t, 'query');
    expect(siteWanted(site('noise'), q('noise colorfit pro 6'))).toBe(true);
    expect(siteWanted(site('noise'), q('sony noise cancelling headphones'))).toBe(false);
    expect(siteWanted(site('boat'), q('boAt Airdopes 141'))).toBe(true);
    expect(siteWanted(site('boat'), q('jbl tune 230nc'))).toBe(false);
    expect(siteWanted(site('dermaco'), q('the derma co sunscreen'))).toBe(true);
    expect(siteWanted(site('dermaco'), q('derma co 1% hyaluronic sunscreen'))).toBe(true);
    expect(siteWanted(site('amazon'), q('the derma co sunscreen'))).toBe(true);
  });
});

describe('Netmeds (Dec 2026)', () => {
  const { status, listings } = parseResponse(site('netmeds'), fixture('search-netmeds'), parseHtml);
  it('reads the selling price and MRP from the page state, without the platform "brand"', () => {
    expect(status).toBe('ok');
    const dolo = listings.find((l) => /^Dolo 650/.test(l.title))!;
    expect(dolo.price).toBe(25.18);
    expect(dolo.mrp).toBe(32.28);
    expect(dolo.url).toBe('https://www.netmeds.com/product/dolo-650-tablet-15s-lui1wb-8231049');
    expect(listings.some((l) => /^Netmeds /.test(l.title))).toBe(false);
  });
  it('a strip of 15 here is the same size as PharmEasy\'s "Strip Of 15 Tablets"', async () => {
    const { extractQuantity, sameQuantity } = await import('../src/core/matcher.ts');
    expect(sameQuantity(extractQuantity("Dolo 650 Tablet 15's"), extractQuantity('Dolo 650Mg Strip Of 15 Tablets'))).toBe(true);
  });
});

describe('Flipkart widget layout (Dec 2026 A/B test)', () => {
  const { status, listings } = parseResponse(site('flipkart'), fixture('search-flipkart-widgets'), parseHtml);
  it('reads cards: name, selling price, MRP, product link, image', () => {
    expect(status).toBe('ok');
    expect(listings.length).toBeGreaterThanOrEqual(8);
    const fe = listings.find((l) => /Buds3 FE/.test(l.title))!;
    expect(fe.title).toBe('Samsung Galaxy Buds3 FE Bluetooth Headset Black, True Wireless');
    expect(fe.price).toBe(10999);
    expect(fe.mrp).toBe(14999);
    expect(fe.url).toMatch(/^https:\/\/www\.flipkart\.com\/samsung-galaxy-buds3-fe-bluetooth\/p\/itm/);
    expect(fe.image).toMatch(/^https:\/\/rukminim1\.flixcart\.com\/image\/312\/312\//);
  });
  it('puts the brand label in front of names that leave it out', () => {
    expect(listings.some((l) => l.title.startsWith('Samsung Galaxy Buds4 Pro'))).toBe(true);
  });
  it('a page with neither products nor "no results" is a failed check, not "not sold here"', () => {
    expect(parseResponse(site('flipkart'), '<html><body><div id="container"></div></body></html>', parseHtml)).toMatchObject({ status: 'blocked', reason: 'empty-page' });
    expect(parseResponse(site('flipkart'), '<html><body>Sorry, no results found!</body></html>', parseHtml).status).toBe('empty');
  });
});

describe('Decathlon (Dec 2026)', () => {
  const { status, listings } = parseResponse(site('decathlon'), fixture('search-decathlon'), parseHtml);
  it('reads the selling price, MRP and link of each card', () => {
    expect(status).toBe('ok');
    expect(listings.length).toBeGreaterThanOrEqual(15);
    const mat = listings.find((l) => /8 mm Grippy and Comfortable Gentle Yoga Mat - Dark Blue/.test(l.title))!;
    expect(mat.title).toMatch(/^Domyos /);
    expect(mat.price).toBe(1999);
    expect(mat.mrp).toBe(3499);
    expect(mat.url).toBe('https://www.decathlon.in/p/8665059/8-mm-grippy-and-comfortable-gentle-yoga-mat-dark-blue');
    expect(mat.image).toMatch(/^https:\/\/contents\.mediadecathlon\.com\//);
  });
});

describe('Ajio app shell (Dec 2026)', () => {
  it('a page from the new storefront with no products is "could not check", not "not sold here"', () => {
    const r = parseResponse(site('ajio'), fixture('search-ajio-shell'), parseHtml);
    expect(r.status).toBe('blocked');
    expect(r.reason).toBe('empty-page');
  });
});

describe('Poorvika', () => {
  it('answers a search with no results with a 404: "not sold here", not an error', async () => {
    const { readSearch } = await import('../src/core/search.ts');
    const { makeReference } = await import('../src/core/matcher.ts');
    const r = readSearch(site('poorvika'), { status: 404, body: '<html>Not found</html>' }, makeReference('nikon z30', 'query'));
    expect(r.status).toBe('empty');
    expect(readSearch(site('poorvika'), { status: 500, body: '' }, makeReference('nikon z30', 'query')).status).toBe('error');
  });
});
