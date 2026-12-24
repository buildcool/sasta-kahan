import { EMPTY_WALLET } from '../core/effectivePrice.ts';
import type { UserLocation } from '../core/location.ts';
import type { Wallet } from '../core/types.ts';
import {
  DEFAULT_SETTINGS,
  addRecent,
  clearRecent,
  loadLocation,
  loadLook,
  loadRecent,
  loadSettings,
  loadWallet,
  recentKey,
  removeRecent,
  restoreRecent,
  saveLocation,
  saveLook,
  saveSettings,
  saveWallet,
  updateRecent,
  type Recent,
  type Settings,
} from '../storage.ts';
import { Store } from './store.ts';

export interface SavedState {
  /** Read from the phone's storage; before that only language and theme are known. */
  ready: boolean;
  settings: Settings;
  wallet: Wallet;
  place?: UserLocation;
  recent: Recent[];
}

/** What the user chose and searched, kept on the phone. Every change is saved at once. */
export class SavedStore extends Store<SavedState> {
  constructor() {
    super({ ready: false, settings: { ...DEFAULT_SETTINGS, ...loadLook() }, wallet: EMPTY_WALLET, recent: [] });
  }

  readonly load = async () => {
    const [settings, wallet, place, recent] = await Promise.all([loadSettings(), loadWallet(), loadLocation(), loadRecent()]);
    saveLook(settings);
    this.set({ ready: true, settings, wallet, place, recent });
  };

  readonly change = (patch: Partial<Settings> | ((latest: Settings) => Partial<Settings>)) => {
    const settings = { ...this.state.settings, ...(typeof patch === 'function' ? patch(this.state.settings) : patch) };
    this.set({ settings });
    void saveSettings(settings);
  };

  readonly setWallet = (wallet: Wallet) => {
    this.set({ wallet });
    void saveWallet(wallet);
  };

  readonly setPlace = (place: UserLocation | undefined) => {
    this.set({ place });
    void saveLocation(place);
  };

  readonly remember = async (r: Recent) => this.set({ recent: await addRecent(r) });
  /** What a comparison found, for the picture and price in the recents list. */
  readonly foundFor = async (r: Pick<Recent, 'query' | 'refTitle'>, found: Pick<Recent, 'image' | 'price' | 'site' | 'at'>) => this.set({ recent: await updateRecent(recentKey(r), found) });

  /** Forget one search, or all; the function it returns brings them back. */
  readonly forget = async (r?: Recent): Promise<() => void> => {
    const before = this.state.recent;
    this.set({ recent: r ? await removeRecent(recentKey(r)) : await clearRecent() });
    return () => void restoreRecent(before).then((recent) => this.set({ recent }));
  };
}
