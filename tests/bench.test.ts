import { describe, expect, it } from 'vitest';
import { loadCases, measure } from '../scripts/bench.ts';

// Labelled real-world titles (bench/*.tsv). "Same product" must almost never be wrong.
describe('matching benchmark', () => {
  const m = measure(loadCases());
  it(`"Same product" precision ≥ 99% (${(m.exactPrecision * 100).toFixed(1)}% on ${m.n} cases)`, () => {
    expect(m.exactPrecision).toBeGreaterThanOrEqual(0.99);
  });
  it(`"Other size" precision ≥ 97% (${(m.sizePrecision * 100).toFixed(1)}%)`, () => {
    expect(m.sizePrecision).toBeGreaterThanOrEqual(0.97);
  });
  it(`finds the same product ≥ 90% of the time (${(m.exactRecall * 100).toFixed(1)}%)`, () => {
    expect(m.exactRecall).toBeGreaterThanOrEqual(0.9);
  });
});
