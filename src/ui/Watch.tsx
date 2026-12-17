import { useState } from 'react';
import { chartPoints, priceChange, priceStats, type PricePoint, type WatchItem } from '../core/watchLogic.ts';
import { useT } from '../i18n.ts';
import { rupees, shortDate } from './format.ts';

interface Props {
  items: WatchItem[];
  backgroundOn: boolean;
  onCheck: (it: WatchItem) => Promise<void>;
  onRemove: (it: WatchItem) => void;
  onOpen: (it: WatchItem) => void;
  onTarget: (it: WatchItem, target: number | undefined) => void;
}

export function Watch({ items, backgroundOn, onCheck, onRemove, onOpen, onTarget }: Props) {
  const t = useT();
  const [checkingAll, setCheckingAll] = useState<number>();
  if (!items.length) {
    return (
      <div className="page">
        <h2>{t('watch.title')}</h2>
        <p className="muted">{t('watch.empty')}</p>
      </div>
    );
  }
  return (
    <div className="page">
      <div className="row between">
        <h2>{t('watch.title')}</h2>
        {items.length > 1 && (
          <button
            className="pill"
            disabled={checkingAll !== undefined}
            onClick={async () => {
              // One at a time: each check reads every site, and sites block bursts.
              for (const [i, it] of items.entries()) {
                setCheckingAll(i + 1);
                await onCheck(it).catch(() => undefined);
              }
              setCheckingAll(undefined);
            }}
          >
            {checkingAll ? t('watch.checkingAll', { done: checkingAll, total: items.length }) : t('watch.checkAll')}
          </button>
        )}
      </div>
      {!backgroundOn && <p className="muted small">{t('watch.bgOff')}</p>}
      {items.map((it) => (
        <WatchCard key={it.id} it={it} onCheck={onCheck} onRemove={onRemove} onOpen={onOpen} onTarget={onTarget} />
      ))}
      <p className="muted small">{t('watch.note')}</p>
    </div>
  );
}

function WatchCard({ it, onCheck, onRemove, onOpen, onTarget }: Omit<Props, 'items' | 'backgroundOn'> & { it: WatchItem }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [val, setVal] = useState(it.target ? String(it.target) : '');
  const points = chartPoints(it.history);
  const change = priceChange(it.history);
  const last = it.history.at(-1);
  const stats = priceStats(it.history);
  const low = points.length ? Math.min(...points.map((h) => h.price)) : undefined;

  const saveTarget = () => {
    const n = Number(val.replace(/[^\d.]/g, ''));
    onTarget(it, n > 0 ? n : undefined);
    setEditing(false);
  };

  return (
    <div className="card watch">
      <button className="watch-head" onClick={() => onOpen(it)}>
        {it.image && !imgFailed && <img className="watch-img" src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgFailed(true)} />}
        <span className="watch-title">{it.title}</span>
      </button>
      <div className="watch-row">
        <div>
          <div className="price">{last ? rupees(last.price) : '—'}</div>
          <div className="muted small">{last ? t('watch.on', { site: last.site, date: shortDate(last.t) }) : t('watch.notChecked')}</div>
          {low !== undefined && last && low < last.price && <div className="muted small">{t('watch.lowest', { price: rupees(low) })}</div>}
        </div>
        <div className="watch-badges">
          {change && change.diff !== 0 && (
            <span className={`badge ${change.diff < 0 ? 'deal-good' : 'deal-high'}`}>
              {t(change.diff < 0 ? 'watch.down' : 'watch.up', { amount: rupees(Math.abs(change.diff)) })}
            </span>
          )}
          {stats && <span className={`badge deal-${stats.deal}`}>{t(`watch.deal.${stats.deal}`)}</span>}
        </div>
      </div>
      {it.inStock === false && <div className="badge badge-bad inline">{t('watch.oos')}</div>}
      <Chart points={points} target={it.target} />
      {stats && <div className="muted small">{t('watch.stats', { low: rupees(stats.low), avg: rupees(stats.avg), high: rupees(stats.high) })}</div>}

      {editing ? (
        <form
          className="target-form"
          onSubmit={(e) => {
            e.preventDefault();
            saveTarget();
          }}
        >
          <label>
            {t('watch.target')}
            <input inputMode="numeric" value={val} onChange={(e) => setVal(e.target.value)} autoFocus />
          </label>
          <button className="pill" type="submit">
            {t('watch.targetSave')}
          </button>
        </form>
      ) : (
        <div className="card-actions">
          <button className="link" onClick={() => setEditing(true)}>
            {it.target ? t('watch.targetSet', { price: rupees(it.target) }) : `🎯 ${t('watch.target').replace(/\s*₹$/, '')}`}
          </button>
          {it.target && (
            <button className="link" onClick={() => onTarget(it, undefined)}>
              {t('watch.targetClear')}
            </button>
          )}
        </div>
      )}

      <div className="card-actions">
        <button
          className="link"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            await onCheck(it)
              .catch(() => setFailed(true))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? t('watch.checking') : t('watch.check')}
        </button>
        <button className="link danger" onClick={() => onRemove(it)}>
          {t('watch.remove')}
        </button>
      </div>
      {failed && <div className="error small">{t('watch.failed')}</div>}
    </div>
  );
}

/** Price over time, with the target as a dashed line. */
function Chart({ points, target }: { points: PricePoint[]; target?: number }) {
  const t = useT();
  if (points.length < 2) return <div className="spark-empty muted small">{t('watch.history')}</div>;
  const w = 300;
  const h = 70;
  const prices = points.map((p) => p.price);
  const min = Math.min(...prices, target ?? Infinity);
  const max = Math.max(...prices);
  const y = (p: number) => (max === min ? h / 2 : h - 6 - ((p - min) / (max - min)) * (h - 12));
  const x = (i: number) => (i / (points.length - 1)) * (w - 8) + 4;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
  const down = prices.at(-1)! < prices[0];
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Price history">
      {target !== undefined && target >= min && target <= max && (
        <line x1="0" x2={w} y1={y(target)} y2={y(target)} stroke="var(--warn)" strokeDasharray="4 4" strokeWidth="1" />
      )}
      <path d={d} fill="none" stroke={down ? 'var(--good)' : 'var(--brand)'} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(points.length - 1)} cy={y(prices.at(-1)!)} r="3" fill={down ? 'var(--good)' : 'var(--brand)'} />
    </svg>
  );
}
