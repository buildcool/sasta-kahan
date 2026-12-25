import { useEffect, useRef } from 'react';

// What Android's Back button (or Escape) closes: open sheets, the search screen and pages register here,
// and the one opened last goes first.
interface Layer {
  close: () => void;
  modal: boolean;
}
const stack: Layer[] = [];
const watchers = new Set<() => void>();
const changed = () => watchers.forEach((w) => w());

export function openLayer(close: () => void, modal = false): () => void {
  const layer: Layer = { close, modal };
  stack.push(layer);
  changed();
  return () => {
    const i = stack.indexOf(layer);
    if (i < 0) return;
    stack.splice(i, 1);
    changed();
  };
}

/** Close what's on top. False when nothing was open. */
export function closeTop(): boolean {
  const top = stack.at(-1);
  top?.close();
  return !!top;
}

export const modalOpen = () => stack.some((l) => l.modal);
export const onLayers = (cb: () => void) => {
  watchers.add(cb);
  return () => void watchers.delete(cb);
};

/** Register this component with the Back button while it is shown. */
export function useLayer(close: () => void, modal = false) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => openLayer(() => latest.current(), modal), [modal]);
}
