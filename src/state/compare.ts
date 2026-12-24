import { expandWallet } from '../core/effectivePrice.ts';
import {
  extractUrl,
  flagOutliers,
  recheckSite,
  repriceForWallet,
  resolveInput,
  runSearch,
  sortResults,
  type SearchInput,
  type SharedProduct,
} from '../core/engine.ts';
import type { UserLocation } from '../core/location.ts';
import type { Reference } from '../core/matcher.ts';
import type { SiteResult, Wallet } from '../core/types.ts';
import { Store } from './store.ts';

/** What to compare: words, a link or a shared text; or one exact product (`ref`). */
export interface Request {
  text: string;
  ref?: Reference;
  /** The name to show. Without one: the search words, or the product's title. */
  label?: string;
  /** A picture we already have of it, shown until the shops answer. */
  image?: string;
}

export type Problem = 'offline' | 'no-title' | 'barcode' | 'generic';

export interface Comparison extends Request {
  id: number;
  /**
   * reading   — finding out which product a link or a barcode is
   * searching — shops are being asked
   * done      — every shop answered, took too long, or the user stopped it
   * failed    — couldn't start; see `problem`
   */
  phase: 'reading' | 'searching' | 'done' | 'failed';
  reading?: 'link' | 'barcode';
  problem?: Problem;
  /** More about the problem: the barcode, or the error's own words. */
  detail?: string;
  /** The words each shop is asked for. */
  query: string;
  label: string;
  source?: SharedProduct;
  results: SiteResult[];
  /** Earlier prices are on screen until the new ones are in. */
  refreshing?: boolean;
  stopped?: boolean;
}

export interface CompareState {
  current?: Comparison;
  /** Comparisons that Back returns to. */
  earlier: Comparison[];
}

/** What the store needs from the app; tests give it their own. */
export interface CompareEnv {
  wallet: () => Wallet;
  location: () => UserLocation | undefined;
  net: () => Pick<SearchInput, 'net' | 'browserOff'>;
  online: () => boolean;
  /** Free the hidden browser when its search is over. */
  stopPage: () => void;
  /** The product is known and the shops are being asked. */
  onStart: (c: Comparison) => void;
  /** Every shop answered. */
  onDone: (c: Comparison) => void;
}

/** After this the comparison ends, whatever is still missing: slow shops get "Try again". */
export const TOTAL_LIMIT_MS = 75_000;
const KEEP_EARLIER = 5;

/** Codes that say "this shop wasn't checked": worth a "Try again". */
export const canRetry = (r: SiteResult) => r.status === 'error' || r.status === 'blocked' || !!r.stale;

const isOpen = (r: SiteResult) => r.status === 'loading' || !!r.updating;
const tidy = (rows: SiteResult[]) => sortResults(flagOutliers(rows));

/** End the rows that never got an answer, with the reason. A row with an earlier price keeps it. */
function endOpen(rows: SiteResult[], reason: 'stopped' | 'timeout' | 'offline'): SiteResult[] {
  return rows.map((r) => {
    if (r.updating) return { ...r, updating: undefined, stale: true, error: reason };
    return r.status === 'loading' ? { ...r, status: 'error', error: reason } : r;
  });
}

/** New answers over the earlier ones: an earlier price stays until its shop has answered again. */
export function mergeRefresh(rows: SiteResult[], earlier: SiteResult[]): SiteResult[] {
  const before = new Map(earlier.map((r) => [r.site.id, r]));
  return tidy(
    rows.map((r) => {
      const old = before.get(r.site.id);
      if (!old?.best) return r;
      if (r.status === 'loading') return { ...old, updating: true, stale: undefined };
      // No answer this time: the earlier price (and when it was checked) is still the best we know.
      if (r.status === 'blocked' || r.status === 'error') return { ...old, updating: undefined, stale: true, error: r.error };
      return r;
    }),
  );
}

export class CompareStore extends Store<CompareState> {
  private run?: AbortController;
  private timer?: ReturnType<typeof setTimeout>;
  /** Shops checked again one by one while the rest are still being asked. */
  private again = new Map<string, SiteResult>();
  private nextId = 1;

  constructor(private env: CompareEnv) {
    super({ earlier: [] });
  }

  /** End what's running; the comparison on screen is left as it is. */
  private halt() {
    clearTimeout(this.timer);
    this.run?.abort();
    this.run = undefined;
    this.again.clear();
    this.env.stopPage();
  }

