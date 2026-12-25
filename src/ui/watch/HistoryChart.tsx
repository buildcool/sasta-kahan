import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { PricePoint } from '../../core/watchLogic.ts';
import { useT } from '../../i18n.ts';
import { rupees, shortDate } from '../format.ts';
import { Segmented } from '../parts/controls.tsx';
import { useWidth } from '../parts/hooks.ts';
import { Icon } from '../parts/Icon.tsx';
import { Logo, siteIdOf } from '../parts/Logo.tsx';
import { labelWidth, nearest, niceTicks, stepPath } from '../parts/scale.ts';
import { dotsIn, lowestIndex, priceRange, rangesFor, type Range } from './history.ts';

const H = 188;
const TOP = 12;
const FOOT = 26;

/**
 * The lowest price at each check, over time. Press and drag (or hover, or use the arrow keys): the line above
 * shows that day's price, date and shop. It snaps to real checks; nothing in between is made up.
 */
export function HistoryChart({ points, target }: { points: PricePoint[]; target?: number }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const ranges = rangesFor(points);
  const [range, setRange] = useState<Range>('all');
  const dots = dotsIn(points, ranges.includes(range) ? range : 'all');
  const [picked, setPicked] = useState<number>(); // the check's time; none = the latest
  const last = dots.length - 1;
  const found = picked === undefined ? last : dots.findIndex((d) => d.p.t === picked);
  const at = found < 0 ? last : found;
  const { p } = dots[at];

  const prices = dots.map((d) => d.p.price);
  const [lo, hi] = priceRange(prices, target);
  const ticks = niceTicks(lo, hi);
  const plot = width - labelWidth(ticks.map(rupees));
  const PAD = 7; // so the first and last dots aren't cut off
  const from = dots[0].x;
  const span = Math.max(1, dots[last].x - from);
  const x = (d: number) => PAD + ((d - from) / span) * (plot - 2 * PAD);
  const y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - FOOT);
  const line = dots.map((d) => ({ x: x(d.x), y: y(d.p.price) }));
  const xs = line.map((l) => l.x);
  const path = stepPath(line);
  const low = lowestIndex(dots);
  const base = H - FOOT;

  const pick = (i: number) => setPicked(dots[Math.min(last, Math.max(0, i))].p.t);
  const point = (e: PointerEvent<HTMLElement>) => pick(nearest(xs, e.clientX - e.currentTarget.getBoundingClientRect().left));
  const key = (e: KeyboardEvent) => {
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick(to);
  };

  return (
    <div className="chart">
      <div className="read">
        <Logo id={siteIdOf(p.site)} name={p.site} size={42} />
        <span className="read-mid">
          <span className="read-name">{shortDate(p.t)}</span>
          <span className="read-sub">
            {t('cmp.on', { shop: p.site })}
            {p.price === prices[low] && prices.length > 1 && <b className="low"> · {t('watch.low')}</b>}
          </span>
        </span>
        <b className="read-price">{rupees(p.price)}</b>
      </div>

      <div
        ref={box}
        className="plot"
        role="slider"
        tabIndex={0}
        aria-label={t('chart.history')}
        aria-valuemin={1}
        aria-valuemax={dots.length}
        aria-valuenow={at + 1}
        aria-valuetext={`${shortDate(p.t)}, ${rupees(p.price)}, ${p.site}`}
        onPointerDown={point}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && point(e)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(undefined)}
        onKeyDown={key}
      >
        <svg width={width} height={H}>
          {ticks.map((v) => (
            <g key={v}>
              <line className="grid" x1={0} x2={plot} y1={Math.round(y(v)) + 0.5} y2={Math.round(y(v)) + 0.5} />
              <text className="axis" x={width} y={y(v) + 4} textAnchor="end">
                {rupees(v)}
              </text>
            </g>
          ))}
          <path className="wash" d={`${path}V${base}H${xs[0].toFixed(1)}Z`} />
          <path className="line" d={path} />
          {target !== undefined && target >= lo && target <= hi && (
            <g>
              <line className="goal" x1={0} x2={plot} y1={y(target)} y2={y(target)} />
              <text className="axis goal-label" x={PAD} y={y(target) + (y(target) + 16 > base ? -6 : 15)}>
                {t('watch.alertAt', { price: rupees(target) })}
              </text>
            </g>
          )}
          <line className="cross" x1={xs[at]} x2={xs[at]} y1={TOP - 6} y2={base} />
          <circle className="lowdot" cx={xs[low]} cy={line[low].y} r={5} />
          {at !== low && <circle className="atdot" cx={xs[at]} cy={line[at].y} r={5.5} />}
          {at === low && <circle className="lowdot on" cx={xs[at]} cy={line[at].y} r={7} />}
          <text className="axis" x={0} y={H - 6}>
            {shortDate(dots[0].x)}
          </text>
          <text className="axis" x={plot} y={H - 6} textAnchor="end">
            {shortDate(dots[last].x)}
          </text>
        </svg>
      </div>

      {ranges.length > 0 && <Segmented label={t('chart.range')} value={range} onChange={setRange} options={ranges.map((r) => ({ id: r, label: t(`range.${r}`) }))} />}
      <p className="chart-tip">
        <Icon name="hand-tap" size={16} />
        {t('chart.tip')}
      </p>
    </div>
  );
}

/** A tiny line for the list: which way the price is going. The graph with numbers is one tap away. */
export function Spark({ points, width = 92, height = 26 }: { points: PricePoint[]; width?: number; height?: number }) {
  if (points.length < 3) return null;
  const dots = dotsIn(points, 'all');
  const [lo, hi] = priceRange(dots.map((d) => d.p.price));
  const from = dots[0].x;
  const span = Math.max(1, dots.at(-1)!.x - from);
  const line = dots.map((d) => ({ x: 2 + ((d.x - from) / span) * (width - 8), y: 3 + (1 - (d.p.price - lo) / (hi - lo)) * (height - 6) }));
  const end = line.at(-1)!;
  const lowest = dots.at(-1)!.p.price <= Math.min(...dots.map((d) => d.p.price));
  return (
    <svg className="spark" width={width} height={height} aria-hidden="true">
      <path d={stepPath(line)} />
      <circle className={lowest ? 'low' : ''} cx={end.x} cy={end.y} r={3} />
    </svg>
  );
}
