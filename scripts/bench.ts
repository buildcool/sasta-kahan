// Matching benchmark: how often the app's "Same product" / "Other size" labels are right.
// Reads bench/*.tsv: mode (q = typed query, p = product title from Share), reference, listing title, truth.
// truth: exact | color (same product, other colour) | fits (one of several products a vague query fits)
//        | size | variant | accessory | different
// Usage: node scripts/bench.ts [--fails] [--file=bench/x.tsv]
import { readdirSync, readFileSync } from 'node:fs';
import { analyze, extractQuantity, label, makeReference } from '../src/core/matcher.ts';
import type { MatchLabel } from '../src/core/types.ts';

export type Truth = 'exact' | 'color' | 'fits' | 'size' | 'variant' | 'accessory' | 'different';
export interface Case {
  mode: 'query' | 'product';
  ref: string;
  title: string;
  truth: Truth;
  file: string;
}

export function loadCases(files?: string[]): Case[] {
  const list = files ?? readdirSync('bench').filter((f) => f.endsWith('.tsv')).map((f) => `bench/${f}`);
  return list.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !l.startsWith('#'))
      .map((l) => {
        const [m, ref, title, truth] = l.split('\t');
        return { mode: m === 'p' ? 'product' : 'query', ref, title, truth: truth.trim() as Truth, file } as Case;
      }),
  );
}

export function appLabel(c: Case): MatchLabel {
  const ref = makeReference(c.ref, c.mode);
  const qty = extractQuantity(c.title);
  const { score, why } = analyze(ref, c.title, qty);
  return label(ref, score, why);
}

/** Is the app's label an error for this truth? "hard" = shown as the same product when it isn't. */
export function judge(truth: Truth, got: MatchLabel): 'ok' | 'hard' | 'soft' | 'miss' {
  if (truth === 'fits') return got === 'exact' || got === 'similar' ? 'ok' : got === 'size' ? 'soft' : 'miss';
  const same = truth === 'exact' || truth === 'color';
  if (got === 'exact') return same ? 'ok' : 'hard';
  if (got === 'size') return truth === 'size' ? 'ok' : same ? 'soft' : 'hard';
  if (got === 'similar') return truth === 'different' || truth === 'accessory' ? 'soft' : truth === 'exact' ? 'miss' : 'ok';
  // different
  return truth === 'exact' || truth === 'size' ? 'miss' : 'ok';
}

export interface Metrics {
  n: number;
  exactPrecision: number;
  exactRecall: number;
  sizePrecision: number;
  hard: number;
  soft: number;
  miss: number;
  fails: { c: Case; got: MatchLabel; kind: string }[];
}

export function measure(cases: Case[]): Metrics {
  let tpExact = 0, appExact = 0, trueExact = 0, appSize = 0, tpSize = 0, hard = 0, soft = 0, miss = 0;
  const fails: Metrics['fails'] = [];
  for (const c of cases) {
    const got = appLabel(c);
    const same = c.truth === 'exact' || c.truth === 'color' || c.truth === 'fits';
    if (got === 'exact') {
      appExact++;
      if (same) tpExact++;
    }
    if (c.truth === 'exact') trueExact++;
    if (got === 'size') {
      appSize++;
      if (c.truth === 'size') tpSize++;
    }
    const j = judge(c.truth, got);
    if (j === 'hard') hard++;
    if (j === 'soft') soft++;
    if (j === 'miss') miss++;
    if (j !== 'ok') fails.push({ c, got, kind: j });
  }
  const exactHits = cases.filter((c) => c.truth === 'exact' && appLabel(c) === 'exact').length;
  return {
    n: cases.length,
    exactPrecision: appExact ? tpExact / appExact : 1,
    exactRecall: trueExact ? exactHits / trueExact : 1,
    sizePrecision: appSize ? tpSize / appSize : 1,
    hard,
    soft,
    miss,
    fails,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv.find((a) => a.startsWith('--file='))?.slice(7);
  const m = measure(loadCases(file ? [file] : undefined));
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(`cases ${m.n} | exact precision ${pct(m.exactPrecision)} | exact recall ${pct(m.exactRecall)} | size precision ${pct(m.sizePrecision)} | hard errors ${m.hard} | soft ${m.soft} | misses ${m.miss}`);
  if (process.argv.includes('--fails')) {
    for (const f of m.fails.sort((a, b) => a.kind.localeCompare(b.kind))) console.log(`${f.kind.padEnd(4)} truth=${f.c.truth.padEnd(9)} got=${f.got.padEnd(9)} [${f.c.ref}]  ${f.c.title}`);
  }
}
