# SastaKahan: plan to 99% accuracy

## 1. What "accuracy" means

"The app is right" is several separate things, and each one can fail on its own. We measure each separately:

| # | Metric | Question it answers | Target |
|---|---|---|---|
| A | **Match precision** | When the app says *Same product*, is it really the same product, variant and size? | **≥ 99 %** |
| B | **Price correctness** | Is the price shown the price the site charges now (selling price, not MRP; coupon counted only when public)? | **≥ 99 %** |
| C | **Match recall** | When a site's search results contain the product, does the app find it? | ≥ 95 % |
| D | **Site readability** | When a site answers, can we read its products? (parser health) | ≥ 99 % of answered requests |
| E | **Coverage** | Share of the big Indian stores checked live (not just a "check manually" link) | every major store per category |
| F | **Offer correctness** | Bank / UPI offers applied only when they really apply to this user | no false savings |

A wrong *Same product* (A) or a wrong price (B) is worse than a miss (C): a miss shows "not found here", a wrong
match makes the user buy the wrong thing or think a site is cheaper than it is. So A and B are the 99 % goals; C is pushed as high as
it can go without hurting A.

Blocked sites (captcha / 403 from that site) count as neither right nor wrong: they show "Check manually".

## 2. Why accuracy is lower than it should be today

Found by reading the code and the daily site check (Dec 2026):

1. **Parsers broken by site changes.** Myntra returns pages the app can't read (open issue #1). Flipkart returns "empty"
   for fashion searches ("levis 511 jeans"): its fashion grid uses a different layout.
2. **Search query too long or too specific.** A shared product title is shortened to 7 words + size. Sites that search
   with AND semantics (Croma, Tata CLiQ, Reliance, JioMart) then return nothing or unrelated items. There is no
   second, simpler query when the first finds nothing.
3. **Matcher gaps.** Word-overlap scoring with hand-picked rules. Known weak spots:
   - phones: colour / RAM / storage variants ("8GB+128GB" vs "8 GB RAM 128 GB ROM");
   - model numbers written differently ("WH-1000XM5" vs "WH1000XM5", "Airdopes 141" vs "Airdopes141");
   - brand written differently ("boAt" / "BoAt", "L'Oreal Paris" / "Loreal", "Mamaearth" / "Mama Earth");
   - pack sizes ("Pack of 2, 100 g each" vs "200 g");
   - colour words in fashion and electronics (a black and a white pair of earbuds are the same price product,
     but a different colour can be a different price).
4. **Few sites per category.** Vijay Sales, Purplle, Smytten are link-only; no pharmacy, kids, eyewear, sports or
   brand stores; no food delivery.
5. **No measurement.** 200 unit tests on ~20 saved pages; no benchmark that says "precision is X %".

## 3. How we get to 99 %

### Phase 0: measure (the lab)
- `scripts/lab.ts` runs the app's own code (same parsers, matcher and request builder) against real sites for a
  list of queries and saves every result as JSON plus the raw pages that failed.
- `.github/workflows/lab.yml` runs it on GitHub's servers (this repo's free Actions minutes), because a phone or a
  dev container can't run thousands of searches. Results come back as a downloadable artifact.
- Two kinds of run:
  - **discover**: broad queries ("sunscreen", "earbuds", "basmati rice") on the big sites → thousands of real product titles (seeds);
  - **compare**: each seed's title goes through the Share flow (title → short query → every site → best match).
- A labelled **benchmark** (`bench/`) is built from compare runs: for each (seed, site listing) pair, is it the same
  product? Labels come from strict rules (model numbers, sizes, identifiers) and human-style review of every
  disagreement. The benchmark is checked into the repo and runs in `npm test`, so accuracy can never silently drop.

### Phase 1: fix what's broken
- Repair Myntra and Flipkart fashion parsing from the lab's raw pages; add fixtures + tests.
- Fix code bugs found in review (each with a test).
- Make the daily health check use more queries (one per category) so a broken layout is noticed in a day.

### Phase 2: matcher to 99 % precision
- Benchmark-driven: every change is kept only if precision does not drop and recall rises.
- Normalise model numbers (join / split letters and digits: `wh-1000xm5` = `wh1000xm5`; `airdopes141` = `airdopes 141`).
- Brand aliases (`loreal` = `l oreal paris`, `mamaearth`, `boat`) and brand-first checks.
- Phone/laptop variant parsing: RAM + storage + colour as structured attributes, compared one by one.
- Pack parsing: "pack of 2 x 100 g" = "200 g" for unit price, but *not* the same product as one 200 g pack.
- Colour: listed separately ("same product, other colour") instead of counted as different or exact.
- Calibrated thresholds per category, chosen on the benchmark.

### Phase 3: recall
- **Query ladder**: if a site returns nothing (or nothing matching), retry once with a shorter query (brand + model,
  or brand + product line + size). Only for that site, only when needed.
- Per-site query style: some sites prefer fewer words; some need the size out of the query.
- Read more than the first results page only where it's cheap (JSON APIs).

### Phase 4: coverage (more sites)
- Turn link-only sites into live ones where their search API is readable: Vijay Sales, Purplle.
- New sites, by category:
  - electronics: Vijay Sales, Poorvika, Sangeetha, brand stores (Samsung, Mi, boAt) where readable;
  - beauty: Purplle, Nykaa (done), Tira, Sugar;
  - health / pharmacy: Tata 1mg, PharmEasy, Netmeds, Apollo 24|7 (medicines, supplements);
  - fashion: Nykaa Fashion, Bewakoof, Snitch, Decathlon (sports);
  - kids: FirstCry; eyewear: Lenskart; home: Pepperfry, IKEA India.
- Each new site: config entry, saved fixture, parser test, lab run.

### Phase 5: food (restaurant delivery)
Grocery is already covered (Blinkit, Zepto, Instamart, BigBasket, JioMart, DMart, Flipkart Minutes). "Food" as in
**restaurant dishes** is a different comparison: the same restaurant's dish on Swiggy vs Zomato (vs magicpin / ONDC
apps), where the menu price, the platform's discount and fees differ.
- Feasible: Swiggy's web menu API and Zomato's web pages both serve a restaurant's menu for a location. A "Food" tab:
  search a restaurant → menus from each app → same dish matched by name → price and offers side by side.
- Harder parts: both need the user's location (already stored), both block automated traffic quickly (needs the
  hidden in-app browser like Zepto / Instamart), and discounts depend on cart value (computed per cart, not per dish).
- Plan: research + prototype after Phases 1–3, behind a "beta" switch.

### Phase 6: price & offer correctness
- Product-page check for the chosen listing: price on the page must equal the price in the search result (or replace it).
- Coupon sanity per site, out-of-stock from the product page.
- Offers: keep `config/offers.json` dated; parse page offers into a benchmark like the matcher's.

## 4. How it gets built autonomously

1. **Loop**: lab run → download results → find failures (broken parsers, wrong matches, misses) → fix with a test →
   benchmark → push → next lab run.
2. **Guard rails**: `npm test` (unit + fixtures + benchmark) and `npm run typecheck` must pass before every push; the
   benchmark precision must not drop.
3. **Work happens on the branch `claude/ecstatic-galileo-2lfrzk`**, with `docs/PROGRESS.md` recording what was done,
   current benchmark numbers and the next steps, so a new session can pick up where the last one stopped.
4. **Be gentle with the sites**: the lab waits between requests to the same site and stops a site after repeated blocks.
5. When a session ends, a scheduled task resumes the work in a new session from `docs/PROGRESS.md`.
