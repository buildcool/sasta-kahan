// Restaurant food (beta groundwork): read a restaurant's menu from its public page, so the same dish can be
// compared across delivery apps. Zomato's restaurant page (/<city>/<restaurant>/order) carries the whole menu
// in `window.__PRELOADED_STATE__ = JSON.parse("…")`; Swiggy's public page is an empty shell, so its menu has to
// come through the in-app browser (not done yet).
import { normalize } from './matcher.ts';

export interface Dish {
  name: string;
  /** Menu price in rupees, before the app's discounts, taxes and fees. */
  price: number;
  category: string;
  veg?: boolean;
  available: boolean;
}

export interface RestaurantMenu {
  site: 'zomato';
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
