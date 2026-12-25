import { useEffect, useState, type CSSProperties } from 'react';
import { Icon } from './Icon.tsx';

/** Product picture on white; a parcel icon when there is none, it doesn't load, or it takes too long. */
export function Thumb({ src, size = 64 }: { src?: string; size?: number }) {
  const [state, setState] = useState<'wait' | 'ok' | 'bad'>('wait');
  useEffect(() => {
    setState('wait');
    if (!src) return;
    // A shop's picture server that never answers must not leave an empty box.
    const timer = setTimeout(() => setState((s) => (s === 'wait' ? 'bad' : s)), 12_000);
    return () => clearTimeout(timer);
  }, [src]);
  const style = { '--s': `${size}px` } as CSSProperties;
  if (!src || state === 'bad') {
    return (
      <span className="thumb none" style={style} aria-hidden="true">
        <Icon name="package" size={Math.round(size * 0.42)} />
      </span>
    );
  }
  return (
    <span className={`thumb ${state === 'wait' ? 'skel' : ''}`} style={style}>
      <img
        src={src}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        style={state === 'wait' ? { opacity: 0 } : undefined}
        onLoad={() => setState('ok')}
        onError={() => setState('bad')}
      />
    </span>
  );
}
