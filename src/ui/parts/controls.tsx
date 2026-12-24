import type { ReactNode } from 'react';
import { useT } from '../../i18n.ts';
import { ART, type ArtName } from './art.ts';
import { Icon, type IconName } from './Icon.tsx';

/** A row in a grouped list. With onClick it is a button (or a link with href); `end` sits on the right. */
export function Item({
  icon,
  lead,
  title,
  sub,
  end,
  onClick,
  href,
  className = '',
}: {
  icon?: IconName;
  lead?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
  onClick?: () => void;
  href?: string;
  className?: string;
}) {
  const inner = (
    <>
      {icon && <Icon name={icon} />}
      {lead}
      <span className="txt">
        <span className="ttl">{title}</span>
        {sub && <span className="sub">{sub}</span>}
      </span>
      {end ?? ((onClick || href) && <Icon name="caret-right-bold" size={16} className="go" />)}
    </>
  );
  if (href)
    return (
      <a className={`item ${className}`} href={href} target="_blank" rel="noreferrer">
        {inner}
      </a>
    );
  if (onClick)
    return (
      <button type="button" className={`item ${className}`} onClick={onClick}>
        {inner}
      </button>
    );
  return <div className={`item ${className}`}>{inner}</div>;
}

/** A row that is one big on/off switch. */
export function SwitchItem({ icon, lead, title, sub, on, onChange }: { icon?: IconName; lead?: ReactNode; title: ReactNode; sub?: ReactNode; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="item" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      {icon && <Icon name={icon} />}
      {lead}
      <span className="txt">
        <span className="ttl">{title}</span>
        {sub && <span className="sub">{sub}</span>}
      </span>
      <span className="switch" />
    </button>
  );
}

/** Two to four choices side by side; exactly one is on. */
export function Segmented<V extends string>({ value, options, onChange, label }: { value: V; options: { id: V; label: ReactNode; aria?: string }[]; onChange: (v: V) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} aria-label={o.aria} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ art, title, text, children }: { art: ArtName; title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty">
      <img src={ART[art]} alt="" />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

/** Shown on top of a tab while the phone has no internet. */
export function Offline() {
  const t = useT();
  return (
    <p className="notice warn offline" role="status">
      <Icon name="wifi-slash" size={20} />
      <span className="txt">{t('fail.offlineShort')}</span>
    </p>
  );
}

/** "**bold**" → <b>bold</b> for translated sentences. */
export function Rich({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</>;
}
