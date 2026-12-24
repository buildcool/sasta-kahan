import { type CSSProperties } from 'react';
import { getConfig } from '../../core/config.ts';
import { Icon } from './Icon.tsx';

// Bundled (scripts/logos), so they show at once and offline.
const FILES = import.meta.glob<string>('../../assets/logos/*.webp', { eager: true, query: '?url', import: 'default' });
const LOGOS: Record<string, string> = Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url]));

/** Services that share a parent's logo; the lightning badge marks their minutes-delivery arm. */
const SAME: Record<string, { logo: string; bolt?: boolean }> = {
  amazonnow: { logo: 'amazon', bolt: true },
  fkminutes: { logo: 'flipkart', bolt: true },
  amazonpay: { logo: 'amazon' },
  neupass: { logo: 'tataneu' },
};

export const hasLogo = (id: string) => (SAME[id]?.logo ?? id) in LOGOS;

/** A shop's, bank's or payment app's logo; its first letter when we have none. The name is next to it, so it's decorative unless `label` is set. */
export function Logo({ id, name = id, size = 44, label = false, style }: { id: string; name?: string; size?: number; label?: boolean; style?: CSSProperties }) {
  const same = SAME[id];
  const src = LOGOS[same?.logo ?? id];
  return (
    <span className="logo" style={{ '--s': `${size}px`, ...style } as CSSProperties} role={label ? 'img' : undefined} aria-label={label ? name : undefined} aria-hidden={label ? undefined : true}>
      {src ? <img src={src} alt="" /> : (name.trim()[0] ?? '?').toUpperCase()}
      {same?.bolt && (
        <span className="bolt">
          <Icon name="lightning-fill" />
        </span>
      )}
    </span>
  );
}

/** A few logos overlapping, and "+5" for the rest. */
export function LogoStack({ shops, max = 4, size = 30 }: { shops: { id: string; name: string }[]; max?: number; size?: number }) {
  const shown = shops.length > max ? shops.slice(0, max - 1) : shops;
  return (
    <span className="stack" aria-hidden="true">
      {shown.map((s) => (
        <Logo key={s.id} id={s.id} name={s.name} size={size} />
      ))}
      {shops.length > shown.length && (
        <span className="logo more" style={{ '--s': `${size}px` } as CSSProperties}>
          +{shops.length - shown.length}
        </span>
      )}
    </span>
  );
}

/** Shops side by side, all in full. */
export function Logos({ shops, size = 34 }: { shops: { id: string; name: string }[]; size?: number }) {
  return (
    <div className="logos wrap" role="img" aria-label={shops.map((s) => s.name).join(', ')}>
      {shops.map((s) => (
        <Logo key={s.id} id={s.id} name={s.name} size={size} />
      ))}
    </div>
  );
}

/** Older price history stores the shop's name, not its id. */
export const siteIdOf = (name: string) => getConfig().sites.find((s) => s.name === name)?.id ?? name.toLowerCase().replace(/\W+/g, '');
