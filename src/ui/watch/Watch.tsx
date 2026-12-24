import { chartPoints, priceChange, type WatchItem } from '../../core/watchLogic.ts';
import { useT } from '../../i18n.ts';
import type { WatchState } from '../../state/watching.ts';
import { ago, rupees } from '../format.ts';
import { Empty, Offline } from '../parts/controls.tsx';
import { useNow } from '../parts/hooks.ts';
import { Icon } from '../parts/Icon.tsx';
import { Logo, siteIdOf } from '../parts/Logo.tsx';
import { Thumb } from '../parts/Thumb.tsx';
import { Spark } from './HistoryChart.tsx';

export interface WatchProps extends WatchState {
  background: boolean;
  online: boolean;
  onOpen: (id: string) => void;
  onCheckAll: () => void;
  onStopAll: () => void;
  onSearch: () => void;
  onBackground: () => void;
}

export function Watch({ items, checking, failed, all, background, online, onOpen, onCheckAll, onStopAll, onSearch, onBackground }: WatchProps) {
  const t = useT();
  const now = useNow();
  return (
    <div className="scroll">
      <header className="head">
        <div>
          <h1>{t('tab.watch')}</h1>
          {!!items?.length && <p>{all ? t('watch.checkingAll', { done: all.done + 1, total: all.total }) : t('watch.count', { n: items.length })}</p>}
        </div>
        {!!items?.length &&
          (all ? (
            <button className="btn soft sm" onClick={onStopAll}>
              <Icon name="stop-fill" size={14} />
              {t('cmp.stop')}
            </button>
          ) : (
            <button className="btn soft sm" onClick={onCheckAll}>
              <Icon name="arrow-clockwise-bold" size={16} />
              {t('watch.checkAll')}
            </button>
          ))}
      </header>
      {all && (
        <div className="progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${(all.done + 0.5) / all.total})` }} />
        </div>
      )}
      <div className="body">
        {!online && <Offline />}
        {items && !items.length && (
          <Empty art="bell" title={t('watch.empty')} text={t('watch.emptyText')}>
            <button className="btn" onClick={onSearch}>
              <Icon name="magnifying-glass-bold" size={18} />
              {t('watch.emptyDo')}
            </button>
          </Empty>
        )}
        {!!items?.length && !background && (
          <button className="notice warn" onClick={onBackground}>
            <Icon name="warning-fill" size={20} />
            <span className="txt">{t('watch.bgOff')}</span>
            <b>{t('watch.bgOn')}</b>
          </button>
        )}
        {!!items?.length && (
          <div className="group watch-list">
            {items.map((it) => (
              <WatchRow key={it.id} it={it} busy={!!checking[it.id]} failed={!!failed[it.id]} now={now} onOpen={() => onOpen(it.id)} />
            ))}
          </div>
        )}
        {!!items?.length && <p className="fine">{t('watch.note')}</p>}
      </div>
    </div>
  );
}

function WatchRow({ it, busy, failed, now, onOpen }: { it: WatchItem; busy: boolean; failed: boolean; now: number; onOpen: () => void }) {
  const t = useT();
  const last = it.history.at(-1);
  const change = priceChange(it.history);
  const sold = it.inStock === false;
  return (
    <button className={`item watch-row ${sold ? 'dim' : ''}`} onClick={onOpen}>
      <Thumb src={it.image} size={66} />
      <span className="txt">
        <span className="ttl clip2">{it.title}</span>
        <span className="watch-meta">
          {last && <Logo id={siteIdOf(last.site)} name={last.site} size={18} />}
          <span className="clip1">{busy ? t('watch.checking') : failed ? t('watch.failedShort') : it.lastChecked ? ago(it.lastChecked, t, now) : t('watch.notYet')}</span>
          {it.target && (
            <span className="watch-goal">
              <Icon name="target-bold" size={13} />
              {rupees(it.target)}
            </span>
          )}
        </span>
        <Spark points={chartPoints(it.history)} />
      </span>
      <span className="watch-price">
        <b className="num">{last ? rupees(last.price) : '—'}</b>
        {busy ? <span className="spin" /> : sold ? <span className="tag bad">{t('shop.oos')}</span> : change && change.diff !== 0 ? <Change diff={change.diff} /> : null}
      </span>
    </button>
  );
}

/** "↓ ₹100" in green when it got cheaper, "↑ ₹50" in grey when it didn't: green only ever means saving. */
export function Change({ diff }: { diff: number }) {
  const t = useT();
  const down = diff < 0;
  return (
    <span className={`tag ${down ? 'save' : ''}`} aria-label={t(down ? 'watch.down' : 'watch.up', { amount: rupees(Math.abs(diff)) })}>
      <Icon name={down ? 'trend-down-bold' : 'trend-up-bold'} size={13} />
      {rupees(Math.abs(diff))}
    </span>
  );
}
