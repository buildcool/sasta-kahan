import { beforeEach, describe, expect, it, vi } from 'vitest';

// The phone's storage, which the test can break: reads or saves that fail must never cost the user their data.
const disk = new Map<string, string>();
let failReads = 0;
let failSaves = false;

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => {
      if (failReads > 0) {
        failReads--;
        throw new Error('read failed');
      }
      return { value: disk.get(key) ?? null };
    },
    set: async ({ key, value }: { key: string; value: string }) => {
      if (failSaves) throw new Error('disk full');
      await new Promise((r) => setTimeout(r, 1));
      disk.set(key, value);
    },
    remove: async ({ key }: { key: string }) => void disk.delete(key),
  },
}));

const storage = await import('../src/storage.ts');
const { SavedStore } = await import('../src/state/saved.ts');
const saved = (key: string) => JSON.parse(disk.get(key) ?? 'null');
const item = (id: string) => ({ id, query: id, title: id, history: [], lastChecked: 0 });

beforeEach(() => {
  disk.clear();
  failReads = 0;
  failSaves = false;
  storage.onSaveFailed(() => {});
});

describe('saved data is never lost', () => {
  it('a read that fails once is tried again', async () => {
    disk.set('watch', JSON.stringify([item('a')]));
    failReads = 1;
    expect(await storage.loadWatch()).toHaveLength(1);
  });

  it('a change that cannot read the list first does not save over it', async () => {
    disk.set('watch', JSON.stringify([item('a'), item('b')]));
    const told = vi.fn();
    storage.onSaveFailed(told);
    failReads = 3;
    await expect(storage.updateWatchItem('a', { target: 5 })).rejects.toThrow();
    expect(saved('watch')).toHaveLength(2);
    expect(told).toHaveBeenCalledOnce();
    // and the next change works again
    expect(await storage.updateWatchItem('a', { target: 5 })).toMatchObject([{ id: 'a', target: 5 }, { id: 'b' }]);
  });

  it('changes at the same moment all count', async () => {
    disk.set('watch', JSON.stringify([item('a'), item('b'), item('c')]));
    await Promise.all([storage.updateWatchItem('a', { target: 1 }), storage.updateWatchItem('b', { target: 2 }), storage.editWatch((l) => l.filter((x) => x.id !== 'c'))]);
    expect(saved('watch')).toMatchObject([{ id: 'a', target: 1 }, { id: 'b', target: 2 }]);
    await Promise.all(['x', 'y', 'z'].map((q) => storage.addRecent({ query: q, label: q })));
    expect(saved('recent')).toHaveLength(3);
  });

  it('damaged text is kept aside, not thrown away', async () => {
    disk.set('watch', '[{"id":"a"');
    expect(await storage.loadWatch()).toEqual([]);
    expect(disk.get('watch.broken')).toBe('[{"id":"a"');
  });

  it('one odd entry is left out; the rest is kept', async () => {
    disk.set('watch', JSON.stringify([null, 5, { id: 'x' }, { ...item('a'), history: undefined }, { ...item('b'), history: [{ t: 1, price: 'x' }, { t: 1, price: 9, site: 'Amazon' }] }]));
    disk.set('recent', JSON.stringify([null, 7, 'old words', { query: 'ok' }]));
    disk.set('wallet', JSON.stringify({ cards: 'no', apps: ['cred', 4], newUser: 1 }));
    disk.set('settings', JSON.stringify({ lang: 'xx', logins: 'amazon', theme: 'dark' }));
    expect((await storage.loadWatch()).map((x) => [x.id, x.history.length])).toEqual([['a', 0], ['b', 1]]);
    expect(await storage.loadRecent()).toEqual([{ query: 'old words', label: 'old words' }, { query: 'ok', label: 'ok' }]);
    expect(await storage.loadWallet()).toEqual({ cards: [], apps: ['cred'], memberships: [], newUser: false });
    expect(await storage.loadSettings()).toMatchObject({ lang: undefined, logins: [], theme: 'dark', background: true });
  });

  it('a full phone is reported, and the old data stays', async () => {
    disk.set('wallet', JSON.stringify({ cards: [{ bank: 'hdfc', type: 'credit' }] }));
    const told = vi.fn();
    storage.onSaveFailed(told);
    const store = new SavedStore();
    await store.load();
    failSaves = true;
    store.setWallet({ ...store.get().wallet, apps: ['cred'] });
    await new Promise((r) => setTimeout(r, 5));
    expect(told).toHaveBeenCalledOnce();
    expect(saved('wallet').cards).toHaveLength(1);
  });

  it('nothing is saved before the saved data was read; early changes go on top of it', async () => {
    disk.set('settings', JSON.stringify({ lang: 'hi', logins: ['amazon'] }));
    const store = new SavedStore();
    store.change({ watchSeen: 7 }); // the user is faster than the storage
    store.setWallet({ ...store.get().wallet, cards: [] });
    expect(disk.has('wallet')).toBe(false);
    expect(saved('settings')).toEqual({ lang: 'hi', logins: ['amazon'] });
    await store.load();
    await new Promise((r) => setTimeout(r, 5));
    expect(saved('settings')).toMatchObject({ lang: 'hi', logins: ['amazon'], watchSeen: 7 });
    expect(store.get()).toMatchObject({ ready: true, settings: { lang: 'hi', watchSeen: 7 } });
  });

  it('Undo brings back a forgotten search', async () => {
    const store = new SavedStore();
    await store.load();
    await store.remember({ query: 'a', label: 'a' });
    await store.remember({ query: 'b', label: 'b' });
    const undo = await store.forget({ query: 'a', label: 'a' });
    expect(store.get().recent.map((r) => r.query)).toEqual(['b']);
    undo();
    await new Promise((r) => setTimeout(r, 10));
    expect(saved('recent').map((r: { query: string }) => r.query)).toEqual(['b', 'a']);
  });

  it('a backup brings everything to a new phone, without doubling what is there', async () => {
    disk.set('watch', JSON.stringify([item('a')]));
    disk.set('wallet', JSON.stringify({ cards: [{ bank: 'hdfc', type: 'credit' }], apps: ['cred'] }));
    const text = await storage.exportBackup();
    disk.clear();
    disk.set('watch', JSON.stringify([item('a'), item('new')]));
    expect(await storage.importBackup(`From WhatsApp: ${text}`)).toBe(1);
    expect(saved('watch').map((x: { id: string }) => x.id)).toEqual(['a', 'new']);
    expect(saved('wallet').apps).toEqual(['cred']);
    await expect(storage.importBackup('hello')).rejects.toThrow();
  });
});
