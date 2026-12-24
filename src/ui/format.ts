import { BANKS, COBRANDS, PAY_APPS } from '../core/offers.ts';
import type { Offer, ScoredListing, SiteResult } from '../core/types.ts';
import type { T } from '../i18n.ts';

import { rupees } from '../core/money.ts';

export { rupees };

/** % off the MRP. Above 90% the MRP is almost always wrong (a shop's placeholder or another item's), so none is shown. */
export function discountPct(price: number, mrp?: number): number {
  if (!mrp || mrp <= price) return 0;
  const pct = Math.round(((mrp - price) / mrp) * 100);
  return pct > 90 ? 0 : pct;
}

export const appName = (id: string) => PAY_APPS.find((a) => a.id === id)?.name ?? id.charAt(0).toUpperCase() + id.slice(1);

/** Who the offer is for: "HDFC Bank Credit", "Flipkart Axis", "CRED", "any UPI app". */
export function payWith(o: Offer, t: T): string {
  if (o.card) return COBRANDS.find((c) => c.id === o.card)?.name ?? o.card;
  if (o.bank === 'upi') return t('offer.upi');
  if (o.bank === 'rupay') return t('offer.rupay');
  if (o.bank === 'wallet') return o.app ? appName(o.app) : 'UPI';
  const bank = BANKS.find((b) => b.id === o.bank)?.name ?? o.bank.toUpperCase();
  return o.cardType === 'any' ? bank : `${bank} ${t(o.cardType === 'credit' ? 'offer.credit' : 'offer.debit')}`;
}

export function offerShort(o: Offer, t: T): string {
  const amount = o.kind === 'percent' ? `${o.value}%` : rupees(o.value);
  return `${amount} ${t(o.cashback ? 'offer.cashback' : 'offer.off')} · ${payWith(o, t)}`;
}

/** Fine print worth seeing before you count on an offer. */
export function offerNotes(o: Offer, t: T, membershipName: (id: string) => string): string[] {
  const notes: string[] = [];
  if (o.cap) notes.push(t('offer.max', { cap: rupees(o.cap) }));
  if (o.minOrder) notes.push(t('offer.min', { min: rupees(o.minOrder) }));
  if (o.emiOnly) notes.push(t('offer.emi'));
  if (o.newUser) notes.push(t('tag.newUser'));
  if (o.points) notes.push(t('tag.points'));
  if (o.upTo) notes.push(t('tag.upTo'));
  if (o.requires) notes.push(t('tag.needs', { what: membershipName(o.requires) }));
  if (o.source === 'config') notes.push(t('tag.config') + (o.verified ? ` · ${t('tag.verified', { date: shortDate(o.verified) })}` : ''));
  return notes;
}

/** The logo that stands for an offer, if we have one: the bank's, the payment app's, RuPay's. */
export const offerLogo = (o: Offer): string | undefined => (o.bank === 'wallet' ? o.app : o.bank === 'upi' || o.bank === 'coupon' ? undefined : o.bank);

