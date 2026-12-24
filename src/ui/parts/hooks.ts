import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** The current time, updated every half minute, so "2 min ago" stays true. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** Is the phone online? */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const read = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);
  return online;
}

/** Light or dark right now, from the setting or the phone. Also puts it on <html> for the colours. */
export function useMode(theme: 'system' | 'light' | 'dark' = 'system'): 'light' | 'dark' {
  const [phoneDark, setPhoneDark] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const read = () => setPhoneDark(!!media?.matches);
    media?.addEventListener?.('change', read);
    return () => media?.removeEventListener?.('change', read);
  }, []);
  const mode = theme === 'system' ? (phoneDark ? 'dark' : 'light') : theme;
  useLayoutEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);
  return mode;
}

/** Marks <html data-keyboard> while the on-screen keyboard is up: the tab bar would sit on top of it. */
export function useKeyboardFlag(): void {
  useEffect(() => {
    let width = window.innerWidth;
    let full = window.innerHeight;
    const read = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        full = window.innerHeight; // turned the phone
      }
      const height = window.visualViewport?.height ?? window.innerHeight;
      full = Math.max(full, height);
      const typing = !!document.activeElement?.matches('input, textarea');
      document.documentElement.toggleAttribute('data-keyboard', typing && height < full - 140);
    };
    const later = () => setTimeout(read, 60);
    window.visualViewport?.addEventListener('resize', read);
    window.addEventListener('resize', read);
    document.addEventListener('focusin', later);
    document.addEventListener('focusout', later);
    return () => {
      window.visualViewport?.removeEventListener('resize', read);
      window.removeEventListener('resize', read);
      document.removeEventListener('focusin', later);
      document.removeEventListener('focusout', later);
    };
  }, []);
}

/** Is the element on screen? True until measured. */
export function useVisible(ref: RefObject<Element | null>, root: RefObject<Element | null>, dep: unknown): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setVisible(true);
    const seen = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { root: root.current });
    seen.observe(el);
    return () => seen.disconnect();
  }, [ref, root, dep]);
  return visible;
}

/** Width of an element in px, following its size (charts draw in real pixels so text isn't stretched). */
export function useWidth(ref: RefObject<HTMLElement | null>, start = 328): number {
  const [width, setWidth] = useState(start);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => el.clientWidth && setWidth(el.clientWidth);
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

const calm = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Rows marked data-flip="id" glide to their new place when the order changes. */
export function useFlip<E extends HTMLElement>(): RefObject<E | null> {
  const box = useRef<E>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    box.current?.querySelectorAll<HTMLElement>('[data-flip]').forEach((row) => {
      const id = row.dataset.flip!;
      const top = row.getBoundingClientRect().top - box.current!.getBoundingClientRect().top;
      next.set(id, top);
      const before = tops.current.get(id);
      if (before === undefined || Math.abs(before - top) < 2 || calm()) return;
      row.animate?.([{ transform: `translateY(${before - top}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    tops.current = next;
  });
  return box;
}
