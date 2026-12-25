import { Preferences } from '@capacitor/preferences';
import { EMPTY_WALLET } from './core/effectivePrice.ts';
import { asLocation, type UserLocation } from './core/location.ts';
import { withLimit } from './core/limit.ts';
import type { UserCard, Wallet } from './core/types.ts';
import type { PricePoint, WatchItem } from './core/watchLogic.ts';
import type { Lang } from './strings.ts';

export type { PricePoint, WatchItem };

// Everything is stored on the phone only — no account, no server.
// The background price checker reads the same keys ("watch", "settings", "wallet").

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readText(key: string): Promise<string | null> {
  let error: unknown;
  for (const wait of [0, 150, 600]) {
    if (wait) await pause(wait);
    try {
      return (await withLimit(Preferences.get({ key }), 4000)).value;
    } catch (e) {
      error = e;
    }
  }
  throw error;
}

/**
 * What is saved under `key`, or `fallback` when nothing is.
 * A read that fails throws: taking it for "nothing saved" would let the next save wipe the user's data.
 */
async function get<T>(key: string, fallback: T): Promise<T> {
  const text = await readText(key);
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    // Unreadable for good (a save cut off halfway): start fresh, but keep the text.
    await Preferences.set({ key: `${key}.broken`, value: text }).catch(() => undefined);
    return fallback;
  }
}

/** Keep trying: for the first read, before which nothing may be saved over it. */
export async function untilRead<T>(read: () => Promise<T>): Promise<T> {
  for (let wait = 1000; ; wait = Math.min(wait * 2, 15_000)) {
    try {
      return await read();
    } catch {
      await pause(wait);
    }
  }
}

let saveFailed = () => {};
/** Tell the user when something could not be saved (the phone's storage is full). */
export const onSaveFailed = (cb: () => void) => void (saveFailed = cb);

async function set(key: string, value: unknown): Promise<void> {
  try {
    await withLimit(Preferences.set({ key, value: JSON.stringify(value) }), 8000);
  } catch (e) {
    saveFailed();
    throw e;
  }
}

const queues = new Map<string, Promise<unknown>>();
/** Read, change and save, one change at a time: two at once would each save over the other's. */
function edit<T>(key: string, as: (saved: unknown) => T, change: (now: T) => T): Promise<T> {
  const run = async () => {
    const now = as(
      await get<unknown>(key, undefined).catch((e: unknown) => {
        saveFailed();
        throw e;
      }),
    );
    const next = change(now);
    if (next !== now) await set(key, next);
    return next;
  };
  const done = (queues.get(key) ?? Promise.resolve()).then(run, run);
  queues.set(key, done);
  return done;
}

// Saved data can come from an older version, a hand-edited backup or a save cut off halfway. One odd entry must not
// stop the app from opening, so everything is checked on the way in: what makes sense is kept, the rest is left out.
type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);
const objects = (x: unknown): Loose[] => (Array.isArray(x) ? x.filter(isObject) : []);
const texts = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

const asCards = (x: unknown): UserCard[] => objects(x).filter((c) => isText(c.bank) && (c.type === 'credit' || c.type === 'debit')) as unknown as UserCard[];
const asWallet = (w: Loose): Wallet => ({ ...EMPTY_WALLET, ...w, cards: asCards(w.cards), apps: texts(w.apps), memberships: texts(w.memberships), newUser: w.newUser === true });

export function asWatch(x: unknown): WatchItem[] {
  return objects(x)
    .filter((i) => isText(i.id) && (isText(i.query) || isText(i.refTitle)))
    .map((i) => {
      const query = isText(i.query) ? i.query : (i.refTitle as string);
      return {
        ...i,
        query,
        title: isText(i.title) ? i.title : query,
        history: objects(i.history).filter((p) => isNumber(p.t) && isNumber(p.price)) as unknown as PricePoint[],
        lastChecked: isNumber(i.lastChecked) ? i.lastChecked : 0,
        target: isNumber(i.target) ? i.target : undefined,
      } as WatchItem;
    });
}

/** Before 1.1 only the words were saved. */
const asRecents = (x: unknown): Recent[] =>
  (Array.isArray(x) ? (x as unknown[]) : [])
    .map((r): unknown => (isText(r) ? { query: r, label: r } : r))
    .filter((r): r is Loose => isObject(r) && isText(r.query))
    .map((r) => ({ ...r, label: isText(r.label) ? r.label : r.query }) as Recent);

export async function loadWallet(): Promise<Wallet> {
  const w = await get<unknown>('wallet', null);
  if (isObject(w)) return asWallet(w);
  // Before 1.1 only cards were saved.
  return { ...EMPTY_WALLET, cards: asCards(await get<unknown>('cards', [])) };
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

export const loadRecent = async (): Promise<Recent[]> => asRecents(await get<unknown>('recent', []));
const editRecent = (change: (list: Recent[]) => Recent[]) => edit('recent', asRecents, change);

/** Put a search at the top of the list, keeping the picture and price it had. */
export const addRecent = (r: Recent): Promise<Recent[]> =>
  editRecent((old) => {
    const before = old.find((x) => recentKey(x) === recentKey(r));
    return [{ ...before, ...r }, ...old.filter((x) => x !== before)].slice(0, 12);
  });

/** Save what a comparison found with its search (if it is still in the list). */
export const updateRecent = (key: string, found: Pick<Recent, 'image' | 'price' | 'site' | 'at'>): Promise<Recent[]> =>
  editRecent((list) => list.map((x) => (recentKey(x) === key ? { ...x, ...found } : x)));

export const removeRecent = (key: string): Promise<Recent[]> => editRecent((list) => list.filter((x) => recentKey(x) !== key));
export const restoreRecent = (list: Recent[]): Promise<Recent[]> => editRecent(() => list);
export const clearRecent = (): Promise<Recent[]> => editRecent(() => []);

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

function asSettings(x: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(isObject(x) ? x : {}) } as Settings;
  if (s.lang && !['en', 'hinglish', 'hi'].includes(s.lang)) s.lang = undefined;
  if (s.logins) s.logins = texts(s.logins);
  return s;
}
export const loadSettings = async (): Promise<Settings> => asSettings(await get<unknown>('settings', {}));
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

export const loadWatch = async (): Promise<WatchItem[]> => asWatch(await get<unknown>('watch', []));
/** Change the saved watchlist; returns the new one. */
export const editWatch = (change: (items: WatchItem[]) => WatchItem[]): Promise<WatchItem[]> => edit('watch', asWatch, change);

export const updateWatchItem = (id: string, patch: Partial<WatchItem>): Promise<WatchItem[]> => editWatch((items) => items.map((x) => (x.id === id ? { ...x, ...patch } : x)));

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
  const watch = asWatch(data.watch);
  await editWatch((current) => {
    const ids = new Set(current.map((x) => x.id));
    return [...current, ...watch.filter((x) => !ids.has(x.id))];
  });
  if (isObject(data.wallet)) await saveWallet(asWallet(data.wallet));
  if (Array.isArray(data.recent)) await restoreRecent(asRecents(data.recent));
  if (isObject(data.settings)) await saveSettings(asSettings({ ...(await loadSettings()), ...data.settings }));
  return watch.length;
}
