import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../i18n.ts';
import { Icon } from './Icon.tsx';
import { useLayer } from './layers.ts';

interface Props {
  title: ReactNode;
  /** The title in words, when `title` is more than text. */
  label?: string;
  sub?: ReactNode;
  onClose: () => void;
  children: ReactNode | ((close: () => void) => ReactNode);
  /** Stays at the bottom while the content scrolls. */
  foot?: ReactNode;
}

/** A panel from the bottom. Closes with Back, the ✕, a tap outside, or by dragging it down. */
export function Sheet({ title, label, sub, onClose, children, foot }: Props) {
  const t = useT();
  const [closing, setClosing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; at: number; dy: number }>(undefined);
  const done = useRef(onClose);
  done.current = onClose;

  const close = useCallback(() => setClosing(true), []);
  useLayer(close, true);
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => done.current(), 190);
    return () => clearTimeout(timer);
  }, [closing]);

  // Focus moves into the sheet and back to the button that opened it, for the keyboard and for TalkBack.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  const move = (dy: number, live: boolean) => {
    const el = box.current;
    if (!el) return;
    el.style.transition = live ? 'none' : 'transform .25s cubic-bezier(.2,.8,.2,1)';
    el.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
  };
  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { y: e.clientY, at: e.timeStamp, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const track = (e: PointerEvent) => {
    if (!drag.current) return;
    drag.current.dy = e.clientY - drag.current.y;
    move(drag.current.dy, true);
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = undefined;
    if (!d) return;
    const fast = d.dy / Math.max(1, e.timeStamp - d.at) > 0.5;
    if (d.dy > 140 || (fast && d.dy > 30)) close();
    else move(0, false);
  };

  return createPortal(
    <div className={`scrim ${closing ? 'closing' : ''}`} onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} className={`sheet ${foot ? 'has-foot' : ''}`} role="dialog" aria-modal="true" aria-label={label ?? (typeof title === 'string' ? title : undefined)} tabIndex={-1}>
        <div className="sheet-head" onPointerDown={down} onPointerMove={track} onPointerUp={up} onPointerCancel={up}>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
          <button className="icon-btn sheet-x" aria-label={t('a11y.close')} onClick={close}>
            <Icon name="x" size={22} />
          </button>
        </div>
        <div className="sheet-body">{typeof children === 'function' ? children(close) : children}</div>
        {foot && <div className="sheet-foot">{foot}</div>}
      </div>
    </div>,
    document.body,
  );
}
