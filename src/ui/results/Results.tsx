import { useLayoutEffect, useRef, useState } from 'react';
import type { ScoredListing, SiteResult, Wallet } from '../../core/types.ts';
import { useT } from '../../i18n.ts';
import { openInApp } from '../../native.ts';
import type { Comparison } from '../../state/compare.ts';
import { ago, rupees, shortUrl, statusText } from '../format.ts';
import { Empty, Item, Segmented } from '../parts/controls.tsx';
import { useFlip, useNow, useVisible } from '../parts/hooks.ts';
import { Icon } from '../parts/Icon.tsx';
import { Logo, LogoStack, Logos } from '../parts/Logo.tsx';
import { Sheet } from '../parts/Sheet.tsx';
import { Thumb } from '../parts/Thumb.tsx';
import { BestPrice, BestPriceSkeleton } from './BestPrice.tsx';
import { CompareChart } from './CompareChart.tsx';
import { ShopRow } from './ShopRow.tsx';
import { OptionRow, ShopSheet } from './ShopSheet.tsx';
import { closest, commonUnit, groupRows, pays, viewOf, type Filters, type ResultsView, type SortBy } from '../../state/view.ts';

export interface ResultsProps {
  c: Comparison;
  wallet: Wallet;
  version: string;
  /** On the watchlist already. */
  watched: boolean;
  canScan: boolean;
  membershipName: (id: string) => string;
  onBack: () => void;
  /** Open the search screen, starting from this text. */
  onSearch: (start: string) => void;
  onStop: () => void;
  onRefresh: () => void;
  onRetry: (siteIds: string[]) => void;
  onRetryAll: () => void;
  onWatch: () => void;
  onShare: () => void;
  onCompare: (l: ScoredListing) => void;
  onPlace: () => void;
  onCards: () => void;
  onScan: () => void;
}

/** The comparison page. Its content restarts with every new comparison; the top bar stays. */
export function Results(p: ResultsProps) {
  const t = useT();
  const { c } = p;
  const searching = c.phase === 'searching';
  const view = viewOf(c.results);
  const found = view.found.length > 0;
  // While reading there is no text to change yet; a product (not typed words) starts the box empty.
  const typed = c.ref?.mode === 'query' || c.phase === 'failed' ? c.label : '';

  return (
    <>
      <div className="bar">
        <button className="icon-btn" aria-label={t('a11y.back')} onClick={p.onBack}>
          <Icon name="arrow-left" />
        </button>
        <button className="pill" onClick={() => p.onSearch(typed)}>
          <Icon name="magnifying-glass" size={18} />
          <span className="sr">{t('cmp.change')}:</span>
          <span className="clip1">{c.label || (c.phase === 'reading' ? t(c.reading === 'barcode' ? 'cmp.readingCode' : 'cmp.reading') : shortUrl(c.text))}</span>
        </button>
        {found && (
          <>
            <button className="icon-btn" aria-label={t(p.watched ? 'cmp.watching' : 'cmp.watch')} aria-pressed={p.watched} onClick={p.onWatch}>
              <Icon name={p.watched ? 'bell-ringing-fill' : 'bell'} />
            </button>
            <button className="icon-btn" aria-label={t('cmp.share')} onClick={p.onShare}>
              <Icon name="share-network" />
            </button>
          </>
        )}
      </div>
      <div className={`progress ${searching || c.phase === 'reading' ? '' : 'done'}`} aria-hidden="true">
        <span style={{ transform: `scaleX(${searching ? Math.max(0.06, view.answered / Math.max(1, view.asked)) : c.phase === 'reading' ? 0.03 : 1})` }} />
      </div>
      {c.phase === 'reading' ? <Reading c={c} onStop={p.onStop} /> : c.phase === 'failed' ? <Failed {...p} /> : <Found key={c.id} view={view} {...p} />}
    </>
  );
}

