import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SiteResult } from '../../core/types.ts';
import { useT } from '../../i18n.ts';
import { rupees } from '../format.ts';
import { Icon } from '../parts/Icon.tsx';
import { Logo } from '../parts/Logo.tsx';
import { useWidth } from '../parts/hooks.ts';
import { columnPath, labelWidth, niceTicks, shortRupees } from '../parts/scale.ts';
import { pays } from '../../state/view.ts';

const H = 176;
const TOP = 10;
const MAX_SHOPS = 14;

/**
 * What you pay at each shop as columns, cheapest first. Press, drag or hover to read a shop; the line above
 * always shows one, so nothing is hidden under the finger. The list next to it is the same data as text.
 */
export function CompareChart({ rows, onOpen }: { rows: SiteResult[]; onOpen: (siteId: string) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [picked, setPicked] = useState<string>();
  const shown = rows.slice(0, MAX_SHOPS);
  const prices = shown.map(pays);
  const at = Math.max(0, shown.findIndex((r) => r.site.id === picked));
  const r = shown[at];
  const more = Math.round(prices[at] - prices[0]);

  const top = Math.max(...prices);
  const ticks = niceTicks(0, top, 3);
  const gutter = labelWidth(ticks.map(shortRupees));
  const plot = width - gutter;
  const slot = plot / shown.length;
  const bar = Math.min(24, Math.max(6, slot * 0.6));
  const y = (v: number) => H - (v / top) * (H - TOP);
  const logo = Math.min(30, Math.floor(slot - 4));

  const pick = (i: number) => setPicked(shown[Math.min(shown.length - 1, Math.max(0, i))].site.id);
  const point = (e: PointerEvent<HTMLElement>) => pick(Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / slot));
  const key = (e: KeyboardEvent) => {
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: shown.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick(to);
  };

  return (
    <div className="chart">
      <button className="read" onClick={() => onOpen(r.site.id)}>
        <Logo id={r.site.id} name={r.site.name} size={42} />
        <span className="read-mid">
          <span className="read-name">{r.site.name}</span>
          <span className="read-sub">{at === 0 ? t('cmp.cheapest') : more > 0 ? t('chart.more', { amount: rupees(more), shop: shown[0].site.name }) : t('chart.same', { shop: shown[0].site.name })}</span>
        </span>
        <b className="read-price">{rupees(prices[at])}</b>
        <Icon name="caret-right-bold" size={14} className="go" />
      </button>

      <div
        ref={box}
        className="plot"
        role="slider"
        tabIndex={0}
        aria-label={t('chart.compare')}
        aria-valuemin={1}
        aria-valuemax={shown.length}
        aria-valuenow={at + 1}
        aria-valuetext={`${r.site.name}, ${rupees(prices[at])}`}
        onPointerDown={point}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && point(e)}
        onKeyDown={key}
      >
        <svg width={width} height={H + 1}>
          {ticks.map((v) => (
            <g key={v}>
              <line className="grid" x1={0} x2={plot} y1={Math.round(y(v)) + 0.5} y2={Math.round(y(v)) + 0.5} />
              <text className="axis" x={width} y={y(v) + 4} textAnchor="end">
                {shortRupees(v)}
              </text>
            </g>
          ))}
          <rect className="band" x={at * slot} y={0} width={slot} height={H} rx={8} />
          {shown.map((s, i) => (
            <path key={s.site.id} className={`col ${i === 0 ? 'low' : ''} ${i === at ? 'on' : ''}`} d={columnPath(i * slot + (slot - bar) / 2, y(prices[i]), bar, H - y(prices[i]))} />
          ))}
        </svg>
        <div className="col-logos" style={{ width: plot }} aria-hidden="true">
          {shown.map((s, i) => (
            <span key={s.site.id} className={i === at ? 'on' : ''} style={{ width: slot }}>
              <Logo id={s.site.id} name={s.site.name} size={logo} />
            </span>
          ))}
        </div>
      </div>
      <p className="chart-tip">
        <Icon name="hand-tap" size={16} />
        {t('chart.tip')}
      </p>
    </div>
  );
}
