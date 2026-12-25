import { expandWallet } from '../core/effectivePrice.ts';
import type { SiteResult, Wallet } from '../core/types.ts';
import { priceChange, type WatchItem } from '../core/watchLogic.ts';
import { loadWatch, untilRead, updateWatchItem } from '../storage.ts';
import type { Lang } from '../strings.ts';
import { addToWatch, checkItem, checkStale, putBack, removeFromWatch, type CheckContext } from '../watch.ts';
import { Store } from './store.ts';

export interface WatchState {
  /** undefined until read from the phone's storage. */
  items?: WatchItem[];
  /** Items being checked now, by id. */
  checking: Record<string, true>;
  /** Items whose last check got no answer from any shop. */
  failed: Record<string, true>;
  /** "Check all": how far it is. */
  all?: { done: number; total: number };
}

export interface WatchEnv {
  wallet: () => Wallet;
  lang: () => Lang;
  context: () => CheckContext;
  /** Is the user's own search running? Watchlist checks wait for it. */
  busy: () => boolean;
}

const without = (m: Record<string, true>, id: string) => {
  const { [id]: _gone, ...rest } = m;
  void _gone;
  return rest;
};

export class WatchStore extends Store<WatchState> {
  private stopped = false;

  constructor(private env: WatchEnv) {
    super({ checking: {}, failed: {} });
  }

  readonly load = async () => this.set({ items: await untilRead(loadWatch) });

  /** Show the changed list; false when the phone couldn't save it (the user has been told). */
  private keep = async (list: Promise<WatchItem[]>): Promise<boolean> => {
    try {
      this.set({ items: await list });
      return true;
    } catch {
      return false;
    }
  };

  readonly add = (item: Pick<WatchItem, 'query' | 'refTitle' | 'title' | 'image'>, results: SiteResult[]): Promise<boolean> => this.keep(addToWatch(item, results));

  /** Remove an item; the function it returns puts it back. */
  readonly remove = async (id: string): Promise<(() => void) | undefined> => {
    const items = this.state.items ?? [];
    const index = items.findIndex((x) => x.id === id);
    if (index < 0) return undefined;
    const item = items[index];
    if (!(await this.keep(removeFromWatch(id)))) return undefined;
    return () => void this.keep(putBack(item, index));
  };

  readonly setTarget = (id: string, target: number | undefined): Promise<boolean> => this.keep(updateWatchItem(id, { target }));

  /** Check one item's price now. False when no shop answered. */
  readonly check = async (id: string): Promise<boolean> => {
    const item = this.state.items?.find((x) => x.id === id);
    if (!item || this.state.checking[id]) return true;
    this.set({ checking: { ...this.state.checking, [id]: true }, failed: without(this.state.failed, id) });
    let ok = true;
    try {
      this.set({ items: await checkItem(item, expandWallet(this.env.wallet()), this.env.lang(), this.env.context()) });
    } catch {
      ok = false;
    }
    this.set({ checking: without(this.state.checking, id), failed: ok ? this.state.failed : { ...this.state.failed, [id]: true } });
    return ok;
  };

  /** Check every item, one at a time: each check reads every shop, and shops block bursts. */
  readonly checkAll = async () => {
    const ids = (this.state.items ?? []).map((x) => x.id);
    if (this.state.all || !ids.length) return;
    this.stopped = false;
    for (const [i, id] of ids.entries()) {
      this.set({ all: { done: i, total: ids.length } });
      const ok = await this.check(id);
      if (this.stopped) break;
      // Offline: the rest would fail the same way.
      if (!ok && typeof navigator !== 'undefined' && navigator.onLine === false) break;
    }
    this.set({ all: undefined });
  };

  /** End "Check all" after the item it is on. */
  readonly stopAll = () => {
    this.stopped = true;
  };

  /** Re-check items that weren't checked for a few hours, quietly, when the app has nothing else to do. */
  readonly recheck = async (waitMs = 8000) => {
    const idle = async () => {
      await new Promise((r) => setTimeout(r, waitMs));
      while (this.env.busy() || this.state.all) await new Promise((r) => setTimeout(r, 1500));
    };
    try {
      this.set({ items: await checkStale(expandWallet(this.env.wallet()), this.env.lang(), this.env.context(), idle) });
    } catch {
      // storage unreadable for a moment: the next time the app opens tries again
    }
  };
}

/** Items that got cheaper since watching started, biggest saving first. */
export function priceDrops(items: WatchItem[]): { item: WatchItem; now: number; diff: number }[] {
  return items
    .flatMap((item) => {
      const ch = priceChange(item.history);
      return ch && ch.diff < 0 && item.inStock !== false ? [{ item, now: ch.now, diff: ch.diff }] : [];
    })
    .sort((a, b) => a.diff - b.diff);
}

/** Drops the user hasn't seen: the price went down at a check after they last looked at the watchlist. */
export const newDrops = (items: WatchItem[], seen = 0) =>
  items.filter((it) => {
    const h = it.history;
    const last = h.at(-1);
    const prev = h.at(-2);
    return !!last && !!prev && last.t > seen && last.price < prev.price;
  }).length;
