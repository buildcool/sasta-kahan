import { useSyncExternalStore } from 'react';

/** State that lives outside the screens: a search or a price check goes on while the user looks at another tab. */
export class Store<S> {
  private listeners = new Set<() => void>();

  constructor(protected state: S) {}

  readonly get = (): S => this.state;
  readonly subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };

  protected set(patch: Partial<S>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }
}

export const useStore = <S>(store: Store<S>): S => useSyncExternalStore(store.subscribe, store.get, store.get);
