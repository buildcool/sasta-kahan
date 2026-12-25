import { useState } from 'react';
import { offerApplies } from '../../core/effectivePrice.ts';
import type { Offer, ScoredListing, SiteResult, Wallet } from '../../core/types.ts';
import { useT } from '../../i18n.ts';
import { openUrl } from '../../native.ts';
import { compact, discountPct, keepaUrl, offerLogo, offerNotes, offerShort, payWith, reportUrl, rupees } from '../format.ts';
import { Item } from '../parts/controls.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Logo, hasLogo } from '../parts/Logo.tsx';
import { Sheet } from '../parts/Sheet.tsx';
import { Thumb } from '../parts/Thumb.tsx';
import { billOf, otherOptions } from '../../state/view.ts';

interface Props {
  r: SiteResult;
  wallet: Wallet;
  /** What was searched, for the report. */
  query: string;
  version: string;
  membershipName: (id: string) => string;
  onBuy: () => void;
  onCompare: (l: ScoredListing) => void;
  onCards: () => void;
  onClose: () => void;
}

/** Everything about one shop's price: the bill, the offers, other packs, and why it was matched. */
export function ShopSheet({ onClose, onBuy, r, ...rest }: Props) {
  const t = useT();
  return (
    <Sheet
      label={r.site.name}
      title={
        <span className="sheet-shop">
          <Logo id={r.site.id} name={r.site.name} size={34} />
          {r.site.name}
        </span>
      }
      onClose={onClose}
      foot={
        <button className={`btn wide ${r.best!.match === 'exact' ? 'gold' : ''}`} onClick={onBuy}>
          {t('cmp.buy', { shop: r.site.name })}
          <Icon name="arrow-square-out" size={20} />
        </button>
      }
    >
      {(close) => <ShopDetails r={r} close={close} {...rest} />}
    </Sheet>
  );
}

const OFFERS_SHOWN = 4;

export function ShopDetails({ r, wallet, query, version, membershipName, onCompare, onCards, close }: Omit<Props, 'onClose' | 'onBuy'> & { close: () => void }) {
  const t = useT();
  const [allOffers, setAllOffers] = useState(false);
  const b = r.best!;
  const e = b.effective;
  const eta = b.eta ?? r.site.eta;
  const offers = r.offers ?? [];
  const mine = offers.filter((o) => offerApplies(o, wallet));
  // The ones the user can use come first.
  const sorted = [...mine, ...offers.filter((o) => !mine.includes(o))];
  const others = otherOptions(r);
  const better = e?.anyOffer && e.any < e.mine ? e.anyOffer : undefined;
  const keepa = r.site.id === 'amazon' ? keepaUrl(b.url) : undefined;
  const report = reportUrl(r, query, version);
  const why = b.why;
  const compare = (l: ScoredListing) => {
    close();
    onCompare(l);
  };

  return (
    <>
      <div className="product">
        <Thumb src={b.image} size={84} />
        <div>
          <p className="product-name">{b.title}</p>
          <p className="shop-meta">
            {r.site.quick && eta && (
              <span className="fast">
                <Icon name="lightning-fill" size={13} />
                {eta}
              </span>
            )}
            {!!b.rating && (
              <span>
                <Icon name="star-fill" size={13} />
                {b.rating.toFixed(1)}
                {!!b.ratingCount && ` (${compact(b.ratingCount, t)})`}
              </span>
            )}
            {b.unitPrice && (
              <span>
                {rupees(b.unitPrice.value)}/{b.unitPrice.per}
              </span>
            )}
          </p>
        </div>
      </div>

      {b.match !== 'exact' && <Flag kind="warn" text={t(b.match === 'size' ? 'cmp.sizeNote' : 'cmp.similarNote')} />}
      {b.inStock === false && <Flag kind="bad" text={t('shop.oosNote')} />}
      {r.outlier && <Flag kind="warn" text={t('shop.tooLowNote')} />}
      {r.stale && <Flag kind="warn" text={t('shop.staleNote')} />}

      <BillTable b={b} />

      {better && (
        <button
          className="notice better"
          onClick={() => {
            close();
            onCards();
          }}
        >
          <OfferMark o={better} />
          <span className="txt">
            <b>{t('offer.better', { price: rupees(e!.any), who: payWith(better, t) })}</b>
            <br />
            {t('offer.betterAdd')}
          </span>
          <Icon name="caret-right-bold" size={14} />
        </button>
      )}
      {r.site.fees?.note && !!e?.fees && <p className="muted small fee-note">{r.site.fees.note}</p>}

      <div className="group links">
        <Item icon="list-magnifying-glass" title={t('shop.exact')} sub={t('shop.exactHint')} onClick={() => compare(b)} />
        {keepa && <Item icon="chart-line" title={t('shop.keepa')} href={keepa} />}
      </div>

      {sorted.length > 0 && (
        <>
          <h3 className="group-title">{t('shop.offers', { n: sorted.length })}</h3>
          <ul className="offers">
            {(allOffers ? sorted : sorted.slice(0, OFFERS_SHOWN)).map((o, i) => (
              <li key={i}>
                <OfferMark o={o} />
                <span className="txt">
                  <b>{offerShort(o, t)}</b>
                  {mine.includes(o) && <span className="tag save">{t('offer.yours')}</span>}
                  <span className="offer-notes">{offerNotes(o, t, membershipName).join(' · ')}</span>
                </span>
              </li>
            ))}
          </ul>
          {sorted.length > OFFERS_SHOWN && !allOffers && (
            <button className="textbtn" onClick={() => setAllOffers(true)}>
              {t('do.showAll', { n: sorted.length })}
            </button>
          )}
        </>
      )}

      {others.length > 0 && (
        <>
          <h3 className="group-title">{t('shop.others', { shop: r.site.name })}</h3>
          <div className="group">
            {others.map((l) => (
              <OptionRow key={l.url} l={l} onClick={() => compare(l)} />
            ))}
          </div>
        </>
      )}

      {why && (
        <>
          <h3 className="group-title">{t('why.title')}</h3>
          <ul className="why">
            {why.found.length > 0 && <Why ok text={t('why.found', { words: why.found.join(', ') })} />}
            {why.missing.length > 0 && <Why text={t('why.missing', { words: why.missing.join(', ') })} />}
            {why.size !== 'none' && <Why ok={why.size === 'same'} text={t(`why.size.${why.size}`)} />}
            {why.variant && <Why text={t('why.variant', { word: why.variant })} />}
          </ul>
        </>
      )}

      {report && (
        <button className="btn danger wide report" onClick={() => openUrl(report)}>
          <Icon name="flag" size={18} />
          {t('shop.report')}
        </button>
      )}
    </>
  );
}

