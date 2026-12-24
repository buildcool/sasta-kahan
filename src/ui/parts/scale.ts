// Chart maths, kept apart from the drawing so it can be tested.

/** About `count` round numbers between min and max: 0…1,240 → [0, 500, 1000]. */
export function niceTicks(min: number, max: number, count = 3): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max * (1 + 1e-9); i++) out.push(Math.round(i * step * 100) / 100);
  return out;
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
