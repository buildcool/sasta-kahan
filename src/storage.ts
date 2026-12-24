import { Preferences } from '@capacitor/preferences';
import { EMPTY_WALLET } from './core/effectivePrice.ts';
import { asLocation, type UserLocation } from './core/location.ts';
import type { UserCard, Wallet } from './core/types.ts';
import type { PricePoint, WatchItem } from './core/watchLogic.ts';
import type { Lang } from './strings.ts';

export type { PricePoint, WatchItem };

// Everything is stored on the phone only — no account, no server.
// The background price checker reads the same keys ("watch", "settings", "wallet").

async function get<T>(key: string, fallback: T): Promise<T> {
  try {
    const { value } = await Preferences.get({ key });
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function set(key: string, value: unknown): Promise<void> {
  await Preferences.set({ key, value: JSON.stringify(value) });
}

export async function loadWallet(): Promise<Wallet> {
  const w = await get<Partial<Wallet> | null>('wallet', null);
  if (w) return { ...EMPTY_WALLET, ...w };
  // Before 1.1 only cards were saved.
  return { ...EMPTY_WALLET, cards: await get<UserCard[]>('cards', []) };
}
export const saveWallet = (w: Wallet) => set('wallet', w);

/** A recent search, enough to run it again the same way (typed words, or one exact product). */
export interface Recent {
  query: string;
  label: string;
  /** Full product title for "same product" matching. */
  refTitle?: string;
  /** What the last comparison found, so the list shows a picture and a price instead of only words. */
  image?: string;
  price?: number;
  /** Shop id of that price. */
  site?: string;
  at?: number;
}

export const recentKey = (r: Pick<Recent, 'query' | 'refTitle'>) => (r.refTitle ?? r.query).toLowerCase();

export async function loadRecent(): Promise<Recent[]> {
  const list = await get<(Recent | string)[]>('recent', []);
  return list.map((r) => (typeof r === 'string' ? { query: r, label: r } : r));
}

/** Put a search at the top of the list, keeping the picture and price it had. */
export async function addRecent(r: Recent): Promise<Recent[]> {
  const old = await loadRecent();
  const before = old.find((x) => recentKey(x) === recentKey(r));
  const list = [{ ...before, ...r }, ...old.filter((x) => x !== before)].slice(0, 12);
  await set('recent', list);
  return list;
}

/** Save what a comparison found with its search (if it is still in the list). */
export async function updateRecent(key: string, found: Pick<Recent, 'image' | 'price' | 'site' | 'at'>): Promise<Recent[]> {
  const list = (await loadRecent()).map((x) => (recentKey(x) === key ? { ...x, ...found } : x));
  await set('recent', list);
  return list;
}

export async function removeRecent(key: string): Promise<Recent[]> {
  const list = (await loadRecent()).filter((x) => recentKey(x) !== key);
  await set('recent', list);
  return list;
}
export async function restoreRecent(list: Recent[]): Promise<Recent[]> {
  await set('recent', list);
  return list;
}

export async function clearRecent(): Promise<Recent[]> {
  await set('recent', []);
  return [];
}

export interface Settings {
  lang?: Lang;
  /** Check the watchlist in the background (default on). */
  background: boolean;
  /** Offer to compare a shopping link found on the clipboard (default on). */
  clipboard: boolean;
  /** Amazon search suggestions while typing (default on). */
  suggestions: boolean;
  /** Last clipboard text we offered, so we don't ask twice. */
  lastClip?: string;
  /** Sites the user logged into inside the app (beta). */
  logins?: string[];
  /** Read Zepto and Instamart in a hidden in-app browser (default on). */
  quickBrowser: boolean;
  /** Colours: follow the phone (default), or always light or dark. */
  theme?: 'system' | 'light' | 'dark';
  /** The getting-started card on the home screen was closed. */
  introDone?: boolean;
  /** When the watchlist was last looked at: newer price drops get a badge. */
  watchSeen?: number;
}

export const DEFAULT_SETTINGS: Settings = { background: true, clipboard: true, suggestions: true, quickBrowser: true };

export const loadSettings = async (): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await get<Partial<Settings>>('settings', {})) });
export async function saveSettings(s: Settings): Promise<void> {
  saveLook(s);
  await set('settings', s);
}

// Language and theme again in localStorage, which can be read before the first frame (index.html):
// Preferences answers later, and the app would open in English on white for a moment.
const LOOK_KEY = 'sk.look';
export type Look = Pick<Settings, 'lang' | 'theme' | 'introDone'>;

export function saveLook({ lang, theme, introDone }: Look): void {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify({ lang, theme, introDone }));
  } catch {
    // storage full or blocked: only the first frame is affected
  }
}

export function loadLook(): Look {
  try {
    return (JSON.parse(localStorage.getItem(LOOK_KEY) ?? '{}') as Look) ?? {};
  } catch {
    return {};
  }
}

/** Delivery location for quick-commerce prices. Not part of backups: it's quick to set again. */
export const loadLocation = async (): Promise<UserLocation | undefined> => asLocation(await get<unknown>('location', null));

export async function saveLocation(loc: UserLocation | undefined): Promise<void> {
  if (loc) await set('location', loc);
  else await Preferences.remove({ key: 'location' });
}

export const loadWatch = () => get<WatchItem[]>('watch', []);
export const saveWatch = (items: WatchItem[]) => set('watch', items);

export async function updateWatchItem(id: string, patch: Partial<WatchItem>): Promise<WatchItem[]> {
  const items = (await loadWatch()).map((x) => (x.id === id ? { ...x, ...patch } : x));
  await saveWatch(items);
  return items;
}

/** Everything worth keeping, as text the user can save anywhere (WhatsApp to self, Drive, notes). */
export async function exportBackup(): Promise<string> {
  const [wallet, watch, recent, settings] = await Promise.all([loadWallet(), loadWatch(), loadRecent(), loadSettings()]);
  const { lastClip: _drop, ...keep } = settings;
  void _drop;
  return JSON.stringify({ app: 'sastakahan', v: 1, at: new Date().toISOString(), wallet, watch, recent, settings: keep });
}

/** Restore a backup; returns how many watch items it had, or throws on anything that isn't ours. */
export async function importBackup(text: string): Promise<number> {
  const start = text.indexOf('{');
  const data = JSON.parse(start >= 0 ? text.slice(start) : text) as {
    app?: string;
    wallet?: Wallet;
    watch?: WatchItem[];
    recent?: Recent[];
    settings?: Partial<Settings>;
  };
  if (data.app !== 'sastakahan' || !Array.isArray(data.watch)) throw new Error('bad-backup');
  const current = await loadWatch();
  const ids = new Set(current.map((x) => x.id));
  await saveWatch([...current, ...data.watch.filter((x) => x && typeof x.id === 'string' && !ids.has(x.id))]);
  if (data.wallet) await saveWallet({ ...EMPTY_WALLET, ...data.wallet });
  if (Array.isArray(data.recent)) await set('recent', data.recent);
  if (data.settings) await saveSettings({ ...(await loadSettings()), ...data.settings });
  return data.watch.length;
}