  private patch(id: number, patch: Partial<Comparison>) {
    const { current } = this.state;
    if (current?.id === id) this.set({ current: { ...current, ...patch } });
  }

  /** Keep the comparison on screen for Back, unless there is nothing in it or it is the same one again. */
  private keep(next: Request): Comparison[] {
    const { current: c, earlier } = this.state;
    const same = c && c.query === next.text && (c.ref?.text ?? '') === (next.ref?.text ?? c.ref?.text ?? '');
    if (!c || same || !c.results.some((r) => r.status !== 'loading')) return earlier;
    const ended = { ...c, phase: 'done' as const, refreshing: undefined, results: tidy(endOpen(c.results, 'stopped')) };
    return [...earlier, ended].slice(-KEEP_EARLIER);
  }

  async start(req: Request): Promise<void> {
    const text = req.text.trim();
    if (!text) return;
    const earlier = this.keep(req);
    this.halt();
    const id = this.nextId++;
    const reading = !req.ref && extractUrl(text) ? ('link' as const) : undefined;
    const current: Comparison = { ...req, text, id, query: reading ? '' : text, label: req.label ?? (reading ? '' : text), phase: reading ? 'reading' : 'searching', reading, results: [] };
    if (!this.env.online()) {
      this.set({ earlier, current: { ...current, phase: 'failed', problem: 'offline' } });
      return;
    }
    this.set({ earlier, current });
    if (req.ref) return this.search(id, { query: text, ref: req.ref, label: req.label ?? text });
    try {
      const r = await resolveInput(text);
      if (this.state.current?.id !== id) return;
      const label = req.label ?? (r.ref.mode === 'product' ? r.ref.text : r.query);
      await this.search(id, { query: r.query, ref: r.ref, label, source: r.source, image: req.image ?? r.source?.image });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.patch(id, { phase: 'failed', problem: !this.env.online() ? 'offline' : msg === 'no-title' ? 'no-title' : 'generic', detail: msg });
    }
  }

  /** Look up a barcode with `find`, then compare the product it names. */
  async lookUp(code: string, find: (code: string) => Promise<Request | undefined>): Promise<void> {
    const earlier = this.keep({ text: code });
    this.halt();
    const id = this.nextId++;
    const current: Comparison = { id, text: code, query: '', label: code, phase: 'reading', reading: 'barcode', detail: code, results: [] };
    this.set({ earlier, current: this.env.online() ? current : { ...current, phase: 'failed', problem: 'offline' } });
    if (!this.env.online()) return;
    const found = await find(code).catch(() => undefined);
    if (this.state.current?.id !== id) return; // Back, or another search meanwhile
    if (!found?.ref) this.patch(id, { phase: 'failed', problem: this.env.online() ? 'barcode' : 'offline' });
    else await this.search(id, { query: found.text, ref: found.ref, label: found.label ?? found.text });
  }

  /** Ask the shops. `earlier` prices stay on screen until each shop has answered. */
  private async search(id: number, patch: Partial<Comparison>, opts: { fresh?: boolean; earlier?: SiteResult[] } = {}): Promise<void> {
    const run = new AbortController();
    this.run = run;
    this.patch(id, { ...patch, phase: 'searching', reading: undefined, problem: undefined, detail: undefined, stopped: undefined, refreshing: !!opts.earlier });
    const c = this.state.current;
    if (c?.id !== id) return;
    this.env.onStart(c);
    this.timer = setTimeout(() => this.end('timeout'), TOTAL_LIMIT_MS);
    try {
      await runSearch({
        ...this.input(c),
        fresh: opts.fresh,
        signal: run.signal,
        onUpdate: (rows) => {
          if (run.signal.aborted) return;
          const merged = opts.earlier ? mergeRefresh(rows, opts.earlier) : rows;
          this.patch(id, { results: this.again.size ? tidy(merged.map((r) => this.again.get(r.site.id) ?? r)) : merged });
        },
      });
      if (!run.signal.aborted) this.finish(id);
    } catch (e) {
      if (!run.signal.aborted) this.patch(id, { phase: 'failed', problem: 'generic', detail: e instanceof Error ? e.message : String(e), refreshing: undefined });
    }
  }

