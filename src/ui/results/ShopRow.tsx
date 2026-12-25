import type { SiteResult } from '../../core/types.ts';
import { useT } from '../../i18n.ts';
import { compact, payWith, rupees } from '../format.ts';
import { Icon } from '../parts/Icon.tsx';
import { Logo } from '../parts/Logo.tsx';
import { billOf } from '../../state/view.ts';

/** One shop in the list: logo, name, what matters about it, and the price you pay in the end. Tap for everything else. */
export function ShopRow({ r, cheapest, onOpen }: { r: SiteResult; cheapest?: number; onOpen: () => void }) {
  const t = useT();
  const b = r.best!;
  const bill = billOf(b);
  const eta = b.eta ?? r.site.eta;
  const oos = b.inStock === false;
  const more = cheapest === undefined ? 0 : Math.round(bill.total - cheapest);
  const applied = [
    bill.lines.some((l) => l.kind === 'coupon') && t('shop.coupon'),
    b.effective?.mineOffer && bill.lines.some((l) => l.kind === 'offer') && payWith(b.effective.mineOffer, t),
  ].filter(Boolean);

  return (
    <button className={`shop ${oos || r.outlier ? 'dim' : ''} ${r.updating ? 'updating' : ''}`} data-flip={r.site.id} onClick={onOpen}>
      <Logo id={r.site.id} name={r.site.name} size={46} />
      <span className="shop-mid">
        <span className="shop-name">{r.site.name}</span>
        {b.match !== 'exact' && <span className="shop-title clip2">{b.title}</span>}
        <span className="shop-meta">
          {r.site.quick && eta && (
            <span className="fast">
              <Icon name="lightning-fill" size={12} />
              {eta}
            </span>
          )}
          {!!b.rating && (
            <span>
              <Icon name="star-fill" size={12} />
              {b.rating.toFixed(1)}
              {!!b.ratingCount && ` (${compact(b.ratingCount, t)})`}
            </span>
          )}
          {b.unitPrice && (
            <span>
              {rupees(b.unitPrice.value)}/{b.unitPrice.per}
            </span>
          )}
        </span>
        {applied.length > 0 && (
          <span className="shop-offer">
            <Icon name="tag-fill" size={13} />
            {t('shop.after', { what: applied.join(' + ') })}
          </span>
        )}
        {bill.lines.some((l) => l.kind === 'fees') && <span className="shop-fees">{t('shop.withFees', { fee: rupees(b.effective!.fees) })}</span>}
        {r.outlier && <span className="tag warn">{t('shop.tooLow')}</span>}
        {r.stale && <span className="tag warn">{t('shop.stale')}</span>}
      </span>
      <span className="shop-price">
        <b className="num">{rupees(bill.total)}</b>
        {oos ? (
          <span className="tag bad">{t('shop.oos')}</span>
        ) : r.updating ? (
          <span className="spin" role="img" aria-label={t('status.loading')} />
        ) : cheapest !== undefined && b.match === 'exact' && !r.outlier ? (
          more > 0 ? (
            <span className="num shop-more">{t('shop.more', { amount: rupees(more) })}</span>
          ) : (
            <span className="tag save">{t('cmp.cheapest')}</span>
          )
        ) : null}
      </span>
      <Icon name="caret-right-bold" size={14} className="go" />
    </button>
  );
}