/** Another listing: tap to compare exactly that one at every shop. */
export function OptionRow({ l, onClick }: { l: ScoredListing; onClick: () => void }) {
  const t = useT();
  return (
    <button className="item option" onClick={onClick}>
      <Thumb src={l.image} size={48} />
      <span className="txt">
        <span className="clip2">{l.title}</span>
        <span className="sub num">
          <b>{rupees(l.price)}</b>
          {l.unitPrice && ` · ${rupees(l.unitPrice.value)}/${l.unitPrice.per}`}
          {l.inStock === false && ` · ${t('shop.oos')}`}
        </span>
      </span>
      <Icon name="list-magnifying-glass" size={20} className="go" />
    </button>
  );
}

function BillTable({ b }: { b: ScoredListing }) {
  const t = useT();
  const bill = billOf(b);
  const off = discountPct(b.price, b.mrp);
  const offer = b.effective?.mineOffer;
  return (
    <dl className="bill">
      {off > 0 && (
        <div>
          <dt>{t('bill.mrp')}</dt>
          <dd>
            <s>{rupees(b.mrp!)}</s>
          </dd>
        </div>
      )}
      {bill.lines.map((l) => (
        <div key={l.kind}>
          <dt>
            {l.kind === 'price' ? t('bill.price') : l.kind === 'offer' && offer ? t('bill.offer', { offer: payWith(offer, t) }) : t(l.kind === 'coupon' ? 'bill.coupon' : 'bill.fees')}
            {l.kind === 'price' && off > 0 && <span className="tag save">{t('num.off', { n: off })}</span>}
          </dt>
          <dd>{l.kind === 'price' ? rupees(l.amount) : l.amount < 0 ? `− ${rupees(-l.amount)}` : `+ ${rupees(l.amount)}`}</dd>
        </div>
      ))}
      <div className="bill-total">
        <dt>{t('bill.total')}</dt>
        <dd>{rupees(bill.total)}</dd>
      </div>
      {bill.later > 0 && <p>{t('bill.later', { now: rupees(bill.total + bill.later), later: rupees(bill.later) })}</p>}
    </dl>
  );
}

function OfferMark({ o }: { o: Offer }) {
  const id = offerLogo(o);
  return id && hasLogo(id) ? (
    <Logo id={id} size={34} />
  ) : (
    <span className="offer-mark" aria-hidden="true">
      <Icon name={o.bank === 'coupon' ? 'tag-fill' : 'seal-percent-fill'} size={20} />
    </span>
  );
}

function Flag({ kind, text }: { kind: 'warn' | 'bad'; text: string }) {
  return (
    <p className={`notice ${kind}`}>
      <Icon name="warning-fill" size={18} />
      <span className="txt">{text}</span>
    </p>
  );
}

function Why({ ok = false, text }: { ok?: boolean; text: string }) {
  return (
    <li className={ok ? 'ok' : ''}>
      <Icon name={ok ? 'check-circle-fill' : 'warning-fill'} size={18} />
      {text}
    </li>
  );
}
