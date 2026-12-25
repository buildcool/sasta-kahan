# SastaKahan 2.0: redesign and "no more glitches" plan

Written 2026-12-24. This file is also the work log: every finished step is ticked and committed, so if a session
stops, the next one reads this file and carries on from the first empty box. Nothing lives only in a session.

- Work branch: `claude/ecstatic-galileo-2lfrzk` (pushed after every step)
- Accuracy work is separate and paused: `docs/PLAN.md`, `docs/PROGRESS.md`

---

## 1. Honest check of today's app

I opened every screen at phone size with real saved shop answers, and tried to break it.

### Why it looks like a college project

| # | What I saw | Fix |
|---|---|---|
| L1 | The app icon and splash screen are still the **framework's default template logo** | Own logo, app icon, splash |
| L2 | Shops are shown as a **letter in a box** ("A", "F", "N") | Real shop logos: Zepto, Myntra, Amazon, Flipkart… |
| L3 | Banks and UPI apps are a wall of ~50 text chips | Logos in a grid, "my cards" drawn as cards |
| L4 | One flat green everywhere: header, buttons, badges, links. Nothing stands out | Neutral screen; green only for "cheapest / you save" |
| L5 | The cheapest price is shown **three times** (box, bars, first card), and the first shop card starts below the fold | One hero, then a compact list: 5–6 shops on one screen |
| L6 | No product picture at the top of a comparison | Picture, name, shops found |
| L7 | Cards are full of text links ("Why this match?", "Find exactly this everywhere", "Open in app") | One clear button; details in a sheet |
| L8 | Emoji as icons, native checkboxes and dropdowns, long grey paragraphs in settings | One icon set, switches, grouped settings, short text |
| L9 | Phone's default font, prices jump in width | Own font with equal-width digits, works for Hindi too |

### Glitches I reproduced

| # | Glitch | Proof |
|---|---|---|
| G1 | **Graphs can't be touched**: no price, date or shop when you press or hover | No touch code in the chart at all |
| G2 | Internet drops during a search, search again → spinner **never stops** | 9 s later: spinner on, 12 rows "Searching…" |
| G3 | **No overall time limit** per shop: setup + search + retry + offers can add up | Every shop slow (9 s per answer) → 28 s; worse with the hidden browser (25 s per page, one at a time) |
| G4 | Keyboard stays open over the results after you search | Search box still focused |
| G5 | Tab bar jumps up on top of the keyboard | Android shrinks the page when the keyboard opens |
| G6 | Switch tab and come back → you're thrown to the top of the results | Scroll 1200 → 0 |
| G7 | Refresh wipes all prices and shows grey boxes | 0 cards while refreshing |
| G8 | "Check all" in Watchlist is forgotten if you leave the tab | "Checking 1/3…" → "Check all" |
| G9 | Remove from Watchlist is instant, no undo: the price history is gone | 3 → 2 items, no way back |
| G10 | Back to a comparison that was still loading → rows say "Searching…" forever | Restored rows are never restarted |
| G11 | White flash before the dark theme at start; English flash before Hindi | Light colour painted first |
| G12 | A bug anywhere = **blank white app**: nothing catches a crash | No error screen |
| G13 | A failed shop can't be tried again on its own | Only a full Refresh |
| G14 | "Open source" promise in the app is no longer true after the licence change | Text in More |
| G15 | Screen readers read Hindi with an English voice | Page language is always "en" |
| G16 | Tapping a price-drop notification opens the app on the search tab, not on the item | No tap handling |
| G17 | First barcode scan can fail with a technical message while Android downloads the scanner | Raw error shown |

---

## 2. What the research says

