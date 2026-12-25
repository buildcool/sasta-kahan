import { COBRANDS } from '../../core/offers.ts';
import type { UserCard, Wallet } from '../../core/types.ts';

// Adding and removing cards and apps. Pure, so it can be tested.

export const cardKey = (c: UserCard) => `${c.bank}:${c.type}:${c.card ?? ''}`;
export const hasCard = (w: Wallet, c: UserCard) => w.cards.some((x) => cardKey(x) === cardKey(c));
export const toggleCard = (w: Wallet, c: UserCard): Wallet => ({ ...w, cards: hasCard(w, c) ? w.cards.filter((x) => cardKey(x) !== cardKey(c)) : [...w.cards, c] });

const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
export const toggleApp = (w: Wallet, id: string): Wallet => ({ ...w, apps: flip(w.apps, id) });
export const toggleMembership = (w: Wallet, id: string): Wallet => ({ ...w, memberships: flip(w.memberships, id) });

/** A shop's own card ("Flipkart Axis") as the card it is. */
export const cobrandCard = (id: string): UserCard => ({ bank: COBRANDS.find((c) => c.id === id)!.bank, type: 'credit', card: id });

/** The shop whose logo stands for a shop's own card; the bank's for the others (SBI Cashback, HDFC Millennia). */
const COBRAND_LOGO: Record<string, string> = {
  'amazon-pay-icici': 'amazon',
  'flipkart-axis': 'flipkart',
  'flipkart-sbi': 'flipkart',
  'myntra-kotak': 'myntra',
  'tata-neu-hdfc': 'tataneu',
  'tata-neu-plus-hdfc': 'tataneu',
  'swiggy-hdfc': 'swiggy',
  'airtel-axis': 'airtel',
  'nykaa-rbl': 'nykaa',
};
export const cobrandLogo = (id: string) => COBRAND_LOGO[id] ?? COBRANDS.find((c) => c.id === id)?.bank ?? id;

export const walletSize = (w: Wallet) => w.cards.length + w.apps.length + w.memberships.length;
