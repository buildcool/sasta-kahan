import { useRef, useState, type CSSProperties } from 'react';
import { offerApplies } from '../core/effectivePrice.ts';
import { totalPrice } from '../core/search.ts';
import type { ScoredListing, SiteResult, Wallet } from '../core/types.ts';
import { useT } from '../i18n.ts';
import { openInApp } from '../native.ts';
import { IconExternal } from './Icons.tsx';
import { discountPct, keepaUrl, offerNotes, offerShort, payWith, reportUrl, rupees, statusText } from './format.ts';

type SortBy = 'best' | 'list' | 'rating' | 'unit';

interface Props {
  results: SiteResult[];
  query: string;
  wallet: Wallet;
  version: string;
  membershipName: (id: string) => string;
  onCompareExact: (l: ScoredListing) => void;
  /** Open the delivery-location picker (quick-commerce sites need it). */
  onSetLocation?: () => void;
}

const finalPrice = (r: SiteResult) => r.best!.effective?.mine ?? r.best!.price;

export function Results({ results, query, wallet, version, membershipName, onCompareExact, onSetLocation }: Props) {
  const t = useT();
  const [sortBy, setSortBy] = useState<SortBy>('best');
  const [onlySame, setOnlySame] = useState(false);
  const [hideOos, setHideOos] = useState(false);
  const [onlyQuick, setOnlyQuick] = useState(false);

  const found = results.filter((r) => r.status === 'ok' && r.best);
  // The winner must be buyable and believable: in stock, not a suspiciously low outlier.
  const winner = found.find((r) => r.best!.inStock !== false && !r.outlier);
  const w = winner?.best;
  // Other sizes ("size") and lookalikes ("similar") differ in what you get, so no "you save" for them.
  const peers = w && w.match === 'exact' ? found.filter((r) => r.best!.match === 'exact' && r.best!.inStock !== false && !r.outlier) : [];
  // Savings count delivery and platform fees: ₹250 + ₹70 delivery isn't cheaper than ₹280 delivered free.
  const costliest = peers.length > 1 ? Math.max(...peers.map((r) => totalPrice(r.best!))) : undefined;
  const hasWallet = wallet.cards.length + wallet.apps.length + wallet.memberships.length > 0;

  const loading = results.filter((r) => r.status === 'loading').length;
  // While sites are still answering, cards keep their place and newcomers join at the bottom: re-sorting on every
  // answer moved the card under the user's finger. One sort when the last site answers (the Cheapest box is live).
  const order = useRef<string[]>([]);
  const ids = found.map((r) => r.site.id);
  order.current = loading > 0 ? [...order.current.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.current.includes(id))] : ids;
  const steady = loading > 0 ? [...found].sort((a, b) => order.current.indexOf(a.site.id) - order.current.indexOf(b.site.id)) : found;

  let shown = steady.filter((r) => (!onlySame || r.best!.match === 'exact') && (!hideOos || r.best!.inStock !== false) && (!onlyQuick || r.site.quick));
  if (sortBy === 'list') shown = [...shown].sort((a, b) => a.best!.price - b.best!.price);
  // Per 100 g / 100 ml etc.: only comparable within one unit, so the most common unit leads and the rest follow.
  const units = found.map((r) => r.best!.unitPrice?.per).filter((u): u is string => !!u);
  const unit = units.sort((a, b) => units.filter((u) => u === b).length - units.filter((u) => u === a).length)[0];
  const canUnit = !!unit && found.filter((r) => r.best!.unitPrice?.per === unit).length >= 2;
  if (sortBy === 'unit' && canUnit) {
    const per = (r: SiteResult) => (r.best!.unitPrice?.per === unit ? r.best!.unitPrice.value : Infinity);
    shown = [...shown].sort((a, b) => per(a) - per(b));
  }
  if (sortBy === 'rating') shown = [...shown].sort((a, b) => (b.best!.rating ?? 0) - (a.best!.rating ?? 0) || (b.best!.ratingCount ?? 0) - (a.best!.ratingCount ?? 0));
  const hidden = found.length - shown.length;

  const nomatch = results.filter((r) => r.status === 'nomatch');
  const rest = results.filter((r) => r.status !== 'ok' && r.status !== 'nomatch');
  const needLocation = rest.filter((r) => r.error === 'needs-location').map((r) => r.site.name);

  return (
    <div className="results">
      {w && winner && (
        <div className={`winner ${w.match === 'exact' ? '' : 'winner-similar'}`}>
          <div className="winner-label">{w.match === 'exact' ? t('res.cheapest') : t('res.cheapestSimilar')}</div>
          <div className="winner-row">
            <span className="winner-site">{winner.site.name}</span>
            <span className="winner-price">{rupees(finalPrice(winner))}</span>
          </div>
          {w.effective?.coupon && <div className="winner-sub">{t('res.afterCoupon', { price: rupees(w.price) })}</div>}
          {w.effective?.mineOffer && w.effective.mine < w.effective.base && (
            <div className="winner-sub">{t('res.afterOffer', { price: rupees(w.effective.base), offer: payWith(w.effective.mineOffer, t) })}</div>
          )}
          {!!w.effective?.mineLater && (
            <div className="winner-sub">{t('res.later', { now: rupees(w.effective.mine + w.effective.mineLater), later: rupees(w.effective.mineLater) })}</div>
          )}
          {!!w.effective?.fees && <div className="winner-sub">{t('res.fees', { fee: rupees(w.effective.fees) })}</div>}
          {costliest !== undefined && costliest > totalPrice(w) && (
            <div className="winner-sub">{t('res.saves', { amount: rupees(costliest - totalPrice(w)) })}</div>
          )}
          {!hasWallet && <div className="winner-hint">{t('res.addCards')}</div>}
          <button className="buy" onClick={() => openInApp(w.url, winner.site.app)}>
            {t('res.buyOn', { site: winner.site.name })} <IconExternal size={16} />
          </button>
        </div>
      )}

      <Glance found={found} winner={winner} />

      {found.length > 1 && (
        <div className="controls">
          <label className="sort">
            {t('res.sort')}
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
              <option value="best">{t('sort.best')}</option>
              <option value="list">{t('sort.list')}</option>
              <option value="rating">{t('sort.rating')}</option>
              {canUnit && <option value="unit">{t('sort.unit', { unit })}</option>}
            </select>
          </label>
          <button className={`chip small ${onlySame ? 'on' : ''}`} onClick={() => setOnlySame(!onlySame)}>
            {t('res.onlySame')}
          </button>
          {found.some((r) => r.best!.inStock === false) && (
            <button className={`chip small ${hideOos ? 'on' : ''}`} onClick={() => setHideOos(!hideOos)}>
              {t('res.hideOos')}
            </button>
          )}
          {found.some((r) => r.site.quick) && found.some((r) => !r.site.quick) && (
            <button className={`chip small ${onlyQuick ? 'on' : ''}`} onClick={() => setOnlyQuick(!onlyQuick)}>
              {t('res.quickOnly')}
            </button>
          )}
        </div>
      )}

      {shown.map((r) => (
        <SiteCard
          key={r.site.id}
          r={r}
          isWinner={r === winner}
          query={query}
          wallet={wallet}
          version={version}
          membershipName={membershipName}
          onCompareExact={onCompareExact}
        />
      ))}
      {hidden > 0 && <div className="muted small center">{t('res.hidden', { n: hidden })}</div>}

      {loading > 0 && found.length === 0 && (
        <div aria-label={t('res.checking', { n: loading })}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="card skel" style={{ '--i': i } as CSSProperties}>
              <div className="skel-line w30" />
              <div className="card-body">
                <div className="thumb skel-box" />
                <div className="card-info">
                  <div className="skel-line" />
                  <div className="skel-line w60" />
                  <div className="skel-line w40 tall" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {loading === 0 && found.length === 0 && results.length > 0 && (
        <div className="no-results">
          <div className="no-results-title">{t('res.noneTitle')}</div>
          <div className="muted small">{t('res.noneHint')}</div>
        </div>
      )}

      {nomatch.length > 0 && (
        <div className="manual">
          <div className="manual-title">{t('res.noMatchTitle')}</div>
          {nomatch.map((r) => (
            <NoMatchRow key={r.site.id} r={r} onCompareExact={onCompareExact} />
          ))}
        </div>
      )}

      {rest.length > 0 && (
        <div className="manual">
          <div className="manual-title">{t('res.manualTitle')}</div>
          {needLocation.length > 0 && onSetLocation && (
            <div className="need-loc">
              <span>{t('res.needLocation', { sites: needLocation.join(', ') })}</span>
              <button className="pill" onClick={onSetLocation}>
                {t('res.setLocation')}
              </button>
            </div>
          )}
          {rest
            // The box above already names the sites waiting for a location; one row each only repeated it.
            .filter((r) => !(r.error === 'needs-location' && onSetLocation))
            .map((r) => (
              <a key={r.site.id} className={`manual-row status-${r.status}`} href={r.manualUrl} target="_blank" rel="noreferrer">
                <span className="site-dot" data-site={r.site.id}>
                  {r.site.name[0]}
                </span>
                <span className="manual-name">{r.site.name}</span>
                <span className="manual-status">{statusText(r, t)}</span>
                <span className="manual-go">{t('res.open')}</span>
              </a>
            ))}
        </div>
      )}

      {found.length > 0 && <p className="fineprint">{t('res.fineprint')}</p>}
    </div>
  );
}

function NoMatchRow({ r, onCompareExact }: { r: SiteResult; onCompareExact: (l: ScoredListing) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const closest = [...r.listings].sort((a, b) => b.score - a.score).slice(0, 3);
  return (
    <div className="manual-row column">
      <div className="row">
        <span className="site-dot" data-site={r.site.id}>
          {r.site.name[0]}
        </span>
        <span className="manual-name">{r.site.name}</span>
        <span className="manual-status">{statusText(r, t)}</span>
        {closest.length > 0 && (
          <button className="link" onClick={() => setOpen(!open)}>
            {open ? t('card.hide') : t('res.show')}
          </button>
        )}
        <a className="manual-go" href={r.manualUrl} target="_blank" rel="noreferrer">
          {t('res.open')}
        </a>
      </div>
      {open &&
        closest.map((l) => (
          <div key={l.url} className="other">
            <a href={l.url} target="_blank" rel="noreferrer" className="other-title">
              {l.title}
            </a>
            <div className="other-row">
              <span>{rupees(l.price)}</span>
              <button className="link" onClick={() => onCompareExact(l)}>
                {t('card.compareThis')}
              </button>
            </div>
          </div>
        ))}
    </div>
  );
}

interface CardProps {
  r: SiteResult;
  isWinner: boolean;
  query: string;
  wallet: Wallet;
  version: string;
  membershipName: (id: string) => string;
  onCompareExact: (l: ScoredListing) => void;
}

function SiteCard({ r, isWinner, query, wallet, version, membershipName, onCompareExact }: CardProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const b = r.best!;
  const eff = b.effective;
  const off = discountPct(b.price, b.mrp);
  const others = r.listings
    .filter((l) => l.match !== 'different' && l.url !== b.url)
    .sort((x, y) => y.score - x.score || x.price - y.price)
    .slice(0, 6);
  const offers = r.offers ?? [];
  const keepa = r.site.id === 'amazon' ? keepaUrl(b.url) : undefined;
  const report = reportUrl(r, query, version);
  const why = b.why;
  const moreLabel = [offers.length ? t('card.offers', { n: offers.length }) : '', others.length ? t('card.options', { n: others.length }) : '', why ? t('card.why') : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <div id={`card-${r.site.id}`} className={`card ${isWinner ? 'card-best' : ''} ${b.inStock === false || r.outlier ? 'card-dim' : ''}`}>
      <div className="card-head">
        <span className="site-dot" data-site={r.site.id}>
          {r.site.name[0]}
        </span>
        <span className="card-site">{r.site.name}</span>
        {b.match !== 'exact' && <span className={`badge badge-${b.match}`}>{t(`match.${b.match}` as 'match.similar')}</span>}
        {r.site.quick && (b.eta ?? r.site.eta) && <span className="badge badge-quick">{t('badge.quick', { eta: b.eta ?? r.site.eta! })}</span>}
        {b.inStock === false && <span className="badge badge-bad">{t('badge.oos')}</span>}
        {r.outlier && <span className="badge badge-bad">{t('badge.outlier')}</span>}
        {isWinner && <span className="badge badge-best">{t('badge.cheapest')}</span>}
      </div>

      <a className="card-body" href={b.url} target="_blank" rel="noreferrer">
        <Thumb src={b.image} letter={r.site.name[0]} />
        <div className="card-info">
          <div className="card-title">{b.title}</div>
          <div className="price-row">
            <span className="price">{rupees(b.price)}</span>
            {b.mrp && off > 0 && <span className="mrp">{rupees(b.mrp)}</span>}
            {off > 0 && <span className="off">{t('card.off', { n: off })}</span>}
          </div>
          {b.coupon && (
            <div className="coupon" title={b.coupon.text}>
              🏷 {t('card.coupon', { price: rupees(b.coupon.price) })}
            </div>
          )}
          {b.unitPrice && (
            <div className="unit">
              {rupees(b.unitPrice.value)} / {b.unitPrice.per}
            </div>
          )}
          {b.rating ? (
            <div className="rating">
              ★ {b.rating.toFixed(1)}
              {b.ratingCount ? ` · ${t('card.ratings', { n: b.ratingCount.toLocaleString('en-IN') })}` : ''}
            </div>
          ) : null}
        </div>
      </a>

      {eff && eff.mineOffer && eff.mine < eff.base && (
        <div className="eff eff-mine">
          <b>{rupees(eff.mine)}</b> {t('card.withYour', { offer: offerShort(eff.mineOffer, t) })}
          {eff.mineLater > 0 && <div className="small muted">{t('res.later', { now: rupees(eff.mine + eff.mineLater), later: rupees(eff.mineLater) })}</div>}
        </div>
      )}
      {eff && eff.anyOffer && eff.any < eff.mine && <div className="eff eff-any">{t('card.withAny', { price: rupees(eff.any), offer: offerShort(eff.anyOffer, t) })}</div>}
      {eff && eff.fees > 0 && (
        <div className="eff eff-any" title={r.site.fees?.note}>
          {t('res.fees', { fee: rupees(eff.fees) })}
        </div>
      )}

      {moreLabel && (
        <button className="more" onClick={() => setOpen(!open)}>
          {open ? t('card.hide') : moreLabel}
        </button>
      )}

      {open && (
        <div className="expand">
          {why && (
            <div className="why">
              {why.found.length > 0 && <div>✓ {t('why.found', { words: why.found.join(', ') })}</div>}
              {why.missing.length > 0 && <div>✗ {t('why.missing', { words: why.missing.join(', ') })}</div>}
              {why.size !== 'none' && (
                <div>
                  {why.size === 'same' ? '✓' : '⚠'} {t(`why.size.${why.size}` as 'why.size.same')}
                </div>
              )}
              {why.variant && <div>⚠ {t('why.variant', { word: why.variant })}</div>}
            </div>
          )}
          {offers.length > 0 && (
            <ul className="offer-list">
              {offers.map((o, i) => (
                <li key={i}>
                  <b>{offerShort(o, t)}</b>
                  {offerApplies(o, wallet) && <span className="tag tag-good">{t('card.yours')}</span>}
                  {offerNotes(o, t, membershipName).map((n) => (
                    <span key={n} className="tag">
                      {n}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {r.site.fees?.note && <div className="small muted">{r.site.fees.note}</div>}
          {others.map((l) => (
            <div key={l.url} className="other">
              <a href={l.url} target="_blank" rel="noreferrer" className="other-title">
                {l.title}
              </a>
              <div className="other-row">
                <span>{rupees(l.price)}</span>
                {l.unitPrice && (
                  <span className="unit">
                    {rupees(l.unitPrice.value)}/{l.unitPrice.per}
                  </span>
                )}
                <button className="link" onClick={() => onCompareExact(l)}>
                  {t('card.compareThis')}
                </button>
              </div>
            </div>
          ))}
          <div className="card-actions">
            {keepa && (
              <a className="link" href={keepa} target="_blank" rel="noreferrer">
                {t('card.history')}
              </a>
            )}
            {report && (
              <a className="link danger" href={report} target="_blank" rel="noreferrer">
                {t('card.report')}
              </a>
            )}
          </div>
        </div>
      )}

      <div className="card-actions">
        <button className="link" onClick={() => onCompareExact(b)}>
          {t('card.exact')}
        </button>
        <button className="link" onClick={() => openInApp(b.url, r.site.app)}>
          {t('card.openApp')}
        </button>
      </div>
    </div>
  );
}

/** Product picture; the site's letter when there is none or it doesn't load. */
function Thumb({ src, letter }: { src?: string; letter: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <div className="thumb thumb-empty">{letter}</div>;
  return <img className="thumb" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

/** Every buyable price as a bar, cheapest first: the whole comparison at a glance. */
function Glance({ found, winner }: { found: SiteResult[]; winner?: SiteResult }) {
  const t = useT();
  // Only the same product: bars for other sizes or look-alikes would compare different things.
  if (!winner || winner.best!.match !== 'exact') return null;
  // What you pay in the end, fees included — the same order the Cheapest card uses.
  const rows = found
    .filter((r) => r.best!.inStock !== false && !r.outlier && r.best!.match === 'exact')
    .map((r) => ({ r, price: totalPrice(r.best!) }))
    .sort((a, b) => a.price - b.price || (a.r === winner ? -1 : b.r === winner ? 1 : 0))
    .slice(0, 8);
  if (rows.length < 2) return null;
  const max = rows.at(-1)!.price;
  const min = rows[0].price;
  return (
    <div className="glance">
      <div className="glance-title">{t('res.glance', { n: rows.length })}</div>
      {rows.map(({ r, price }, i) => (
        <button
          key={r.site.id}
          className={`glance-row ${i === 0 ? 'best' : ''}`}
          onClick={() => document.getElementById(`card-${r.site.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
        >
          <span className="glance-site">{r.site.name}</span>
          <span className="glance-track">
            <span className="glance-bar" style={{ width: `${Math.max(8, (price / max) * 100)}%` }} />
          </span>
          <span className="glance-price">{rupees(price)}</span>
          <span className="glance-diff">{i === 0 ? '' : `+${rupees(price - min)}`}</span>
        </button>
      ))}
    </div>
  );
}
