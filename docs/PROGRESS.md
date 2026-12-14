# Progress log (accuracy work)

The plan is in [PLAN.md](PLAN.md). This file says what's done, the current numbers, and what to do next,
so a new work session can pick up from here.

## How to work on this

- Branch: `claude/ecstatic-galileo-2lfrzk`. Commit and push at every checkpoint.
- `npm test` (includes the matching benchmark: fails if "Same product" precision < 99 %) and `npm run typecheck`
  must pass before each push.
- **Don't run Prettier**: the repo has no Prettier config, so it rewrites whole files in another style.
- `node scripts/bench.ts --fails` lists every benchmark case the matcher gets wrong (all `bench/*.tsv`;
  `--file=bench/x.tsv` for one set).
- **Live lab**: edit `lab/trigger.json` (bump `run`, list jobs from `lab/jobs/`) and push. GitHub Actions
  runs `scripts/lab.ts` on the real sites (US runners: Blinkit, JioMart, DMart, Meesho, Snapdeal block them;
  Amazon throttles, so Amazon shards take long). Get the results with
  `node scripts/lab-fetch.ts <run-id> <dir>` (reads them from the job logs; the archive's tail can be cut,
  results.jsonl comes first so it survives). Run ids:
  `gh api "repos/buildcool/sasta-kahan/actions/runs?branch=claude/ecstatic-galileo-2lfrzk&per_page=5"`.
- `node scripts/lab-rescore.ts <dir> [--site=id] [--all]` re-scores saved lab listings with the current
  matcher (shows what changed). `node scripts/parse-raw.ts <site> <file> [query]` parses a saved page.
- Probing new sites: public search pages only (and Shopify's public `search/suggest.json`). Never use API keys
  or tokens taken from a site's pages, and don't guess internal API endpoints.

## Numbers

| Date | Benchmark cases | Same-product precision | Same-product recall | Other-size precision |
|---|---|---|---|---|
| 2026-12-14 (before) | 296 hand-labelled | 79.3 % | 77.4 % | 73.1 % |
| 2026-12-14 | 301 hand-labelled | 100 % | 95.2 % | 100 % |
| 2026-12-14 (later) | 454 (316 hand + 138 from live lab results) | 100 % | 95.2 % | 100 % |
| 2026-12-14 (run 3 + run 7 review) | 495 (+ 22 product-mode cases) | 100 % | 96.7 % | 100 % |

Lab-derived sets (`bench/lab-grocery.tsv`, `lab-electronics.tsv`, `lab-fashion-beauty.tsv`, `lab-product.tsv`) are real listing
titles from BigBasket, Flipkart Minutes, Flipkart, Ajio and Reliance Digital, labelled by hand. Every hard
error found in them was fixed; they stay as regression checks.

## Done

1. Plan (`docs/PLAN.md`), live lab (`scripts/lab.ts`, `.github/workflows/lab.yml`, `scripts/lab-fetch.ts`),
   query corpus (`lab/queries/typed.txt` 339 searches, `discover.txt` 142 category searches, `grocery.txt`).
2. Benchmark (`bench/*.tsv`, `scripts/bench.ts`, `tests/bench.test.ts`).
3. Matcher rewrite (`src/core/matcher.ts`): product name vs features, extra words = variant, model-number
   canonicalisation, model-code clashes (M2/M3), 5G ≠ 5 g, v2 L ≠ 2 L, packs, TV/luggage/AC sizes, RAM, synonyms.
   Later: medicines (dose = model, strips/"15's"), grocery variants from the title head, BigBasket bilingual
   names, oil 1 L = 910 g, size slack 1.2 % (inches ±0.7"), single-letter models ("Ear (a)"), part numbers,
   "compatible for <brand>", brand only in a shade name, strict plurals.
   Run 3/7 review: a full part number names the product ("HD9252"), "Bip 6" ≠ "bip 5" (number after a name
   word), console storage/controllers are accessories, "Football Shoes" ≠ "nivia football", generic phrase
   searches ("ceiling fan"), microSDXC, speeds/classes/"5 ATM" aren't models, SPF 50+, marketing superlatives.
4. Shorter shared-title searches (`condenseTitle`) and the query ladder (`fallbackQuery`, `checkSiteWith`,
   `engine.searchSite`).
5. Sites: Myntra maintenance page = blocked; Flipkart's new widget-card layout (`findWidgetCards`) and
   "no results" markers (unreadable page = failed check, not "not sold here").
   New: Poorvika, PharmEasy, Netmeds (health category), brand stores boAt / Noise / The Derma Co / Mamaearth
   (`brands` in sites.json: asked only when the search starts with the brand; `siteWanted`).
   Nykaa: a single-size item's `packSize` goes into the title (multi-size items wait for the page check).
6. Bugs: shared-link titles were cut at an apostrophe ("Levi's" → "Levi") in og:title, both when reading a
   shared link and when confirming sizes on product pages (`src/core/html.ts`); entities decoded once;
   share text / clipboard links from BigBasket, Blinkit, Zepto, Swiggy, PharmEasy, Netmeds, 1mg, Snapdeal,
   Shopsy, FirstCry, Poorvika. "You save" only between same-product matches.
7. Product pages report their own price (`productFacts().price`) for the price-correctness check.

Amazon from GitHub's US runners: 104 of 142 searches blocked (run 3), so Amazon is only checked from phones
(`npm run live` on an Indian connection) and from saved fixtures.

Lab run 7 (product mode, shard 2: Nykaa / Ajio / Croma / Netmeds): few exact matches, mostly because the
Flipkart products aren't sold there (cycles, toys, unbranded items) or the search listing has no size;
near misses were reviewed and labelled (`bench/lab-product.tsv`).

## Next

- [ ] Lab run 7 shards 0 and 1 (run 49207568331): review like shard 2 with
      `node scripts/lab-nearmiss.ts <dir>` (rows where a same-brand listing scores ≥ 0.6 but isn't "exact").
- [ ] Lab run 8 (49210271765, `price-check`): compare `best.price` with `page.facts.price` per site;
      if search prices are stale on a site, prefer the page price there.
- [ ] Amazon discover shard (run 49203996985) → Amazon seeds for product mode.
- [ ] Ajio / Croma / Tata CLiQ nomatch review; Myntra works only from phones (check `npm run live`).
- [ ] More sites: Tira, Decathlon, Pepperfry (no product data in plain pages: need another way), FirstCry.
- [x] `config/sites.json` version 3 (new sites, health category, brand stores): phones pick it up after merge.
      Bump it again with every later sites.json change that should reach installed apps.
- [ ] Food (restaurant) prototype: Swiggy dish search vs Zomato (see PLAN.md phase 5).
- [ ] Ajio "empty" pages for some searches (no listings, no empty marker): get a raw page and add the marker.
