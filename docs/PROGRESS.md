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
| 2026-12-14 (runs 3/7/8/9 review, sports) | 568 (+ `lab-sports.tsv`) | 100 % | 99.4 % | 100 % |
| 2026-12-14 (run 10 review, 668 new searches) | 618 (+ `lab-run10.tsv`) | 100 % | 99.5 % | 100 % |
| 2026-12-14 (new categories, offline) | 634 | 100 % | 99.5 % | 100 % |
| 2026-12-14 (run 10 health / Croma / Reliance review) | 653 | 100 % | 99.5 % | 100 % |
| 2026-12-14 (run 11 review, 616 new searches) | 684 | 100 % | 99.6 % | 100 % |
| 2026-12-14 (runs 13–14 review) | 726 (+ 443 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-14 (runs 14–15 review) | 726 (+ 487 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-14 (runs 15–16 review) | 726 (+ 532 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-14 (run 17 review) | 726 (+ 546 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-14 (run 18 review) | 726 (+ 575 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 19 review) | 726 (+ 583 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 20 review) | 726 (+ 616 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 21 review) | 726 (+ 635 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 22 shards 1–2, model codes) | 726 (+ 660 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 22 all shards) | 726 (+ 664 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 23 model codes) | 726 (+ 674 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 24 everyday searches) | 726 (+ 684 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 25 model codes) | 726 (+ 689 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 26 shards 1–3) | 726 (+ 699 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (runs 27–28 grocery, Mumbai) | 726 (+ 704 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 26 all shards) | 726 (+ 707 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (runs 29–30 shards 1–2) | 726 (+ 715 unit tests) | 100 % | 99.6 % | 100 % |
| 2026-12-15 (run 29 shard 3) | 726 (+ 725 unit tests) | 100 % | 99.6 % | 100 % |

Lab-derived sets (`bench/lab-grocery.tsv`, `lab-electronics.tsv`, `lab-fashion-beauty.tsv`, `lab-product.tsv`) are real listing
titles from BigBasket, Flipkart Minutes, Flipkart, Ajio and Reliance Digital, labelled by hand. Every hard
error found in them was fixed; they stay as regression checks.

## Release 1.3 (UI phase)
Accuracy work paused at the owner's request for a UI/UX round, then released as 1.3:
progress bar and skeletons, prices at a glance, Buy button, new home (drops, categories,
getting started), icons, theme setting, watchlist change badge and Check all, My Cards
summary and bank search, price-per-unit sort, offline notice. Accuracy resumes from the
open items below (runs 31 shards 0/2, 34, 35, 38; Harpic scent).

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
8. Price check (lab run 8, 120 product pages: Flipkart 72, Reliance 27, Tata CLiQ 11, Nykaa 10): the price on
   the search page equalled the product page's price every time, so search prices are used as they are.
   Croma's pages carry no price (`productOffers: false`).
9. Matcher, from the Amazon/Croma/Tata CLiQ review of run 3 and the product-mode runs 7:
   refurbished/renewed and combos/bundles/kits/trios/gift sets are "different" (`why.offer`), unless searched
   for; 2-in-1 products and multipacks of the same item stay a size question; "25W Samsung Compatible Charger",
   "Ink Bottles - Compatible PIXMA G3010", "Metal Strap Compatible with Mi Band", "Replaceable Blade",
   razor cartridge packs, "Sleeping Bag Liner" are accessories; "for Men" is not "for <product>";
   "Galaxy A15 (5G) Bumper Case" is a case; appliance litres must match (253 L ≠ 256 L); "120+ modes" no
   longer makes "Pro" into "Pro Plus"; Poorvika's "4GB-128GB"; descriptions (Truly Wireless, Noise
   Cancelling after a part number, Smudge Proof, Skin Naturals, Camping) aren't variants.
10. Sports: new `sports` category and Decathlon (server-rendered search cards: name, price, MRP, link,
    image). Run 9 (60 sports searches): Decathlon matched 32. Type groups for table tennis tables / bats /
    shuttlecocks / tents. Config version 4.
11. Probed and skipped (prices only appear after scripts run, and we don't use private APIs): Tira, 1mg,
    Apollo Pharmacy, Pepperfry, FirstCry. Shoppers Stop answers 403. Tata CLiQ's "empty" rows are real:
    it doesn't sell most phones.

12. Lab run 10 (`lab/queries/typed-2.txt`, 668 new searches over phones, audio, laptops, TVs, appliances,
    kitchen, beauty, health, grocery, fashion, shoes, toys, pets). All ~555 "same product" picks of the first
    two shards were read by hand; wrong ones fixed:
    - titles that name other products ("Loved by Fans of … Xbox Series X", "Inspired by …") no longer match them;
    - spare mixer jars, makeup brushes are accessories; "EOS R50 V" ≠ "EOS R50"; "Airdopes 141 Gen 2" ≠ "141";
    - other kinds: "Shampoo Hair Colour", "Perfume Body Lotion", "Coffee Candy", "Makeup Fixer Spray";
    - gift sets / hampers / rakhi packs / trial packs and "A 50g + B 50g" sets are combos;
    - a search naming a flavour ("pringles original") wants that flavour; more grocery brands;
    - "All Out" is one brand; "boost 500 g" isn't Gytree's "Nutrition Boost";
    - **packs**: a search without a size or pack wants one item, so "Pack of 3" / "3 x 141 g" is "other size"
      (its price isn't set against single items); `pickBest` now ranks other size above lookalikes, like the
      rest of the app; appliances' other capacities are other models ("similar"), and the searched capacity
      wins among lookalikes;
    - missed matches: spec words after the name ("50 HRS Playback", "Massive Bass", "Direct Cool", Poorvika's
      "Boom Headset"), Epson ink bottles, D-Link "Single Band", Domex "Fresh Guard", "Tab A9+", Oreo cookies
      for biscuits, "Trolley Bag" for a suitcase, "Facial Wash", "Tava".
    - Poorvika answers searches for things it doesn't sell with HTTP 404: now "not sold here" (`emptyStatus`,
      config version 6).
13. New categories checked offline before their lab run (`lab/queries/typed-4.txt`, 357 searches: baby,
    stationery, car and bike, pets, toys, tools, lighting, regional grocery, kitchen, appliances). Fixed:
    - diapers: another size (M vs L) is another product; "Large" = "L", "Extra Large" = "XL"; "Diapers",
      "Size" in the title only describe;
    - baby-only brands (Cerelac, NAN, Similac, Avent, Lal Tail…): "Baby", "Infant Formula", "Stage" describe;
      a flavour after the comma counts ("…, Wheat Apple Cherry" is not "wheat apple"); bottle nipples are spares;
    - liquid vs powder detergent (2 L vs 2 kg) is another product; "12 pack" is a pack count like "pack of 12";
    - pens ("Ball Pen"), bike oil ("4T … Synthetic Engine Oil"), calculators ("Scientific"), glue, paint,
      fans ("BLDC"), "PIC 20.0" = "PIC 20";
    - a drill or tool kit is one product (not a combo); cooker valves and whistles are spares.
14. Run 10 shards 0 and 3 (Croma, Reliance, Netmeds, PharmEasy, Amazon) reviewed. Fixed:
    - one-word brands that are everyday words (boost, rasna, tang, vim, surf…) must open the title:
      "MOIZ XL Hydro Boost Cream", "… Immunity Booster", "Jiva Ayurveda Rasna Saptak Kwath" are other products;
    - glucometer test strips / lancets alone are consumables, not the meter;
    - real products that were read as accessories: "3 Blade … Ceiling Fan", "Cord-Free Vacuum", "PS5 825GB SSD …
      Console", "PG-47 Ink Cartridge" (for a cartridge search), a printer "with 1 Extra Ink Bottle",
      "Razor & 8 Cartridges";
    - "Air Conditioner" = AC, "Blood Pressure" = BP, "2nd Gen" = "2nd Generation"; Wi-Fi, AIO, colour describe;
    - "OnePlus Pad Go 2" is the next model after "oneplus pad go" (a generation number after an electronics name);
    - "JioBharat B2 … Locked for Jio Network" is Jio's own phone.
    Croma's and Reliance's other no-match rows are models they no longer stock (Croma lists current phones only).
15. Run 11 (`typed-3.txt`, 616 searches) shards 1–3 reviewed (Flipkart, Ajio, Poorvika, Nykaa, Tata CLiQ,
    Decathlon, Reliance, PharmEasy). Fixed:
    - "Xbox Series X", "Evofox Elite X": the X is the model (only "3 x 125 g" is a count);
    - a power bank isn't the wireless charger; a glucometer isn't its strips (both ways);
    - word-like brands (mac, milo, action, spaces, sunrise…) must open the title: "Lipstick (Mac Red)",
      "Milo Coffee Mug", "Urban Space" bedsheet, "Golden Sunrise" coffee are other brands; M.A.C = mac;
    - "2 in 1 Mopping", "5 in 1 Convertible" are features, not model 2 / 5;
    - a spare "HL7756 … Juicer Jar" isn't the mixer; "Racquet & Machine + Refill" isn't the refill;
    - a shirt isn't a T-shirt; case = cover; "Hooded Sweatshirt" = hoodie; flip flops = slippers;
      nail lacquer = polish; "Slim Men Jeans" = slim fit; U.S. Polo = us polo; Kasoori = Kasuri;
    - matched now: "Charger in the Box", "Full Sleeve" jackets, "Back Strap Clogs", "Boxer Shorts",
      "Tempered Glass Screen Protector", "Canon R10" for "canon eos r10".
29. Run 17 (`seeds-4.txt`, 420 titles shared from Croma, Reliance, Flipkart, Poorvika, Tata CLiQ, Nykaa, BigBasket,
    PharmEasy, Netmeds, searched on every other site): Flipkart 236 ok, Poorvika 121, Reliance 107, Croma 102,
    Ajio 25, Tata CLiQ 24, Nykaa 21, PharmEasy 13, Netmeds 11; Amazon blocked 405/420, Myntra and Meesho all.
    Of 284 "same product" picks, 7 were wrong; fixed: TV model codes that start with the screen size
    (43UA82006LA vs 43UA83006LA, 55Q7F vs QA55S85HAELXL; another size of the same code stays "other size"),
    QLED vs OLED, a code ending in "…TB" (FHD1207STB) read as a storage size, "Food Processor" for a mixer grinder,
    "2 Year - resQ Care Plan … Water Purifier" for a smartwatch plan, "Xcel Lumo" for the "Xcel Edge" AC,
    "Transformer-M" for the "Transformer". Missed matches now found: "Air Conditioner" no longer puts an AC into
    beauty (it was read as hair conditioner), "Zeb-Sound Feast", "Armor"/"Armour", "New Launch", "Vertical" geyser.
    Tata CLiQ no longer sells most appliances and many phones (its search returns other items); its price
    filters ("₹1,001-₹2,000") were read as listings and are now dropped.
30. Run 18 (`seeds-5.txt`, 382 fashion and beauty titles shared from Ajio, Nykaa, Flipkart, Tata CLiQ, Reliance,
    searched on every other site): Amazon answered again (367 searches, 135 matched), Flipkart 68 of 271,
    Nykaa 51 of 280, Tata CLiQ 37 of 308, Ajio 28 of 291, Decathlon 1 of 160 (it sells little of this).
    Wrong "same product" picks fixed: another makeup shade number ("Tea Rose 10" / "Bloodmoon 20", "4-5 Medium" /
    "0.5-2 Very Light"), bundles with a second product of the brand ("Face Wash … 100g & Pond's Face Powder"),
    "Kajal, Eyeliner and Mascara Set" for the kajal, hand wash vs hand cream, shampoo vs hair oil, cream vs lotion,
    perfume vs deo, non-padded vs padded bra, kurta set vs kurta, short Luxottica codes (0OO928), "TSS Originals:"
    design names. Missed matches now found: "Gym", "NY", "Cosmetics", "Finish", "Volumizing" as descriptions,
    a Casio code beside the shared model code (D216 with B640WMR-5ADF), boAt's "Signature Sound" tagline.
    Left as they are: shade names without numbers, colour differences in fashion (same product, other colour).
31. Run 19 (`typed-6.txt`, 200 everyday searches: home, kitchen, gaming, cameras, watches, bags, sports, tools,
    stationery, toys, baby, nutrition, grooming): Flipkart 151 ok, Tata CLiQ 43, Nykaa 36, Ajio 33, Croma 25,
    Reliance 22, Poorvika 17, Netmeds 16, PharmEasy 10; Amazon blocked again (169 of 200), Myntra and Meesho all.
    Fixed: a version numeral right after the model number is another model ("Nikon Z50 II" for "nikon z50",
    "R6 Mark II"), "PC Jeweller" (the word "pc" was dropped as a piece count, so "PC Chandra Jewellers" matched).
    Also from run 18's near misses: two sized products joined by "&" are a bundle ("Facial Wash, 150ml & …
    Moisturising Facial Wash, 150ml"), Simple's "Kind to Skin". Broad searches ("fossil watch men") give a named
    model as "similar"; that is intended.
32. Run 20 (`seeds-6.txt`, 322 home, kitchen, electronics, sports, baby and nutrition titles shared from one site and
    searched on the others): Flipkart 76 ok, Tata CLiQ 31, Reliance 28, Ajio 26, Croma 22, PharmEasy 16, Nykaa 15,
    Netmeds 15, Poorvika 11, Decathlon 4; Amazon blocked 252 of 261. Fixed: "25g Protein Per Scoop" is not the tub's
    size (a 36 g whey sachet now shows as another size of the 2 kg tub), a camera "Body Only" is not the kit with a
    lens, a case or charger "for Galaxy S25 Ultra" is not one for another phone, a diaper bag is not the diapers,
    "R for Rabbit" is one brand (its name was cut at "for"), 3-jar vs 2-jar mixers, SSD vs hard disk, pack sizes like
    "25x16", Decathlon's "Domyos - Home Kettlebell" names, dark/light colour words, "kitten heels", "for baby"
    products, Alexa devices, watch straps and razor blades no longer taken for accessories.
    A shared product with nothing but its brand in common with a listing is no longer "similar" ("Marvel's
    Wolverine For PS5" vs "PlayStation Plus", diaper pants vs baby bedding). It steps aside when a model code or
    any other name word matches, so another TRESemmé conditioner or Volini gel stays a "similar" alternative
    (a looser version, "most name words missing", removed correct earbuds and track pants matches).
33. Run 21 (`grocery-3.txt`, 208 grocery and household searches from Saket, New Delhi): BigBasket 95 same item,
    43 other size, 39 similar, 28 not stocked; Flipkart Minutes 71 / 34 / 54 / 46; Flipkart 57 / 35 / 41 / 74.
    Blinkit, JioMart and DMart blocked every search from the US runners again (phone-only checks).
    Fixed: "Tata Sampann Organic … Toor Dal" is another line than the plain dal (the organic rule only looked right
    after the brand's first word; now two-word brands of staples too, not "Bella Vita Organic"), "200 g, 10 Units"
    is ten slices in one 200 g pack (it read as ten packs), listings that leave out the maker ("Bournvita …" for
    "cadbury bournvita", KitKat or Maggi without "Nestlé"), eggless mayonnaise is the veg one, "FUNFOODS by
    Dr. Oetker", "Celebrations 60g & 5 Star … 40gx2" is a combo. Words that only describe the plain product:
    "Gram Flour" / "Chana Dal Fine Besan" for besan, "Kali Mirch" beside black pepper, "Processed" cheese
    slices, "Danedar" ghee, "Kachi Ghani" mustard oil, "High Fibre" digestives, "India's" Magic Masala, Colin
    "Glass and Surface", Salt Lite "15% Low Sodium", "Power Breakfast", Pears "Glycerin", Gits "Dessert Mix".
    Left as they are: a search without a flavour takes any flavour (Glucon-D orange, Tulsi Lemon & Ginger);
    "Classic" stays a variant word (Mother Dairy Classic Dahi shows as "similar").
34. Model-number searches (offline check of 239 codes taken from earlier runs' listings, then `codes-1.txt` for a lab
    run): a search by a full model code ("samsung ua43f5600fuxxl", "asus k3605vc-rp412ws", "apple mw1k3hn") now
    takes the listing with that code as the same item, whatever else its title says (was "similar"); 162 → 227 of
    239 exact. Not for a laptop's short code ("A514-54H" covers several RAM/SSD configurations), not when the
    listing is made "for", "compatible" with or a "replacement" for it, and accessories stay accessories ("PHILIPS
    HL7756 Mixer Juicer Jar" is a spare jar named after the mixer). Also: Hitachi "RAS.Y518PCAISL" and LG
    "…E1.AMLG" codes split from their prefix/suffix, "Zodiac 2.0 MG-235" isn't 2 mg, grooming and ducting kits
    are one product.
35. Run 22 (`seeds-7.txt`, 380 titles of every kind shared from Flipkart, Croma, Reliance, Tata CLiQ, Ajio, Nykaa,
    Poorvika, Netmeds, PharmEasy), shards 1–2 (Flipkart 154 ok, Poorvika 48, Ajio 36, Nykaa 51, Tata CLiQ 48,
    Decathlon 5). Fixed: a watch's case size (the 40 mm Apple Watch isn't the 44 mm one), "Calvin Klein Jeans" /
    "Pepe Jeans" are brands (a CK Jeans shirt matched CK jeans), Carvaan Premium vs Carvaan, Fire TV Stick HD vs 4K,
    a rechargeable toothbrush vs a manual one, a necklace vs a ring, "Oven Toaster Grill (OTG)" / "OTG" as one word
    and "60-Litre" as a size (OTG searches now find the exact size: Morphy Richards 25/29/30/40 L, AGARO 30 L),
    "Voltage Stabilizer". Makeup: a shade number the listing doesn't state now gives "similar" (it can't be
    confirmed), "Shade-03" reads as shade 03, and shade numbers before a word starting with "g" ("162 Goddess")
    were dropped as grams: the MARS "Shade-03" foundation had been matched to a "Shade 05" search. The
    brand-only rule now skips two-word brands ("Calvin Klein" vs a CK One perfume).
    Shards 0 and 3 (Croma 44 ok, Reliance 41, Netmeds 24, PharmEasy 25, Amazon 12; Myntra and Meesho blocked):
    a "KB216, MS116 Combo Set" isn't the KB216 keyboard alone, "80 Effervescent Tablets" is a count (it had
    matched a 20-tablet tube), a model code written with the maker's prefix ("FS-RAW318HIDO" for "RAW318HIDO")
    is the same code, a product's own part number counts wherever its title puts it (Flipkart and Croma put it
    last: "…, 43UA82006LA", "X1607CA-MB142WS"), Croma's "Firetv", and "Streaming Device" only describes it.
    Reliance no-match review: a full 10+ character SKU code in the listing is that product, with or without the
    region letters Reliance drops ("WD12FB8B94GB" for "WD12FB8B94GBTL", "AR50H18D13H" for "AR50H18D13HNNA"), and a
    washer dryer's "12/7 kg" / "9/6/3 kg" is its wash size. Across runs 7–22 this found exact matches that had been
    missed for Samsung ACs and fridges, LG microwaves and washers, a Bosch fridge and an HP laptop. Search queries no
    longer split "Wi-Fi" into a stray "fi" or add "compatible" as the product noun.
36. Run 23 (`codes-1.txt`, 240 searches by brand and model code, e.g. "lg mc2146bl", "haier s800qt"): Flipkart 96 found,
    Reliance 82, Poorvika 45, Croma 41. Of 265 "same product" picks, every listing but one has the searched code (that
    one is the same Xiaomi TV under its longer code). Of 37 listings that had the code without being called the same
    product, fixed: "Bottom Mount" fridges and "Hair Straightening Brush" are not accessories, region suffixes after a
    dot up to 8 letters ("MC2146BL.DBKQILN"), a TV's code with its screen size in front ("55S800QT"), and
    "Additional Wireless Subwoofer". Left as they are: Acer's short laptop codes ("A325-42") cover several
    configurations, so they stay "similar"; a code search that only finds a spare part made for that model stays
    "different".
    A search by an accessory's own long code ("anker a2636y21", "optisafe swtgopglsaa17") now finds it: the listing
    named by the code before its accessory word, with no device in between, is the searched item; "Washing Machine
    Cover for Samsung WD12FB8B94GB" and "PHILIPS HL7756 Mixer Juicer Jar" stay accessories.
37. Run 24 (`typed-7.txt`, 166 new everyday searches: personal care, home, baby, health, grocery, gadgets): Flipkart
    124 found, Nykaa 32, Tata CLiQ 20, Reliance 15, Croma 16, Netmeds 15, PharmEasy 17, Ajio 17, Poorvika 12. Of 116
    "same product" picks, 3 were wrong; fixed: a "Wired Mouse and Keyboard" combo for the mouse, "Manforce 3 in 1"
    is the line (a chocolate pack isn't it; "3 in 1" counted only for beauty before), and Band-Aid is a brand
    (Medigrip's "Band Aid" is similar, not the same). Missed matches fixed: anodised/anodized, sunscreen/sunblock,
    "1 percent" = 1%, "Tab" = "Tablets". Ajio lists many products without a size, so they stay "similar".
38. Run 25 (`codes-2.txt`, 210 more brand + model-code searches): Flipkart, Reliance 56, Croma 32 and others found
    224 "same product" listings, every one with the searched code. Fixed from the misses: HP laptop codes with the
    screen size in front ("15-FD0664TU") and HP's configuration codes ("fd0664tu") as full codes, Hitachi's extra
    digit ("RAS.G312PCDISS1" for "g312pcdiss"), Samsung TV codes around the model ("UA98U9000HUXXL" for "u9000h";
    this also found the same Samsung TVs across Croma and Reliance in shared-product runs), and "2 Channel" only
    describes a speaker. Left: chargers, ink and mounts whose own short code is the search stay "different", since
    a spare made for a model reads the same way.
39. Run 26 shards 1–3 (`seeds-8.txt`, product mode): 8 wrong "same product" picks fixed. An ink bottle's colour
    (GT52 Cyan vs Yellow), a fan's kind (table vs pedestal vs wall), a mouthwash's flavour (Coolmint vs Original),
    baby wash vs baby cream, a speaker's "Essential 2" (the second generation), a fruit flavour (Watermelon vs Orange)
    and PharmEasy's "72 Pcs/Pack - Pack Of 3" (216 wipes, not 72) now keep them apart. Checks now rescore every
    saved run (23 runs, 32,000 rows) with the old and new matcher side by side, so each change is seen in full.
40. Run 27 (`grocery-4.txt`, 205 new grocery and household searches from Powai, Mumbai): BigBasket 77 same item,
    21 other size; Flipkart 56 same item, 22 other size. Every "same item" pick checked by hand; one search is
    really two products ("mars bar": the chocolate, or Mars Cosmetics' lip balm "Gloss Bar"). Fixed: "Butter Milk"
    is buttermilk (it was a 180 ml size of "organic milk"), and seedless, tender and multipurpose only describe a
    product. Zepto is app-only from the lab; Amazon Now isn't fetched.
41. Run 28 (Flipkart Minutes from five places): Andheri and Bandra answer, Pune is refused at the location check,
    Powai passes the check but every search is sent to the Minutes home page. The app read that as "not sold here"
    for every product; now it says "doesn't deliver here" (`noDeliveryMarkers`, config version 7).
42. Run 26 shard 0 (Croma, Netmeds, Mamaearth; Amazon mostly blocked): a 7-item grooming kit is not one body spray
    from it, and Creamy peanut butter is not Crunchy (Flipkart, Netmeds and Nykaa now all show the Creamy jar).
43. Run 29 shards 1–2 (`seeds-9.txt`, product mode: Flipkart, Ajio, Poorvika, boAt, Nykaa, Tata CLiQ, Decathlon):
    7 wrong "same product" picks fixed. VIP "Strolly55" is a line's name run into its size, not a part number
    (so "Zorro" is another line than "Fiesta"); a watch's strap material (leather vs steel); Shilajit "Double Gold"
    vs "Gold"; PentaSure HP was read as electronics (HP), which turned off the flavour check (Banana Vanilla vs
    Chocolate); period panties "L - XL" vs "XL-XXL" (size ranges); a skin-oil refill vs the bottle (a plain search
    still takes either). Glucose test strips: "Blood" only describes them (the 50-strip pack on Netmeds).
44. Run 30 (`typed-8.txt`, 158 everyday searches typed loosely: "i phone 16", "boat earbuds", "deo for men",
    "washing machine 7kg samsung top load"; Flipkart 128 ok, Croma 43, Reliance 45, Poorvika 43, Nykaa 44, Tata
    CLiQ 56, Netmeds, PharmEasy): every "same product" pick fits its search. Also from run 29: an iron's water tank
    ("210ml Steam Iron") isn't a pack size, so the same Usha and Bajaj irons now match on Flipkart and Reliance.
45. Run 29 shard 3 (Reliance, PharmEasy, Derma Co): which listing is picked.
    - The searched product out of stock now beats a look-alike in stock: the card says "out of stock" instead of
      showing another model ("Galaxy A57 12 GB" out of stock, not the 8 GB one; "GOBOULT Saber", not "Drift+").
      Within one label, a listing in stock still wins.
    - At the same price, the closer title wins: the phone in the searched colour, not the first one listed.
    - A razor with its handle isn't a pack of refill blades; "Whey … with Micronised Creatine" isn't the plain whey;
      when a title gives both "2 lbs" and "1.032 kg", the metric weight counts.
    - A case "for Galaxy S25 Plus" isn't the plain S25's case; a "Router Battery Compatible with …" isn't the router.
46. Run 31 shard 1 (`seeds-g1.txt`, BigBasket and Flipkart grocery titles searched on Flipkart from Bengaluru):
    "Haldiram's Namkeen - Navratan Mix" isn't "All In One Namkeen" (the words after a grocery title's dash name its
    line), plain seedless raisins aren't black raisins (raisins, walnuts, pistachios, makhana are now grocery), and
    sanitary pad sizes count ("XL+" isn't a mixed "3XL+, 5XL" pack).
47. Run 29 shard 0 (Croma 35 ok, Netmeds 38, Amazon mostly blocked): infant formula stages count (Aptamil "1 …
    From Birth" isn't the Stage 2 tin) and a cottony pad isn't the dry-cover one. Run 29 is fully reviewed.
48. Run 31 shard 3 (BigBasket 38 ok): baby powder isn't baby wash (talc is its own kind of product).
28. Run 16 "similar" review (missed matches): words that only describe the plain grocery product (veg, vegetable,
    homogenised, freeze-dried, curd, creme, doodh, plain, value) no longer make another product, so "Ching's Secret
    Schezwan Chutney", "Eggless Veg Mayonnaise", "Masti Dahi Plain Curd" and "Taaza Homogenised Toned Milk" match.
    "Rolled", "low" and "plastic" stay meaningful (Quaker Oats vs Rolled Oats, Jordan 1 Mid vs Low, a mop refill).
    Dog / cat food vs biscuits and treats (a free bone with the food is still the food); vegetable and rice are
    pet-food flavours (Pedigree Chicken, Egg & Rice ≠ Chicken & Vegetable).
27. Run 15 shards 0 and 3 (Croma 98 ok, Reliance 95, Netmeds 28, PharmEasy 32; Amazon blocked 316/407, Meesho and
    Myntra blocked): of 119 "same product" picks, 10 were wrong; fixed: large appliances whose model codes are
    unrelated (LG MJEN326SFW vs MC3286BLU, US-Q18DNXE vs AS-Q19XNXE), IFB series codes (SXN 7012 vs MBN 7012K),
    "Nothing Phone (3)" vs "(4a)", LG OLED C5 vs G6, Vicks "Xtra Strong" vs plain, Glucon-D Nimbu Pani vs Regular.
    A colour code on the same model (Haier HRD-2103BNSA vs HRD-2103CBS) stays the same product.
26. Run 16 (`grocery-2.txt`, 408 grocery searches from Koramangala, Bengaluru): BigBasket 323 ok, Flipkart Minutes
    285, Flipkart 249; Zepto and Instamart only from the app. 38 searches matched nowhere, almost all because the
    sites don't stock them. Fixed: "Shudh Chakki" is Aashirvaad's plain atta; idly = idli; sugar-free, organic,
    dry dates and instant tea are other products than the plain one ("Amul Sugar Free Dark Chocolate", "Dabur
    Organic Honey", "Lion Dry Dates", "Society Masala Instant Tea"); "Buy 3 Get 1" and "Pack of 4 - 288 wipes"
    count the whole bundle; "baby wipes 72" asks for 72.
25. Run 15 leftovers and app fixes: glucose test strips ≠ a meter kit "with 25 strips" (both ways); a short beauty
    name whose line is plain words ("NIVEA Fresh Pure Shower Gel") is another line when both words are missing.
    App: scanning a barcode now cancels the running search; the language chip shows the phone's language until
    one is picked; login / logout no longer undo a settings change made a moment before. Lab: a shard whose sites
    all skip (Instamart is app-only) no longer fails the run.
24. Run 14 shard 0 (Croma 67 ok, Netmeds 29 ok; Amazon blocked 331/337, Meesho all): a model code the search
    didn't give is one of the products it asks for ("IdeaPad Slim 3 15IRH10"); "Intel Core i5" = i5; "240 FPS",
    "5.3K", "Eau De Parfum", "Personal Air Cooler", "Microwave Oven" are descriptions; 1 TB = "1000 GB" drives;
    "Black Edition", "Momentum True Wireless" are other lines; "Black & Tri-color" ink is a combo.
23. Run 15 (`seeds-3.txt`, 420 shared titles; shards 1–2: Flipkart 266 ok, Poorvika 73, Tata CLiQ 78, Nykaa 75,
    Ajio 69; Decathlon 4). Of 224 "same product" picks, 15 were wrong; fixed:
    - slim ≠ straight / regular / relaxed fit; "Go Walk 7 - Daley 2" ≠ "Go Walk 7 - Easy On 2" (the name after
      the dash); Ocean Fish ≠ Tuna pet food; Sugar Free ≠ plain; "F Pro" ≠ "X Pro";
    - model codes with dashes or region suffixes (HWM80-310BK ≠ HWM80-316BK, T70VBMB4ZD.ABMQEIL ≠ T70VBMB1Z);
      ACs: any other code is another model (IC318ZXU ≠ IC318GXU, FTKM50TV ≠ FTKM50XV, Lloyd GLS18I3A…);
    - "2 in 1 Moisturizer & Sunscreen" ≠ the sunscreen; "Serum Cream" ≠ the serum; "2 x 30 Tablets" = 60;
      "10 Test Strips" ≠ "Test Strips - 50";
    - shared electronics: brand, line and model found ("JBL Tune 770NC", "Sony WF-C510") is the product, however
      many feature words the two sites add.
22. Brand-only guard: any shared word beyond the brand (not colour, size, number, audience, RAM, 4K…) makes a
    similar product, so two TRESemme conditioners are similar but a Samsung fridge and Galaxy Buds 3, or a
    Motorola phone and tablet, aren't. Reliance drops "Galaxy" / "Tab" ("Samsung M36", "Lenovo M11");
    Google / Android TVs are smart TVs. Offers: a card offer for any card no longer skips membership offers.
21. Run 13 shard 0 (Croma, Netmeds) and run 14 (337 new 2026 searches; Flipkart, Poorvika, Reliance, PharmEasy, Nykaa,
    Tata CLiQ, Ajio):
    - part numbers of the same shape that differ before their last number are other models (AR50F19D1XH ≠
      AR60F19D13W, ID312NNU ≠ IA311ZXU, RT40H28U2PHL ≠ RT40H28W2PNL); a colour letter after it is the same model;
    - Wi-Fi vs SIM tablets and watches ("Tab S10 FE 5G" ≠ Wi-Fi), star rating ("3 Star … 5 Step" ≠ 5 star),
      "12gb 256gb" in a search is the RAM, a twin-lens camera kit isn't the one-lens kit, "4 Compact" isn't the 4;
    - "Durex | Air Ultra Thin |": a brand before the first "|" keeps the name; PharmEasy's "| Xtra Strong |" is
      the variant; "10 Condoms", "20 Pads", wipes are counts; "Works with JioAirFiber" is an accessory;
    - a shared title's specs that the listing doesn't state ("Emberton II 20W", "5 Star … 3 Blade" fan) no
      longer lower it; "Truly Wireless in-Ear" = TWS; "Digital" is a feature (only "Digital Edition" is another
      console); a listing with only the brand in common isn't "similar" (a Crompton iron for a Crompton cooler).
20. Description words aren't variants: "Travel Adapter", "Rust-Proof", "Multi-function … Ink Tank" (and A4 on
    a printer), "Covers 355 Sq Ft", "… Carbon Filter Air Purifier", Flipkart's "Room/Personal" cooler; "Air Cooler"
    and "Air Purifier" name the cooler and purifier; adapter = charger; racket = racquet; a camera "with 18-45 mm"
    is the kit; "Set of 2 Baby Lotion and Baby Wash" is a combo; arm vs wrist BP monitors; whey in pounds;
    "Gold Standard Isolate", gainers and creatine are other lines; a MagSafe power bank needs MagSafe; Switch games
    aren't the console. Share text puts the same-product prices first and labels the rest.
19. Run 13 shard 3 and run 12 shard 0 (Reliance, PharmEasy, Croma, Netmeds):
    - AC part numbers with the same number and other letters are other models (ATKM50XV ≠ FTKM50TV,
      IA518NXUS ≠ IE518QNURS); the same start is the same model (FTKC35XV = FTKC35XV16WAA);
    - flavours now count for medicines and supplements too ("Digene Mint" ≠ Orange, ON Vanilla ≠ Chocolate,
      "Protinex Original" ≠ Chocolate), and in any listing that says "Flavour";
    - a glucometer isn't its test strips; baby powder isn't baby soap; "New Baby" diapers are size NB, and
      "Diaper(s)" isn't size S; "aquaguard filter" isn't a "Water Purifier with … Filter Technology";
    - matched now: "Manual Razor", "Compact Speaker", "Optical Mouse", "Cord-Free" vacuum, a charger whose
      "Compatible with … iPhone SE" list isn't its name, "SRS-XB100/HZIN", and shared titles with a wattage
      the listing doesn't state (Sony XB100, Dyson V8, Marshall Emberton II) once the model itself matches.
18. Run 13 (430 shared product titles from 11 stores, searched on every other store):
    - men's vs women's is another product (Skechers Go Walk 6, Ultraboost 5, Air Jordan 1, Revital H);
    - sneakers aren't sandals or slides; earbuds aren't over-ear headphones (Flipkart's "Headset" is either);
      semi vs fully automatic, split vs window, top vs front load, direct cool vs frost free are other machines;
    - "3 in 1 Body, Face & Hair Wash" is a body wash, not the deodorant; "Kettle+Water Bottle" is a combo;
      "Tava (CIT22)" isn't the AT22 (same number, other letters);
    - in a shared electronics title the type words ("TWS Earbuds", "Portable Bluetooth Speaker") weigh less
      than brand, line and model, so "JBL Wave Beam True Wireless", "boAt Nirvana Ion, 120H Battery…" match.
17. Run 11 shard 0 and run 12 shards 1–2 (baby, stationery, car, pets, toys, tools, regional grocery):
    - a brand + appliance-type search fits any of its lines and models ("havells ceiling fan 1200 mm" = Reo
      Vaayu, "racold geyser 15 l", "goldmedal extension cord", "ambrane 10000mah power bank", LED bulbs,
      drills, helmets, chimneys, gas stoves); groceries and beauty keep their variants ("Amul Cow Ghee" ≠ "amul ghee");
    - a fan heater isn't a fan; "Pack of 20" bulbs are another size (big packs count unless they're pads,
      wipes, strips…); a searched count isn't a pack ("connector pens 25" = "Set of 25");
    - a whistle is a spare only for cookers; "G29 Driving Force Wired Controller" is the G29;
      mouthwash / deodorant / Awaleha are just the product's type.
16. Medicines: a strength isn't a tablet count ("Dolo 650 Tablet", "Combiflam 400"), and a letter after the
    name is another formula ("Becosules Z", "Pan-D", "Neurobion Forte RF"). Offers: "Save ₹2,000 with HDFC"
    is read, and "for Prime members" / VIP / Insider / NeuPass offers need that membership.

Amazon from GitHub's US runners: 104 of 142 searches blocked (run 3), so Amazon is only checked from phones
(`npm run live` on an Indian connection) and from saved fixtures.

Lab run 7 (product mode, shard 2: Nykaa / Ajio / Croma / Netmeds): few exact matches, mostly because the
Flipkart products aren't sold there (cycles, toys, unbranded items) or the search listing has no size;
near misses were reviewed and labelled (`bench/lab-product.tsv`).

## Next

- [x] Lab run 7 shards 0 and 1 reviewed (`lab-nearmiss.ts`); remaining near misses are listings without a
      size in the title (Nykaa/Ajio; the product-page check settles those) or real other shades/lines.
- [x] Lab run 8 price check: no stale search prices found.
- [x] A bigger typed run for coverage: run 10 (668 new searches, `typed-2.txt`); shards 1–2 (Flipkart, Ajio,
      Poorvika, Nykaa, Tata CLiQ, Decathlon, brand stores) reviewed by hand, see Done 12.
- [x] Run 10 shards 0 and 3 reviewed (see Done 14). Amazon blocked 489 of 668, Myntra and Meesho all: phone-only.
- [x] Next coverage run: run 11 (`typed-3.txt`, 616 searches, started) and `typed-4.txt` (357 searches:
      baby, stationery, car and bike, pets, toys, tools, regional grocery) ready as `lab/jobs/typed-4.json`.
- [x] Run 11 shard 0 reviewed (Amazon blocked 592/616, Meesho all; Croma 86 ok, Netmeds 46 ok): see Done 17.
- [x] Run 12 shards 1–2 reviewed (Flipkart 262 ok of 357, Ajio, Poorvika, Nykaa, Tata CLiQ, Decathlon): Done 17.
- [x] Run 12 shard 3 (Reliance 39 ok, PharmEasy 15 ok; Myntra blocked) reviewed: no wrong picks.
- [x] Run 12 shard 0 reviewed (Croma 45 ok, Netmeds 20 ok; Amazon blocked 280/357, Meesho all): Done 19.
- [x] Run 13 shards 1–2 reviewed (Flipkart 233 ok of 300, Poorvika 77, Nykaa 70, Tata CLiQ 102; Ajio blocked): Done 18.
- [x] Run 13 shard 3 reviewed (Reliance 69 ok, PharmEasy 35 ok; Myntra blocked): Done 19.
- [x] Run 13 shard 0 reviewed (Croma 65 ok, Netmeds 33 ok; Amazon blocked 369/430, Meesho all, Instamart needs a location): Done 21.
- [x] Run 14 (`typed-5.txt`, 337 searches) shards 1–3 reviewed (Flipkart 243 ok, Poorvika 72, Reliance 88, PharmEasy 25,
      Nykaa 43, Tata CLiQ 54, Ajio 45; Decathlon 0; Myntra blocked; Zepto/DMart need a location): Done 20–21.
- [x] Run 14 shard 0 (Croma 67 ok, Netmeds 29 ok; Amazon blocked 331/337): Done 24.
- [x] Run 15 shards 1–2 reviewed: Done 23.
- [x] Run 15 shards 0 and 3 reviewed: Done 27.
- [x] Amazon discover shard (run 49203996985): Amazon blocked 140 of 142 searches from the runners, so no seeds; Amazon stays phone-checked.
- [x] Ajio / Tata CLiQ no-match review (run 10): no missed matches; they mostly don't stock the item. Croma: see Done 14. Myntra works only from phones (check `npm run live`).
- [x] Decathlon added. Tira, Pepperfry, FirstCry, 1mg, Apollo: no prices in their plain pages (skipped).
- [x] `config/sites.json` version 3 (new sites, health category, brand stores): phones pick it up after merge.
      Bump it again with every later sites.json change that should reach installed apps.
- [x] Run 16 (grocery with a location) reviewed: Done 26.
- [x] Run 17 (`seeds-4.txt`, 420 new shared titles) reviewed: Done 29.
- [x] Run 18 (`seeds-5.txt`, 382 shared fashion and beauty titles) reviewed: Done 30.
- [x] Run 19 (`typed-6.txt`, 200 everyday searches) reviewed: Done 31.
- [x] Run 20 (`seeds-6.txt`, 322 shared home, kitchen, electronics, sports, baby and nutrition titles) reviewed: Done 32.
- [x] Run 21 (`grocery-3.txt`, 208 grocery searches from New Delhi) reviewed: Done 33.
- [x] Run 22: `seeds-7.txt` (380 titles of every kind from run 20's listings; run 49459369770): all four shards
      reviewed (Done 35).
- [x] Run 23: `codes-1.txt` (240 model-number searches; run 49475511460): reviewed (Done 36).
- [x] Run 24: `typed-7.txt` (166 everyday searches; run 49484921025): reviewed (Done 37).
- [x] Run 25: `codes-2.txt` (210 brand + model-code searches; run 49490089523): reviewed (Done 38).
- [x] Run 26: `seeds-8.txt` (335 product titles from run 24's listings; run 49495426839): reviewed (Done 39, 42).
- [x] Run 29: `seeds-9.txt` (335 product titles from run 26's listings; run 49517103976): reviewed (Done 43, 45, 47).
- [ ] Run 31: `seeds-g1.txt` (260 grocery titles from run 27, product mode, Koramangala; run 49528345738): shards 1 and 3 reviewed (Done 46, 48); 0 and 2 to review.
- [ ] Run 34: `seeds-10.txt` (361 product titles from run 29's listings; run 49539511874): running.
- [ ] Run 31 shards 0 and 2 (Flipkart Minutes 155 ok from Koramangala): picks reviewed; one wrong ("Harpic …
  Lemon" matched "Harpic … Floral"). Adding scent words (floral, rose, marine…) to the flavour check fixed it but
  changed 259 other picks ("Marine Collagen" read as a scent), so it was left out; needs a narrower fix.
- [ ] Runs 34, 35 and 38: were still running when work paused (2026-12-15); fetch with `scripts/lab-fetch.ts`
  (logs kept 14 days) and review.
- [ ] Run 38: `codes-3.txt` (220 brand + model-code searches from listings of runs 26–31; run 49543531048): running.
- [ ] Run 35: Zepto, Instamart and Blinkit read in a real browser from Koramangala (60 grocery searches; run
  49540268801). The lab now has a browser (`scripts/lab-browser.ts`, Playwright with the runner's Chrome) that does
  what the app's hidden WebView does, so these three sites can be checked for the first time.
- [x] Run 36: Swiggy and Zomato restaurant pages in that browser (probe; run 49540865307). Swiggy's restaurant
  page, in a real browser with the location cookie, loads its whole menu itself (`/mapi/menu/pl?…restaurantId=…`,
  150–360 KB), so the hidden browser can capture it as it does Instamart's search. The menu is protobuf, not JSON:
  dish id, name, category, veg / non-veg and `swiggy_listing_price` (paise) are readable as text, but dishes with
  sizes (46 of 84 at Biryani Blues) carry their prices as binary floats that reading the body as text garbles.
  Done (run 37): the lab browser and the app's hidden-browser hook (PageReader.java) now pass a body that isn't
  UTF-8 text as "base64:…" (the hook was tested in Chromium: text unchanged, bytes exact, over fetch and XHR;
  still to check on a phone), and `parseSwiggyMenu` reads the menu with `src/core/protobuf.ts`: every dish's
  name, category, veg flag, stock and price, the default size's price for dishes with sizes (Biryani Blues
  saved as a test).
- [x] Run 30: `typed-8.txt` (158 loosely typed everyday searches; run 49519357829): reviewed (Done 44).
- [x] Run 27: `grocery-4.txt` (205 grocery searches from Powai, Mumbai; run 49510720242): reviewed (Done 40).
- [x] Run 28: Flipkart Minutes from five places (run 49515320748): Done 41.
- [ ] Food (restaurant) prototype: Swiggy dish search vs Zomato (see PLAN.md phase 5).
  - Runs 32–33 (probes from the lab): Zomato's public restaurant pages (`/<city>/<restaurant>/order`) load and carry
    the whole menu with prices in `window.__PRELOADED_STATE__` (`order.menuList.menus[].menu.categories[].category.items[].item`:
    `name`, `price`, `display_price`), and its area listing pages link each restaurant (`/<city>/<slug>/info`).
    Swiggy's public restaurant pages are an empty app shell (no menu in the HTML), so Swiggy can only be read through
    the in-app hidden browser, as Instamart is; that cannot be checked from the lab. magicpin's area listing loads, its
    search does not; EatSure's home page loads.
  - Done: `src/core/food.ts` reads a Zomato restaurant page into its menu (name, area, open now, rating, every dish
    with price, veg / non-veg and availability), with two saved pages as tests; `dishKey` lines up dish names
    ("Wings (6 Pc)" = "Wings - 6 Pieces").
  - Done: Swiggy's menu through the hidden browser (`parseSwiggyMenu`, run 37).
  - Next: find the same restaurant on both apps (name + area), match dishes by `dishKey`, and a "Food (beta)"
    screen; ships only after a check on real phones. Swiggy's home list (run 37) only names a few chains, so
    finding a restaurant needs each app's own search page read in the browser.
- [x] Ajio "empty" pages: they are its new storefront's app shell (no products in the page). A real Ajio search page has the "Best Offers on …" title, so that is its marker; a shell now reads as "could not check" (config version 5).