/** 1204 → "1.2k", 250000 → "2.5 lakh". */
export function compact(n: number, t: T): string {
  const short = (x: number) => String(x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
  if (n >= 100_000) return t('num.lakh', { n: short(n / 100_000) });
  return n >= 1000 ? `${short(n / 1000)}k` : String(n);
}

// Made once: toLocaleDateString builds a new formatter for every date, which is slow in a list.
const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const DAY_YEAR = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
/** "24 Dec" for a moment, "24 Dec 2026" for a date written as text. */
export const shortDate = (d: string | number) => (typeof d === 'string' ? DAY_YEAR : DAY).format(new Date(d));

export function ago(ts: number, t: T, now = Date.now()): string {
  const min = Math.floor((now - ts) / 60000);
  if (min < 1) return t('ago.now');
  if (min < 60) return t('ago.min', { n: min });
  const h = Math.floor(min / 60);
  return h < 24 ? t('ago.hour', { n: h }) : t('ago.day', { n: Math.floor(h / 24) });
}

/** Why a shop has no price here, in words. */
export function statusText(r: SiteResult, t: T): string {
  const e = r.error ?? '';
  if (e.startsWith('paused:')) return t('status.paused', { n: Math.max(1, Math.ceil((Number(e.slice(7)) - Date.now()) / 60000)) });
  if (e === 'offline') return t('status.offline');
  if (e === 'timeout') return t('status.timeout');
  if (e === 'stopped') return t('status.stopped');
  if (e === 'empty-page') return t('status.emptyPage');
  if (e === 'needs-location') return t('status.needsLocation');
  if (e === 'app-only') return t('status.appOnly');
  if (e === 'browser-off') return t('status.browserOff');
  if (e === 'no-delivery') return t('status.noDelivery');
  if (r.status === 'nomatch') return t('status.nomatch', { n: r.listings.length });
  if (r.status === 'ok') return '';
  return t(`status.${r.status}`);
}

/** Amazon product id from a link, for Keepa's price history. */
export function keepaUrl(url: string): string | undefined {
  const asin = url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/)?.[1];
  return asin ? `https://keepa.com/#!product/10-${asin}` : undefined;
}

const REPO = import.meta.env.VITE_CONFIG_REPO as string | undefined;

/** Pre-filled GitHub issue for a wrong price (the user reviews it before sending). */
export function reportUrl(r: SiteResult, query: string, version: string): string | undefined {
  if (!REPO || !r.best) return undefined;
  const b: ScoredListing = r.best;
  const title = `Wrong price on ${r.site.name}: ${b.title.slice(0, 60)}`;
  const body = [
    `**Search:** ${query}`,
    `**Site:** ${r.site.name}`,
    `**App showed:** ${rupees(b.price)}${b.coupon ? ` (coupon ${rupees(b.coupon.price)})` : ''} · match: ${b.match} (${b.score.toFixed(2)})`,
    `**Listing:** ${b.title}`,
    `**Link:** ${b.url}`,
    `**App version:** ${version}`,
    '',
    '**What the site really shows / what is wrong:**',
    '',
  ].join('\n');
  return `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}&labels=wrong-price`;
}

/** WhatsApp-friendly summary of a comparison. */
export function summaryText(query: string, results: SiteResult[], t: T): string {
  // The same product first, cheapest first; a similar item or another size says so, so nobody takes it for this one.
  const pay = (r: SiteResult) => Math.min(r.best!.price, r.best!.effective?.mine ?? Infinity);
  const ok = results
    .filter((r) => r.best && r.best.match !== 'different' && !r.outlier)
    // In stock first: a friend shouldn't open the link to find it sold out.
    .sort(
      (a, b) =>
        Number(a.best!.inStock === false) - Number(b.best!.inStock === false) ||
        Number(a.best!.match !== 'exact') - Number(b.best!.match !== 'exact') ||
        pay(a) - pay(b),
    );
  const lines = ok.map((r) => {
    const b = r.best!;
    const e = b.effective;
    const eff = e && e.mine < b.price ? ` (${rupees(e.mine)}${e.mineOffer ? ` · ${payWith(e.mineOffer, t)}` : e.coupon ? ' · coupon' : ''})` : '';
    const note = b.match === 'exact' ? '' : ` [${t(b.match === 'size' ? 'match.size' : 'match.similar')}: ${b.title.slice(0, 60)}]`;
    const oos = b.inStock === false ? ` — ${t('shop.oos')}` : '';
    return `• ${r.site.name}: ${rupees(b.price)}${eff}${oos}${note}\n  ${b.url}`;
  });
  return `🛒 ${query}\n\n${lines.join('\n')}\n\nSastaKahan`;
}

/** A link as people read it: "flipkart.com/some-product…". */
export const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '');
