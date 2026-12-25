import { useRef, useState } from 'react';
import { chartPoints, priceChange, priceStats, type PricePoint, type WatchItem } from '../../core/watchLogic.ts';
import { useT } from '../../i18n.ts';
import { ago, rupees, shortDate } from '../format.ts';
import { useNow } from '../parts/hooks.ts';
import { Icon } from '../parts/Icon.tsx';
import { Logo, siteIdOf } from '../parts/Logo.tsx';
import { Sheet } from '../parts/Sheet.tsx';
import { Thumb } from '../parts/Thumb.tsx';
import { HistoryChart } from './HistoryChart.tsx';
import { niceTarget } from './history.ts';
import { Change } from './Watch.tsx';

interface Props {
  item: WatchItem;
  busy: boolean;
  failed: boolean;
  onBack: () => void;
  onCheck: () => void;
  onRemove: () => void;
  onTarget: (target: number | undefined) => void;
  /** Compare it at every shop. */
  onCompare: () => void;
  onBuy: () => void;
}

const QUICK = [5, 10, 20];
const CHECKS_SHOWN = 6;

/** One watched product: its price now, the graph, and the price to be told about. */
export function WatchDetail({ item, busy, failed, onBack, onCheck, onRemove, onTarget, onCompare, onBuy }: Props) {
  const t = useT();
  const now = useNow();
  const [asking, setAsking] = useState(false);
  const [allChecks, setAllChecks] = useState(false);
  const points = chartPoints(item.history);
  const last = item.history.at(-1);
  const change = priceChange(item.history);
  const stats = priceStats(item.history);
  const sold = item.inStock === false;
  const quick = last ? [...new Set(QUICK.map((off) => niceTarget(last.price, off)))].map((price, i) => ({ price, off: QUICK[i] })) : [];
  const checks = [...points].reverse();

  return (
    <>
      <div className="bar">
        <button className="icon-btn" aria-label={t('a11y.back')} onClick={onBack}>
          <Icon name="arrow-left" />
        </button>
        <span className="bar-title clip1">{t('watch.one')}</span>
        <button className="icon-btn" aria-label={t('watch.remove')} onClick={onRemove}>
          <Icon name="trash" />
        </button>
      </div>
      <div className="scroll">
        <div className="body">
          <div className="product">
            <Thumb src={item.image} size={84} />
            <div>
              <h1 className="product-name clip3">{item.title}</h1>
            </div>
          </div>

          <div className="now">
            {last ? (
              <>
                <b className="now-price">{rupees(last.price)}</b>
                {change && change.diff !== 0 && <Change diff={change.diff} />}
                {stats && <span className={`tag ${stats.deal === 'good' ? 'save' : stats.deal === 'high' ? 'warn' : ''}`}>{t(`deal.${stats.deal}`)}</span>}
              </>
            ) : (
              <b>{t('watch.notYet')}</b>
            )}
          </div>
          <div className="status">
            {last && <Logo id={siteIdOf(last.site)} name={last.site} size={30} />}
            <span className="txt">
              <b>{sold ? t('cmp.sold') : last ? t('cmp.on', { shop: last.site }) : ''}</b>
              <span className="clip1">{busy ? t('watch.checking') : failed ? t('watch.failed') : item.lastChecked ? t('cmp.checked', { ago: ago(item.lastChecked, t, now) }) : ''}</span>
            </span>
            <button className="btn soft sm" disabled={busy} onClick={onCheck}>
              {busy ? <span className="spin" /> : <Icon name="arrow-clockwise-bold" size={16} />}
              {t('watch.check')}
            </button>
          </div>

          <div className="two">
            {item.url && !sold && (
              <button className="btn gold" onClick={onBuy}>
                {t('cmp.buyShort')}
                <Icon name="arrow-square-out" size={18} />
              </button>
            )}
            <button className="btn" onClick={onCompare}>
              {t('watch.compare')}
            </button>
          </div>

          <section className="section">
            <div className="section-head">
              <h2>{t('chart.history')}</h2>
            </div>
            {points.length > 1 ? (
              <HistoryChart points={points} target={item.target} />
            ) : (
              <p className="notice">
                <Icon name="chart-line" size={22} />
                <span className="txt">{t('watch.oneCheck')}</span>
              </p>
            )}
            {stats && (
              <dl className="stats">
                <div>
                  <dt>{t('watch.low')}</dt>
                  <dd>{rupees(stats.low)}</dd>
                </div>
                <div>
                  <dt>{t('watch.avg')}</dt>
                  <dd>{rupees(stats.avg)}</dd>
                </div>
                <div>
                  <dt>{t('watch.high')}</dt>
                  <dd>{rupees(stats.high)}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="section">
            <div className="section-head">
              <h2>{t('watch.alert')}</h2>
            </div>
            {item.target ? (
              <div className="notice goal-set">
                <Icon name="target-bold" size={22} />
                <span className="txt">{t('watch.alertSet', { price: rupees(item.target) })}</span>
                <button className="textbtn" onClick={() => setAsking(true)}>
                  {t('do.change')}
                </button>
                <button className="icon-btn" aria-label={t('watch.alertOff')} onClick={() => onTarget(undefined)}>
                  <Icon name="x" size={18} />
                </button>
              </div>
            ) : (
              <>
                <p className="muted small">{t('watch.alertText')}</p>
                <div className="goals">
                  {quick.map((q) => (
                    <button key={q.price} onClick={() => onTarget(q.price)}>
                      <b className="num">{rupees(q.price)}</b>
                      <span>−{q.off}%</span>
                    </button>
                  ))}
                  <button onClick={() => setAsking(true)}>
                    <b>{t('watch.alertOwn')}</b>
                    <span>₹</span>
                  </button>
                </div>
              </>
            )}
          </section>

          {checks.length > 1 && (
            <section className="section">
              <div className="section-head">
                <h2>{t('watch.checks', { n: checks.length })}</h2>
              </div>
              <div className="group">
                {(allChecks ? checks : checks.slice(0, CHECKS_SHOWN)).map((p, i) => (
                  <CheckRow key={p.t} p={p} before={checks[i + 1]} />
                ))}
              </div>
              {checks.length > CHECKS_SHOWN && !allChecks && (
                <button className="textbtn" onClick={() => setAllChecks(true)}>
                  {t('do.showAll', { n: checks.length })}
                </button>
              )}
            </section>
          )}
          <p className="fine">{t('watch.note')}</p>
        </div>
      </div>
      {asking && <TargetSheet start={item.target ?? (last ? niceTarget(last.price, 10) : undefined)} now={last?.price} onSave={onTarget} onClose={() => setAsking(false)} />}
    </>
  );
}

function CheckRow({ p, before }: { p: PricePoint; before?: PricePoint }) {
  const diff = before ? p.price - before.price : 0;
  return (
    <div className="item check">
      <Logo id={siteIdOf(p.site)} name={p.site} size={28} />
      <span className="txt">
        <span className="ttl">{shortDate(p.t)}</span>
        <span className="sub">{p.site}</span>
      </span>
      {diff !== 0 && <Change diff={diff} />}
      <b className="num">{rupees(p.price)}</b>
    </div>
  );
}

function TargetSheet({ start, now, onSave, onClose }: { start?: number; now?: number; onSave: (n: number) => void; onClose: () => void }) {
  const t = useT();
  const [text, setText] = useState(start ? String(start) : '');
  const input = useRef<HTMLInputElement>(null);
  const n = Number(text);
  return (
    <Sheet title={t('watch.alert')} sub={now ? t('watch.alertNow', { price: rupees(now) }) : undefined} onClose={onClose}>
      {(close) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!(n > 0)) return input.current?.focus();
            onSave(n);
            close();
          }}
        >
          <label className="field money">
            <span aria-hidden="true">₹</span>
            <input ref={input} inputMode="numeric" enterKeyHint="done" aria-label={t('watch.alertPrice')} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 8))} onFocus={(e) => e.target.select()} />
          </label>
          {!!now && n >= now && <p className="small muted hint">{t('watch.alertHigh')}</p>}
          <button className="btn wide" disabled={!(n > 0)}>
            {t('watch.alertSave')}
          </button>
        </form>
      )}
    </Sheet>
  );
}