  private input(c: Comparison): Omit<SearchInput, 'onUpdate'> {
    return { query: c.query, ref: c.ref, wallet: expandWallet(this.env.wallet()), location: this.env.location(), source: c.source, ...this.env.net() };
  }

  private finish(id: number) {
    clearTimeout(this.timer);
    this.patch(id, { phase: 'done', refreshing: undefined });
    const c = this.state.current;
    if (c?.id === id) this.env.onDone(c);
  }

  /** End the search now; prices found so far stay. */
  private end(reason: 'stopped' | 'timeout') {
    const c = this.state.current;
    if (!c || c.phase !== 'searching') return;
    this.halt();
    this.patch(c.id, { results: tidy(endOpen(c.results, reason)), stopped: reason === 'stopped' });
    this.finish(c.id);
  }

  /** The Stop button. While a link is still being read there is nothing to keep, so it goes back. */
  readonly stop = () => {
    if (this.state.current?.phase === 'reading') this.back();
    else this.end('stopped');
  };

  /** Ask every shop again, past the 10-minute cache. */
  readonly refresh = () => {
    const c = this.state.current;
    if (!c?.ref || c.phase === 'searching' || c.phase === 'reading') return;
    if (!this.env.online()) return this.patch(c.id, { problem: 'offline' });
    this.halt();
    void this.search(c.id, {}, { fresh: true, earlier: c.results });
  };

  /** The delivery place changed: ask again, keeping prices that don't depend on the place. */
  readonly relocate = () => {
    const c = this.state.current;
    if (!c?.ref || c.phase === 'reading' || c.phase === 'failed') return;
    this.halt();
    void this.search(c.id, {}, { earlier: c.results.filter((r) => !r.site.location) });
  };

  /** Try a comparison that couldn't start once more. */
  readonly retryAll = () => {
    const c = this.state.current;
    if (!c) return;
    this.set({ current: undefined }); // not something to come back to
    void this.start({ text: c.text, ref: c.ref, label: c.ref ? c.label : undefined, image: c.image });
  };

  /** Check these shops again, one by one (past the cache and any pause). */
  readonly retry = (siteIds: string[]) => {
    const c = this.state.current;
    if (!c?.ref) return;
    // After Stop or a time-out the old controller is spent.
    const run = !this.run || this.run.signal.aborted ? (this.run = new AbortController()) : this.run;
    for (const siteId of siteIds) {
      const row = c.results.find((r) => r.site.id === siteId);
      if (!row || row.site.fetch === false || isOpen(row)) continue;
      void recheckSite({ ...this.input(c), signal: run.signal }, row, (next) => {
        if (run.signal.aborted) return;
        const merged = row.best ? mergeRefresh([next], [row])[0] : next;
        this.again.set(siteId, merged);
        const now = this.state.current;
        if (now?.id === c.id) this.patch(c.id, { results: tidy(now.results.map((r) => (r.site.id === siteId ? merged : r))) });
      }).then(() => {
        const now = this.state.current;
        if (!run.signal.aborted && now?.id === c.id && now.phase === 'done') this.env.onDone(now);
      });
    }
  };

  /** Internet is back: shops that failed for lack of it are asked again. */
  readonly backOnline = () => {
    const c = this.state.current;
    if (c?.phase === 'failed' && c.problem === 'offline') this.retryAll();
    else if (c?.phase === 'done') this.retry(c.results.filter((r) => r.error === 'offline').map((r) => r.site.id));
  };

  /** Back: the comparison before this one, or none (false). Shops it was still waiting for are asked again. */
  readonly back = (): boolean => {
    const { earlier } = this.state;
    const prev = earlier.at(-1);
    this.halt();
    this.set({ current: prev && { ...prev, results: repriceForWallet(prev.results, expandWallet(this.env.wallet())) }, earlier: earlier.slice(0, -1) });
    if (prev && !prev.stopped) this.retry(prev.results.filter((r) => r.error === 'stopped').map((r) => r.site.id));
    return !!prev;
  };

  /** Close all of it (going Home). */
  readonly close = () => {
    this.halt();
    this.set({ current: undefined, earlier: [] });
  };

  /** Cards or apps changed: the same prices with the new offers. */
  readonly reprice = () => {
    const c = this.state.current;
    if (c) this.patch(c.id, { results: repriceForWallet(c.results, expandWallet(this.env.wallet())) });
  };
}