function Reading({ c, onStop }: { c: Comparison; onStop: () => void }) {
  const t = useT();
  return (
    <div className="scroll">
      <div className="reading" role="status">
        <Thumb size={132} src={c.image} />
        <span className="spin big" />
        <h2>{t(c.reading === 'barcode' ? 'cmp.readingCode' : 'cmp.reading')}</h2>
        <p className="muted clip1">{shortUrl(c.detail ?? c.text)}</p>
        <button className="btn soft" onClick={onStop}>
          {t('do.cancel')}
        </button>
      </div>
    </div>
  );
}

function Failed({ c, canScan, onSearch, onRetryAll, onScan }: ResultsProps) {
  const t = useT();
  const type = (
    <button className="btn" onClick={() => onSearch('')}>
      {t('fail.type')}
    </button>
  );
  const again = (
    <button className="btn" onClick={onRetryAll}>
      {t('do.retry')}
    </button>
  );
  return (
    <div className="scroll">
      {c.problem === 'offline' ? (
        <Empty art="satellite" title={t('fail.offline')} text={t('fail.offlineText')}>
          {again}
        </Empty>
      ) : c.problem === 'no-title' ? (
        <Empty art="magnifier" title={t('fail.link')} text={t('fail.linkText')}>
          {type}
        </Empty>
      ) : c.problem === 'barcode' ? (
        <Empty art="box" title={t('fail.code')} text={t('fail.codeText', { code: c.detail ?? c.text })}>
          {type}
          {canScan && (
            <button className="btn soft" onClick={onScan}>
              {t('fail.scanAgain')}
            </button>
          )}
        </Empty>
      ) : (
        <Empty art="wrench" title={t('fail.other')} text={t('fail.otherText', { msg: c.detail ?? '' })}>
          {again}
        </Empty>
      )}
    </div>
  );
}

const NO_FILTERS: Filters = { same: false, stock: false, quick: false };
/** Where each comparison was scrolled to, so Back returns to the same place. */
const scrolled = new Map<number, number>();

/** While shops are still answering, rows keep their place and newcomers join below; one sort when all are in. */
function useSteady(found: SiteResult[], searching: boolean): SiteResult[] {
  const order = useRef<string[]>([]);
  const ids = found.map((r) => r.site.id);
  order.current = searching ? [...order.current.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.current.includes(id))] : ids;
  if (!searching) return found;
  return [...found].sort((a, b) => order.current.indexOf(a.site.id) - order.current.indexOf(b.site.id));
}

/** The product's picture and name: the first ones found stay, so the header doesn't flicker as shops answer. */
function useProduct(c: Comparison, view: ResultsView): { image?: string; title: string } {
  const first = useRef<{ image?: string; title?: string }>({});
  const same = view.found.filter((r) => r.best!.match === 'exact');
  first.current.image ??= c.image ?? (same.find((r) => r.best!.image) ?? view.found.find((r) => r.best!.image))?.best!.image;
  if (c.ref?.mode === 'query') first.current.title ??= same[0]?.best!.title;
  return { image: first.current.image, title: first.current.title ?? c.label };
}

