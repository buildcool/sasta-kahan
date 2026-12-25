import { fetchText } from './fetcher.ts';
import { withLimit } from './limit.ts';

const FACTS = ['world.openfoodfacts.org', 'world.openbeautyfacts.org', 'world.openproductsfacts.org'];
/** Each source gets this long; they are asked at the same time. */
const LIMIT_MS = 12_000;

/** One of the free Open Food / Beauty / Products Facts databases. Good for groceries and cosmetics. */
async function fromFacts(host: string, code: string): Promise<string | undefined> {
  const res = await fetchText({
    url: `https://${host}/api/v2/product/${code}.json?fields=product_name,product_name_en,brands,quantity`,
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (res.status !== 200) return undefined;
  const p = (JSON.parse(res.body) as { product?: Record<string, string> }).product;
  const name = p?.product_name_en || p?.product_name;
  if (!name) return undefined;
  const brand = p.brands?.split(',')[0]?.trim();
  return [brand && !name.toLowerCase().includes(brand.toLowerCase()) ? brand : '', name, p.quantity ?? ''].join(' ').replace(/\s+/g, ' ').trim();
}

/** Amazon search usually knows a barcode; its first result's title names the product. */
async function fromAmazon(code: string, read: (body: string) => { title: string }[]): Promise<string | undefined> {
  const res = await fetchText({ url: `https://www.amazon.in/s?k=${code}`, method: 'GET', headers: {} });
  return res.status === 200 ? read(res.body)[0]?.title : undefined;
}

/** Product name for a barcode (EAN/UPC): the open databases first, Amazon when they don't list it. Undefined when nobody does. */
export async function nameForBarcode(code: string, readAmazon: (body: string) => { title: string }[]): Promise<string | undefined> {
  if (!/^\d{8,14}$/.test(code)) return undefined;
  const ask = (p: Promise<string | undefined>) => withLimit(p, LIMIT_MS).catch(() => undefined);
  const answers = [...FACTS.map((host) => ask(fromFacts(host, code))), ask(fromAmazon(code, readAmazon))];
  for (const a of answers) {
    const name = await a;
    if (name) return name;
  }
  return undefined;
}
