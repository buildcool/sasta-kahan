import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_WALLET } from '../src/core/effectivePrice.ts';
import type { SearchInput } from '../src/core/engine.ts';
import { makeReference } from '../src/core/matcher.ts';
import type { ScoredListing, SiteResult } from '../src/core/types.ts';
import { site } from './helpers.ts';

// The comparison store with stand-in shops: the test decides when each one answers.

interface Run {
  input: SearchInput;
  end: () => void;
  fail: (e: Error) => void;
}
const runs: Run[] = [];
const rechecks: { id: string; answer: (r: Partial<SiteResult>) => void }[] = [];
let resolveLink: (text: string) => Promise<unknown>;

vi.mock('../src/core/engine.ts', async (original) => ({
  ...(await original<typeof import('../src/core/engine.ts')>()),
  runSearch: (input: SearchInput) => new Promise<SiteResult[]>((res, rej) => runs.push({ input, end: () => res([]), fail: rej })),
  recheckSite: (_i: unknown, r: SiteResult, onUpdate: (r: SiteResult) => void) => {
    onUpdate({ ...r, status: 'loading', best: undefined, error: undefined });
    return new Promise<void>((res) =>
      rechecks.push({
        id: r.site.id,
        answer: (next) => {
          onUpdate({ ...r, error: undefined, ...next });
          res();
        },
      }),
    );
  },
  resolveInput: (text: string) => resolveLink(text),
}));

const { CompareStore, mergeRefresh, TOTAL_LIMIT_MS } = await import('../src/state/compare.ts');

const listing = (price: number): ScoredListing => ({ title: 'Lakme Sunscreen 50 ml', price, url: `https://x.example/${price}`, score: 1, match: 'exact' }) as ScoredListing;
const ok = (id: string, price: number): SiteResult => ({ site: site(id), status: 'ok', listings: [], best: listing(price), manualUrl: '', checkedAt: 1000 });
const loading = (id: string): SiteResult => ({ site: site(id), status: 'loading', listings: [], manualUrl: '' });
const failed = (id: string, error = 'timeout'): SiteResult => ({ ...loading(id), status: 'error', error });
const ref = makeReference('lakme sunscreen', 'query');
const flush = () => new Promise((r) => setTimeout(r, 0));

let online = true;
const setup = () => {
  const env = { stopPage: vi.fn(), onStart: vi.fn(), onDone: vi.fn() };
  const store = new CompareStore({ wallet: () => EMPTY_WALLET, location: () => undefined, net: () => ({}), online: () => online, ...env });
  const at = () => store.get().current!;
  const ids = () => at().results.map((r) => `${r.site.id}:${r.status}${r.error ? `(${r.error})` : ''}`);
  return { store, env, at, ids };
};

beforeEach(() => {
  runs.length = 0;
  rechecks.length = 0;
  online = true;
  resolveLink = async (text) => ({ query: text, ref, from: 'text' });
});

