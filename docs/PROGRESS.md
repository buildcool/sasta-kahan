# Progress log (accuracy work)

The plan is in [PLAN.md](PLAN.md). This file says what's done, the current numbers, and what to do next,
so a new work session can pick up from here.

## How to work on this

- Branch: `claude/ecstatic-galileo-2lfrzk`. Commit and push at every checkpoint.
- `npm test` (includes the matching benchmark: fails if "Same product" precision < 99 %) and `npm run typecheck`
  must pass before each push.
- `node scripts/bench.ts --fails` lists every benchmark case the matcher gets wrong.
- **Live lab**: edit `lab/trigger.json` (bump `run`, list jobs from `lab/jobs/`) and push. GitHub Actions
  runs `scripts/lab.ts` on the real sites. Get the results with
  `node scripts/lab-fetch.ts <run-id> <dir>` (reads them from the job logs; artifact downloads can be blocked).
  Run ids: `gh api "repos/buildcool/sasta-kahan/actions/runs?branch=claude/ecstatic-galileo-2lfrzk&per_page=5"`.

## Numbers

| Date | Benchmark cases | Same-product precision | Same-product recall | Other-size precision |
|---|---|---|---|---|
| 2026-12-14 (before) | 296 hand-labelled | 79.3 % | 77.4 % | 73.1 % |
| 2026-12-14 | 301 hand-labelled | 100 % | 95.2 % | 100 % |

(The hand-labelled set was used for tuning; the lab-derived set below is the held-out check.)

## Done

1. Plan (`docs/PLAN.md`), live lab (`scripts/lab.ts`, `.github/workflows/lab.yml`, `scripts/lab-fetch.ts`),
   query corpus (`lab/queries/typed.txt` 339 searches, `discover.txt` 142 category searches, `grocery.txt`).
2. Benchmark (`bench/hand.tsv`, `scripts/bench.ts`, `tests/bench.test.ts`).
3. Matcher rewrite (`src/core/matcher.ts`): product name vs features, extra words = variant, model-number
   canonicalisation, model-code clashes (M2/M3), 5G ≠ 5 g, v2 L ≠ 2 L, packs, TV/luggage/AC sizes, RAM, synonyms.
4. Shorter shared-title searches (`condenseTitle`) and the query ladder (`fallbackQuery`, `checkSiteWith`,
   `engine.searchSite`).

## Next

- [ ] Lab run 3 results: parser failures per site (Myntra, Flipkart fashion), held-out match check.
- [ ] Fix Myntra / Flipkart fashion parsing from saved raw pages; add fixtures + tests.
- [ ] Build `bench/lab-*.tsv` from lab results (seeds from discover → compare across sites), label, measure.
- [ ] Health check: one query per category.
- [ ] More sites (Vijay Sales, Purplle, pharmacy, FirstCry, …), then the food (restaurant) prototype.