function Found({ c, view, wallet, version, membershipName, onStop, onRefresh, onRetry, onWatch, watched, onCompare, onPlace, onCards, onSearch }: ResultsProps & { view: ResultsView }) {
  const t = useT();
  const now = useNow();
  const scroll = useRef<HTMLDivElement>(null);
  const best = useRef<HTMLDivElement>(null);
  const list = useFlip<HTMLDivElement>();
  const [show, setShow] = useState<'list' | 'chart'>('list');
  const [sortBy, setSortBy] = useState<SortBy>('best');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sorting, setSorting] = useState(false);
  const [open, setOpen] = useState<string>();
  const searching = c.phase === 'searching';
  const { winner } = view;
  const product = useProduct(c, view);
  const steady = useSteady(view.found, searching);
  const unit = commonUnit(view.found);
  const groups = groupRows(steady, sortBy, filters, unit);
  const shown = groups.reduce((n, g) => n + g.rows.length, 0);
  const cheapest = winner?.best!.match === 'exact' ? pays(winner) : undefined;
  const canChart = view.buyable.length > 1;
  const chart = show === 'chart' && canChart;
  const opened = open ? view.found.find((r) => r.site.id === open) : undefined;
  const cardSeen = useVisible(best, scroll, winner?.site.id);
  const noCards = !wallet.cards.length && !wallet.apps.length;
  const buy = (r: SiteResult) => openInApp(r.best!.url, r.site.app);

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scrolled.get(c.id) ?? 0;
  }, [c.id]);

  return (
    <>
      <div className="scroll" ref={scroll} onScroll={(e) => scrolled.set(c.id, e.currentTarget.scrollTop)}>
        <div className="body">
          <div className="product head-product">
            <Thumb src={product.image} size={72} />
            <h1 className="product-name clip2">{product.title}</h1>
          </div>
          <Status c={c} view={view} now={now} onStop={onStop} onRefresh={onRefresh} />
          <p className="sr" role="status">
            {!searching && winner ? t('cmp.done', { shop: winner.site.name, price: rupees(pays(winner)) }) : ''}
          </p>

          <div ref={best}>
            {winner ? (
              <BestPrice r={winner} soFar={searching || !!c.stopped} saves={view.saves} suggestCards={noCards} onBuy={() => buy(winner)} onOpen={() => setOpen(winner.site.id)} onCards={onCards} />
            ) : view.found.length > 0 ? (
              !searching && <SoldOut watched={watched} onWatch={onWatch} />
            ) : searching ? (
              <>
                <BestPriceSkeleton />
                <WaitingGrid rows={c.results} />
              </>
            ) : (
              <NothingFound c={c} view={view} onSearch={onSearch} onRetry={onRetry} />
            )}
          </div>

          {view.found.length > 0 && (
            <section className="section prices" aria-labelledby="prices-title">
              <div className="section-head">
                <h2 id="prices-title">{t('cmp.all')}</h2>
                {canChart && (
                  <Segmented
                    label={t('cmp.view')}
                    value={show}
                    onChange={setShow}
                    options={[
                      { id: 'list', aria: t('cmp.list'), label: <Icon name="list-bullets-bold" size={20} /> },
                      { id: 'chart', aria: t('cmp.chart'), label: <Icon name="chart-bar-bold" size={20} /> },
                    ]}
                  />
                )}
              </div>

              {chart ? (
                <CompareChart rows={view.buyable} onOpen={setOpen} />
              ) : (
                <>
                  {view.found.length > 1 && (
                    <div className="chips slide">
                      <button className={`chip ${sortBy === 'best' ? '' : 'on'}`} onClick={() => setSorting(true)}>
                        <Icon name="arrows-down-up-bold" size={16} />
                        {sortBy === 'unit' ? t('sort.unit', { unit: unit ?? '' }) : t(`sort.${sortBy}`)}
                        <Icon name="caret-down-bold" size={12} />
                      </button>
                      <FilterChip on={filters.same} label={t('filter.same')} onClick={() => setFilters({ ...filters, same: !filters.same })} />
                      {(filters.stock || view.found.some((r) => r.best!.inStock === false)) && (
                        <FilterChip on={filters.stock} label={t('filter.stock')} onClick={() => setFilters({ ...filters, stock: !filters.stock })} />
                      )}
                      {(filters.quick || (view.found.some((r) => r.site.quick) && view.found.some((r) => !r.site.quick))) && (
                        <FilterChip on={filters.quick} label={t('filter.quick')} bolt onClick={() => setFilters({ ...filters, quick: !filters.quick })} />
                      )}
                    </div>
                  )}
                  <div ref={list}>
                    {groups.map((g) => (
                      <div key={g.id} className="shops">
                        {g.id !== 'same' && <h3 className="group-title">{t(g.id === 'size' ? 'cmp.sizes' : 'cmp.similar')}</h3>}
                        <div className="group">
                          {g.rows.map((r) => (
                            <ShopRow key={r.site.id} r={r} cheapest={cheapest} onOpen={() => setOpen(r.site.id)} />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  {shown < view.found.length && (
                    <p className="hidden-note">
                      {t('filter.hidden', { n: view.found.length - shown })}
                      <button className="textbtn" onClick={() => setFilters(NO_FILTERS)}>
                        {t('filter.clear')}
                      </button>
                    </p>
                  )}
                </>
              )}
            </section>
          )}

          {searching && view.found.length > 0 && view.waiting.some((r) => r.status === 'loading') && <StillWaiting rows={view.waiting.filter((r) => r.status === 'loading')} />}
          {view.needPlace.length > 0 && <NeedPlace rows={view.needPlace} onPlace={onPlace} />}
          {view.failed.length > 0 && (view.found.length > 0 || searching) && <CouldNotCheck rows={view.failed} onRetry={onRetry} />}
          {!searching && view.none.length > 0 && <DontHave rows={view.none} open={view.found.length === 0} onCompare={onCompare} />}
          {!searching && view.self.length > 0 && <LookYourself rows={view.self} />}
          {view.found.length > 0 && !searching && <p className="fine">{t('cmp.fine')}</p>}
        </div>
      </div>

      {winner && !cardSeen && (
        <div className="buybar">
          <button className="buybar-info" onClick={() => setOpen(winner.site.id)}>
            <Logo id={winner.site.id} name={winner.site.name} size={40} />
            <span>
              <b className="num">{rupees(pays(winner))}</b>
              <span className="clip1">{t('cmp.on', { shop: winner.site.name })}</span>
            </span>
          </button>
          <button className={`btn ${winner.best!.match === 'exact' ? 'gold' : ''}`} onClick={() => buy(winner)}>
            {t('cmp.buyShort')}
            <Icon name="arrow-square-out" size={18} />
          </button>
        </div>
      )}

      {opened && (
        <ShopSheet
          r={opened}
          wallet={wallet}
          query={c.label}
          version={version}
          membershipName={membershipName}
          onBuy={() => buy(opened)}
          onCompare={onCompare}
          onCards={onCards}
          onClose={() => setOpen(undefined)}
        />
      )}
      {sorting && <SortSheet value={sortBy} unit={unit} rated={view.found.some((r) => r.best!.rating)} onChange={setSortBy} onClose={() => setSorting(false)} />}
    </>
  );
}

/** One line that says where the check stands, with Stop or Refresh. Same height before and after, so nothing jumps. */
function Status({ c, view, now, onStop, onRefresh }: { c: Comparison; view: ResultsView; now: number; onStop: () => void; onRefresh: () => void }) {
  const t = useT();
  const searching = c.phase === 'searching';
  const have = view.found.filter((r) => r.best!.match === 'exact');
  const waiting = view.waiting.map((r) => r.site);
  const main = searching ? t(c.refreshing ? 'cmp.updating' : 'cmp.checking', { n: view.asked }) : have.length ? t('cmp.have', { n: have.length, total: view.asked }) : t('cmp.haveNone', { total: view.asked });
  const sub = searching
    ? waiting.length && waiting.length <= 3 && view.answered
      ? t('cmp.waiting', { shops: waiting.map((s) => s.name).join(', ') })
      : t('cmp.answered', { n: view.answered })
    : c.stopped
      ? t('cmp.stopped')
      : view.checkedAt
        ? t('cmp.checked', { ago: ago(view.checkedAt, t, now) })
        : '';
  return (
    <div className="status">
      <LogoStack shops={searching ? waiting : have.map((r) => r.site)} max={3} />
      <span className="txt">
        <b className="clip2">{main}</b>
        <span className="clip1">{sub}</span>
      </span>
      {searching ? (
        <button className="btn soft sm" onClick={onStop}>
          <Icon name="stop-fill" size={14} />
          {t('cmp.stop')}
        </button>
      ) : (
        <button className="icon-btn" aria-label={t('cmp.refresh')} onClick={onRefresh}>
          <Icon name="arrow-clockwise-bold" size={20} />
        </button>
      )}
    </div>
  );
}

function FilterChip({ on, label, bolt, onClick }: { on: boolean; label: string; bolt?: boolean; onClick: () => void }) {
  return (
    <button className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>
      {on ? <Icon name="check-bold" size={14} /> : bolt && <Icon name="lightning-fill" size={14} />}
      {label}
    </button>
  );
}

function SortSheet({ value, unit, rated, onChange, onClose }: { value: SortBy; unit?: string; rated: boolean; onChange: (s: SortBy) => void; onClose: () => void }) {
  const t = useT();
  const options: { id: SortBy; title: string; sub: string }[] = [
    { id: 'best', title: t('sort.best'), sub: t('sort.bestHint') },
    { id: 'list', title: t('sort.list'), sub: t('sort.listHint') },
    ...(unit ? [{ id: 'unit' as const, title: t('sort.unit', { unit }), sub: t('sort.unitHint') }] : []),
    ...(rated ? [{ id: 'rating' as const, title: t('sort.rating'), sub: t('sort.ratingHint') }] : []),
  ];
  return (
    <Sheet title={t('sort.title')} onClose={onClose}>
      {(close) => (
        <div role="radiogroup" aria-label={t('sort.title')} className="group">
          {options.map((o) => (
            <button
              key={o.id}
              className="item"
              role="radio"
              aria-checked={o.id === value}
              onClick={() => {
                onChange(o.id);
                close();
              }}
            >
              <span className="txt">
                <span className="ttl">{o.title}</span>
                <span className="sub">{o.sub}</span>
              </span>
              {o.id === value && <Icon name="check-bold" size={20} />}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/** Before the first price: every shop we ask, by logo. Those that answered without it fade. */
function WaitingGrid({ rows }: { rows: SiteResult[] }) {
  return (
    <div className="wait-grid" aria-hidden="true">
      {rows
        .filter((r) => r.status !== 'manual')
        .map((r) => (
          <span key={r.site.id} className={r.status === 'loading' ? 'busy' : 'no'}>
            <Logo id={r.site.id} name={r.site.name} size={46} />
            <span>{r.site.name}</span>
          </span>
        ))}
    </div>
  );
}

function StillWaiting({ rows }: { rows: SiteResult[] }) {
  const t = useT();
  return (
    <section className="section">
      <h3 className="group-title">{t('cmp.still')}</h3>
      <div className="waiting-logos">
        {rows.map((r) => (
          <span key={r.site.id} className="busy">
            <Logo id={r.site.id} name={r.site.name} size={40} label />
          </span>
        ))}
      </div>
    </section>
  );
}

function SoldOut({ watched, onWatch }: { watched: boolean; onWatch: () => void }) {
  const t = useT();
  return (
    <section className="best unsure sold">
      <span className="best-label">
        <Icon name="prohibit" size={18} />
        {t('cmp.sold')}
      </span>
      <p>{t(watched ? 'cmp.soldWatched' : 'cmp.soldText')}</p>
      {!watched && (
        <button className="btn wide" onClick={onWatch}>
          <Icon name="bell" size={20} />
          {t('cmp.watch')}
        </button>
      )}
    </section>
  );
}

function NothingFound({ c, view, onSearch, onRetry }: { c: Comparison; view: ResultsView; onSearch: (start: string) => void; onRetry: (ids: string[]) => void }) {
  const t = useT();
  const failed = view.failed.map((r) => r.site.id);
  // Few or no answers: that says nothing about the product.
  if (failed.length > view.none.length) {
    return (
      <Empty art={c.stopped ? 'hourglass' : 'satellite'} title={t(c.stopped ? 'none.stopped' : 'none.failed')} text={t(c.stopped ? 'none.stoppedText' : 'none.failedText')}>
        <button className="btn" onClick={() => onRetry(failed)}>
          {t('do.retry')}
        </button>
      </Empty>
    );
  }
  return (
    <Empty art="magnifier" title={failed.length ? t('cmp.none', { n: view.none.length }) : t('none.title')} text={t('none.text')}>
      <button className="btn" onClick={() => onSearch(c.ref?.mode === 'product' ? c.query : c.label)}>
        {t('cmp.change')}
      </button>
      {failed.length > 0 && (
        <button className="btn soft" onClick={() => onRetry(failed)}>
          {t('none.retry', { n: failed.length })}
        </button>
      )}
    </Empty>
  );
}

function NeedPlace({ rows, onPlace }: { rows: SiteResult[]; onPlace: () => void }) {
  const t = useT();
  return (
    <section className="section need-place">
      <Logos shops={rows.map((r) => r.site)} />
      <b>{t('place.need', { n: rows.length })}</b>
      <p>{t('place.needText')}</p>
      <button className="btn" onClick={onPlace}>
        <Icon name="map-pin-fill" size={18} />
        {t('home.place')}
      </button>
    </section>
  );
}

/** Shops we couldn't read: why, and a button to try that one again. */
function CouldNotCheck({ rows, onRetry }: { rows: SiteResult[]; onRetry: (ids: string[]) => void }) {
  const t = useT();
  return (
    <section className="section">
      <div className="section-head">
        <h2>{t('cmp.failed', { n: rows.length })}</h2>
        {rows.length > 1 && (
          <button className="textbtn" onClick={() => onRetry(rows.map((r) => r.site.id))}>
            {t('cmp.retryAll')}
          </button>
        )}
      </div>
      <div className="group">
        {rows.map((r) => (
          <div key={r.site.id} className="item">
            <Logo id={r.site.id} name={r.site.name} size={40} />
            <a className="txt" href={r.manualUrl} target="_blank" rel="noreferrer">
              <span className="ttl">{r.site.name}</span>
              <span className="sub">{statusText(r, t)}</span>
            </a>
            <button className="btn soft sm" onClick={() => onRetry([r.site.id])} aria-label={`${t('do.retry')}: ${r.site.name}`}>
              {t('do.retry')}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Shops that answered and don't have it: one line of logos, and what they showed instead when opened. */
function DontHave({ rows, open: startOpen, onCompare }: { rows: SiteResult[]; open: boolean; onCompare: (l: ScoredListing) => void }) {
  const t = useT();
  const [open, setOpen] = useState(startOpen);
  const [showing, setShowing] = useState<string>();
  return (
    <section className="section">
      <div className="group">
        <button className="item" aria-expanded={open} onClick={() => setOpen(!open)}>
          <LogoStack shops={rows.map((r) => r.site)} max={3} size={30} />
          <span className="txt">
            <span className="ttl">{t('cmp.none', { n: rows.length })}</span>
          </span>
          <Icon name={open ? 'caret-up-bold' : 'caret-down-bold'} size={16} className="go" />
        </button>
        {open && (
          <div>
            {rows.map((r) => {
              const near = closest(r);
              const on = showing === r.site.id;
              return (
                <div key={r.site.id} className="none-shop">
                  <div className="item">
                    <Logo id={r.site.id} name={r.site.name} size={34} />
                    <a className="txt" href={r.manualUrl} target="_blank" rel="noreferrer">
                      <span className="ttl">{r.site.name}</span>
                      <span className="sub">{statusText(r, t)}</span>
                    </a>
                    {near.length > 0 && (
                      <button className="textbtn" aria-expanded={on} onClick={() => setShowing(on ? undefined : r.site.id)}>
                        {t(on ? 'do.hide' : 'do.see')}
                      </button>
                    )}
                  </div>
                  {on && near.map((l) => <OptionRow key={l.url} l={l} onClick={() => onCompare(l)} />)}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function LookYourself({ rows }: { rows: SiteResult[] }) {
  const t = useT();
  return (
    <section className="section">
      <div className="section-head">
        <h2>{t('cmp.self')}</h2>
      </div>
      <div className="group">
        {rows.map((r) => (
          <Item key={r.site.id} lead={<Logo id={r.site.id} name={r.site.name} size={34} />} title={r.site.name} sub={r.error ? statusText(r, t) : undefined} href={r.manualUrl} end={<Icon name="arrow-square-out" size={20} className="go" />} />
        ))}
      </div>
    </section>
  );
}