**Apps like ours do work in India, and do well on Play Store**: Buyhatke 4.5★, Smartprix 4.5★,
Quick Compare: Grocery Prices 4.8★, Comparify 4.7★, Flash.co 4.1★
([Play search](https://play.google.com/store/search?q=price%20comparison%20app&c=apps&hl=en_IN&gl=IN)).
What they lead with: same item at every shop side by side, cheapest tagged, delivery time and stock per shop, price per
100 g/ml, price alerts, price history, "share a product from any app", and comparing a **whole basket**
([Quick Compare](https://quickcompare.in/), [SastaDekho](https://sastadekho.in/), [Comparify](https://comparify.pro/grocery-price-comparison)).
What we have that they don't: price **after your own card, UPI and coupon offers**, no sign-up, no ads, nothing leaves the phone.
That is what the new screens should shout about.

**Design rules used here**

| Rule | Where from |
|---|---|
| A clear search button next to the box, never only the keyboard key | [Baymard](https://baymard.com/blog/mobile-ux-ecommerce): 27% of sites get it wrong |
| Unit price (per 100 g/ml) next to the total price | [Baymard](https://baymard.com/blog/price-per-unit): 86% don't show it |
| Applied filters visible above the list; a short filter row, not hidden menus | [Baymard](https://baymard.com/blog/current-state-product-list-and-filtering) |
| Error messages say exactly what went wrong and what to do | [Baymard](https://baymard.com/blog/mobile-ux-ecommerce): 93% don't |
| Search is the biggest thing on the home screen (Zepto is criticised for a small search bar) | [Zepto critique](https://medium.com/@anjaligautm998/beyond-lightning-delivery-a-ux-ui-designers-critique-on-zepto-85e8d419a5fa) |
| Picture categories, delivery location on top: what Blinkit and Zepto users already know | [Blinkit teardown](https://quadra.management/teardowns/blinkit) |
| Touch targets 48 × 48 dp, 8 dp apart | [Android accessibility](https://support.google.com/accessibility/android/answer/7101858) |
| Charts: press and drag, snap to the nearest real point, show the value in a fixed readout | [SAP mobile chart tooltip](https://www.sap.com/design-system/dna-design/ai-patterns/data-tooltip/data-tooltip-inlane/guidelines), [Lightweight Charts](https://tradingview.github.io/lightweight-charts/tutorials/how_to/tooltips) |

---

## 3. The new design

**Idea:** a calm white screen where the *shops* bring the colour (their logos) and **green means one thing only: money saved**.
A marigold price tag is our own mark; buttons are dark ink so they always stand out.

- **Logo / app icon:** a price tag that is also a map pin, with ₹ in it. *Sasta* (tag) + *Kahan* (where).
- **Colours:** ink for text and buttons, deep green for the cheapest price and savings, marigold only for our tag,
  amber only for "check this" (other size, similar item). Dark theme with the same meanings.
- **Type:** one family for English and Hindi, equal-width digits so prices line up.
- **Icons:** one line-icon set; 3D pictures for categories and empty screens (MIT licence, bundled, work offline).
- **Shop, bank and UPI logos:** bundled in the app, used only to name that shop, with a note in About that they belong to their owners.

### Screens

1. **Home**: delivery place on top, big search box with barcode button, "one search, 28 shops" logo strip, two-step setup
   card, price drops, recent products **with picture and last best price**, picture categories.
2. **Search**: opens under the box: paste link, scan, recents, suggestions as you type.
3. **Results**: product picture and name → **best price** with shop logo, how it was worked out, *Buy* button → every shop as one
   short row (logo, name, delivery time, stars, price, "+₹27") → shops without it folded into one line of logos →
   shops that failed, each with *Try again*. A "Buy" bar stays at the bottom while scrolling. While searching, each shop's logo
   lights up as it answers.
4. **Shop sheet** (tap a row): big picture, a **bill** (price − coupon − your card offer + delivery = you pay), all offers,
   other packs, "compare this exact one".
5. **Chart view** of the comparison: a column per shop with its logo; press or drag to read each price.
6. **Watchlist**: picture, price now, up/down, and a **price history you can touch**: drag to see price, date and shop;
   1 week / 1 month / 3 months / all; lowest and your target marked; quick targets (−5%, −10%, −20%).
7. **My cards**: your cards drawn as cards; add banks, UPI apps and memberships by logo.
8. **Settings**: grouped rows with icons and switches; language, theme, place, logins, backup, privacy.

---

## 4. Reliability rules (time-outs and everything)

- **Every wait has an end.** One shop: 20 s in total (hidden browser 30 s). Reading a shared link: 15 s. Barcode: 15 s.
  Location: 20 s. After that the row says "took too long" with *Try again*. The whole comparison can never hang.
- **You can stop a search**, and prices found so far stay.
- **Refresh keeps the old prices on screen** until new ones arrive.
- **Every failure has a reason and a button**: offline, blocked, too slow, needs a place, not delivered here.
- **Nothing is lost by accident**: undo for remove, checks continue when you change tabs, history is saved after every item.
- **A crash shows a friendly screen** with *Reload* (data is safe), never a blank page.

---

## 5. Build steps

Each step ends with: all tests pass → screenshots checked (small and large phone, light and dark, English and Hindi) → commit → push → box ticked here.

- [x] **0. Plan and safety net**: this file; the walk-through tests I used to find the glitches move into the repo.
- [x] **1. Look and parts**: logo, app icon, splash; colours, font, icons; shop/bank/UPI logos; sheet, switch, undo message, error screen.
- [x] **2. Home and search**
- [x] **3. Results, shop sheet, comparison chart**
- [x] **4. Watchlist and touchable price history**
- [x] **5. My cards and settings**
- [x] **6. Time-outs, retry, stop, offline, keyboard** (G2–G17)
- [x] **7. Full test round**: 320 to 600 px wide, light/dark, 3 languages, large text, slow and failing shops; fix what it finds
  - Done on 2026-12-24 with the built app: 30 walk-throughs (6 combinations of size, language, theme and text size) with no
    cut-off text, small buttons, broken pictures or contrast problems; all 17 glitches acted out and gone; about 7,000 random
    taps on the built app (8,500 more on the development one) without a crash or a dead end; 828 tests.
  - The round also found and fixed: saved data could be overwritten after a failed read; one odd saved entry stopped the app
    from opening; tapping a saved card deleted it; "No shop has this" when most shops simply hadn't answered.
  - How to repeat it: `scripts/ui/walk.cjs`, `glitches.cjs`, `monkey.cjs` (see README).
- [x] **8. Test APK** built on GitHub from this branch (2.0.9, same signing key as the released app). Still to do by a person:
  try it on a real phone: start screen, shop login, stopping Zepto/Instamart, tapping an alert, barcode scan.
- [x] **9. Release**: v2.0.10 published on 2026-12-25 with the owner's OK

### Later (not part of this round)

- **Basket compare** for groceries: add several items, see which app is cheapest for the whole order with fees. Rivals lead with it.
- Food (Swiggy vs Zomato): menu reading works, screen not started.
- Accuracy: continue `docs/PROGRESS.md`.

---

## 6. How I work on my own, and what needs you

I decide and do without asking: design, code, tests, commits and pushes to the work branch, test builds.
I stop for you only for: **publishing a release to phones**, anything that costs money or needs an account, and removing a feature you asked for.

---

## 7. Play Store: possible, but not yet

Price-comparison apps are allowed and there are many. Before ours can go there, these must change
(from Google's own pages, read on 2026-12-24):

| Rule | What it means for us |
|---|---|
| "An app distributed via Google Play may not modify, replace, or update itself using any method other than Google Play's update mechanism." ([policy](https://support.google.com/googleplay/android-developer/answer/16559646)) | Turn off our "new version → download APK" banner, in the Play build only |
| "Apps that access or use a service or API in a manner that violates its terms of service" are listed as a violation (same page) | **Biggest risk.** We read shop pages from the phone. Rivals do similar things, but a shop could complain. Affiliate or official feeds (Amazon, Flipkart) lower the risk |
| WebViews with an added JavaScript interface must not load untrusted pages (same page) | Remove the old fallback in the hidden browser, or leave the hidden browser out of the Play build |
| New personal accounts: "at least 12 opted-in testers continuously for 14 days" ([testing](https://support.google.com/googleplay/android-developer/answer/14151465)) | You need a Play account and 12 people for two weeks |
| New apps must target Android 16 / API 36 since 31 Aug 2026 ([target API](https://support.google.com/googleplay/android-developer/answer/11926878)) | Already done |
| Privacy policy page, data safety form, app bundle (.aab), store pictures | To write; our "nothing leaves the phone" design makes this easy |

**Decided by the owner (2026-12-25):** until we are fully ready to upload to Play Store, the app keeps updating itself from
GitHub Releases only. Don't remove or change the in-app update before then.

### Steps to launch (checked on Google's pages, 2026-12-25)

1. [ ] Use 2.0 on real phones for a while; fix what shows up. *(owner reports, Claude fixes)*
2. [ ] Back up the signing key `release.p12` and its password in two places. *(owner)*
3. [ ] Make a Play version: no in-app update, safe hidden browser, `.aab` file. The GitHub version stays as it is. *(Claude)*
4. [ ] Privacy policy web page, linked in the app and on the store page; answers for the Data safety form. *(Claude writes, owner checks)*
5. [ ] Store page: icon 512×512, banner 1024×500, 2–8 phone screenshots, short text (80 letters) and long text. *(Claude)*
6. [ ] Play Console account: $25 once, government ID. Personal or organization can't be changed later. *(owner)*
7. [ ] Create the app, choose our own signing key **before the first release goes out**, fill in the forms. *(owner, with Claude's texts)*
8. [ ] Closed test: at least 12 people opted in for 14 days in a row (invite about 20). Personal accounts only. *(owner)*
9. [ ] Apply for production access (Google usually answers within 7 days), then publish. *(owner)*

Outside Play Store too: Google is bringing developer verification for APKs installed from outside Play. It starts in four countries
(not India) and is planned worldwide in 2027 ([Android Authority](https://www.androidauthority.com/android-sideloading-changes-timeline-3679204/)),
so a verified developer account will be needed sooner or later either way.