describe('a comparison from start to end', () => {
  it('shows prices as they come, then is done', async () => {
    const { store, env, at, ids } = setup();
    void store.start({ text: ' lakme sunscreen ' });
    expect(at()).toMatchObject({ phase: 'searching', label: 'lakme sunscreen' });
    await flush();
    expect(env.onStart).toHaveBeenCalledOnce();
    runs[0].input.onUpdate([ok('amazon', 300), loading('nykaa')]);
    expect(ids()).toEqual(['amazon:ok', 'nykaa:loading']);
    runs[0].input.onUpdate([ok('nykaa', 280), ok('amazon', 300)]);
    runs[0].end();
    await flush();
    expect(at().phase).toBe('done');
    expect(env.onDone).toHaveBeenCalledOnce();
  });

  it('Stop keeps the prices found and marks the rest, and later answers change nothing', async () => {
    const { store, env, at, ids } = setup();
    void store.start({ text: 'x', ref });
    runs[0].input.onUpdate([ok('amazon', 300), loading('nykaa')]);
    store.stop();
    expect(at()).toMatchObject({ phase: 'done', stopped: true });
    expect(ids()).toEqual(['amazon:ok', 'nykaa:error(stopped)']);
    expect(runs[0].input.signal!.aborted).toBe(true);
    expect(env.stopPage).toHaveBeenCalled();
    runs[0].input.onUpdate([ok('amazon', 300), ok('nykaa', 100)]);
    runs[0].end();
    await flush();
    expect(ids()).toEqual(['amazon:ok', 'nykaa:error(stopped)']);
    expect(env.onDone).toHaveBeenCalledOnce();
  });

  it('ends by itself when shops never answer', () => {
    vi.useFakeTimers();
    try {
      const { store, at, ids } = setup();
      void store.start({ text: 'x', ref });
      runs[0].input.onUpdate([ok('amazon', 300), loading('nykaa')]);
      vi.advanceTimersByTime(TOTAL_LIMIT_MS + 10);
      expect(at().phase).toBe('done');
      expect(at().stopped).toBe(false);
      expect(ids()).toEqual(['amazon:ok', 'nykaa:error(timeout)']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a new search ends the one before; its answers never land in the new one', async () => {
    const { store, at } = setup();
    void store.start({ text: 'first', ref });
    runs[0].input.onUpdate([loading('amazon')]);
    void store.start({ text: 'second', ref });
    expect(runs[0].input.signal!.aborted).toBe(true);
    runs[0].input.onUpdate([ok('amazon', 1)]);
    expect(at().query).toBe('second');
    expect(at().results).toEqual([]);
  });
});

describe('checking again', () => {
  it('Try again asks only that shop and puts its price in the list', async () => {
    const { store, env, at, ids } = setup();
    void store.start({ text: 'x', ref });
    runs[0].input.onUpdate([ok('amazon', 300), failed('nykaa')]);
    runs[0].end();
    await flush();
    store.retry(['nykaa']);
    expect(ids()).toEqual(['amazon:ok', 'nykaa:loading']);
    expect(at().phase).toBe('done');
    rechecks[0].answer({ status: 'ok', best: listing(250) });
    await flush();
    expect(ids()).toEqual(['nykaa:ok', 'amazon:ok']); // cheapest first again
    expect(env.onDone).toHaveBeenCalledTimes(2);
  });

  it('a shop tried again during the search keeps its new answer', async () => {
    const { store, ids } = setup();
    void store.start({ text: 'x', ref });
    runs[0].input.onUpdate([failed('nykaa'), loading('amazon')]);
    store.retry(['nykaa']);
    rechecks[0].answer({ status: 'ok', best: listing(250) });
    runs[0].input.onUpdate([failed('nykaa'), ok('amazon', 300)]); // the search still has the old answer
    expect(ids()).toEqual(['nykaa:ok', 'amazon:ok']);
  });

  it('asking twice for the same shop starts one check', () => {
    const { store } = setup();
    void store.start({ text: 'x', ref });
    runs[0].input.onUpdate([failed('nykaa')]);
    store.retry(['nykaa']);
    store.retry(['nykaa']);
    expect(rechecks).toHaveLength(1);
  });

  it('Refresh keeps earlier prices on screen; a shop that fails this time keeps its earlier price, marked', async () => {
    const { store, at } = setup();
    void store.start({ text: 'x', ref });
    runs[0].input.onUpdate([ok('amazon', 300), ok('nykaa', 280)]);
    runs[0].end();
    await flush();
    store.refresh();
    expect(runs[1].input.fresh).toBe(true);
    runs[1].input.onUpdate([loading('amazon'), failed('nykaa')]);
    const byId = Object.fromEntries(at().results.map((r) => [r.site.id, r]));
    expect(byId.amazon).toMatchObject({ status: 'ok', updating: true, best: { price: 300 } });
    expect(byId.nykaa).toMatchObject({ status: 'ok', stale: true, best: { price: 280 } });
    store.stop();
    expect(at().results.find((r) => r.site.id === 'amazon')).toMatchObject({ status: 'ok', stale: true, best: { price: 300 } });
  });

  it('a shop that no longer has it loses its earlier price', () => {
    const next = mergeRefresh([{ ...loading('amazon'), status: 'nomatch' }], [ok('amazon', 300)]);
    expect(next[0].best).toBeUndefined();
  });
});

describe('Back', () => {
  it('returns to the comparison before, and says when there is none', async () => {
    const { store, at } = setup();
    void store.start({ text: 'first', ref });
    runs[0].input.onUpdate([ok('amazon', 300)]);
    runs[0].end();
    await flush();
    void store.start({ text: 'second', ref: makeReference('nivea soft cream', 'query') });
    expect(store.back()).toBe(true);
    expect(at()).toMatchObject({ query: 'first', phase: 'done' });
    expect(at().results[0].best!.price).toBe(300);
    expect(store.back()).toBe(false);
    expect(store.get().current).toBeUndefined();
  });

  it('asks the shops again that were still missing when it was left', () => {
    const { store } = setup();
    void store.start({ text: 'first', ref });
    runs[0].input.onUpdate([ok('amazon', 300), loading('nykaa')]);
    void store.start({ text: 'second', ref });
    store.back();
    expect(rechecks.map((r) => r.id)).toEqual(['nykaa']);
  });

  it('but not when the user had stopped it', () => {
    const { store } = setup();
    void store.start({ text: 'first', ref });
    runs[0].input.onUpdate([ok('amazon', 300), loading('nykaa')]);
    store.stop();
    void store.start({ text: 'second', ref });
    store.back();
    expect(rechecks).toEqual([]);
  });

  it('the same search again is not something to go back to', () => {
    const { store } = setup();
    void store.start({ text: 'first', ref });
    runs[0].input.onUpdate([ok('amazon', 300)]);
    void store.start({ text: 'first', ref });
    expect(store.get().earlier).toEqual([]);
  });

  it('Stop while a link is being read goes back', () => {
    const { store } = setup();
    resolveLink = () => new Promise(() => {});
    void store.start({ text: 'https://www.flipkart.com/x' });
    expect(store.get().current!.phase).toBe('reading');
    store.stop();
    expect(store.get().current).toBeUndefined();
  });
});

describe('no internet, links and barcodes', () => {
  it('offline: says so at once, and starts by itself when the internet is back', () => {
    const { store, at } = setup();
    online = false;
    void store.start({ text: 'x', ref });
    expect(at()).toMatchObject({ phase: 'failed', problem: 'offline' });
    expect(runs).toHaveLength(0);
    online = true;
    store.backOnline();
    expect(at().phase).toBe('searching');
  });

  it('internet lost halfway: only the shops that missed it are asked again', async () => {
    const { store } = setup();
    void store.start({ text: 'x', ref });
    runs[0].input.onUpdate([ok('amazon', 300), failed('nykaa', 'offline'), failed('myntra', 'timeout')]);
    runs[0].end();
    await flush();
    store.backOnline();
    expect(rechecks.map((r) => r.id)).toEqual(['nykaa']);
  });

  it('a link with no product name says so', async () => {
    const { store, at } = setup();
    resolveLink = async () => {
      throw new Error('no-title');
    };
    await store.start({ text: 'https://www.flipkart.com/x' });
    expect(at()).toMatchObject({ phase: 'failed', problem: 'no-title' });
  });

  it('a link read after the user moved on is ignored', async () => {
    const { store, at } = setup();
    let answer!: (v: unknown) => void;
    resolveLink = () => new Promise((r) => (answer = r));
    void store.start({ text: 'https://www.flipkart.com/x' });
    void store.start({ text: 'other', ref });
    answer({ query: 'from link', ref, from: 'link' });
    await flush();
    expect(at().query).toBe('other');
    expect(runs).toHaveLength(1);
  });

  it('barcode: found, unknown, and an error while looking', async () => {
    const { store, at } = setup();
    await Promise.race([store.lookUp('8901', async () => ({ text: 'amul butter', ref, label: 'Amul Butter' })), flush()]);
    expect(at()).toMatchObject({ phase: 'searching', label: 'Amul Butter' });
    await store.lookUp('8902', async () => undefined);
    expect(at()).toMatchObject({ phase: 'failed', problem: 'barcode', detail: '8902' });
    await store.lookUp('8903', async () => Promise.reject(new Error('x')));
    expect(at().problem).toBe('barcode');
  });

  it('a search that breaks shows an error instead of loading for good', async () => {
    const { store, at } = setup();
    void store.start({ text: 'x', ref });
    runs[0].fail(new Error('boom'));
    await flush();
    expect(at()).toMatchObject({ phase: 'failed', problem: 'generic', detail: 'boom' });
  });
});
