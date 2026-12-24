import { nameForBarcode } from '../core/barcode.ts';
import { getConfig } from '../core/config.ts';
import { condenseTitle, makeReference, tokens } from '../core/matcher.ts';
import { parseResponse } from '../core/parse.ts';
import type { ScoredListing } from '../core/types.ts';
import type { WatchItem } from '../core/watchLogic.ts';
import { defaultLang } from '../i18n.ts';
import { canReadPage, cookiesFor, readPage, stopPage } from '../native.ts';
import type { Recent } from '../storage.ts';
import { CompareStore, type Comparison, type Request } from './compare.ts';
import { SavedStore } from './saved.ts';
import { pays, viewOf } from './view.ts';
import { WatchStore } from './watching.ts';

// The app's three stores, joined up. One of each for as long as the app is open.

export const saved = new SavedStore();

/** The search a comparison came from, as it is kept in the recents list. */
const asRecent = (c: Comparison): Recent => ({
  query: c.query,
  label: c.label,
  refTitle: c.ref?.mode === 'product' ? c.ref.text : undefined,
  ...(c.image ? { image: c.image } : {}),
});

/** The first picture of this product, else of anything found. */
export function pictureOf(c: Comparison): string | undefined {
  const found = c.results.filter((r) => r.best?.image);
  return (found.find((r) => r.best!.match === 'exact') ?? found[0])?.best!.image ?? c.image;
}

export const compare = new CompareStore({
  wallet: () => saved.get().wallet,
  location: () => saved.get().place,
  net: () => {
    const on = saved.get().settings.quickBrowser;
    return { net: { cookies: cookiesFor, readPage: on && canReadPage() ? readPage : undefined }, browserOff: canReadPage() && !on };
  },
  online: () => navigator.onLine !== false,
  stopPage,
  onStart: (c) => void saved.remember(asRecent(c)),
  onDone: (c) => {
    const { winner } = viewOf(c.results);
    const image = pictureOf(c);
    if (winner?.best!.match === 'exact') void saved.foundFor(asRecent(c), { image, price: pays(winner), site: winner.site.id, at: Date.now() });
  },
});

export const watching = new WatchStore({
  wallet: () => saved.get().wallet,
  lang: () => saved.get().settings.lang ?? defaultLang(),
  // Checks include the shops near you, but never open the hidden browser by themselves.
  context: () => ({ location: saved.get().place, net: { cookies: cookiesFor } }),
  busy: () => ['reading', 'searching'].includes(compare.get().current?.phase ?? ''),
});

/** The id its product has on the watchlist. */
export const watchIdOf = (c: Comparison | undefined) => c?.ref && (c.ref.mode === 'product' ? c.ref.text : c.query).toLowerCase();

const product = (title?: string) => (title ? makeReference(title, 'product') : undefined);
export const fromRecent = (r: Recent): Request => ({ text: r.query, ref: product(r.refTitle), label: r.label, image: r.image });
export const fromWatch = (it: WatchItem): Request => ({ text: it.query, ref: product(it.refTitle), label: it.title, image: it.image });
/** Exactly this listing, at every shop. */
export const fromListing = (l: ScoredListing): Request => ({ text: condenseTitle(l.title), ref: product(l.title), label: l.title, image: l.image });

/** The product a barcode stands for. */
export async function findBarcode(code: string): Promise<Request | undefined> {
  const amazon = getConfig().sites.find((s) => s.id === 'amazon')!;
  const name = await nameForBarcode(code, (body) => parseResponse(amazon, body).listings);
  if (!name) return undefined;
  // Short names search better as words; full product titles as "this exact product".
  return tokens(name).length <= 6 ? { text: name, ref: makeReference(name, 'query'), label: name } : { text: condenseTitle(name), ref: makeReference(name, 'product'), label: name };
}

const SHOP_LINK =
  /https?:\/\/(?:[\w-]+\.)*(?:amazon\.in|amzn\.(?:in|to|eu)|flipkart\.com|fkrt\.\w+|myntra\.com|myntr\.it|nykaa\.com|nykaafashion\.com|meesho\.com|ajio\.com|tatacliq\.com|croma\.com|reliancedigital\.in|jiomart\.com|vijaysales\.com|purplle\.com|smytten\.com|bigbasket\.com|blinkit\.com|zeptonow\.com|zepto\.com|swiggy\.com|pharmeasy\.in|netmeds\.com|1mg\.com|snapdeal\.com|shopsy\.in|firstcry\.com|poorvika\.com|decathlon\.in)\S*/i;
/** A shopping link in copied text. */
export const shopLink = (text?: string) => text?.match(SHOP_LINK)?.[0];
