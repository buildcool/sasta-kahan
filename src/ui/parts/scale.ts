// Chart maths, kept apart from the drawing so it can be tested.

/** Round numbers between min and max, as many as fit but at most `most`: 0…1,240 → [0, 500, 1000]. */
export function niceTicks(min: number, max: number, most = 4): number[] {
  if (!(max > min)) return [min];
  for (let pow = Math.max(1, 10 ** (Math.floor(Math.log10(max - min)) - 1)); ; pow *= 10) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * pow;
      const first = Math.ceil(min / step - 1e-9);
      const last = Math.floor(max / step + 1e-9);
      if (last - first < most) return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => Math.round((first + i) * step * 100) / 100);
    }
  }
}

/** Index of the number closest to `x` in a list that goes up. */
export function nearest(xs: number[], x: number): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
  return best;
}

/** "₹850", "₹1.5k", "₹25k", "₹1.2L": short enough for an axis. */
export function shortRupees(n: number): string {
  const f = (x: number) => String(Math.round(x * 10) / 10);
  return n >= 100_000 ? `₹${f(n / 100_000)}L` : n >= 1000 ? `₹${f(n / 1000)}k` : `₹${Math.round(n)}`;
}

/** Width a label needs at 12 px, roughly; charts reserve it so numbers never run off the edge. */
export const labelWidth = (labels: string[]) => Math.ceil(Math.max(0, ...labels.map((l) => l.length)) * 6.9) + 8;

/** A column with a rounded top and a flat foot. */
export function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** A price holds until the next check: flat, then straight up or down. */
export const stepPath = (pts: { x: number; y: number }[]) => pts.map((p, i) => (i ? `H${p.x.toFixed(1)}V${p.y.toFixed(1)}` : `M${p.x.toFixed(1)},${p.y.toFixed(1)}`)).join('');
