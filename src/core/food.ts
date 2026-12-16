// Restaurant food (beta groundwork): read a restaurant's menu from its public page, so the same dish can be
// compared across delivery apps. Zomato's restaurant page (/<city>/<restaurant>/order) carries the whole menu
// in `window.__PRELOADED_STATE__ = JSON.parse("…")`; Swiggy's public page is an empty shell, so its menu has to
// come through the in-app browser: the page loads it itself, as protobuf (`/mapi/menu/pl`).
import { normalize } from './matcher.ts';
import { field, findAny, fromBase64, protoFields, protoText } from './protobuf.ts';

export interface Dish {
  name: string;
  /** Menu price in rupees, before the app's discounts, taxes and fees. */
  price: number;
  category: string;
  veg?: boolean;
  available: boolean;
}

export interface RestaurantMenu {
  site: 'zomato' | 'swiggy';
  id: string;
  name: string;
  locality?: string;
  /** Taking orders right now, as the page said when it was read. */
  open?: boolean;
  rating?: number;
  dishes: Dish[];
}

/** The page's state object, or undefined when the page has none (a block page, a shell). */
export function zomatoState(html: string): Record<string, any> | undefined {
  const marker = 'window.__PRELOADED_STATE__';
  const at = html.indexOf(marker);
  if (at < 0) return undefined;
  const open = html.indexOf('JSON.parse("', at);
  if (open < 0 || open - at > 40) return undefined;
  // Walk the string literal to its closing quote (backslash escapes skipped).
  const start = open + 'JSON.parse('.length;
  let i = start + 1;
  while (i < html.length && html[i] !== '"') i += html[i] === '\\' ? 2 : 1;
  if (i >= html.length) return undefined;
  try {
    return JSON.parse(JSON.parse(html.slice(start, i + 1)));
  } catch {
    return undefined;
  }
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** A Zomato restaurant page → its menu. Undefined when the page holds no restaurant. */
export function parseZomatoMenu(html: string): RestaurantMenu | undefined {
  const state = zomatoState(html);
  const pages = state?.pages?.restaurant;
  if (!pages || typeof pages !== 'object') return undefined;
  const id = Object.keys(pages)[0];
  const r = id ? pages[id] : undefined;
  if (!r) return undefined;
  const info = r.sections?.SECTION_BASIC_INFO ?? {};
  const header = r.sections?.SECTION_RES_HEADER_DETAILS ?? {};
  const dishes: Dish[] = [];
  const seen = new Set<string>();
  for (const m of r.order?.menuList?.menus ?? []) {
    const menu = m?.menu;
    for (const c of menu?.categories ?? []) {
      for (const x of c?.category?.items ?? []) {
        const it = x?.item;
        const name = typeof it?.name === 'string' ? it.name.trim() : '';
        const price = num(it?.display_price) ?? num(it?.price) ?? num(it?.min_price);
        if (!name || !price || price <= 0) continue;
        // A dish listed under two categories ("Recommended" and its own) counts once.
        const key = `${name.toLowerCase()}|${price}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const diet: string[] = Array.isArray(it.dietary_slugs) ? it.dietary_slugs : [];
        dishes.push({
          name,
          price,
          category: String(menu?.name ?? c?.category?.name ?? '').trim(),
          veg: diet.includes('veg') ? true : diet.includes('non-veg') || diet.includes('egg') ? false : undefined,
          available: it.item_state ? it.item_state === 'available' : true,
        });
      }
    }
  }
  const status = String(info.res_status_text ?? '');
  return {
    site: 'zomato',
    id: String(info.res_id ?? id),
    name: String(info.name ?? '').trim(),
    locality: header.LOCALITY?.text,
    open: /open now/i.test(status) ? true : /closed|not accepting|temporarily/i.test(status) ? false : undefined,
    rating: num(info.rating?.aggregate_rating),
    dishes,
  };
}

/** Dish names as menus write them: "Chicken Fried Rice (Full)" and "Chicken Fried Rice - Full" are one dish. */
export function dishKey(name: string): string {
  return normalize(name.replace(/[()[\]\-–|]/g, ' '))
    .replace(/\b(?:\d+)\s*(?:pcs?|pieces?)\b/g, (m) => m.replace(/\s+/g, '').replace(/pieces?|pcs?/, 'pc'))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Swiggy's menu as its restaurant page loads it (`/mapi/menu/pl`), protobuf, captured as "base64:…".
 * Each dish is a `swiggy.presentation.food.v2.Dish`; its first field holds: 1 id, 2 name, 3 category,
 * 6 in stock, 7 veg, 8 price (paise), 18 price of the default size (paise, for dishes with sizes).
 * `title` is the page's title ("Order from Theobroma online in Bangalore | Swiggy").
 */
export function parseSwiggyMenu(body: string, title = '', url = ''): RestaurantMenu | undefined {
  if (!body.startsWith('base64:')) return undefined;
  let buf: Uint8Array;
  try {
    buf = fromBase64(body.slice(7));
  } catch {
    return undefined;
  }
  const dishes: Dish[] = [];
  const seen = new Set<string>();
  for (const d of findAny(buf, 'swiggy.presentation.food.v2.Dish')) {
    const raw = field(d, 1);
    const info = raw instanceof Uint8Array ? protoFields(raw) : undefined;
    if (!info) continue;
    const id = protoText(field(info, 1)) ?? '';
    const name = protoText(field(info, 2))?.trim() ?? '';
    const paise = [field(info, 8), field(info, 18)].find((v): v is number => typeof v === 'number' && v > 0);
    if (!name || !paise || seen.has(id || name)) continue; // "Recommended" repeats dishes from their own category
    seen.add(id || name);
    const kind = protoText(field(protoFields((field(info, 17) as Uint8Array) ?? new Uint8Array()) ?? [], 1));
    dishes.push({
      name,
      price: Math.round(paise) / 100,
      category: protoText(field(info, 3))?.trim() ?? '',
      veg: field(info, 7) === 1 || kind === 'VEG' ? true : kind === 'NONVEG' || kind === 'EGG' ? false : undefined,
      available: field(info, 6) !== 0,
    });
  }
  if (!dishes.length) return undefined;
  const name = title.match(/^Order from (.+?) online in /)?.[1]?.trim() ?? '';
  return { site: 'swiggy', id: url.match(/[?&]restaurantId=(\d+)/)?.[1] ?? '', name, dishes };
}
