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
  untilRead,
  updateRecent,
  type Recent,
  type Settings,
} from '../storage.ts';
import { Store } from './store.ts';

/** A failed save has already told the user (onSaveFailed). */
const told = () => undefined;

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

  /** Changes made before the saved data was read: they go on top of it, never in place of it. */
  private early: (() => void)[] = [];

  readonly load = async () => {
    const [settings, wallet, place, recent] = await untilRead(() => Promise.all([loadSettings(), loadWallet(), loadLocation(), loadRecent()]));
    saveLook(settings);
    this.set({ ready: true, settings, wallet, place, recent });
    for (const change of this.early.splice(0)) change();
  };

  readonly change = (patch: Partial<Settings> | ((latest: Settings) => Partial<Settings>)) => {
    const settings = { ...this.state.settings, ...(typeof patch === 'function' ? patch(this.state.settings) : patch) };
    this.set({ settings });
    if (this.state.ready) saveSettings(settings).catch(told);
    else this.early.push(() => this.change(patch));
  };

  readonly setWallet = (wallet: Wallet) => {
    if (!this.state.ready) return; // made from an empty wallet, not from the user's (My cards isn't shown before)
    this.set({ wallet });
    saveWallet(wallet).catch(told);
  };

  readonly setPlace = (place: UserLocation | undefined) => {
    this.set({ place });
    if (this.state.ready) saveLocation(place).catch(told);
    else this.early.push(() => this.setPlace(place));
  };

  private keep = async (list: Promise<Recent[]>) => {
    try {
      this.set({ recent: await list });
    } catch {
      // not saved: the list stays as it was
    }
  };
  readonly remember = (r: Recent) => this.keep(addRecent(r));
  /** What a comparison found, for the picture and price in the recents list. */
  readonly foundFor = (r: Pick<Recent, 'query' | 'refTitle'>, found: Pick<Recent, 'image' | 'price' | 'site' | 'at'>) => this.keep(updateRecent(recentKey(r), found));

  /** Forget one search, or all; the function it returns brings them back. */
  readonly forget = async (r?: Recent): Promise<() => void> => {
    const before = this.state.recent;
    await this.keep(r ? removeRecent(recentKey(r)) : clearRecent());
    return () => void this.keep(restoreRecent(before));
  };
}
