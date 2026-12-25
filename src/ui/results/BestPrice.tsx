import type { SiteResult } from '../../core/types.ts';
import { useT } from '../../i18n.ts';
import { compact, discountPct, offerLogo, payWith, rupees } from '../format.ts';
import { Icon } from '../parts/Icon.tsx';
import { Logo, hasLogo } from '../parts/Logo.tsx';
import { billOf } from '../../state/view.ts';

interface Props {
  r: SiteResult;
  /** Shops are still answering: a cheaper one may come. */
  soFar: boolean;
  /** Saved against the costliest shop. */
  saves: number;
  /** No cards added yet: say what adding them does. */
  suggestCards: boolean;
  onBuy: () => void;
  onOpen: () => void;
  onCards: () => void;
}

/** The answer: the cheapest shop, what you pay there and why, and the button to go there. */
export function BestPrice({ r, soFar, saves, suggestCards, onBuy, onOpen, onCards }: Props) {
  const t = useT();
  const b = r.best!;
  const same = b.match === 'exact';
  const bill = billOf(b);
  const off = discountPct(b.price, b.mrp);
  const eta = b.eta ?? r.site.eta;
  const offer = b.effective?.mineOffer;

  return (
    <section className={`best ${same ? '' : 'unsure'}`} aria-label={same ? t('cmp.cheapest') : t('cmp.closest')}>
      <button className="best-top" onClick={onOpen}>
        <span className="best-main">
          <span className="best-label">
            {!same && <Icon name="warning-fill" size={16} />}
            {same ? t(soFar ? 'cmp.cheapestSoFar' : 'cmp.cheapest') : t('cmp.closest')}
          </span>
          <span className="best-price">{rupees(bill.total)}</span>
          <span className="best-shop">
            {t('cmp.on', { shop: r.site.name })}
            {r.site.quick && eta && (
              <span className="fast">
                <Icon name="lightning-fill" size={13} />
                {eta}
              </span>
            )}
          </span>
        </span>
        <Logo id={r.site.id} name={r.site.name} size={60} />
      </button>

      {!same && (
        <p className="best-warn">
          {b.title}
          <b>{t(b.match === 'size' ? 'cmp.sizeNote' : 'cmp.similarNote')}</b>
        </p>
      )}

      {(bill.lines.length > 1 || off > 0) && (
        <ul className="best-bill">
          <li>
            <span>{t('bill.price')}</span>
            <span className="num">
              {off > 0 && <s>{rupees(b.mrp!)}</s>} {rupees(b.price)}
              {off > 0 && <em>{t('num.off', { n: off })}</em>}
            </span>
          </li>
          {bill.lines.slice(1).map((l) => (
            <li key={l.kind}>
              <span>
                {l.kind === 'offer' && offer && offerLogo(offer) && hasLogo(offerLogo(offer)!) && <Logo id={offerLogo(offer)!} size={20} />}
                {l.kind === 'offer' && offer ? t('bill.offer', { offer: payWith(offer, t) }) : t(l.kind === 'coupon' ? 'bill.coupon' : 'bill.fees')}
              </span>
              <span className="num">{l.amount < 0 ? `− ${rupees(-l.amount)}` : `+ ${rupees(l.amount)}`}</span>
            </li>
          ))}
          {bill.later > 0 && <li className="best-later">{t('bill.later', { now: rupees(bill.total + bill.later), later: rupees(bill.later) })}</li>}
        </ul>
      )}

      {same && saves >= 1 && !soFar && (
        <p className="best-saves">
          <Icon name="seal-percent-fill" size={18} />
          {t('cmp.saves', { amount: rupees(saves) })}
        </p>
      )}

      <button className={`btn wide ${same ? 'gold' : ''}`} onClick={onBuy}>
        {t('cmp.buy', { shop: r.site.name })}
        <Icon name="arrow-square-out" size={20} />
      </button>

      {suggestCards && (
        <button className="best-cards" onClick={onCards}>
          <Icon name="credit-card" size={20} />
          <span>{t('cmp.addCards')}</span>
          <Icon name="caret-right-bold" size={14} />
        </button>
      )}
      {!!b.rating && <span className="sr">{t('shop.ratingA11y', { rating: b.rating.toFixed(1), n: compact(b.ratingCount ?? 0, t) })}</span>}
    </section>
  );
}

/** The same shape while no shop has answered yet, so nothing jumps when the first price arrives. */
export function BestPriceSkeleton() {
  return (
    <div className="best wait" aria-hidden="true">
      <div className="best-top">
        <span className="best-main">
          <span className="ghost" style={{ width: 96, height: 16 }} />
          <span className="ghost" style={{ width: 150, height: 44 }} />
          <span className="ghost" style={{ width: 120, height: 16 }} />
        </span>
        <span className="ghost" style={{ width: 60, height: 60, borderRadius: 16 }} />
      </div>
      <span className="ghost" style={{ height: 50, borderRadius: 16 }} />
    </div>
  );
}
