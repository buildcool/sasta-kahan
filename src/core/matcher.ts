import type { Category, Listing, MatchLabel, MatchWhy, Quantity, ScoredListing } from './types.ts';

// Deciding whether a listing is the product the user means.
//
// A title is read in two parts: the *name* (the words before the first ",", "(", "|", " - ", "with"…,
// e.g. "boAt Airdopes 141 ANC TWS Earbuds") and the rest (features, colour, size). The reference's words
// must all be in the listing, and the listing's name must not add a word that makes it another product
// ("ANC", "Shield", "Cow", "Zero Sugar"). Model numbers are compared however they're written
// ("WH-1000XM5" = "WH1000XM5", "Mach 3" = "Mach3", "Pro+" = "Pro Plus", "2nd Gen" = "2").
// Sizes are compared separately: same product in another size is "size", never "exact".
// bench/*.tsv + scripts/bench.ts measure how often the labels are right.

const STOP = new Set(['for', 'with', 'and', 'the', 'of', 'in', 'on', 'a', 'an', 'to', 'by', 'from', 'new', 'buy', 'online', 'best', 'all', 'pack', 'combo', 'set', 'pc', 'pcs', 'piece', 'pieces', 'free', 'off', 'count', 'n', 'x', 'pa', 'plus_']);

// Unit words after a number get one spelling, so "5 litre", "5 L" and "5Ltr" are the same token ("5l").
const UNIT_WORDS = 'millilit(?:er|re)s?|mls?|lit(?:er|re)s?|ltrs?|lt|l|kilo(?:gram)?s?|kgs?|grams?|gms?|gm|gr|g|gb|tb|mah|watts?|w|inch(?:es)?|mm|cms?|tons?|hz|mp';
// Only a number on its own: "v2 L" (Puma Smash v2 L) is not 2 litres.
const UNIT_AFTER_NUMBER = new RegExp(`(?<![a-z\\d.])(\\d+(?:\\.\\d+)?)\\s*(${UNIT_WORDS})(?![a-z])(?!-\\d)`, 'g'); // not "Zodiac 2.0 MG-235"

function canonicalUnit(u: string): string {
  if (/^(millilit|mls?$)/.test(u)) return 'ml';
  if (/^(lit|ltrs?$|lt$|l$)/.test(u)) return 'l';
  if (/^(kilo|kgs?$)/.test(u)) return 'kg';
  if (/^(gram|gms?$|gm$|gr$|g$)/.test(u)) return 'g';
  if (/^watt/.test(u)) return 'w';
  if (/^inch/.test(u)) return 'inch';
  if (/^cms?$/.test(u)) return 'cm';
  if (/^ton/.test(u)) return 'ton';
  return u;
}

const DIAPER = /\b(?:diapers?|nappy|nappies|pampers|huggies|mamypoko|baby pants|period (?:panties|pants|underwear))\b/i;
// Brands that only make baby products: "Baby", "Infant Formula" in their titles add nothing.
const BABY_ONLY = /\b(?:cerelac|lactogen|nan pro|similac|dexolac|farex|nestogen|avent|lal tail|pampers|huggies|mamypoko|feeding bottles?|diapers?)\b/i;

// The same titles and words are cleaned up many times in one comparison (each check looks at them its own way),
// and it is the slowest step on a cheap phone: remember the last ones.
const cleaned = new Map<string, string>();
export function normalize(s: string): string {
  let out = cleaned.get(s);
  if (out === undefined) {
    if (cleaned.size > 3000) cleaned.clear();
    cleaned.set(s, (out = cleanUp(s)));
  }
  return out;
}

function cleanUp(s: string): string {
  // Diapers: "Large" and "L" are the same size on the pack.
  // "Oven Toaster Grill (OTG)", "OTG": one word for it. "60-Litre": a size.
  s = s.replace(/\boven\s+toaster\s+grill(?:er)?\b(?:\s*\(?\s*otg\b\s*\)?)?/gi, ' otg ').replace(/\botg(\s+otg)+\b/gi, 'otg');
  s = s.replace(/(\d)\s*-\s*(litres?|liters?|ltrs?|kgs?|ml|gms?|grams?)\b/gi, '$1 $2');
  if (DIAPER.test(s)) s = s.replace(/\bextra[\s-]+large\b/gi, 'xl').replace(/\bsmall\b/gi, 's').replace(/\bmedium\b/gi, 'm').replace(/\blarge\b/gi, 'l');
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // Lakmé → Lakme
    .toLowerCase()
    .replace(/\b(\d{1,4})\s*['’‘`´]\s*s\b/g, '$1 nos') // "15's" is a count; "MX Master 3S", "iPhone 5s" are models
    .replace(/['’‘`´]/g, '') // Levi's → levis, Men's → mens
    .replace(/\bkitten\s+(heels?)\b/g, 'kittenheel $1') // a heel shape, not a kitten
    .replace(/\b(?:dark|light|pale|deep)\s+(grey|gray|blue|green|pink|purple|brown|red|yellow|orange|beige|navy)\b/g, '$1') // "Dark Grey" is a grey
    .replace(/\bpc\s+jewell?ers?\b/g, 'pcjeweller') // the brand: "pc" alone is a piece count
    .replace(/\b(\d{1,2})\s*gb\s*[-/]\s*(\d{2,4})\s*(gb|tb)\b/g, '$1gb ram $2$3') // Poorvika: "4GB-128GB"
    .replace(/\b(rtx|gtx|rx|mx)\s*(\d{3,4})\b/g, '$1$2') // graphics: "RTX 3050" is one model code
    .replace(/\ball\s*-?\s*out\b/g, 'allout').replace(/\bfacial\s+wash\b/g, 'face wash').replace(/\btava\b/g, 'tawa').replace(/\bcord[\s-]*free\b/g, 'cordless').replace(/\bin[\s-]+tank\b/g, 'intank').replace(/\bpro\s+sound\b/g, 'prosound').replace(/\bextra[\s-]+large\b/g, 'xl').replace(/\b(\d+)\.0\b/g, '$1') // the All Out brand, not "Night Out"
    .replace(/&/g, ' and ')
    .replace(/(\d)\s*(?:"|''|”|″)/g, '$1inch')
    .replace(/\bpa\s*\++/g, 'pa') // PA+++ → pa
    .replace(/\bspf\s*(\d+)\s*\+/g, 'spf$1') // "SPF 50+" is SPF 50, not a Plus model
    .replace(/\b([45])g\s*\+/g, '$1g') // "GT 30 Pro 5G+": the network, not a Plus model
    .replace(/\bno\s+gas\b/g, 'nogas').replace(/\bnon[\s-]+foaming\b/g, 'nonfoaming')
    .replace(/\blong[\s-]*lasting\b/g, 'longlasting')
    .replace(/\b2[\s-]*min(?:ute)?s?\b/g, ' ') // Maggi's "2-Minute" is a slogan, not a model
    .replace(/\bblack\s+tea\b/g, 'tea') // plain tea is black tea ("Tata Tea Gold … Black Tea Pouch")
    .replace(/(\d)\s*(?:%|percent\b)/g, '$1pct') // 10% → 10pct
    .replace(/\b([a-z]{3,})\/[a-z]{3,}\b/g, '$1') // BigBasket's bilingual names: "Atta/Godihittu", "Ghee/Tuppa"
    .replace(/\bhigh\s+protein\b/g, 'highprotein')
    .replace(/\bm\.a\.c\b\.?/g, 'mac') // M.A.C
    .replace(/\b(?:eon\s*|e)(marvel|impress|vibe|regalis|inspire|valor)\b/g, '$1') // Godrej's "RD EMARVEL 207B", "EONREGALIS": the Marvel, Regalis lines
    .replace(/\bzeb[\s-]+(?=[a-z])/g, '').replace(/\barmor\b/g, 'armour') // Zebronics' "Zeb-Sound Feast" is the "Sound Feast"; US spelling
    .replace(/\b([a-z]{2,4})\.(?=[a-z]{1,4}\d{3})/g, '$1 ').replace(/(\d[a-z]{0,5})\.([a-z]{2,8})\b/g, '$1 $2') // "RAS.Y518PCAISL", "ASNQ18KNXE1.AMLG"
    .replace(/\b(calvin\s+klein|pepe)\s+jeans\b/, '$1 brandjeans') // the brand's "Jeans" isn't the jeans
    .replace(/\bfiretv\b/g, 'fire tv').replace(/\bsliver\b/g, 'silver').replace(/\bbutter\s+milk\b/g, 'buttermilk').replace(/\bdouble\s+gold\b/g, 'doublegold') // Croma's "Firetv Stick"
    .replace(/\bcarvaan\s+(premium|mini|go)\b/g, 'carvaan carvaan$1') // Saregama's models
    .replace(/\bsignature\s+sound\b/g, 'sound') // boAt's "Signature Sound" is a tagline, not an edition
    .replace(/\bglass\s+and\s+surface\b/g, 'glass') // Colin "Glass and Surface Cleaner"
    .replace(/\bchana\s+dal\s+(?:fine\s+)?besan\b/g, 'besan') // besan is chana dal flour
    .replace(/\bpepper\s+(?:kali\s+)?mirch\b/g, 'pepper') // the Hindi name beside the English one
    .replace(/\bhigh\s+fib(?:re|er)\b/g, 'highfibre')
    .replace(/\beggless\s+(?=(?:veg\s+)?mayo)|\bveg\s+eggless\s+(?=mayo)/g, 'veg ').replace(/(\bmayonnaise\b.*?)\beggless\b/g, '$1veg')
    .replace(/\bdanedar\s+(?=(?:cow\s+|desi\s+)?ghee\b)/g, '') // granular ghee is the plain one
    .replace(/\b(?:besan\s+gram\s+flour|gram\s+flour\s+(?:fine\s+)?besan)\b/g, 'besan')
    .replace(/\blite\s+15pct\s+low\s+sodium\b/g, 'lite').replace(/\bpower\s+breakfast\b/g, ' ').replace(/\bprocessed\s+cheese\b/g, 'cheese')
    .replace(/\bair\s+conditioners?\b/g, 'ac').replace(/\bblood\s+pressure\b/g, 'bp').replace(/\bgeneration\b/g, 'gen') // the same thing, spelt out
    .replace(/\bmicro\s?sd(?:xc|hc)?\b/g, 'microsd') // microSDXC, Micro SD
    .replace(/\b(?:usb[\s-]*)?type[\s-]*c\b|\busb[\s-]*c\b/g, 'typec') // Type-C, USB-C: a port, not a model
    .replace(/\b\d+\s*atm\b/g, ' ') // "5 ATM" water resistance
    .replace(/\b(?:class\s?\d+|uhs\s?-?\s?i{1,3})\b/g, ' ') // memory card speed classes
    .replace(/\b(?:up\s?to\s+)?\d+(?:\.\d+)?\s*(?:mb|gb)\s*(?:\/\s*s(?:ec)?|ps)\b/g, ' ') // "100 MB/s": a speed, not a model number
    .replace(/\bair\s+(fryer|purifier|conditioner|cooler)s?\b/g, 'air$1').replace(/\bmulti[\s-]*function(?:al)?\b/g, 'multifunction').replace(/\btru(?:e|ly)\s+wireless(?:\s+stereo)?\b/g, 'tws').replace(/\bin[\s-]+ear\b/g, 'inear').replace(/\b(?:intel\s+)?core\s+(i[3579])\b/g, '$1').replace(/\b\d+\s*fps\b/g, 'fps') // "Air" here isn't the MacBook Air variant
    .replace(/\b(?:pack|set|combo|box) of (\d+)\b/g, '$1pack') // "pack of 12" is a count, not a model number
    .replace(/\b(\d{1,3})\s*-?\s*packs?\b/g, '$1pack') // "12 pack" too
    .replace(/(\d+(?:\.\d+)?)\s*(?:mg|mcg|iu)\b(?!-\d)/g, '$1') // Dolo 650 Mg → dolo 650: the dose is the model number
    .replace(/\bliv\s*-?\s*52\b/g, 'liv52') // a name, not 52 tablets
    // "15 Tablets", "15's": a count, not a model. "Dolo 650 Tablet", "Dolo 650 Mg Tablets": the strength.
    .replace(/\b(\d{1,4})\s*(?:s\b|nos\b|(?=\s*(?:tablets|capsules|softgels|tabs|(?:tablet|capsule|softgel)\s*\(s\))))/g, (m, n: string, at: number, all: string) =>
      // "10S" without an apostrophe is a count only on medicines ("Tablet 10S"), else a model ("Redmi Note 10S").
      /^\d+\s*s$/.test(m) && !/\b(?:tablets?|capsules?|softgels?|tabs|strips?|sachets?|lozenges|injection|syrup)\b/.test(all) ? m :
      /\d$/.test(m.trim()) && Number(n) > 200 && /[a-z]\s*$/.test(all.slice(0, at)) && !/\b(?:of|strip|pack|box|bottle)\s*$/.test(all.slice(0, at)) ? m : `${n}pack `)
    .replace(/\b([a-z]+\d+[a-z]*)\/(?:\d{2}|[a-z]{2})\b/g, '$1') // HD9252/90, BT3211/15, WF-C700N/BZ: regional SKU suffix
    .replace(/\b([a-z]{1,4}\s\d{3,}[a-z]*)\/\d{2}\b/g, '$1') // "QP 1424/10"
    .replace(/\b(?:with\s+)?(?:active\s+)?noise\s+cancell?(?:ation|ing)\b/g, (m) => (/active/.test(m) ? ' anc ' : ' noise cancelling '))
    .replace(/[®™©]/g, ' ')
    .replace(/([a-z])\+(?=\s|$|[^a-z0-9])/g, '$1 plus').replace(/\b([a-z]+\d{1,3})\+(?=\s|$|[^a-z0-9])/g, '$1 plus') // Pro+ → pro plus (but "120+ Sports Modes" is a count)
    .replace(/\b(pro|max|ultra|note|lite|plus)\s\+(?=\s)/g, '$1 plus') // "Redmi Note 15 Pro + 5G" is the Pro+
    .replace(/\s\+\s/g, ' ') // "Niacinamide 10% + Zinc"
    .replace(/(\d+)\s*(?:st|nd|rd|th)\b/g, '$1') // 2nd gen → 2 gen
    .replace(/\bultra\s*hd\b/g, 'uhd')
    .replace(/\bultra[\s-]+(portable|light(?:weight)?|thin|soft|fast|clear|bright|smooth|comfort)\b/g, '$1') // descriptive "ultra"
    .replace(/\bdigital\s+slr\b/g, 'dslr')
    .replace(/\b(slim|regular|skinny|relaxed|straight|tapered|loose|comfort)\s+fit\b/g, '$1fit')
    .replace(/\bu\.\s?s\.(?=\s)/g, 'us').replace(/\bkasoori\b/g, 'kasuri').replace(/\bidly\b/g, 'idli').replace(/\bching'?s\s+secret\b/g, 'chings').replace(/\bhooded\s+sweat\s?shirts?\b/g, 'hoodie').replace(/\bwhitner\b/g, 'whitener').replace(/\bflip[\s-]*flops?\b/g, 'flipflops') // U.S. Polo; site spellings
    .replace(/\ball\s+round\b/g, 'allround')
    .replace(/\bfull\s*hd\b/g, 'fhd')
    .replace(/\bmoisturi[sz](?:ing|er|ers)\b/g, 'moisturiser')
    .replace(/\bcolou?r/g, 'color')
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:lbs?|pounds?)\b/g, (_, n: string, at: number, all: string) =>
      // whey: "2 lb" is 907 g; but "2 lbs, with Creatine, 1.032 kg" weighs what its metric figure says
      /\b\d+(?:\.\d+)?\s*(?:kg|kgs|g|gm|gms|grams?)\b/.test(all.slice(0, at) + ' ' + all.slice(at + _.length)) ? ' ' : `${Math.round(Number(n) * 453.592)}g`)
    .replace(UNIT_AFTER_NUMBER, (_, d: string, u: string) => d + canonicalUnit(u)) // "50 ml" → "50ml", "5 Litre" → "5l"
    .replace(/\b(spf|ipx|ip)\s+(\d+)/g, '$1$2') // "SPF 50" → "spf50"
    .replace(/([a-z])-(?=\d)|(\d)-(?=[a-z])/g, '$1$2') // WH-1000XM5 → wh1000xm5, Gel-Kayano stays two words
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokens(s: string): string[] {
  // "Nothing Ear (a)", "nothing ear a": here "a" is the model, not the article.
  const keepA = /\(\s*a\s*\)/i.test(s) || /\s[aA]$/.test(s.trim());
  const words = normalize(s)
    .split(' ')
    .map((t) => t.replace(/^\.+|\.+$/g, ''));
  // "3 x 50 g" is a count; "Xbox Series X", "Evofox Elite X" name a model.
  const modelX = (i: number) => i > 0 && !(/^\d/.test(words[i - 1] ?? '') && /^\d/.test(words[i + 1] ?? ''));
  // "2 in 1 Mopping", "5 in 1 Convertible": a feature, not model 2 or 5.
  const nIn1 = (i: number) => (/^\d$/.test(words[i]) && words[i + 1] === 'in' && words[i + 2] === '1') || (words[i] === '1' && words[i - 1] === 'in' && /^\d$/.test(words[i - 2] ?? ''));
  return words.filter((t, i) => t && !nIn1(i) && (!STOP.has(t) || (keepA && t === 'a') || (t === 'x' && modelX(i))));
}

const SIZE_TOKEN = /^(\d+(?:\.\d+)?)(ml|l|g|kg|gb|tb|cm|inch|ton|pack)$/;
const isSizeToken = (t: string) => SIZE_TOKEN.test(t);
/** Tokens that identify a model: contain digits (iphone "15", "181", "spf50") — must match. */
const isModelToken = (t: string) => /\d/.test(t) && !isSizeToken(t);
// Six characters or more, letters and three digits ("HD9252") or three letters then digits ("VHSD04"): a part number.
const isPartNumber = (t: string) => t.length >= 6 && (/[a-z]/.test(t) && /\d{3}/.test(t) || /^[a-z]{3,}\d{2,}[a-z]*$/.test(t)) && !isSizeToken(t) && !/^\d+(?:\.\d+)?[a-z]{1,4}$/.test(t); // not "10000mah"

// "5G" on a phone is the network, not 5 grams.
const NETWORK_CONTEXT =
  /\b(phones?|mobile|smartphone|router|dongle|hotspot|sim|lte|volte|tablet|wi-?fi|ram|storage|\d+\s*gb|iphone|galaxy|redmi|oneplus|realme|vivo|oppo|iqoo|poco|moto|motorola|pixel|nokia|lava|infinix|tecno|itel|nothing|narzo|nord|jiofi|jio)\b/i;

/** The size in a title. `prefer`: the unit to read when there are several ("256 GB … 13.6 inch"). */
export function extractQuantity(title: string, prefer?: Quantity['unit']): Quantity | undefined {
  const networkG = NETWORK_CONTEXT.test(title);
  // "25g Protein Per Scoop": what one scoop holds, not the tub.
  title = title.replace(/\b\d+(?:\.\d+)?\s*(?:g|gm|gms|grams?|mg)\s+(?:of\s+)?(?:protein|fib(?:re|er)|sugars?|carbs?|bcaa|eaa|creatine|caffeine)\b/gi, ' ');
  title = title.replace(/\b(\d{1,2}(?:\.\d)?)\s*\/\s*(\d{1,2}(?:\.\d)?)(?:\s*\/\s*\d{1,2}(?:\.\d)?)?\s*kg\b/gi, '$1 kg/$2 kg'); // a washer dryer's "12/7 kg": 12 kg wash
  const found: { value: number; unit: Quantity['unit'] }[] = [];
  // "Liv 52 Tablets" is a name; "Dolo 650 Tablets" a strength: neither is a count.
  const t = title.toLowerCase().replace(/\bliv\s*-?\s*52\b/g, 'liv52').replace(/([a-z]\s+)(\d{3,4})(\s*(?:tablets?|capsules?)\b)/g, '$1$2 strength$3')
    .replace(/(\d\s*(?:g|gm|gms|kg|ml|l|ltr)\b\s*,?\s*)\d+\s*units\b/g, '$1'); // "200 g, 10 Units": ten slices in the 200 g
  // "12 x 70 g", "70 g x 12": the size of one item.
  const mult = t.match(/(\d+)\s*(?:x|\*)\s*(\d+(?:\.\d+)?)\s*(ml|g|gm|gms|l|kg|ltr)\b|(\d+(?:\.\d+)?)\s*(ml|g|gm|gms|l|kg|ltr)\s*(?:x|\*)\s*(\d+)\b/);
  const each = mult ? normalize(mult[1] ? `${mult[2]}${mult[3]}` : `${mult[4]}${mult[5]}`) : undefined;
  for (const tok of normalize(title).split(' ')) {
    const m = tok.match(SIZE_TOKEN);
    if (!m) continue;
    let value = parseFloat(m[1]);
    let unit: Quantity['unit'];
    switch (m[2]) {
      case 'ml':
        unit = 'ml';
        break;
      case 'l':
        (unit = 'ml'), (value *= 1000);
        break;
      case 'g':
        if (networkG && /^[2-6]$/.test(m[1])) continue;
        unit = 'g';
        break;
      case 'kg':
        (unit = 'g'), (value *= 1000);
        break;
      case 'tb':
        (unit = 'gb'), (value *= 1000); // drives: "1 TB" is sold as "1000 GB"
        break;
      case 'cm':
        (unit = 'inch'), (value /= 2.54);
        break;
      case 'inch':
        unit = 'inch';
        break;
      case 'ton':
        unit = 'ton';
        break;
      case 'pack':
        continue; // counted below
      default:
        unit = 'gb';
    }
    if (value > 0) found.push({ value: Math.round(value * 100) / 100, unit });
  }
  const packM = t.match(/pack of (\d+)|\b(?:wipes|pads|napkins|diapers|tablets|capsules|tea\s*bags|pcs|pieces)\s+(\d{1,3})$|set of (\d+)|(\d+)\s*(?:x|\*)\s*\d+(?:\.\d+)?\s*(?:ml|g|gm|l|kg)|\(?\b(\d+)\s*(?:(?:effervescent|chewable|veg|vegetarian|soft)\s+(?=tablets|capsules|softgels))?(?:pcs|pieces|n|count|units|sachets|bars|rolls|tablets|capsules|softgels|condoms?|condom\(s\)|pads|wipes|napkins|tea\s*bags|(?:test\s*)?strips)\)?|strip of (\d+)|test\s*strips\s*-\s*(\d+)\b|\b(\d+)\s*['’]s\b|combo of (\d+)|\b(\d{1,3})\s*-?\s*packs?\b/);
  let pack = 1;
  // "2 x 30 Tablets": two bottles of 30.
  const packs = t.match(/\b(\d{1,2})\s*(?:x|\*)\s*(\d{1,3})\s*(?:tablets|capsules|softgels|strips|pcs)\b/);
  if (packs) pack = parseInt(packs[1], 10) * parseInt(packs[2], 10);
  else if (packM) pack = parseInt(packM.slice(1).find(Boolean) ?? '1', 10);
  if (!(pack >= 1 && pack <= 200)) pack = 1;
  // "72 Wipes (Pack of 4 - 288 wipes)": the total is given too.
  const counts = [...t.matchAll(/\b(\d{1,4})\s*(?:wipes|pads|napkins|pcs|pieces|diapers)\b/g)].map((m) => parseInt(m[1], 10));
  const packOf = t.match(/\bpack of (\d{1,2})\b/);
  if (packOf && counts.some((c) => counts.includes(c * parseInt(packOf[1], 10)) && c > 1)) pack = Math.max(...counts);
  // "72 Pcs/Pack - Pack Of 3", "15N (Pack Of 2), 30 Tablets": three packs of 72.
  else if (packOf && packM && !packM[1] && !packs && pack >= 10) {
    const n = parseInt(packOf[1], 10);
    if (n >= 2 && n <= 12 && pack !== n) pack *= n;
  }
  // "72 Wipes (Buy 3 Get 1 Free)": four packs of 72; "7 x 125 g (Buy 5 Get 2)" already counts them.
  const deal = t.match(/\bbuy\s*(\d{1,2}|one)\s*get\s*(\d{1,2}|one)\b/);
  if (deal) {
    const n = [deal[1], deal[2]].reduce((a, x) => a + (x === 'one' ? 1 : parseInt(x, 10)), 0);
    if (pack !== n) pack = pack > 1 ? pack * n : n;
  }
  if (!found.length) return pack > 1 ? { value: 1, unit: 'pcs', pack } : undefined;
  // Storage: biggest number (128GB beats 8GB RAM). Volume/weight: one item ("12 x 70 g"), else the first mention.
  // Screen / bag size only when there's nothing else.
  const gb = found.filter((f) => f.unit === 'gb');
  const mass = found.filter((f) => f.unit === 'ml' || f.unit === 'g');
  const tons = found.filter((f) => f.unit === 'ton');
  let pickQ: { value: number; unit: Quantity['unit'] };
  const preferred = prefer && prefer !== 'pcs' ? found.find((f) => f.unit === prefer) : undefined;
  if (preferred) pickQ = preferred;
  else if (tons.length) pickQ = tons[0];
  else if (gb.length) pickQ = gb.sort((a, b) => b.value - a.value)[0];
  else if (mass.length) {
    const eachQ = each ? extractQuantity(each) : undefined;
    pickQ = eachQ ? { value: eachQ.value, unit: eachQ.unit } : mass[0];
    // "840 g (Pack of 12)" where 840 g is the total: one item is 70 g.
    if (!eachQ && pack > 1 && mass.length > 1 && Math.abs(mass[0].value - mass[1].value * pack) < 1) pickQ = mass[1];
  } else pickQ = found[0];
  return { ...pickQ, pack };
}

/** Creams are sold by ml on one site and by g on another — treat the two as comparable. */
const comparableUnits = (a: Quantity['unit'], b: Quantity['unit']) => a === b || (/^(ml|g)$/.test(a) && /^(ml|g)$/.test(b));

/** Same size: same amount per item and the same number of items (2 × 100 g is not one 200 g pack). */
export function sameQuantity(a?: Quantity, b?: Quantity): boolean {
  return quantityStatus(a, b) !== 'different';
}

function quantityStatus(a?: Quantity, b?: Quantity, oil = false): 'same' | 'different' | 'unknown' {
  if (!a || !b) return 'unknown';
  // Oil and ghee: a 1 L pouch is sold as "910 g" on some sites.
  if (oil && a.unit !== b.unit && /^(ml|g)$/.test(a.unit) && /^(ml|g)$/.test(b.unit) && a.pack === b.pack) {
    const ml = a.unit === 'ml' ? a.value : b.value;
    const g = a.unit === 'g' ? a.value : b.value;
    if (g / ml >= 0.88 && g / ml <= 0.94) return 'same';
  }
  // "pack of 4" with no size per item: only the count can be compared.
  if (a.unit === 'pcs' && b.unit === 'pcs') return a.pack === b.pack ? 'same' : 'different';
  // "pack of 12" vs "840 g": the 840 g may be the whole pack.
  if (a.unit === 'pcs' || b.unit === 'pcs') return (a.unit === 'pcs' ? b : a).pack === 1 ? 'unknown' : a.pack === b.pack ? 'same' : 'different';
  if (!comparableUnits(a.unit, b.unit)) return 'unknown';
  // 225 g = 225.5 g, but 875 g ≠ 900 g. Screens: 80 cm = 32\", 13.6\" = 13\", but 42\" ≠ 43\".
  // 225 g = 225.5 g (rounding), but a 253 L fridge isn't the 256 L one: appliance litres are exact.
  const close = (x: number, y: number) =>
    a.unit === 'inch' ? Math.abs(x - y) <= 0.7 : a.unit === 'ml' && Math.min(x, y) >= 20000 ? Math.abs(x - y) < 500 : Math.abs(x - y) / Math.max(x, y) < 0.012;
  return close(a.value, b.value) && a.pack === b.pack ? 'same' : 'different';
}

/** ₹ per 100ml / 100g / piece — only meaningful for consumables. */
export function unitPrice(price: number, q?: Quantity): ScoredListing['unitPrice'] {
  if (!q) return undefined;
  const total = q.value * q.pack;
  if (q.unit === 'ml' || q.unit === 'g') return { value: (price / total) * 100, per: `100${q.unit}` };
  if (q.unit === 'pcs' && q.pack > 1) return { value: price / q.pack, per: 'piece' };
  return undefined;
}

export interface Reference {
  text: string;
  qty?: Quantity;
  /** 'query' = user typed words; 'product' = full title of a chosen product. */
  mode: 'query' | 'product';
  cats: Category[];
}

export function makeReference(text: string, mode: Reference['mode']): Reference {
  return { text, qty: extractQuantity(text), mode, cats: detectCategories(text) };
}

// Same thing, different words. Each group's words count as each other.
const SYNONYM_GROUPS = [
  ['xiaomi', 'mi', 'redmi'],
  ['moto', 'motorola'],
  ['charger', 'adapter'],
  ['racket', 'racquet'],
  ['tab', 'tabs', 'tablet', 'tablets'],
  ['anodised', 'anodized'],
  ['sunscreen', 'sunblock'],
  ['tv', 'television', 'led', 'smarttv'],
  ['mobile', 'smartphone', 'phone'],
  ['pendrive', 'pen', 'flash', 'drive', 'usb'],
  ['earbuds', 'tws', 'earphones', 'headset', 'buds'],
  ['headphones', 'headphone', 'headset'],
  ['soap', 'bar', 'bathing'],
  ['facewash', 'face', 'cleanser'],
  ['ac', 'conditioner'],
  ['fridge', 'refrigerator'],
  ['biscuits', 'biscuit', 'cookies', 'cookie'],
  ['deo', 'deodorant'],
  ['geyser', 'heater'],
  ['trolley', 'luggage', 'suitcase', 'bag'],
  ['sneakers', 'shoes'],
  ['tshirt', 't', 'tee'],
  ['coca', 'coke'],
  ['ps5', 'playstation'],
  ['gb', 'storage'],
  ['case', 'cover'], // "Spigen … iPhone 15 Back Cover" for "spigen iphone 15 case"
  ['polish', 'lacquer'],
  ['slippers', 'flipflops'],
];
const SYNONYMS = new Map<string, Set<string>>();
for (const g of SYNONYM_GROUPS) for (const w of g) SYNONYMS.set(w, new Set([...(SYNONYMS.get(w) ?? []), ...g.filter((x) => x !== w)]));

// Words that describe a product rather than tell products apart: a listing's name may have them
// when the reference doesn't ("boAt Airdopes 141 TWS Earbuds" for "boat airdopes 141").
const GENERIC = new Set(
  (
    'eos assn channel blood seedless tender multipurpose additional streaming device memory plain launch vertical kind standardised standardized indias hygienic sev glycerin dessert voltage sulphurless sulfurless highfibre kachi ghani volumizing bottom ambidextrous gym ny cosmetics finish laserjet mfp mono monochrome veg vegetable homogenised homogenized freeze curd creme doodh value ink blade blades motor aio wi fi wifi colour color playback playtime battery bass massive calling voice boom double single direct earbuds earbud truly naturals ayurved asli smudge proof smudgeproof waterproof uv protection camping outdoor indoor workout fitness earphones earphone headphones headphone headset neckband tws wireless wired bluetooth true speaker speakers portable ' +
    'smartphone phone mobile smart watch smartwatch laptop notebook thin light tablet display amoled screen ai android google os 5g 4g lte volte dual sim nfc ' +
    'tv television led lcd oled qled uhd fhd hd ready 4k 8k vivid crystal processor ' +
    'refrigerator fridge door frost inverter copper convertible washing machine fully automatic semi split ' +
    'fan ceiling cooler purifier cleaner vacuum iron water heater geyser ' +
    'pressure cooker aluminium aluminum stainless steel induction base compatible outer inner lid mixer grinder juicer jars jar kettle electric ' +
    'flask bottle hot cold insulated lunch box container dinner ' +
    'sunscreen face wash facewash serum cream moisturiser lotion hair skin body men women mens womens unisex adult adults boys girls kids ' +
    'oil shampoo conditioner soap bar bathing toothpaste tooth paste anticavity handwash hand liquid powder detergent disinfectant ' +
    'pure fresh natural organic herbal ayurvedic instant refill pouch tin carton tetra sachet can pet ' +
    'biscuits biscuit cookies noodles chocolate coffee tea rice atta flour ghee butter milk salt sugar honey juice drink ketchup sauce ' +
    'jeans shirt shirts tshirt tee shoes shoe running walking sports sneakers sneaker casual formal cotton regular fit slim mid rise ' +
    'original genuine latest edition model series version with without combo pack charger cable ' +
    'dog cat food dry wet diaper diapers nappy nappies size ball engine synthetic api 4t scientific calculator non programmable adhesive glue paint edible bldc infant formula cereal stage follow up massage feeding ' +
    'trolley bag luggage suitcase check cabin hard soft sided shell medium large small polypropylene polycarbonate ' +
    'gb ram rom storage expandable memory ssd console noise cancelling over ear in one gps ' +
    'razor shaving trimmer beard cordless rechargeable purifying pasteurised pasteurized refined iodised iodized evaporated shudh chakki ' +
    'masala glucose allround protection beauty slimfit regularfit skinnyfit relaxedfit straightfit taperedfit comfortfit dslr camera split star ' +
    'tablets tablet capsule capsules softgels strip strips syrup suspension drops ointment injection medicine chewable vitamin ' +
    'flavour flavor flavoured flavored unflavoured unflavored concentrate relief acidity gas antacid supplement nutrition ' +
    'premium salted potato chips namkeen wafers snacks flavourful rich ' +
    'external solid state drive hard disk hdd nvme pcie mu mimo gigabit router wifi mirrorless body pen usb ' +
    'typec fast faster cooling heating energy saving efficient powerful lightest lighter thinnest slimmest smallest newest best bestselling stylish trendy durable superior mp longlasting sunlite ' +
    'mouthwash deodorant deo awaleha usa protein gaming intank inkjet electricals prosound supercompact manual compact optical multivitamin multivitamins travel weight rust diameter ghz multifunction arm numbers capacity balanced inear nogas nonfoaming acid port bearing technology eau parfum toilette fps ' +
    'unpolished bele hittu akki pudi kalu sakkare bella' // Kannada on BigBasket: "Toor Dal/Togari Bele"
  ).split(' '),
);

// Words that only describe (never name a product type): a listing may leave them out.
const DESCRIBE = new Set(
  'shudh chakki flavour flavor flavoured flavored unflavoured unflavored concentrate relief acidity gas antacid supplement nutrition pure fresh natural organic herbal ayurvedic original genuine latest instant refined premium salted flavourful rich lightest lighter thinnest slimmest smallest newest best bestselling stylish trendy durable superior mp longlasting sunlite size'.split(' '),
);

// Colours never make a different product here (they rarely change the price).
const COLORS = new Set(
  'black white blue red green grey gray silver rose pink purple violet yellow orange brown beige navy teal titanium graphite midnight starlight onyx jet space mint lavender lilac maroon cream multicolor multicolour transparent clear'.split(' '),
);

/** Product words in a listing title: brand, line, model — before the features list. */
export function namePart(title: string): string {
  const parts = title
    .replace(/ I /g, ' | ') // "Tomato I Rich & Smooth I No Artificial Color"
    .replace(/\bR\s+for\s+Rabbit\b/gi, 'R-for-Rabbit') // a brand, not "R" made for a rabbit
    .replace(/^(\s*decathlon\s+[a-z]+)\s+[-–—]\s+/i, '$1 ') // "Decathlon Domyos - Home Kettlebell 4 Kg": the line, then the name
    .replace(/\b(originals?)\s*:\s*/i, '$1 ') // "TSS Originals: Hear My Meow T-Shirt": the design's name follows
    .replace(/^\s*(\d+\s+(?:years?|yrs?|months?))\s+[-–—]\s+/i, '$1 ') // "2 Year - resQ Care Plan": the plan's length, then its name
    .replace(/^\s*([A-Za-z][\w&'.]*)\s*\|\s*/, '$1 ') // "Durex | Air Ultra Thin | Box": the brand, then the name
    .replace(/\s*\(([A-Z]{2,4})\)\s+(?=[\w%])/g, ' $1 ') // "Optimum Nutrition (ON) 100% Whey Gold Standard": an initialism, not the end of the name
    .split(/\s*[,(\[|:•]\s*|\s+[-–—]\s+|\s+(?:with|for|featuring|includes?|including|having)\s+/i).filter((p) => tokens(p).length > 0);
  return parts[0] ?? title;
}

interface Prepared {
  list: string[];
  set: Set<string>;
  /** Neighbouring tokens joined: "mach 3" → "mach3", "ce 4 lite" → "ce4", "ce4lite". */
  joins: Set<string>;
}

function prepare(text: string): Prepared {
  const list = tokens(text);
  const set = new Set(list);
  const joins = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    let j = list[i];
    for (let k = i + 1; k < Math.min(list.length, i + 3); k++) {
      j += list[k];
      joins.add(j);
    }
  }
  return { list, set, joins };
}

/** Is reference token `t` (followed by `next`) in the prepared text? */
function hitIn(t: string, p: Prepared, next?: string): boolean {
  if (p.set.has(t) || p.joins.has(t)) return true;
  // "10% niacinamide" vs "niacinamide 10"
  if (/^\d+(\.\d+)?pct$/.test(t) ? p.set.has(t.slice(0, -3)) : /^\d+(\.\d+)?$/.test(t) && p.set.has(t + 'pct')) return true;
  if (next && p.set.has(t + next)) return true; // "mach 3" in the ref, "mach3" in the listing
  if (t === 'innerwear' && /\b(?:trunks?|briefs?|boxers?|vests?|bras?|panty|panties|hipsters?|bikini|camisoles?|innerwears?)\b/.test(p.list.join(' '))) return true; // the kind names it
  // "Air Cooler" is one word in the listing: "symphony diet cooler" still names it. Not a water purifier for an air purifier.
  if (/^(?:fryer|purifier|cooler)$/.test(t) && p.set.has('air' + t)) return true;
  if (t === 'air' && ['airpurifier', 'aircooler', 'airfryer'].some((w) => p.set.has(w))) return true; // "Honeywell Touch V1 Air Purifier"
  if (/^air(?:purifier|cooler|fryer)$/.test(t) && p.set.has('air')) return true;
  if (t === 'smart' && p.set.has('tv') && ['google', 'android', 'webos', 'tizen', 'fire'].some((w) => p.set.has(w))) return true; // a Google TV is a smart TV
  if (/^air(?:fryer|purifier|cooler)$/.test(t) && p.set.has(t.slice(3)) && !p.set.has('water')) return true;
  const syn = SYNONYMS.get(t);
  if (syn) for (const s of syn) if (p.set.has(s)) return true;
  // A cream sold as "moisturiser" — but not when the listing says it's a lotion or gel.
  if (t === 'cream' && p.set.has('moisturiser') && !p.set.has('lotion') && !p.set.has('gel')) return true;
  if (/^(?:slim|regular|skinny|relaxed|straight|tapered|comfort)fit$/.test(t) && p.set.has(t.slice(0, -3))) return true; // "Slim Men Jeans"
  // A long code with one more character: Hitachi's "RAS.G312PCDISS1" for "g312pcdiss".
  if (t.length >= 8 && /[a-z]/.test(t) && /\d/.test(t) && p.list.some((w) => w.length === t.length + 1 && w.startsWith(t) && /\d$/.test(w))) return true;
  // Samsung's TV codes wrap the model: "UA98U9000HUXXL", "QA65Q7FAAULXL" for "u9000h", "q7faa".
  if (t.length >= 4 && /^[a-z]{1,3}\d/.test(t) && p.list.some((w) => w.startsWith('ua') || w.startsWith('qa') ? new RegExp(`^(?:ua|qa)\\d{2}${t}[a-z]{0,6}$`).test(w) : false)) return true;
  // A TV's or laptop's code with its screen size in front: "55S800QT" for "s800qt", "15-FD0664TU" for "fd0664tu".
  if (t.length >= 5 && /^[a-z]{1,3}\d{2,4}[a-z0-9]*$/.test(t) && p.list.some((w) => w.length === t.length + 2 && /^(?:1[3-7]|24|32|40|43|50|55|58|65|75|85|98)$/.test(w.slice(0, 2)) && w.slice(2) === t)) return true;
  if (isModelToken(t)) return false; // numbers must match exactly: 50 ≠ 50ml, 181 ≠ 1810
  // Plurals and word endings: shoe/shoes, cooker/cookers, sneaker/sneakers.
  for (const w of p.list) {
    if (w.length < 3 || /\d/.test(w) || Math.min(w.length, t.length) < 3) continue;
    const [short, long] = w.length <= t.length ? [w, t] : [t, w];
    // Only real endings: "beardo" is a brand, not more than one beard.
    if (long.startsWith(short) && /^(s|es|e|d|ed|r|er|ing)$/.test(long.slice(short.length))) return true;
  }
  return false;
}

function weight(t: string, i: number): number {
  if (i === 0) return 3; // first word is usually the brand
  if (isModelToken(t)) return 2;
  if (DESCRIBE.has(t)) return 0.02; // "antacid", "flavour": nice when there, fine when not
  return 1;
}

/** Weighted share of the reference words (from index `from`) found in `text` (no penalties). */
function coverage(rt: string[], text: string, from = 0): number {
  const p = prepare(text);
  let hit = 0;
  let total = 0;
  rt.forEach((t, i) => {
    if (i < from) return;
    const w = weight(t, i);
    total += w;
    if (hitIn(t, p, rt[i + 1]) || (i > 0 && p.set.has(rt[i - 1] + t))) hit += w;
  });
  return total ? hit / total : 0;
}

// Accessories sold "for" a product: "Lens Protector for iPhone 15", "Cable compatible with iPhone 15".
const FOR_RE = /\b(?:for|compatible with|compatible for|compatible|suitable for|designed for|fits|fit for|works with|made for)\b/;
// Accessory words: parts and add-ons sold for a product rather than the product itself.
const ACCESSORY_RE =
  /\b(case|cases|cover|covers|protector|tempered|guard|charger|chargers|adapter|adaptor|cable|cables|cord|strap|straps|band|bands|holder|mount|stand|stylus|replacement|spare|bumper|skin|skins|film|sleeve|replaceable|liner|liners|bag|dock|docks|dok|hub|gasket|cartridges?|refills?|nozzle|filter|remote|controller|charms?|jibbitz|carrier|pouch|blade|blades|ink|toner|bottle|brush|brushes|sponge|sponges|jar|jars|valve|valves|whistle|whistles|nipple|nipples|teats?)\b/g;
// "Aluminium Case" (Apple Watch), "Charging Case" (earbuds), "without charger" are part of the product.
const NOT_ACCESSORY_BEFORE = /\b(aluminium|aluminum|steel|titanium|ceramic|charging|wireless|magsafe|metal|without|no|excluding|excl|sport|with|ink tank|water|single|dual|tri|full|half|short|long|heel|ankle|adjustable|braided)\s$/; // "Full Sleeve"

function isAccessory(ref: Reference, rt: string[], title: string, titleNorm: string): boolean {
  const refNorm = normalize(ref.text);
  const refAcc = new Set([...refNorm.matchAll(new RegExp(ACCESSORY_RE.source, 'g'))].map((m) => m[0].replace(/s$/, '')));
  // A charger is sold as an "adapter" too.
  if (['charger', 'adapter', 'adaptor'].some((w) => refAcc.has(w))) refAcc.add('charger').add('adapter').add('adaptor');
  if (/\bextension\s+(?:cord|board|box|socket)s?\b|\bspike\s*guard\b/.test(refNorm)) ['cable', 'cord', 'wire', 'socket', 'adapter', 'adaptor', 'guard'].forEach((w) => refAcc.add(w)); // "3.5-Meter Cable Extension Cord"
  if (refAcc.has('case') || refAcc.has('cover')) refAcc.add('case').add('cover'); // "Back Cover" for a case search
  // Screen protection goes by several names: "Tempered Glass Screen Protector".
  if (['tempered', 'protector', 'guard'].some((w) => refAcc.has(w))) ['tempered', 'protector', 'guard'].forEach((w) => refAcc.add(w));
  // Printer supplies go by several names: "PG-47 Ink Cartridge" for "canon pg 47 cartridge".
  if (['ink', 'cartridge', 'toner', 'refill'].some((w) => refAcc.has(w))) ['ink', 'cartridge', 'toner', 'bottle', 'refill'].forEach((w) => refAcc.add(w));
  // Razor cartridges are sold as "Razor Blades" too.
  if (refAcc.has('cartridge') && /\b(?:gillette|venus|mach\s?3|razors?|shav\w*)\b/.test(refNorm)) refAcc.add('blade');
  // "Contour Plus One | 25 Test Strips" for the glucometer: the strips alone.
  if (/\b(?:glucometer|glucose (?:meter|monitor))\b/.test(refNorm) && /\bstrips?\b/.test(titleNorm) && !/\b(?:glucometer|meter|monitor|kit|device)\b/.test(titleNorm.replace(/\b(?:glucometer|glucose)\s+(?:test\s+)?strips?\b/g, ' '))) return true;
  // "JioFi BI-Jio2600 2600 mAh … Router Battery Compatible with JMR-540": a spare battery for the device.
  if (!/\bbatter(?:y|ies)\b/.test(refNorm) && /\bbatter(?:y|ies)\s+(?:compatible|for|replacement)\b|\breplacement\s+batter(?:y|ies)\b/.test(titleNorm)) return true;
  const f = titleNorm.match(FOR_RE);
  if (f && coverage(rt, titleNorm) >= 0.5) {
    const before = titleNorm.slice(0, f.index).trim();
    // "Metal Strap Compatible with Mi Band 9": an accessory word before the "for" that the search doesn't have.
    // "Case for iPhone 15", not "Clogs for Men": what follows the "for" names the product.
    const AUDIENCE = /^(?:men|mens|women|womens|kids|boys|girls|unisex|adults?|baby|babies|all|dry|oily|normal|sensitive|skin|hair|face|home|daily|everyday|use|and)$/;
    const aimed = titleNorm.slice((f.index ?? 0) + f[0].length).trim().split(' ').slice(0, 3).some((w) => (rt.includes(w) || rt.some((r, i) => i + 1 < rt.length && r + rt[i + 1] === w)) && !AUDIENCE.test(w) && !GENERIC.has(w)); // "Works with JioAirFiber"
    const accBefore = [...before.matchAll(new RegExp(ACCESSORY_RE.source, 'g'))].some((m) => !refAcc.has(m[0].replace(/s$/, '')));
    if (aimed && coverage(rt, before) < 0.5 && (!refAcc.size || accBefore)) return true;
    // With an accessory word there, the brand alone doesn't make it the product: "Canon GI 790 Ink Bottles - Compatible PIXMA G3010".
    if (aimed && accBefore && rt.length >= 3 && coverage(rt, before, 1) < 0.5) return true;
    // "Jio AX6000 Mesh Device, Works with JioAirFiber": only the brand before, the searched product after.
    const next = titleNorm.slice((f.index ?? 0) + f[0].length).trim().split(' ')[0];
    const namesIt = rt.some((r, i) => r === next || (i + 1 < rt.length && r + rt[i + 1] === next)) && !AUDIENCE.test(next) && !GENERIC.has(next);
    if (namesIt && rt.length >= 2 && tokens(before).length >= 2 && coverage(rt, before, 1) === 0) return true; // not "R for Rabbit"
  }
  // An accessory word in the listing's name the reference doesn't have: "Spigen iPhone 15 Case", "Gasket for…".
  // Short brackets are dropped first, so "Galaxy A15 (5G) Bumper Case" keeps its "Bumper Case".
  const full = normalize(namePart(title.replace(/\([^()]{1,15}\)/g, ' ')));
  const main = full.split(' ').slice(0, 12).join(' ');
  for (const m of main.matchAll(ACCESSORY_RE)) {
    if (refAcc.has(m[0].replace(/s$/, ''))) continue;
    if (NOT_ACCESSORY_BEFORE.test(main.slice(0, m.index))) continue;
    // Something bundled with the product ("Printer with 1 Extra Ink Bottle") comes after the "with".
    if (/\bwith\b/.test(main.slice(0, m.index)) && coverage(rt, main.slice(0, m.index)) >= 0.5) continue;
    if (/^blades?$/.test(m[0]) && /\b\d\s$/.test(main.slice(0, m.index)) && /\b(?:fans?|mixer|grinder|blender|juicer|trimmer)\b/.test(full)) continue; // "3 Blade … Ceiling Fan"
    if (/^covers?$/.test(m[0]) && /^covers?\s+(?:up\s*to\s+)?\d/.test(main.slice(m.index))) continue; // "Covers 355 Sq Ft"
    if (/^filters?$/.test(m[0]) && /^filters?\s+(?:\S+\s+){0,2}\S*purifiers?\b/.test(main.slice(m.index))) continue; // "HEPA & Carbon Filter Air Purifier"
    if (m[0] === 'cord' && /^cord\s+(?:free|less|and\s+cordless)\b/.test(main.slice(m.index))) continue; // "Cord-Free Vacuum Cleaner", "Cord and Cordless Trimmer"
    // "Gillette Guard Razor & 8 Cartridges": the razor with its spares.
    if (/^(?:cartridges?|blades?|refills?)$/.test(m[0]) && /\brazors?\b/.test(refNorm) && [...main.matchAll(/\brazors?\b(?!\s+(?:blades?|cartridges?|refills?)\b)/g)].some((r) => (r.index ?? 0) < (m.index ?? 0))) continue;
    if (/^(?:chargers?|adapters?|cables?)$/.test(m[0]) && /^\S+\s+(?:in\s+(?:the\s+)?box|included)\b/.test(main.slice(m.index))) continue; // "Charger in the Box"
    // The searched part number names this very item: "TP-Link TL-WN823N … USB Adapter".
    if (/^(?:adapters?|adaptors?|dock|hub)$/.test(m[0]) && rt.some((t) => isPartNumber(t) && main.slice(0, m.index).includes(t)) && !FOR_RE.test(main)) continue;
    if (/^straps?$/.test(m[0]) && /\b(?:back|thong|ankle|t|cross|buckle|double)\s$/.test(main.slice(0, m.index)) && /\b(?:clogs?|sandals?|slides?|shoes?|floaters?|heels?|flats|wedges?|slippers?|chappals?)\b/.test(main)) continue; // "Back Strap Clogs", "Thong-Strap Kitten Heels"
    if (/^liners?$/.test(m[0]) && /\b(?:eye|lip|panty|pant|brush)\s$/.test(main.slice(0, m.index))) continue; // "Eye Liner", "Brush Liner"
    if (/^brush(?:es)?$/.test(m[0]) && /^brush\s+(?:liner|pen|tip)\b/.test(main.slice(m.index))) continue; // "Pro Brush Liner"
    // "Brass Strap Analogue Watch", "Resin Strap Digital Watch": the watch, described by its strap.
    if (/^(?:straps?|bands?)$/.test(m[0]) && /^(?:straps?|bands?)\s+(?:\S+\s+){0,2}(?:watch|watches|smartwatch)\b/.test(full.slice(m.index)) && !FOR_RE.test(main)) continue;
    // "Blade" is a razor's or a mixer's spare, elsewhere a model's name ("Green Soul Blade Gaming Chair").
    if (/^blades?$/.test(m[0]) && !/\b(?:razors?|shav\w*|trimmers?|mixer|grinder|blender|juicer|fans?|saw|cutter|knife|mower|chopper|cartridges?|refills?|blades?)\b/.test(refNorm)) continue;
    if (m[0] === 'ink' && /^ink\s+(?:tank|efficient|advantage|printers?|jet)\b/.test(full.slice(m.index))) continue; // "Ink Tank Printer"
    // A spare jar is an accessory only for a mixer; "3 Jars" counts the mixer's jars, and food comes in jars.
    if (/^jars?$/.test(m[0]) && ((!/\b(?:mixer|grinder|blender|juicer)\b/.test(refNorm) && !ref.cats.includes('electronics')) || /\b\d+\s$/.test(main.slice(0, m.index)))) continue; // "HL7756 … Juicer Jar" for "philips hl7756"
    // Beauty / grocery: "bottle", "refill", "pouch" describe packaging, not an accessory.
    if (/^(bottle|refills?|pouch|ink|skins?)$/.test(m[0]) && (!ref.cats.includes('electronics') || ref.cats.includes('beauty') || ref.cats.includes('grocery'))) continue; // "Garnier Skin Naturals"
    if (m[0] === 'bottle' && /\b(?:ink|toner)\b/.test(refNorm)) continue; // "Epson 003 … Ink Bottle" for "epson 003 ink"
    if (/^guards?$/.test(m[0]) && !ref.cats.includes('electronics')) continue;
    // "Logitech G29 Driving Force Wired Controller": the searched model comes first, so the controller is the product.
    if (/^controllers?$/.test(m[0]) && !FOR_RE.test(main.slice(0, m.index)) && rt.some(isModelToken) && coverage(rt, main.slice(0, m.index)) === 1) continue;
    if (/^whistles?$/.test(m[0]) && !/\bcookers?\b/.test(refNorm)) continue; // "PIC 20.0 Whistle … Induction Cooktop": a feature // "Domex Fresh Guard" is a toilet cleaner
    // A bag search: "Trolley Bag", "Satchel Bag with Detachable Sling Strap" are the bag itself.
    if (/^(?:bags?|straps?|pouch|sleeve|cases?)$/.test(m[0]) && /\b(?:bags?|handbags?|backpacks?|suitcases?|trolley|luggage|wallets?|sling|tote|satchel|duffel)\b/.test(refNorm)) continue;
    if (/^cables?$/.test(m[0]) && /^cables?\s+broadband\b/.test(main.slice(m.index))) continue; // a router's connection type
    if (/^mounts?$/.test(m[0]) && /\b(?:bottom|top)\s$/.test(main.slice(0, m.index)) && /\b(?:refrigerators?|fridge)\b/.test(full)) continue; // "Bottom Mount Refrigerator"
    if (/^brush(?:es)?$/.test(m[0]) && (/\b(?:straightening|straightener|styling|styler|hot\s+air|air|curling|dryer|volumizing)\s$/.test(main.slice(0, m.index)) || /^brush(?:es)?\s+(?:dryer|straightener|styler)\b/.test(main.slice(m.index)))) continue; // "Hair Straightening Brush", "Hot Air Brush"
    if (m[0] === 'gasket' && /^gasket\s+(?:mount(?:ed)?\s+)?(?:mechanical|keyboard)\b/.test(main.slice(m.index))) continue; // "Gasket Mechanical Keyboard"
    if (/^cases?$/.test(m[0]) && /^case\s+of\s+(?:\d+|colou?rs)\b/.test(main.slice(m.index))) continue; // "10-Pack Case of Colors" is how it's sold
    return true;
  }
  return false;
}

// Words that make a different model / variant next to the product's own words:
// "iPhone 15 Plus", "Galaxy S24 FE", "Tata Salt Lite", "Himalayan Pink Salt".
const VARIANT_WORDS = new Set(
  'pro max plus ultra mini lite fe neo prime air slim se edge fold flip nano turbo anc cellular elite shield signature deluxe duo rock sendha low diet zero sugarfree gold care classic select lil junior kids baby puppy kitten ds vet forte'.split(' '),
);
// Grocery: a colour word is another product ("Pink Salt", "Black Salt", "Black Tea").
const GROCERY_VARIANTS = new Set(['pink', 'black', 'brown', 'red', 'green', 'white', 'himalayan', 'multigrain', 'multigrains', 'highprotein', 'crystal', 'khapli', 'sharbati', 'unsalted', 'ragi', 'millet', 'millets', 'jowar', 'bajra', 'garlic', 'kesar', 'elaichi', 'broken', 'mogra', 'tibar', 'dubar', 'sella', 'steam', 'parboiled']); // rice grades: "Mogra/Broken" is the cheap one
// Fashion: fit and cut words describe the garment ("511 Slim"), they aren't another model.
const FASHION_FITS = new Set(['slim', 'skinny', 'regular', 'relaxed', 'straight', 'tapered', 'taper', 'bootcut', 'boot', 'leg', 'mid', 'low', 'rise', 'classic', 'lite', 'light', 'air']);
const isVariant = (w: string, ref: Reference) =>
  (VARIANT_WORDS.has(w) && !(ref.cats.includes('fashion') && !ref.cats.includes('electronics') && FASHION_FITS.has(w))) ||
  (ref.cats.includes('grocery') && GROCERY_VARIANTS.has(w));

const ramOf = (title: string) =>
  title.toLowerCase().match(/(\d+)\s*gb\s*(?:ram|\+|[-/]\s*\d{2,4}\s*(?:gb|tb)\b)/)?.[1] ??
  title.toLowerCase().match(/\bram\s*(\d+)\s*gb/)?.[1] ??
  title.toLowerCase().match(/\b([1-9]|1[0-9]|2[0-4])\s*gb\s+(?:32|64|128|256|512|1024)\s*gb\b/)?.[1]; // "12gb 256gb"

/**
 * Words in the listing's name (or, in product mode, anywhere in it) that the reference doesn't have
 * and that make it another product: "ANC", "Cow", "Zero Sugar", "Shield".
 */
// A part number ("SDCZ48", "MLY33HN", "UA43U8100F"): at least 6 characters with 2+ letters and 2+ digits.
const PART_NUMBER = /^(?=(?:[^a-z]*[a-z]){2})(?=(?:\D*\d){2})[a-z0-9]{6,}$/;

/** Home appliances and kitchenware: "havells ceiling fan 1200 mm" is any Havells ceiling fan of that size. */
const APPLIANCE_NOUN =
  /\b(?:fan|geyser|water heater|kettle|iron|pressure cooker|cooker|mixer|grinder|juicer|purifier|cooler|chimney|gas stove|stove|water bottle|bottle|lunch box|tiffin|flask|tawa|kadai|kadhai|frying pan|bulb|batten|ac|air conditioner|refrigerator|fridge|washing machine|air ?fryer|induction|cooktop|toaster|otg|vacuum cleaner|dinner set|extension (?:cord|board)|spike guard|helmet|drill|power ?bank|powerbank|tyre inflator|car charger|dash ?cam|tube light|led batten|mouse|keyboard)\b/;
const applianceSearch = (ref: Reference) =>
  APPLIANCE_NOUN.test(normalize(ref.text)) && !ref.cats.some((c) => c === 'beauty' || c === 'grocery' || c === 'fashion');

function extraWords(ref: Reference, refP: Prepared, title: string): string[] {
  const name = prepare(namePart(title));
  const refName = prepare(namePart(ref.text));
  // Words before the first reference word are the brand ("Apple iPhone 15", "Cadbury Bournvita").
  const hits = name.list.map((t, i) => hitIn(t, refP, name.list[i + 1]) || (i > 0 && refP.set.has(name.list[i - 1] + t)));
  const firstHit = hits.indexOf(true);
  const lastHit = hits.lastIndexOf(true);
  const out: string[] = [];
  let ended = false;
  // "CMF by Nothing", "Diwas by Manyavar", "Interio by Godrej": the parent brand, not a variant.
  const byBrand = new Set([...title.toLowerCase().matchAll(/\bby\s+(?:dr\.?\s+)?([a-z][a-z0-9]*)/g)].flatMap((m) => (/^by\s+dr\b/.test(m[0]) ? ['dr', m[1]] : [m[1]])));
  // The listing's head must name the same appliance ("Car Cleaning Kit with Mini Vacuum" isn't a vacuum cleaner).
  const noun = normalize(ref.text).match(APPLIANCE_NOUN)?.[0];
  const brandOnly =
    ref.mode === 'query' &&
    !!noun &&
    applianceSearch(ref) &&
    new RegExp(`\\b(?:${/geyser|water heater/.test(noun) ? 'geyser|water heater' : noun})`).test(normalize(title)) &&
    !COMBO_WORD.test(title) &&
    refName.list.filter((w) => !GENERIC.has(w) && !COLORS.has(w) && !isSizeToken(w) && !/^\d/.test(w) && !noun.split(' ').includes(w)).length <= 1;
  name.list.forEach((t, i) => {
    if (firstHit < 0 || i < firstHit || ended) return;
    if (byBrand.has(t) && !hits[i]) return;
    if (isVariant(t, ref) && !hits[i]) {
      // A part number already names the exact model: "WH-1000XM5 … Noise Cancelling" is just a description.
      if (t === 'anc' && refP.list.some((w) => isPartNumber(w) && hitIn(w, name))) return;
      out.push(t);
      return;
    }
    // After the reference's last word, the name ends at the first word that only describes it ("… 141 ANC | TWS Earbuds").
    if (GENERIC.has(t) || COLORS.has(t) || isSizeToken(t)) {
      if (i > lastHit) ended = true;
      return;
    }
    // "Partybox Encore Essential 2" for the "Encore Essential": the next generation, where the name ends.
    if (/^[2-5]$/.test(t) && i > 0 && hits[i - 1] && !hits[i] && !refP.set.has(t) && /^[a-z]{4,}$/.test(name.list[i - 1]) && !GENERIC.has(name.list[i - 1]) && i === name.list.length - 1 && ref.cats.includes('electronics')) {
      out.push(`${name.list[i - 1]} ${t}`);
      return;
    }
    if (/^\d+(\.\d+)?(w|mah|hz|mp|mm|pct|hrs?|hours?|h|db|days?)$/.test(t) || /^\d+\.\d+$/.test(t) || /^20[1-3]\d$/.test(t) || /^ipx?\d+$/.test(t) || t.length === 1) return;
    // "Airdopes 141 Gen 2" is the next generation; "AirPods 4 Gen" (Poorvika) and "Direct Cool" are just wording.
    if (t === 'gen' || (t === 'cool' && name.list[i - 1] === 'direct')) {
      const n = name.list[i + 1];
      if (t === 'gen' && n && /^\d+$/.test(n) && !refP.set.has('gen')) out.push(`gen ${n}`);
      return;
    }
    if (i > 0 && name.list[i - 1] === 'gen' && /^\d+$/.test(t)) return;
    if (t === 'tank' && name.list[i - 1] === 'ink') return; // "Ink Tank Printer"
    if (t === 'a4' && /\bprinters?\b/i.test(title)) return; // the paper it prints on
    if ((t === 'room' || t === 'personal') && /\broom\s*\/\s*personal\b/i.test(title)) return; // Flipkart's cooler category
    if (t === 'personal' && /\bpersonal\s+(?:air\s+)?cooler\b/i.test(title)) return; // "30 Litres Personal Air Cooler"
    if (t === 'oven' && /\bmicrowave\b/.test(normalize(ref.text))) return; // "Convection Microwave Oven"
    if (/^\d(?:\.\d)?k$/.test(t)) return; // "5.3K" video, like 4K
    // A model code the search didn't give: one of the products it asks for ("IdeaPad Slim 3 15IRH10").
    if (ref.mode === 'query' && PART_NUMBER.test(t) && !refP.list.some((r) => PART_NUMBER.test(r))) return;
    // Part of the searched model code ("1000X Series WH-1000XM6").
    if (t.length >= 4 && /\d/.test(t) && refP.list.some((r) => r.length > t.length && r.includes(t))) return;
    // Specs, not a model: "Airdopes 311 Pro w/ 50 HRS Playback".
    if (/^\d+$/.test(t) && /^(?:hrs?|hours?|h|w|watts?|mah|db|days?|mins?)$/.test(name.list[i + 1] ?? '')) return;
    if ((PART_NUMBER.test(t) || /^\d{5,}[a-z]?$/.test(t)) && !refP.list.some(isModelToken)) return; // seller part numbers: "SDCZ48", "UA43U8100F"
    // Covered by the reference, also as part of a joined word ("airdopes141") or the other way round.
    if (hitIn(t, refP, name.list[i + 1]) || (i > 0 && refP.set.has(name.list[i - 1] + t))) return;
    if (ref.mode === 'query' && !isVariant(t, ref) && !isModelToken(t) && refName.list.length <= 2) return;
    // "havells ceiling fan 1200 mm": a brand and an appliance type; any of its lines and models fits.
    if (brandOnly && !isVariant(t, ref)) return;
    out.push(t);
  });
  return out;
}

/** Pairs that are other machines of the same type: a semi-automatic washer, a window AC. */
const KINDS: [RegExp, RegExp, string][] = [
  [/\bfully[\s-]*automatic\b/i, /\bsemi[\s-]*automatic\b/i, 'semi automatic'],
  [/\bsplit\b/i, /\bwindow\b/i, 'window'],
  [/\bfront[\s-]*load(?:ing)?\b/i, /\btop[\s-]*load(?:ing)?\b/i, 'top load'],
  [/\bdirect[\s-]*cool\b/i, /\bfrost[\s-]*free\b/i, 'frost free'],
  [/\b(?:upper\s+)?arm\b/i, /\bwrist\b/i, 'wrist'], // BP monitors
  [/\bmixer[\s-]+grinder\b/i, /\bfood\s+processor\b/i, 'food processor'],
];
// Features that make another product even when they're only in the feature list: a MagSafe power bank.
const MUST_FEATURES: [RegExp, string][] = [[/\bmag[\s-]*safe\b/i, 'no magsafe']];
// Other lines of a brand that only the listing names: "Gold Standard - Primary Source Isolate" isn't the Gold Standard whey.
const OTHER_LINES: [RegExp, string][] = [[/\bisolate\b/i, 'isolate'], [/\b(?:mass|weight)\s+gainers?\b/i, 'gainer'], [/\bcreatine\b/i, 'creatine'], [/\bdigital\s+edition\b/i, 'digital edition'], [/\bblack\s+edition\b/i, 'black edition'], [/\bmomentum\s+true\s+wireless\b/i, 'true wireless']];
function kindClash(refText: string, title: string): string | undefined {
  // Tablets and watches come as Wi-Fi only or with a SIM: "Tab S10 FE 5G" isn't the "Tab S10 FE Wi-Fi".
  const CELL = /\b(?:lte|cellular|4g|5g)\b/i;
  const WIFI = /\bwi[\s-]?fi\b/i;
  if (/\b(?:tab|tablet|pad|ipad|watch\d*|smartwatch)\b/i.test(title) && /\b(?:tab|tablet|pad|ipad|watch\d*|smartwatch)\b/i.test(refText)) {
    if (CELL.test(refText) && !CELL.test(title) && WIFI.test(title)) return 'wi-fi only';
    if (CELL.test(title) && !CELL.test(refText) && WIFI.test(refText)) return 'cellular';
  }
  for (const [re, name] of MUST_FEATURES) if (re.test(refText) && !re.test(title)) return name;
  for (const [re, name] of OTHER_LINES) if (re.test(title) && !re.test(refText)) return name;
  for (const [a, b, name] of KINDS) {
    if (a.test(refText) && !b.test(refText) && b.test(title) && !a.test(title)) return name;
    if (b.test(refText) && !a.test(refText) && a.test(title) && !b.test(title)) return name.replace(/^(?:semi automatic|window|top load|frost free|wrist|food processor)$/, (w) => ({ 'semi automatic': 'fully automatic', window: 'split', 'top load': 'front load', 'frost free': 'direct cool', wrist: 'arm', 'food processor': 'mixer grinder' })[w]!);
  }
  return undefined;
}

const MALE = /\b(?:men|man|mens|male|gents|boys?)\b/;
const FEMALE = /\b(?:women|woman|womens|female|ladies|girls?)\b/;
/** "Skechers Women Go Walk 6" isn't the men's shoe: a listing only for the other sex is another product. */
// Clothes: a slim fit isn't the straight or regular fit of the same jeans.
const FIT = /\b(slim|skinny|super\s+skinny|straight|regular|relaxed|tapered|loose|bootcut|boot\s+cut|oversized|baggy|wide\s+leg|carrot|comfort|athletic)(?:[\s-]+fit|\s+(?=jeans|trousers?|track\s*pants?|trackpants|joggers|chinos|shirts?|t-?shirts?)|\s+(?=(?:men|women|mens|womens|boys|girls)\s+(?:[a-z]+\s+){0,3}(?:jeans|trousers?|chinos)\b))/gi; // "Regular Men Blue Jeans"
function fits(text: string): string[] {
  return [...text.matchAll(FIT)].map((m) => m[1].toLowerCase().replace(/\s+/g, ' '));
}
function fitClash(refText: string, title: string): string | undefined {
  const [mine, theirs] = [fits(refText), fits(title)];
  if (!mine.length || !theirs.length || theirs.some((f) => mine.includes(f))) return undefined;
  return `${theirs[0]} fit`;
}

// Ethnic sets: "Kurta with Palazzos" / "Kurta Set" isn't the kurta alone, and the other way round.
const SET_PART = /\b(?:palazzos?|pants|trousers|dupatta|pyjamas?|churidars?|salwar|leggings|skirts?|sharara|dhoti|kurta\s+sets?|co-?ord\s+sets?)\b|\bset\b/i;
function kurtaSetClash(refText: string, title: string): string | undefined {
  if (!/\bkurt(?:a|i)s?\b/i.test(refText) || !/\bkurt(?:a|i)s?\b/i.test(title)) return undefined;
  const [mine, theirs] = [SET_PART.test(refText), SET_PART.test(title)];
  return mine === theirs ? undefined : theirs ? 'kurta set' : 'kurta only';
}

/**
 * Shoes and clothes name the model after a dash: "Go Walk 7 - Daley 2" isn't "Go Walk 7 - Easy On 2".
 * The word right after the same word and dash differs, or the listing doesn't name the reference's at all.
 */
function dashModelClash(refText: string, title: string): string | undefined {
  const at = (x: string) => {
    const m = x.match(/([a-z0-9.]+)\s+[-–]\s+([a-z][a-z']+)/i);
    return m ? { before: m[1].toLowerCase(), word: m[2].toLowerCase() } : undefined;
  };
  const mine = at(refText);
  if (!mine || GENERIC.has(mine.word) || COLORS.has(mine.word) || /^(?:men|mens|women|womens|kids|boys|girls|unisex)$/.test(mine.word)) return undefined;
  const theirs = at(title);
  const tl = normalize(title);
  if (new RegExp(`\\b${mine.word}\\b`).test(tl)) return undefined;
  if (theirs && theirs.before === mine.before && theirs.word !== mine.word && !GENERIC.has(theirs.word) && !COLORS.has(theirs.word)) return theirs.word;
  // The listing names the same model without the reference's sub-name.
  return new RegExp(`\\b${mine.before.replace(/\./g, '\\.')}\\b`).test(tl) ? `not ${mine.word}` : undefined;
}

// A series letter before a shared word: "F Pro" isn't "X Pro", the "A Series" TV isn't the "X Series".
function seriesLetterClash(refText: string, title: string): string | undefined {
  const re = /\b([a-z])\s+(pro|series|max|plus|ultra|lite|neo|prime)\b/g;
  const mine = new Map([...normalize(refText).matchAll(re)].map((m) => [m[2], m[1]]));
  for (const m of normalize(title).matchAll(re)) {
    const l = mine.get(m[2]);
    if (l && l !== m[1]) return `${m[1]} ${m[2]}`;
  }
  return undefined;
}

/**
 * Model codes written with dashes or a region suffix ("HWM80-310BK", "T70VBMB4ZD.ABMQEIL"): another number in
 * them is another model. ACs come in one colour, so any other letter there is another model too ("IC318ZXU" / "IC318GXU").
 */
function codesOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s,()[\]|:;]+/)
    .map((w) => w.replace(/\.[a-z]{3,}$/, '').replace(/[-/]/g, ''))
    .filter((w) => (w.length >= 7 || /^0[a-z]{1,3}\d{3}/.test(w)) && (/^[a-z]{1,6}\d/.test(w) || /^0[a-z]{1,3}\d{3}/.test(w)) && /\d[a-z0-9]*[a-z]/.test(w) && !/^[a-z]{1,6}[\d.]+(?:mah|gb|tb|mm|cm|ml|kg|hz|mp|inch|watts?)$/.test(w));
}
// TV model codes start with the screen size ("43UA82006LA", "55Q7F"); Samsung and Sony put a letter or two before it
// ("QA55S85HAELXL", "K-55XR80M2").
function tvCodesOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s,()[\]|:;]+/)
    .map((w) => w.replace(/[-/.]/g, '').replace(/^(?:qa|ua|kd|k)(?=\d{2}[a-z])/, ''))
    .filter((w) => w.length >= 5 && /^\d{2,3}[a-z]{1,4}\d/.test(w) && !/(?:inch|inches|cm|hz|mp|gb)$/.test(w));
}
/** "55Q7F" isn't "QA55S85HAELXL", "43UA82006LA" isn't "43UA83006LA"; a QLED isn't the OLED. */
function tvClash(refText: string, title: string): string | undefined {
  const tv = /\b(?:tv|television)\b/i;
  if (!tv.test(refText) || !tv.test(title)) return undefined;
  const [mine, theirs] = [tvCodesOf(refText), tvCodesOf(title)];
  // The size digits aside: "43Q7F" is the 55Q7F in another size.
  const body = (x: string) => x.replace(/^\d{2,3}/, '');
  if (mine.length && theirs.length && !theirs.some((t) => mine.some((r) => body(t).startsWith(body(r)) || body(r).startsWith(body(t))))) return theirs[0];
  const panel = (x: string) => (/\bqd[\s-]?oled\b/i.test(x) ? 'qd-oled' : /(?<![\w-])oled\b/i.test(x) ? 'oled' : /\bqled\b/i.test(x) ? 'qled' : undefined);
  const [pm, pt] = [panel(refText), panel(title)];
  if (pm && pt && pm !== pt) return pt;
  return undefined;
}
function codeClash(refText: string, title: string): string | undefined {
  const mine = codesOf(refText);
  const theirs = codesOf(title);
  if (!mine.length || !theirs.length) return undefined;
  if (theirs.some((t) => mine.some((r) => r === t || r.startsWith(t) || t.startsWith(r)))) return undefined;
  const ac = /\b(?:split|window)\b.*\bac\b|\bton\b/i.test(refText);
  const nums = (t: string) => t.replace(/\D+/g, ' ').trim();
  for (const t of theirs) {
    const r = mine.find((x) => x.slice(0, 3) === t.slice(0, 3));
    if (r && (nums(r) !== nums(t) || ac)) return t;
  }
  // A large appliance has one model code; two listings with unrelated codes ("MJEN326SFW" vs "MC3286BLU",
  // "US-Q18DNXE" vs "AS-Q19XNXE") are two models.
  if (BIG_APPLIANCE.test(refText) && BIG_APPLIANCE.test(title) && !theirs.some((t) => mine.some((r) => r.slice(0, 3) === t.slice(0, 3)))) return theirs[0];
  return undefined;
}
const BIG_APPLIANCE = /\b(?:refrigerator|fridge|washing machine|front load|top load|split ac|window ac|\d(?:\.\d)?\s*ton|microwave|dishwasher|chimney|geyser|water heater)\b/i;

/** Model names the code rules miss: "Nothing Phone (3)" vs "Phone (4a)", "SERENA SXN 7012" vs "SERENA MBN 7012K", LG OLED "C5" vs "(G6)". */
function modelNameClash(ref: Reference, title: string): string | undefined {
  const r = ref.text.toLowerCase();
  const t = title.toLowerCase();
  const paren = (x: string) => x.match(/\bphone\s*\(\s*(\d{1,2}[a-z]?)\s*\)/)?.[1];
  const [pm, pt] = [paren(r), paren(t)];
  if (pm && pt && pm !== pt) return `phone (${pt})`;
  if (BIG_APPLIANCE.test(r)) {
    // IFB's "SXN 8012K": the letters and the number both name the model.
    const series = (x: string) => [...x.matchAll(/\b([a-z]{3})\s+(\d{4})[a-z]{0,2}\b/g)].map((m) => `${m[1]} ${m[2]}`);
    const [sm, st] = [series(r), series(t)];
    if (sm.length && st.length && !st.some((x) => sm.includes(x))) return st[0].split(' ')[0];
  }
  if (ref.mode === 'product' && ref.cats.includes('electronics')) {
    // "C5", "G6", "M3": a letter and a digit naming the model; CPUs ("i5") and Bluetooth ("v5") aside.
    const short = (x: string) => tokens(x).filter((w) => /^[a-hj-uw-z]\d{1,2}$/.test(w));
    const [sm, st] = [short(r), short(t)];
    if (sm.length && st.length && !st.some((w) => sm.includes(w))) return st[0];
  }
  return undefined;
}

// "2 in 1 Moisturizer & Sunscreen" isn't the plain sunscreen; a "4 in 1" convertible AC isn't the "6 in 1".
function inOneClash(ref: Reference, title: string): string | undefined {
  const n = (x: string) => x.toLowerCase().match(/\b(\d)\s*-?\s*in\s*-?\s*1\b/)?.[1];
  const [mine, theirs] = [n(ref.text), n(title)];
  if (mine && theirs && mine !== theirs) return `${theirs} in 1`;
  if (mine && !theirs && !ref.cats.includes('electronics')) return `not ${mine} in 1`; // "Manforce 3 in 1" is the line
  return undefined;
}

// Personal care: the kind of product in each name ("Onion Shampoo" isn't the "Onion Hair Oil", a "Moisturising Cream"
// isn't the "Moisturising Lotion", a "Deo Parfum" isn't the "Eau de Parfum"). "Moisturiser" and "gel" go with many kinds.
const CARE_KINDS: [string, RegExp][] = [
  ['shampoo', /\bshampoos?\b/],
  ['conditioner', /\bconditioners?\b/],
  ['oil', /\b(?:hair|beard|body|essential|massage|coconut|almond|onion|rosemary|bhringraj|amla|argan)\s+(?:growth\s+)?oils?\b/],
  ['serum', /\bserums?\b(?!\s+bars?)/],
  ['face wash', /\bface\s*wash\b|\bcleanser\b|\bcleansing\s+(?:gel|foam|milk)\b/],
  ['body wash', /\b(?:body|baby)\s*wash\b|\bshower\s+gel\b/],
  ['hand wash', /\bhand\s*wash\b/],
  ['soap', /\bsoaps?\b|\b(?:bathing|beauty|serum|cream|moisturi[sz]ing|soap)\s+bars?\b/],
  ['lotion', /\blotions?\b/],
  ['cream', /\bcreams?\b|\bcreme\b/],
  ['toner', /\btoners?\b/],
  ['deo', /\bdeo(?:dorant)?s?\b|\bbody\s+(?:spray|perfume)s?\b|\broll[\s-]?on\b/],
  ['perfume', /\b(?:eau\s+de\s+(?:parfum|toilette)|edp|edt|perfumes?)\b/],
  ['body mist', /\bbody\s+mists?\b/],
  ['hair mask', /\bhair\s+masks?\b/],
  ['face mask', /\bsheet\s+masks?\b|\bface\s+masks?\b|\bpeel[\s-]off\b/],
  ['scrub', /\bscrubs?\b/],
  ['lipstick', /\blipsticks?\b/],
  ['lip balm', /\blip\s+balms?\b/],
  ['kajal', /\bkajal\b/],
  ['eyeliner', /\beye\s*liner\b/],
  ['mascara', /\bmascara\b/],
  ['foundation', /\bfoundation\b/],
  ['primer', /\bprimer\b/],
  ['compact', /\bcompact\s+powder\b|\bcompact\b(?=\s*(?:spf|$|-))/],
  ['talc', /\b(?:baby|talc|talcum|body|prickly\s+heat|dusting|cooling)\s+powder\b/],
];
function careKinds(text: string, whole = false): string[] {
  const t = normalize(whole ? text : namePart(text)).replace(/\bcream\s+(?:cleanser|hand\s*wash|body\s*wash|shampoo)\b/g, (m) => m.split(/\s+/).slice(1).join(' '));
  return CARE_KINDS.filter(([, re]) => re.test(t)).map(([k]) => k);
}
/** "Good Morning Grooming Kit, 7 Items in the set" isn't the Good Morning body spray on its own. */
function kitClash(refText: string, title: string): string | undefined {
  const KIT = /\b(?:grooming|gift|travel|shaving|beard|skin\s*care|hair\s*care|manicure|pedicure|facial|makeup|starter|trial|festive)\s+(?:kit|set|box|hamper)\b|\b\d+\s*(?:items|pieces|pcs|products)\s+in\s+(?:the\s+|one\s+|a\s+)?(?:set|kit|box)\b/i;
  if (!KIT.test(refText) || /\b(?:kit|set|box|hamper|combo|gift\s*pack|items)\b/i.test(title)) return undefined;
  return 'single item';
}
// Kinds the words around the name decide: an ink's colour, a fan's kind, a mouthwash's flavour.
function partKindClash(refText: string, title: string, product = true): string | undefined {
  const r = refText.toLowerCase();
  const t = title.toLowerCase();
  const pick = (x: string, re: RegExp) => [...new Set([...x.matchAll(re)].map((m) => m[1].replace(/[\s-]+/g, '')))]; // "cool mint" = "Coolmint"
  const differ = (re: RegExp) => {
    const [mine, theirs] = [pick(r, re), pick(t, re)];
    return mine.length && theirs.length && !theirs.some((k) => mine.includes(k)) ? theirs[0] : undefined;
  };
  // "HP GT52 … Cyan" isn't the yellow bottle.
  if (/\b(?:ink|toner|cartridges?)\b/.test(r)) { const c = differ(/\b(cyan|magenta|yellow|black|tri[\s-]?colou?r)\b/g); if (c) return c; }
  // "Kindsuit Case For Galaxy S25 Plus": the case for the plain S25 doesn't fit the Plus.
  {
    const rn = normalize(refText);
    const dev = rn.match(/\b(?:case|cases|cover|covers|protector|tempered|screen guard|skin|strap|band)\b.*?\bfor\s+(.+)$/)?.[1];
    if (dev) {
      const tn = ` ${normalize(title)} `;
      const v = dev.split(' ').slice(0, 6).find((w) => /^(?:plus|ultra|pro|max|mini|fe|lite|edge)$/.test(w) && !tn.includes(` ${w} `));
      if (v) return `not ${v}`;
    }
  }
  // Infant formula: Stage 1 (from birth) isn't Stage 2 (6–12 months).
  if (/\b(?:infant|formula|follow[\s-]?up|cerelac|lactogen|nan\s*pro|aptamil|similac|dexolac|nestogen|growing\s+up)\b/.test(r)) {
    const stage = (x: string) => {
      const m = x.match(/\bstage\s*[-:]?\s*(\d)\b/) ?? x.match(/\b(?:pro|premium|gold|classic|optipro|comfort|plus)?\s*\|?\s*(\d)\s*\|?\s*(?:infant|follow)/);
      if (m) return m[1];
      if (/\b(?:from\s+birth|birth\s+to|0\s*-\s*6\s*months?|up\s*to\s*6\s*months?)\b/.test(x)) return '1';
      if (/\b6\s*-\s*12\s*months?\b/.test(x)) return '2';
      if (/\b(?:12|1\s*yr?)\s*-\s*(?:24\s*months?|2\s*y)/.test(x)) return '3';
      return undefined;
    };
    const [a, b] = [stage(r), stage(t)];
    if (a && b && a !== b) return `stage ${b}`;
  }
  // Sanitary pads: a cottony cover isn't the dry one ("Stayfree Secure Cottony Soft" / "Secure Dry Cover").
  if (/\b(?:sanitary|pads?|napkins?)\b/.test(r)) { const c = differ(/\b(cottony|dry)\b/g); if (c) return `${c} cover`; }
  // "Gold Standard Whey … with Micronised Creatine" is its own tub, not the plain whey.
  if (/\b(?:whey|protein)\b/.test(r + ' ' + t)) {
    const withCr = (x: string) => /\bwith\b[^,|()]*\bcreatine\b/.test(x);
    if (withCr(r) && !/\bcreatine\b/.test(t)) return 'no creatine';
    if (product && withCr(t) && !/\bcreatine\b/.test(r)) return 'with creatine';
  }
  // A table fan isn't the pedestal fan of the same line.
  if (/\bfans?\b/.test(r)) { const c = differ(/\b(table|pedestal|wall|ceiling|exhaust|tower)\s+fans?\b/g); if (c) return `${c} fan`; }
  // Listerine "Coolmint" isn't "Original".
  if (/\bmouth\s*wash\b/.test(r)) { const c = differ(/\b(cool\s*mint|original|fresh\s*burst|total\s*care|gum\s*care|naturals?|zero|fresh\s*citrus|tartar)\b/g); if (c) return c; }
  // A watch on a leather strap isn't the steel-bracelet one ("Titan Workwear … Leather Strap").
  if (/\bwatch\b/.test(r) && !/\bsmart\s*watch\b|\bsmartwatch\b/.test(r)) { const c = differ(/\b(leather|stainless\s+steel|steel|metal|silicone|rubber|mesh|ceramic|fabric|nylon|resin)\s+(?:strap|band|bracelet|belt)\b/g); if (c && !(/steel/.test(c) && pick(r, /\b(stainless\s+steel|steel|metal)\s+(?:strap|band|bracelet|belt)\b/g).length)) return `${c} strap`; }
  // A refill isn't the bottle it fills ("Almond Supple Skin Oil Refill"); ink, razors and vaporisers have their own rules.
  if (!/\b(?:ink|toner|cartridges?|razors?|blades?|pens?|vapou?ri[sz]er|machine|mosquito|lighter|stapler)\b/.test(r) && /\b(?:oil|wash|shampoo|conditioner|lotion|cream|soap|handwash|cleaner|detergent|liquid|gel|serum|perfume|deo\w*|fragrance|freshener|spray)\b/.test(r)) {
    const refill = (x: string) => /\brefills?\b|\bpouch\b/.test(x);
    if (/\brefills?\b/.test(r) && !refill(t)) return 'not refill';
    if (product && /\brefills?\b/.test(t) && !refill(r)) return 'refill'; // a plain search ("savlon handwash") takes either
  }
  // Peanut butter: "Creamy" isn't "Crunchy".
  if (/\b(?:peanut|almond|nut)\s+butter\b/.test(r)) { const c = differ(/\b(creamy|crunchy|smooth|chunky|extra\s+crunchy)\b/g); if (c && !(c === 'smooth' && pick(r, /\b(creamy)\b/g).length) && !(c === 'creamy' && pick(r, /\b(smooth)\b/g).length)) return c; }
  return undefined;
}
function careKindClash(ref: Reference, title: string): string | undefined {
  if (!ref.cats.includes('beauty') || ref.cats.includes('electronics') || ref.cats.includes('fashion')) return undefined;
  // The kind is often after the name: "BELLAVITA White Oud, Long Lasting, Unisex Eau de Parfum".
  const kinds = (x: string) => (careKinds(x).length ? careKinds(x) : careKinds(x.replace(/\b(?:with|for)\b.*$/i, ''), true));
  const [mine, theirs] = [kinds(ref.text), kinds(title)];
  if (!mine.length || !theirs.length || theirs.some((k) => mine.includes(k))) return undefined;
  return theirs[0];
}

// Mixers and stoves: "4 Jars" is another model than "3 Jars", a "3 Burner" stove isn't the 2-burner one.
// Storage: an SSD isn't the hard drive of the same line ("My Passport").
function countClash(refText: string, title: string): string | undefined {
  const counts = (x: string) => [...x.toLowerCase().matchAll(/\b(\d)\s*-?\s*(jars?|burners?)\b/g)].map((m) => `${m[1]} ${m[2].replace(/s$/, '')}`);
  const [mine, theirs] = [counts(refText), counts(title.split('|').slice(0, 2).join(' '))];
  if (mine.length && theirs.length && !theirs.some((c) => mine.includes(c))) return theirs[0];
  const ssd = (x: string) => /\bssd\b|solid\s+state/i.test(x);
  const hdd = (x: string) => /\bhdd\b|hard\s+(?:disk|drive)/i.test(x.replace(/\bsolid\s+state\s+(?:hard\s+)?drive\b/gi, ' '));
  if (ssd(refText) && !hdd(refText) && hdd(title) && !ssd(title)) return 'hdd';
  if (hdd(refText) && !ssd(refText) && ssd(title) && !hdd(title)) return 'ssd';
  return undefined;
}

/** "Nikon Z50 II" isn't the "Z50", "EOS R6 Mark II" isn't the "R6": a version numeral right after the model number. */
function romanClash(refText: string, title: string): string | undefined {
  const [r, t] = [normalize(refText), normalize(title)];
  for (const m of t.matchAll(/\b([a-z]{0,4}\d{1,4}[a-z]{0,2})\s+(?:mark\s+|mk\s*)?(ii|iii|iv)\b/g)) {
    if (!new RegExp(`\\b${m[1]}\\b`).test(r)) continue;
    if (!new RegExp(`\\b${m[1]}\\s+(?:mark\\s+|mk\\s*)?${m[2]}\\b`).test(r)) return m[2];
  }
  return undefined;
}

/** A camera "Body Only" isn't the kit "with 18-140mm" lens, and the other way round. */
function bodyClash(refText: string, title: string): string | undefined {
  const CAM = /\b(?:camera|mirrorless|dslr|eos|alpha|lumix|nikon|canon|sony|fujifilm)\b/i;
  const LENS = /\b\d{2,3}\s*-\s*\d{2,3}\s*mm\b|\bkit\b|\bwith\s+lens\b/i;
  const BODY = /\bbody\s*only\b|\bonly\s+body\b/i;
  if (!CAM.test(refText) || !CAM.test(title)) return undefined;
  if ((BODY.test(title) && !BODY.test(refText) && LENS.test(refText)) || (BODY.test(refText) && !BODY.test(title) && LENS.test(title))) return 'body';
  return undefined;
}

/** "Fire TV Stick HD" isn't the "Fire TV Stick 4K"; a Full HD camera isn't the 4K one. */
function resClash(refText: string, title: string): string | undefined {
  const [r, t] = [refText.toLowerCase(), title.toLowerCase()];
  if (!/\b(?:fire\s*tv|stick|streaming|chromecast|tv|television|camera|webcam|monitor|projector|dash\s*cam)\b/.test(r)) return undefined;
  const k4 = /\b(?:4k|uhd|ultra\s*hd|2160p)\b/;
  const hd = /\b(?:hd|full\s*hd|fhd|1080p|720p)\b/;
  if (k4.test(r) && !k4.test(t) && hd.test(t)) return 'hd';
  if (hd.test(r) && !k4.test(r) && k4.test(t)) return '4k';
  return undefined;
}

/** A watch's case size: the 40 mm Apple Watch isn't the 44 mm one. */
function caseClash(refText: string, title: string): string | undefined {
  const W = /\b(?:watch|smartwatch|watch\d)\b/i;
  if (!W.test(refText) || !W.test(title)) return undefined;
  const mm = (x: string) => new Set([...x.matchAll(/\b(3[89]|4\d|5[0-2])\s*mm\b/gi)].map((m) => m[1]));
  const [r, t] = [mm(refText), mm(title)];
  return r.size && t.size && ![...r].some((v) => t.has(v)) ? 'mm' : undefined;
}

/** "Non Padded Bra" isn't the "Padded Bra": a "non-" word against the plain word. */
// Makeup: a shade number is another shade ("Tea Rose 10" / "Bloodmoon 20", "Lazy Sunday 150" / "Nude 635").
const MAKEUP = /\b(?:lipsticks?|lip\s*(?:liners?|gloss|tint|crayon|stain)|lips|foundation|concealer|kajal|kohl|eye\s*liner|nail\s+(?:polish|paint|enamel|lacquer)|blush)\b/i;
function shadesOf(text: string): string[] {
  const t = text.toLowerCase().replace(/\b(?:spf|pa|of|upto|up\s+to|pack|set|step|vol|no)\s*:?\s*\d+(?:\.\d+)?/g, ' ').replace(/\bshade\s*[-:#]?\s*(?=\d)/g, ' '); // "Shade-03"
  return [...t.matchAll(/(?<![\w.+-])(\d{1,3}(?:\.\d)?)(?![\w.%+]|-?\s*(?:ml|g|gm|gms|grams?|hrs?|hours?|h|x|in|in\s*1|pcs|pieces|shades?|colou?rs?|days?|years?|sprays?|mins?|minutes?|steps?|-?\s*in)\b)/g)]
    .map((m) => String(parseFloat(m[1])));
}
function shadeClash(ref: Reference, title: string): string | undefined {
  if (!MAKEUP.test(ref.text) || !MAKEUP.test(title) || ref.cats.includes('electronics')) return undefined;
  const [mine, theirs] = [shadesOf(ref.text), shadesOf(title.split('|')[0])];
  if (!mine.length || !theirs.length || theirs.some((n) => mine.includes(n))) return undefined;
  return `shade ${theirs[0]}`;
}

function nonClash(refText: string, title: string): string | undefined {
  const [r, t] = [refText.toLowerCase(), title.toLowerCase()];
  const plain = (x: string, w: string) => new RegExp(`(?<!non[\\s-]?)\\b${w}\\b`).test(x);
  for (const m of r.matchAll(/\bnon[\s-]?([a-z]{4,})\b/g)) if (plain(t, m[1]) && !new RegExp(`\\bnon[\\s-]?${m[1]}\\b`).test(t)) return m[1];
  for (const m of t.matchAll(/\bnon[\s-]?([a-z]{4,})\b/g)) if (plain(r, m[1]) && !new RegExp(`\\bnon[\\s-]?${m[1]}\\b`).test(r)) return `non ${m[1]}`;
  return undefined;
}

// Skin care: the reference's kind of product must be there ("Serum Cream" isn't the serum).
const FORM_WORDS = /\b(cream|serum|gel|lotion|toner|moisturi[sz]er|sunscreen|balm|scrub|mask|mist|foam)\b/g;
function formMissing(ref: Reference, title: string): string | undefined {
  if (!ref.cats.includes('beauty') || ref.cats.includes('electronics') || ref.mode !== 'product') return undefined;
  const t = normalize(title).replace(/\bspf\s*\d*/g, 'sunscreen').replace(/moisturizer/g, 'moisturiser');
  const words = [...new Set([...normalize(namePart(ref.text)).replace(/moisturizer/g, 'moisturiser').matchAll(FORM_WORDS)].map((m) => m[1]))];
  if (words.length < 2) return undefined;
  // Cream, moisturiser and lotion name the same thing ("Soft Light Moisturising Cream" / "Soft Light Moisturizer").
  const same = /^(?:cream|moisturiser|lotion)$/;
  const gone = words.find((w) => !new RegExp(`\\b${w}`).test(t) && !(same.test(w) && /\b(?:cream|moisturiser|lotion)/.test(t)));
  return gone ? `no ${gone}` : undefined;
}

// "Sugar Free" is another product than the plain one.
function sugarFreeClash(refText: string, title: string): string | undefined {
  const sf = /\b(?:sugar[\s-]*free|zero\s+sugar|diabetic)\b/i;
  if (sf.test(refText) && !sf.test(title)) return 'with sugar';
  // "Amul Sugar Free Dark Chocolate" for "amul dark chocolate": the sugar-free line is its own product.
  // "Vicks Vaporub Xtra Strong" is its own product next to the plain one.
  const strong = /\b(?:e?xtra|maximum|max)\s+strong(?:th)?\b/i;
  if (strong.test(refText) !== strong.test(title)) return strong.test(title) ? 'extra strong' : 'not extra strong';
  // Medicines often just say they are sugar free ("Digene … Sugar Free | Antacid Gel").
  if (sf.test(title) && !sf.test(refText) && !/\b(?:sugar|sweetener|stevia)\b/i.test(refText) && !/\b(?:syrup|suspension|gel|tablets?|lozenges?|antacid)\b/i.test(title)) return 'sugar free';
  return undefined;
}

/** Grocery lines that are other products than the plain one: "Dabur Organic Honey", "Lion Dry Dates", "Society Masala Instant Tea". */
function groceryLineClash(refText: string, title: string, food = false): string | undefined {
  const r = refText.toLowerCase();
  const t = title.toLowerCase();
  const brand = r.split(/\s+/)[0];
  const staple = /\b(?:dal|rice|atta|honey|ghee|oil|tea|coffee|sugar|salt|jaggery|masala|flour|besan|millets?|oats|poha|quinoa|chana|rajma|moong|urad|toor|masoor|arhar|spices?|turmeric|chilli|jeera|powder)\b/.test(r);
  if (!/\borganic/.test(r) && brand.length > 2 && new RegExp(`^${brand.replace(/[^a-z0-9]/g, '')}\\S*(?:\\s+${(staple && r.split(/\s+/)[1]?.replace(/[^a-z0-9]/g, '')) || '(?!)'}\\S*)?\\s+organic\\b`).test(t.replace(/[^a-z0-9\s]/g, ''))) return 'organic';
  if (/\bdates\b/.test(r) && !/\bdry\b/.test(r) && /\bdry\s+dates\b/.test(t)) return 'dry';
  // "Purepet Veg Biscuits For Dogs" is a treat, not the dog food.
  const TREAT = /\b(?:biscuits?|treats?|chews?|sticks?|bones?|jerky)\b/;
  // "Drools (3kg with 300g bone)": a free treat with the food.
  if (/\b(?:dog|cat|puppy|kitten)\s+food\b/.test(r) && !TREAT.test(r) && TREAT.test(t.replace(/\bwith\b[^,)|]*/g, ''))) return 'treats';
  if (/\btea\b/.test(r) && !/\b(?:instant|premix)\b/.test(r) && /\b(?:instant\s+(?:\w+\s+)?tea|tea\s+premix)\b/.test(t)) return 'instant';
  // "Haldiram's Namkeen - Navratan Mix": the words after the dash name the line; "All In One Namkeen" is another.
  const dash = refText.match(/^[^-|,(]{3,60}\s[-–]\s([^,|(]+)/)?.[1]?.split(/\b(?:for|with|in|of)\b/i)[0];
  if (food && dash) {
    const own = tokens(dash).filter((w) => w.length >= 4 && !/\d/.test(w) && !GENERIC.has(w) && !COLORS.has(w) && !isSizeToken(w) && !FLAVOURS.has(w));
    const tt = tokens(title);
    const joined = tt.join('');
    if (own.length && !own.some((w) => tt.includes(w) || joined.includes(w))) return `not ${own[0]}`;
  }
  return undefined;
}

function genderClash(refText: string, title: string): string | undefined {
  const r = refText.toLowerCase().replace(/['’]s\b/g, 's');
  const t = title.toLowerCase().replace(/['’]s\b/g, 's');
  if (/\bunisex\b/.test(t) || /\bunisex\b/.test(r)) return undefined;
  const rm = MALE.test(r), rf = FEMALE.test(r), tm = MALE.test(t), tf = FEMALE.test(t);
  if (rm && !rf && tf && !tm) return 'women';
  if (rf && !rm && tm && !tf) return 'men';
  return undefined;
}

/** A variant word right after the reference's words, anywhere in the title: "Phone (2a) Plus", "Galaxy S24 FE". */
function variantAfter(ref: Reference, refP: Prepared, title: Prepared): string | undefined {
  for (let i = 0; i < title.list.length; i++) {
    if (!hitIn(title.list[i], refP)) continue;
    const next = title.list.slice(i + 1, i + 3).find((w) => isVariant(w, ref) || (!GENERIC.has(w) && !COLORS.has(w) && !isSizeToken(w)));
    if (next === 'anc' && isPartNumber(title.list[i])) continue; // "WH-1000XM5 … Noise Cancelling": a description
    if (next && isVariant(next, ref) && !hitIn(next, refP)) return next;
  }
  return undefined;
}

/**
 * Product mode, electronics: the product's line word followed by another word in place of the product's
 * variant word ("Xcel Edge GXI" vs "XCEL LUMO Gxi"): another model of the line.
 */
function subLineClash(ref: Reference, refP: Prepared, title: Prepared, titleNorm: string): string | undefined {
  if (ref.mode !== 'product' || !ref.cats.includes('electronics')) return undefined;
  const r = refP.list;
  const plain = (w?: string) => !!w && w.length > 2 && /^[a-z]+$/.test(w) && !GENERIC.has(w) && !COLORS.has(w) && !isSizeToken(w);
  for (let i = 1; i < r.length - 1; i++) {
    const [a, b] = [r[i], r[i + 1]];
    if (!plain(a) || !isVariant(b, ref) || hitIn(b, title)) continue;
    const j = title.list.indexOf(a);
    const c = j >= 0 ? title.list[j + 1] : undefined;
    if (plain(c) && !hitIn(c!, refP) && new RegExp(`\\b${a}\\s+${c}\\b`).test(titleNorm)) return c; // right after it: not "Oven with Motorized …"
  }
  return undefined;
}

/**
 * Searched words that only show up after the listing's name ("Cerelac Baby Cereal, Wheat Apple Cherry"):
 * the word right after them there is part of the variant too.
 */
function segmentExtra(refP: Prepared, title: string): string | undefined {
  const name = prepare(namePart(title));
  for (const seg of title.split(/\s*[,(\[|:•]\s*/).slice(1)) {
    const sp = prepare(seg).list;
    let last = -1;
    sp.forEach((t, i) => {
      if (hitIn(t, refP, sp[i + 1]) && !hitIn(t, name)) last = i;
    });
    if (last < 0) continue;
    const next = sp[last + 1];
    if (next && !GENERIC.has(next) && !COLORS.has(next) && !isSizeToken(next) && !/^\d/.test(next) && !hitIn(next, refP) && next.length > 2) return next;
  }
  return undefined;
}

/**
 * A generation number right after the searched name: "OnePlus Pad Go 2" is the next model after the
 * "oneplus pad go". Counts and sizes ("3 Burner", "5 Star", "2 Pack") are not generations.
 */
function generationAfter(rt: string[], title: string): string | undefined {
  // Raw words, not normalize(): it turns "6th Sense" into "6 sense".
  const titleNorm = title.toLowerCase().replace(/[^a-z0-9.]+/g, ' ');
  const last = rt[rt.length - 1];
  if (rt.length < 3 || !last || /\d/.test(last) || GENERIC.has(last)) return undefined;
  const m = titleNorm.match(new RegExp(`\\b${rt[rt.length - 2]}\\s+${last}\\s+(\\d{1,2})(?![.\\d])\\b(?!\\s*(?:th|st|nd|rd|gb|tb|mah|w|kg|l|ltr|litres?|mm|cm|inch|in\\s+1|star|pack|pcs|pieces|burner|jars?|door|blade|seater|piece|ton|x|plus|pro|max|ultra|lite)\\b)`));
  return m && Number(m[1]) >= 2 ? `${last} ${m[1]}` : undefined;
}

/** A one-letter model suffix the search doesn't have: "EOS R50 V" is another camera than the "EOS R50". */
function letterSuffix(refText: string, refP: Prepared, titleNorm: string): string | undefined {
  const refNorm = normalize(refText);
  for (const t of refP.list) {
    if (!/^[a-z]{1,4}\d{1,4}$/.test(t)) continue;
    const m = titleNorm.match(new RegExp(`\\b${t}\\s+([vsexrtci])\\b(?!\\s*[/&-])`));
    if (m && !new RegExp(`\\b${t}\\s*${m[1]}\\b`).test(refNorm)) return `${t}${m[1]}`;
  }
  return undefined;
}

/** "Zebronics Transformer-M" is the mouse of the "Transformer" set: a letter hyphenated to the product's name word. */
function hyphenLetter(refText: string, refP: Prepared, title: string): string | undefined {
  const [r, t] = [refText.toLowerCase(), title.toLowerCase()];
  for (const w of refP.list) {
    if (!/^[a-z]{4,}$/.test(w) || GENERIC.has(w)) continue;
    const m = t.match(new RegExp(`\\b${w}-([a-z])\\b(?![-'])`));
    if (m && !new RegExp(`\\b${w}[\\s-]?${m[1]}\\b`).test(r)) return `${w}-${m[1]}`;
  }
  return undefined;
}

// Flavours: a search that names one ("pringles original", "lays classic salted") wants that one.
const FLAVOURS = new Set(
  'original classic plain salted pizza barbeque barbecue bbq cheese cheddar sour cream onion masala peri chilli chili tomato pepper mint chocolate vanilla strawberry mango orange lemon lime butterscotch caramel elaichi kesar pista badam almond almonds hazelnut cola guava litchi lychee pineapple grape banana jalapeno tangy spicy honey ginger garlic jeera pudina nimbu regular unflavoured unflavored watermelon blueberry raspberry peach cranberry kiwi blackcurrant'.split(' '),
);
// Pet food: the meat or fish is the variant ("Whiskas Ocean Fish" isn't the Tuna one).
const PET_FOOD = /\b(?:cat|dog|pet|kitten|puppy)\s+food\b/i;
const PET_FLAVOURS = new Set('chicken fish tuna salmon mackerel sardine lamb mutton liver egg seafood ocean meat beef pork duck turkey veg vegetarian vegetable vegetables rice'.split(' '));
function otherFlavour(refText: string, title: string, whole = false): string | undefined {
  const FLAVOURS_ = PET_FOOD.test(refText) ? new Set([...FLAVOURS, ...PET_FLAVOURS]) : FLAVOURS;
  return flavourOf(FLAVOURS_, refText, title, whole);
}
function flavourOf(FLAVOURS: Set<string>, refText: string, title: string, whole: boolean): string | undefined {
  const mine = tokens(refText).filter((t) => FLAVOURS.has(t));
  if (!mine.length) return undefined;
  // A shared product's title: other sites put the flavour anywhere ("Whey Protein, 907 g, Unflavoured").
  if (whole) {
    const all = tokens(title);
    if (!all.some((t) => mine.includes(t))) return all.find((t) => FLAVOURS.has(t) && t !== 'original' && t !== 'classic');
  }
  // "Optimum Nutrition (On) Gold Standard … Vanilla Ice Cream Flavour": a bracket isn't where the name ends.
  const head = tokens(title.replace(/\(([^)]{1,12})\)/g, ' $1 ').split(/\s*[,(\[|:•]\s*/)[0]);
  return head.find((t) => FLAVOURS.has(t) && !mine.includes(t) && !(t === 'original' || t === 'classic'));
}

// Diaper sizes: "Pampers Pants M 76" is not the L pack. Words or the letters on the pack.
const DIAPER_SIZE: Record<string, string> = { newborn: 'nb', nb: 'nb', xs: 'xs', small: 's', s: 's', medium: 'm', m: 'm', large: 'l', l: 'l', xl: 'xl', 'extra large': 'xl', xxl: 'xxl', '2xl': 'xxl', xxxl: 'xxxl', '3xl': 'xxxl' };
function diaperSizes(text: string): Set<string> {
  const t = text.toLowerCase().replace(/\bextra[\s-]+large\b/g, 'xl').replace(/\bnew[\s-]*(?:baby|born)\b/g, 'newborn').replace(/\(s\)/g, ''); // "Diaper(s)" isn't size S
  const out = new Set<string>();
  for (const m of t.matchAll(/(?:^|[\s(\[,\/-])(newborn|nb|xs|small|s|medium|m|large|l|xl|xxl|2xl|xxxl|3xl)(?=$|[\s)\],\/-])/g)) out.add(DIAPER_SIZE[m[1]]);
  return out;
}
/** "25 Glucometer Test Strips" vs "BG-03 with 25 strips Glucometer": the refill pack and the meter kit are two products. */
function stripsClash(refText: string, title: string): string | undefined {
  const DEVICE = /\b(?:glucometer|glucose (?:meter|monitor))\b/;
  const WITH = /(?:\bwith|\bincludes?|\+|&)\s+(?:free\s+)?\d*\s*(?:test\s*)?strips?\b/;
  const KIT = /\b(?:kit|machine|device|monitoring system)\b/;
  const kit = (x: string) => DEVICE.test(x) && (WITH.test(x) || KIT.test(x));
  const strips = (x: string) => /\bstrips?\b/.test(x) && !kit(x);
  const r = refText.toLowerCase();
  const t = title.toLowerCase();
  if (strips(r) && kit(t)) return 'glucometer';
  if (kit(r) && strips(t)) return 'strips only';
  return undefined;
}

function diaperClash(refText: string, title: string): string | undefined {
  if (!DIAPER.test(refText) && !DIAPER.test(title)) return undefined;
  // "Period Panties (L - XL)" isn't the "(XL-XXL)" pack, though both say XL.
  const range = (x: string) => {
    const m = x.toLowerCase().match(/\b(xs|s|m|l|xl|xxl|2xl|xxxl|3xl)\s*[-\/]\s*(xs|s|m|l|xl|xxl|2xl|xxxl|3xl)\b/);
    return m ? `${DIAPER_SIZE[m[1]]}-${DIAPER_SIZE[m[2]]}` : undefined;
  };
  const [rm, rt] = [range(refText), range(title)];
  if (rm && rt && rm !== rt) return `size ${rt}`;
  const [mine, theirs] = [diaperSizes(refText), diaperSizes(title)];
  if (!mine.size || !theirs.size || [...theirs].some((x) => mine.has(x))) return undefined;
  return `size ${[...theirs][0]}`;
}

/** Sanitary pads: "XL+" isn't "XL", and a mixed "(3XL+, 5XL, 4L)" pack isn't the XL+ one. */
function padSizes(text: string): Set<string> {
  const t = text.toLowerCase().replace(/\bextra[\s-]+large\b/g, 'xl').replace(/\b(x*l)\s*plus\b/g, '$1+');
  const out = new Set<string>();
  for (const m of t.matchAll(/(?<![a-z0-9])(\d?x{0,3}l)(\+?)(?![a-z0-9])/g)) {
    const n = m[1].replace(/^2xl$/, 'xxl').replace(/^3xl$/, 'xxxl');
    out.add(n + m[2]);
  }
  return out;
}
function padClash(refText: string, title: string): string | undefined {
  const PAD = /\b(?:sanitary|pads?|napkins?)\b/i;
  if (!PAD.test(refText) || !PAD.test(title) || DIAPER.test(refText)) return undefined;
  const [mine, theirs] = [padSizes(refText), padSizes(title)];
  if (!mine.size || !theirs.size || [...theirs].some((x) => mine.has(x))) return undefined;
  return `size ${[...theirs][0]}`;
}

/** A 2 kg pack is powder, a 2 L one liquid: the sites treat ml and g alike for creams, not for detergents. */
function formClash(ref: Reference, l: Quantity | undefined, title: string): string | undefined {
  const r = ref.qty?.unit;
  if (!r || !l || r === l.unit || !/^(ml|g)$/.test(r) || !/^(ml|g)$/.test(l.unit)) return undefined;
  const liquid = (t: string) => /\b(?:liquid|gel)\b/i.test(t);
  const powder = (t: string) => /\b(?:powder|bar|cake)\b/i.test(t);
  if (l.unit === 'ml' && liquid(title) && !liquid(ref.text)) return 'liquid';
  if (l.unit === 'g' && powder(title) && !powder(ref.text) && liquid(ref.text)) return 'powder';
  return undefined;
}

/** Inches outside a screen size (that one is the size check's): a 15.6" laptop bag isn't the 17" one. */
function inchClash(refText: string, titleNorm: string): string | undefined {
  const inch = (t: string) => [...t.matchAll(/\b(\d+(?:\.\d+)?)inch\b/g)].map((m) => Number(m[1]));
  const [mine, theirs] = [inch(normalize(refText)), inch(titleNorm)];
  if (mine.length && theirs.length && !theirs.some((x) => mine.some((y) => Math.abs(x - y) <= 0.3))) return `${theirs[0]}inch`;
  return undefined;
}

// Letter + number model codes ("m3", "s24", "v2", "a55"). Hours, watts and the like aren't models.
const CODE = /^([a-z]{1,3})(\d{1,4})$/;
const NOT_CODE = new Set(['h', 'hr', 'hrs', 'w', 'mp', 'hz', 'mm', 'cm', 'db', 'ip', 'ipx', 'spf', 'x', 'k', 'ms', 'mbps', 'gen', 'usb', 'ddr', 'lpddr', 'bt', 'hdr', 'pct']);
/** A model code in the listing that clashes with one in the reference: "M2" vs "M3", "S23" vs "S24". */
function modelConflict(refP: Prepared, title: Prepared): string | undefined {
  const codes = new Map<string, Set<string>>();
  for (const t of refP.list) {
    const m = t.match(CODE);
    if (m && !NOT_CODE.has(m[1])) codes.set(m[1], new Set([...(codes.get(m[1]) ?? []), m[2]]));
  }
  for (const t of title.list) {
    const m = t.match(CODE);
    if (!m || NOT_CODE.has(m[1])) continue;
    const mine = codes.get(m[1]);
    if (mine && !mine.has(m[2])) return t;
  }
  // Same number, other letters: "Tava (CIT22)" isn't the "AT22" (cast iron vs hard anodised).
  const byDigits = new Map([...codes].flatMap(([l, ds]) => [...ds].map((d) => [d, l] as [string, string])));
  for (const t of title.list) {
    const m = t.match(CODE);
    if (!m || NOT_CODE.has(m[1]) || m[2].length < 2 || codes.has(m[1])) continue;
    const l = byDigits.get(m[2]);
    if (l && l.length + m[2].length >= 4 && !title.set.has(l + m[2])) return t;
  }
  // Long part numbers with the same number and other letters: an "ATKM50XV" isn't the "FTKM50TV" AC,
  // an "IA518NXUS" isn't the "IE518QNURS". The same start is the same model ("FTKM50TV16U").
  const LONG = /^([a-z]{2,5})(\d{2,4})[a-z]/;
  const mineLong = refP.list.map((t) => t.match(LONG)).filter((m): m is RegExpMatchArray => !!m && m.input!.length >= 6);
  if (mineLong.length) {
    for (const t of title.list) {
      const m = t.match(LONG);
      if (!m || t.length < 6 || mineLong.some((r) => r[1] === m[1] || r.input!.startsWith(t) || t.startsWith(r.input!))) continue;
      if (mineLong.some((r) => r[2] === m[2])) return t;
    }
  }
  // Same shape, another code before its last number: an "AR50F19D1XH" isn't the "AR60F19D13W" AC, an "ID312NNU"
  // isn't the "IA311ZXU", an "RT40H28U2PHL" isn't the "RT40H28W2PNL" fridge. Colour and region letters come after
  // the last number ("SM-S938BZKC" / "SM-S938BZBC"), so those still match.
  const shape = (t: string) => t.replace(/[a-z]+/g, 'L').replace(/\d+/g, 'D');
  const nums = (t: string) => t.replace(/\D+/g, ' ').trim();
  const isPart = (t: string) => PART_NUMBER.test(t) && t.length >= 7 && /^[a-z]/.test(t);
  const mineParts = refP.list.filter(isPart);
  if (mineParts.length && !title.list.some((t) => mineParts.some((r) => r === t || (t.length >= 6 && r.startsWith(t)) || t.startsWith(r)))) {
    const lastDigit = (t: string) => t.search(/\d(?!.*\d)/);
    const differsEarly = (r: string, t: string) => {
      let i = 0;
      while (i < r.length && r[i] === t[i]) i++;
      return i < Math.min(lastDigit(r), lastDigit(t));
    };
    for (const t of title.list) if (isPart(t) && mineParts.some((r) => r[0] === t[0] && shape(r) === shape(t) && (nums(r) !== nums(t) || differsEarly(r, t)))) return t;
  }
  // Power and capacity: a 1200 W dryer isn't the 1400 W one, a 20000 mAh power bank isn't the 10000 mAh one.
  for (const unit of ['w', 'mah']) {
    const re = new RegExp(`^(\\d+(?:\\.\\d+)?)${unit}$`);
    const mine = refP.list.filter((t) => re.test(t));
    const theirs = title.list.filter((t) => re.test(t));
    if (mine.length && theirs.length && !theirs.some((t) => mine.includes(t))) return theirs[0];
  }

  // A number after a name word: "Bip 6" for "amazfit bip 5", "Slim 5" for "ideapad slim 3".
  for (let i = 1; i < refP.list.length; i++) {
    const [w, n] = [refP.list[i - 1], refP.list[i]];
    if (!/^\d{1,3}$/.test(n) || !/^[a-z]{2,}$/.test(w) || GENERIC.has(w)) continue;
    for (let j = 0; j < title.list.length - 1; j++) {
      const other = title.list[j + 1];
      if (title.list[j] === w && /^\d{1,3}$/.test(other) && other !== n && !title.list.some((t, k) => t === n && title.list[k - 1] === w)) return `${w} ${other}`;
    }
  }
  return undefined;
}

// Things sold for a sport, vehicle or device, named after it: "Football Shoes", "Cycle Bottle".
const FOR_NOUNS = 'shirts?|t-?shirts?|tshirts?|jerseys?|shorts|nets?|shoes?|boots?|sandals?|slippers?|socks?|jersey|bottles?|bags?|covers?|gloves?|helmets?|pumps?|locks?|lights?|bells?|stickers?|posters?|keychains?|mugs?|caps?|mats?|toys?';
const CONSOLE = /\b(xbox|playstation|ps[45]|nintendo|switch)\b/i;
// Storage and controllers sold for a console are listed as "Xbox Series X|S SSD", "PS5 DualSense Wireless Controller".
const STORAGE = /\b(ssd|solid state|hard (?:drive|disk)|hdd|expansion card|memory card|micro ?sd|controller|dualsense|gamepad|joystick|charging (?:station|dock))\b/i;
// What kind of thing a title is. A listing of another kind ("Rice Cooker" for a microwave, "Hair Oil" for a
// shampoo) is a different product however many other words it shares. Words in one group are the same kind.
const TYPE_GROUPS: [string, RegExp][] = [
  ['shampoo', /\bshampoos?\b/],
  ['conditioner', /\bconditioners?\b/],
  ['oil', /\boils?\b/],
  ['soap', /\b(?:soaps?|(?:bathing|beauty|serum|cream|moisturising) bars?)\b/],
  ['talc', /\b(?:baby|talc(?:um)?|dusting|prickly heat|body) powder\b|\btalc(?:um)?\b/], // Dove "Serum Bar" is a soap
  ['facewash', /\b(?:face ?wash(?:es)?|cleansers?|facewash)\b/],
  ['handwash', /\bhand ?wash\b/],
  ['bodywash', /\b(?:body ?wash|shower gel)\b|\bbody\b.{0,24}\bhair wash\b/], // "3 In 1 Body, Face & Hair Wash"
  ['lotion', /\b(?:lotions?|body milk|moisturiser)\b/],
  ['cream', /\b(?:creams?|moisturiser)\b/],
  ['serum', /\bserums?\b/],
  ['sunscreen', /\b(?:sunscreens?|sun ?block|spf\d+)\b/], // "Sun Expert SPF 50 Lotion" is a sunscreen
  ['toothpaste', /\b(?:toothpastes?|tooth paste)\b/],
  ['toothbrush', /\btooth ?brush(?:es)?\b/],
  ['deodorant', /\b(?:deodorants?|deo|body sprays?|antiperspirant)\b/],
  ['perfume', /\b(?:perfumes?|parfum|edp|edt|eau de|body perfume|attar)\b/],
  ['kajal', /\b(?:kajal|kohl|eyeliner)\b/],
  ['lipstick', /\b(?:lipsticks?|lip color|lip crayon)\b/],
  ['foundation', /\bfoundations?\b/],
  ['primer', /\bprimers?\b/],
  ['fixer', /\b(?:fixer|fixing|setting) sprays?\b|\bmakeup fixer\b/],
  ['scrub', /\bscrubs?\b/],
  ['haircolour', /\b(?:hair colou?rs?|hair dye)\b/],
  ['candy', /\b(?:cand(?:y|ies)|toffees?|lollipops?)\b/],
  ['microwave', /\b(?:microwave|otg)\b/],
  ['ricecooker', /\b(?:rice cooker|electric cooker)\b/],
  ['pressurecooker', /\bpressure cookers?\b/],
  ['airfryer', /\bairfryers?\b/],
  ['kettle', /\bkettles?\b/],
  ['fan', /\bfans?\b(?!\s+heaters?)/],
  ['roomheater', /\b(?:fan|room|oil filled|halogen|quartz|blower|convector)\s+heaters?\b/],
  ['mixer', /\b(?:mixer|grinder|blender|juicer)s?\b/],
  ['refrigerator', /\b(?:refrigerators?|fridge)\b/],
  ['washer', /\bwashing machines?\b/],
  ['tv', /\b(?:tvs?|television)\b/],
  ['ac', /\b(?:split ac|window ac|air conditioners?|inverter ac)\b/],
  ['dryer', /\bhair dryers?\b/],
  ['straightener', /\b(?:straighteners?|straightening brush)\b/],
  ['trimmer', /\b(?:trimmers?|shavers?|groomer)\b/],
  ['powerbank', /\bpower ?banks?\b/],
  ['tshirt', /\b(?:t ?shirts?|tees?)\b/], // a shirt isn't a T-shirt
  ['shirt', /(?<!\bt )\bshirts?\b/],
  ['charger', /\b(?:chargers?|charging (?:pad|stand|dock)s?)\b/], // a power bank isn't the wireless charger
  // Earbuds aren't over-ear headphones ("QuietComfort Earbuds" vs "QuietComfort Headphones").
  ['earbuds', /\b(?:earbuds?|earphones?|tws|true wireless|in ear)\b/],
  ['headphones', /\b(?:headphones?|over ear|on ear)\b/], // Flipkart calls every kind a "Headset"
  ['neckband', /\bneckbands?\b/],
  ['speaker', /\b(?:speakers?|soundbars?)\b/],
  // Sports: a table tennis table isn't its bat or ball, a shuttlecock isn't the racket.
  ['tttable', /\b(?:tennis table|tt table)\b/],
  ['racket', /\b(?:rackets?|racquets?|bats?)\b/],
  ['shuttle', /\bshuttle(?:cock)?s?\b/],
  ['tent', /\btents?\b/],
  ['sleepingbag', /\bsleeping bags?\b/],
  // Footwear: sneakers aren't sandals or slides.
  ['shoe', /\b(?:shoes?|sneakers?|trainers?|boots?|loafers?)\b/],
  ['sandal', /\b(?:sandals?|floaters?)\b/],
  ['slipper', /\b(?:slippers?|flipflops|slides?|clogs?)\b/],
];
function typesOf(text: string): Set<string> {
  const t = normalize(text);
  return new Set(TYPE_GROUPS.filter(([, re]) => re.test(t)).map(([g]) => g));
}
/** The listing names a kind of product the reference never mentions, and the reference names another kind. */
// Kinds that make a listing that kind whatever else its name says: "Shampoo Hair Colour" is hair colour,
// "Perfume Body Lotion" a lotion, "Coffee Candy" a candy, "Makeup Fixer Spray … Primer" a setting spray.
const DOMINANT: [RegExp, string, RegExp?][] = [
  [/\b(?:hair colou?rs?|hair dye)\b/, 'haircolour'],
  [/\b(?:body|perfume) lotions?\b/, 'lotion'],
  [/\b(?:cand(?:y|ies)|toffees?)\b/, 'candy', /\b(?:coffee|chocolates?|tea|milk)\b/],
  [/\b(?:fixer|fixing|setting) sprays?\b|\bmakeup fixer\b/, 'fixer'],
];
function otherType(refText: string, title: string): boolean {
  let theirs = typesOf(namePart(title));
  // "Skechers Arch Fit - Brightest Day Sandals": the type can come after the dash.
  if (!theirs.size) theirs = typesOf(title.split(/\s*[,(\[|]\s*/)[0]);
  const mine = typesOf(refText);
  if (!theirs.size) return false;
  const head = normalize(namePart(title));
  if (DOMINANT.some(([re, g, alone]) => re.test(head) && !mine.has(g) && (mine.size || alone?.test(normalize(refText))))) return true;
  return mine.size > 0 && ![...theirs].some((g) => mine.has(g));
}

const USED = /\b(?:refurbished|renewed|pre[- ]?owned|open[- ]?box|second[- ]?hand)\b|\(used\)|^used\b/i;
const COMBO_WORD = /\b(?:combo|bundle|gift set|trio|kit|regime|regimen)\b/i;
// Always an assortment, even with a pack count: "Pack of 4 Raid Combo Perfume Gift Set", "… Rakhi Gift Pack".
const ASSORTED = /\b(?:gift sets?|hampers?|rakhi|trial pack|sampler|discovery (?:set|kit)|\d+\s+items?\s+in\s+the\s+set)\b/i;
// "Papaya Scrub 50GM + Coconut Cream 50GM", "Gems 142g & Celebration 62g": named parts with their own sizes.
const SIZED_PART = /[a-z]{3,}.*?\d+(?:\.\d+)?\s*(?:g|gm|gms|grams?|ml|kg|l|ltr|pcs|n)\b/i;
/** "Niacinamide + Vitamin C Serum Combo", "Shampoo 185 ml & Conditioner 80 ml": two products sold together. */
function isCombo(refText: string, title: string): boolean {
  const head = title.split('|')[0];
  if (/\b2\s*-?\s*in\s*-?\s*1\b|\b2in1\b/i.test(head)) return false; // "2-in-1 Shampoo & Conditioner" is one bottle
  // "Combo Pack of 2 … Shampoo", "Star Combo - Lay's … (Pack of 2)": more of the same thing, a size question.
  const multipack = /\b(?:pack|combo|set)\s+of\s+\d|\b\d+\s*(?:x|pcs|pieces|units)\b/i.test(head) && !/[+&]|\)\s+and\s/i.test(head); // "Set of 2 Baby Lotion (400 ml) and Baby Wash"
  // A drill or tool kit is one product: the tool with its bits.
  const toolKit = /\b(?:drill|tool|tools|repair|grooming|ducting|screwdriver|socket|bits?|first aid|cricket|starter|cleaning|lens|building|soldering|glucometer|meter|monitor|filter|service)\s+kit\b/i;
  // DJI's "Standard Combo" is the camera in its base box.
  // "Gift Set Non-Stick Cookware Set" for a cookware set: the set is the product.
  const giftSet = /\bsets?\b/i.test(refText) && !/\bhampers?\b|rakhi|sampler|trial/i.test(head) ? /\bgift\s+sets?\b/gi : /^\b$/;
  if (COMBO_WORD.test(head.replace(toolKit, ' ').replace(/\bstandard\s+combo\b/i, ' ').replace(giftSet, ' ')) && !COMBO_WORD.test(refText) && !multipack) return true;
  if (ASSORTED.test(head.replace(giftSet, ' ')) && !ASSORTED.test(refText)) return true;
  // "HP 150 Wired Mouse and Keyboard" for the mouse: both in one box.
  if (/\b(?:mouse|mice)\b/i.test(head) && /\bkeyboards?\b/i.test(head) && /\b(?:mouse|mice)\b/i.test(refText) !== /\bkeyboards?\b/i.test(refText) && !/\b(?:for|pad|mat|cover)\b/i.test(head)) return true;
  // "HP 680 Ink Cartridge, Black & Tri-color": both cartridges in one box.
  const both = /\bblack\s*(?:&|and|\+)\s*tri[\s-]*colou?r\b|\btri[\s-]*colou?r\s*(?:&|and|\+)\s*black\b/i;
  if (/\b(?:ink|cartridges?|toner)\b/i.test(title) && both.test(title) && !both.test(refText)) return true;
  // "Racquet & Smart Machine + 45ml Refill" for "mortein refill": the refill comes with the device.
  if (/\brefills?\b/i.test(refText) && /\b(?:machine|racquet|bat|device)\b/i.test(head) && !/\b(?:machine|racquet|bat|device)\b/i.test(refText)) return true;
  // "Pigeon Kettle+Water Bottle Electric Kettle": another product thrown in.
  const plus = head.match(/\+\s*((?:[a-z]+\s+){0,2}(?:bottles?|mugs?|cups?|tumblers?|flasks?|bags?|pouch|jars?|bowls?|glass(?:es)?|towels?|combs?|mirrors?|wallets?|belts?|caps?|socks|kettles?))\b/i);
  if (plus && !new RegExp(`\\b${plus[1].split(/\s+/).pop()!.replace(/e?s$/, '')}`, 'i').test(refText)) return true;
  // "Water Bottle 1000ml White & Green 1000 ml": two colours, one bottle.
  const parts = head.split(/\s*[,(]\s*/)[0].replace(/\b([a-z]+)\s*[&+]\s*(?=[a-z]+\s+\d)/gi, (x, c) => (COLORS.has(c.toLowerCase()) ? `${c} ` : x)).split(/\s*[+&]\s*/);
  if (parts.length >= 2 && parts.filter((p) => SIZED_PART.test(p.replace(/\b(?:pack|set) of \d+\b/i, ''))).length >= 2 && !/[+&]/.test(refText)) return true;
  // "Face Wash … 100g & Pond's Night Cream", "Lip Liner Pencil Set … & Swiss Beauty Kajal": another of the brand's products.
  const brand = tokens(refText)[0];
  const again = brand && brand.length > 2 && new RegExp(`\\d\\s*(?:g|gm|gms|grams?|ml|kg|l|ltr|pcs)\\s*(?:&|\\+)\\s*${brand}\\b`, 'i');
  const flat = (x: string) => x.toLowerCase().replace(/['’]/g, '').replace(/[^\w&+.]+/g, ' ');
  if (again && again.test(flat(title)) && !again.test(flat(refText))) return true;
  // "Facial Wash, 150ml & Moisturising Facial Wash, 150ml", "Fluid SPF 50 (50g) & Water Gel (15 g)": two sized products.
  const unit = String.raw`\d(?:\.\d+)?\s*(?:g|gm|gms|grams?|ml|kg|l|ltr)(?:\b|(?=x\d))`; // "40gx2"
  if (new RegExp(`${unit}\\s*\\)?\\s*(?:&|\\+)\\s*(?:[a-z]|\\d+\\s+[a-z]{3,})[^|]*?${unit}`, 'i').test(title) && !/[&+]/.test(refText)) return true;
  // "Colossal Kajal, Eyeliner, and Mascara Set": other makeup in the set.
  if (/\bset\b/i.test(head) && !/\bset\b/i.test(refText)) {
    const ck = careKinds(head, true);
    if (ck.length >= 2 && ck.some((k) => !careKinds(refText, true).includes(k))) return true;
  }
  const mine = typesOf(refText);
  mine.delete('oil'); // "Argan Oil & Lavender Shampoo": oil is an ingredient there
  if (!mine.size) return false;
  const kinds = head.split(/\s*(?:&|\+|\band\b)\s*/i).map((p) => { const t = typesOf(p); t.delete('oil'); return t; }).filter((t) => t.size);
  return kinds.length >= 2 && kinds.some((t) => ![...t].some((g) => mine.has(g)));
}

// Searches for something that goes on a device ("iphone 15 case"): the device is what it fits.
const COVER_SEARCH = /\b(case|cover|protector|guard|tempered|glass|strap|skin|pouch|stand|holder|mount|band)\b/i;
// Searches that start with a product word, not a brand.
const BRANDLESS = /^(alexa|mens?|womens?|kids?|boys?|girls?|baby|smart|wireless|bluetooth|true|gaming|electric|non stick|led|water|face|hair|body|sunscreen)\b/i;
/** The search's first word (the brand) is in the listing, but only after its name ends. */
function brandOutsideName(brand: string, title: string, afterName = true): boolean {
  const name = tokens(namePart(title));
  if (name.length < 2) return false;
  // "Gytree Total Menopause Support Daily Nutrition Boost Protein Powder" for "boost": deep inside another brand's name.
  const words = normalize(title).split(' ');
  const at = words.findIndex((w) => w === brand);
  if (!afterName && at >= 5 && !/^(?:by|from|of)$/.test(words[at - 1]) && !words.slice(0, at).some((w) => w.startsWith(brand))) return true;
  if (!afterName || hitIn(brand, prepare(namePart(title)))) return false;
  return !tokens(title).slice(0, 4).some((t) => t === brand || t.startsWith(brand));
}
// Brands that are also everyday words, or part of other products' names.
const WORD_BRANDS = /^(?:mac|spaces|sunrise|boost|rasna|tang|vim|surf|tide|catch|eastern|dove|axe|lux|pears|eno|bru|glow|fiama|joy|milo|action|campus|max|liberty|metro|red|yardley)$/;
const OILY = /\b(oil|ghee|vanaspati)\b/i;

const PACK_SEARCH = /\b(?:packs?|combo|sets?|pairs?|pcs|pieces|bundle|multipack)\b|\d\s*(?:x|\*)\s*\d+(?![\d.])(?!\s*(?:inch|inches|in\b|cm|mm|ft|feet|m\b|"))/i; // not "25x16 inches"
/** "Pack of 3", "Combo of 2", "3 x 141 g", "150ml x 2": several of the item sold together. */
function multipack(title: string, refText = ''): boolean {
  const t = title.toLowerCase();
  const n = Number(
    t.match(/\b(?:pack|combo|set)\s+of\s*:?\s*(\d+)\b/)?.[1] ??
      t.match(/(?<![+\w])(\d+)\s*(?:x|\*)\s*\d+(?:\.\d+)?\s*(?:ml|g|gm|gms|grams?|kg|l|ltr|litres?)\b/)?.[1] ??
      t.match(/\b\d+(?:\.\d+)?\s*(?:ml|g|gm|gms|kg|l|ltr)\s*(?:x|\*)\s*(\d+)\b/)?.[1] ??
      t.match(/\((\d+)\s*(?:pack|pcs)\)/)?.[1] ??
      1,
  );
  // "Pack of 36 Sanitary Pads" counts pads, not packs; "LED Bulb, Pack of 20" is 20 bulbs.
  if (new RegExp(`\\b${n}\\b`).test(refText)) return false; // "connector pens 25" → "Set of 25"
  return n >= 2 && (n <= 12 || (n <= 100 && !/\b(?:pads?|diapers?|nappies|pants|wipes|tissues?|sheets|napkins|liners|bags?|buds|swabs|tablets|capsules|sachets|pieces|pcs|count|strips|plasters|bandages?|band aids?)\b/.test(t)));
}

function sizeStatus(ref: Quantity | undefined, l: Quantity | undefined, title: string, oil = false): MatchWhy['size'] {
  if (!ref) return 'none';
  // Compare like with like: "13 inch" against the listing's inches, not its 256 GB.
  if (l && l.unit !== ref.unit && !comparableUnits(l.unit, ref.unit)) l = extractQuantity(title, ref.unit) ?? l;
  if (!l) return 'unknown';
  const s = quantityStatus(ref, l, oil);
  return s === 'unknown' ? 'unknown' : s;
}

// Listings often drop the maker: "Bournvita Chocolate Nutrition Drink" is Cadbury's, "KitKat" Nestlé's.
const MAKER_LINES: Record<string, RegExp> = {
  cadbury: /\b(?:bournvita|dairy\s*milk|5\s*star|gems|perk|silk|celebrations|fuse|bournville|oreo)\b/,
  nestle: /\b(?:maggi|kit\s*kat|kitkat|munch|milkybar|nescafe|cerelac|lactogen|everyday)\b/,
};
const makerDropped = (t: string, titleNorm: string) => !!MAKER_LINES[t]?.test(titleNorm);

/** Score 0..1 plus the reasons, for one listing title. */
// Sellers stuff other products' names into titles for search: "… Loved by Fans of PS5, Xbox Series X",
// "Inspired by Davidoff Cool Water". What comes after such a phrase isn't this product.
const NAME_DROP = /[\s,|(]+(?:(?:loved by )?fans,? of|alternative (?:to|for)|similar to|better than|inspired by|compared? (?:to|with))\b.*$/i;

/** Words two titles can share without being the same kind of product. */
const GUARD_NOISE = new Set(['with', 'for', 'and', 'the', 'pack', 'set', 'of', 'watt', 'watts', 'star', 'new', 'pcs', 'piece', 'pieces', 'box', 'free', 'combo', 'men', 'mens', 'women', 'womens', 'kids', 'boys', 'girls', 'unisex', 'india', 'ram', 'rom', 'storage', '5g', '4g', 'pantone', '4k', '8k', 'uhd', 'fhd', 'led', 'smart']);

export function analyze(ref: Reference, title: string, qty = extractQuantity(title)): { score: number; why: MatchWhy } {
  // "EOS R50 … Body with RF-S 18-45 mm": a camera with its lens is the kit.
  if (/\bkit\b/i.test(ref.text) && !/\bkit\b/i.test(title) && /\b\d{2,3}\s*-\s*\d{2,3}\s*mm\b/i.test(title) && /\b(?:camera|lens|eos|alpha|mirrorless|dslr)\b/i.test(title)) title += ' Kit';
  const twin = /\b(twin|dual|double)[\s-]+lens\b/i.exec(ref.text);
  if (twin && !/\b(?:twin|dual|double)[\s-]+lens\b/i.test(title) && (title.match(/\b\d{2,3}\s*-\s*\d{2,3}\s*mm\b/gi) ?? []).length >= 2) title += ` ${twin[1]} Lens`;
  title = title.replace(NAME_DROP, '').replace(/(\b[A-Za-z]+-?[A-Za-z]*\d+[A-Za-z0-9]*)\/[A-Z]{2,5}\b/g, '$1'); // "SRS-XB100/HZIN": a region suffix
  const rt = tokens(ref.text).filter((t) => !isSizeToken(t));
  const titleNorm = normalize(title);
  const tp = prepare(title);
  tp.list = tp.list.filter((t) => !isSizeToken(t));
  const found: string[] = [];
  const missing: string[] = [];
  // A search by a full model code ("ua43f5600fuxxl", "K3605VC-RP412WS", "MW1K3HN"): the listing with that code is that
  // model, whatever else its title says, unless it is made "for" it.
  const titleFlat = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const codes = ref.mode === 'query' ? ref.text.toLowerCase().split(/\s+/).filter((w) => /^[a-z0-9]+(?:[-/.][a-z0-9]+)*$/.test(w) && /\d/.test(w) && /[a-z]/.test(w) && !isSizeToken(w.replace(/[-/.]/g, '')) && !/^\d+(?:\.\d+)?[a-z]{1,4}$/.test(w)).map((w) => w.replace(/[-/.]/g, '')) : [];
  // A laptop's short model code ("A514-54H") covers several configurations; Apple's part numbers are one each.
  const laptop = /\b(?:laptop|notebook|chromebook|macbook)\b/i.test(title) && !/\b(?:adapter|charger|bag|sleeve|stand|battery|skin|backpack)\b/i.test(title) && !/^\s*apple\b/i.test(ref.text);
  // HP's "fd0664tu" / "fa2197tx" name one configuration.
  const fullCode = codes.some((c) => (c.length >= (laptop ? 10 : 6) || (laptop && /^[a-z]{2}\d{4}(?:tu|tx|au|ax)$/.test(c))) && titleFlat.includes(c)) &&
    !(/\bcompatible\b/i.test(title) && !/\bcompatible\b/i.test(ref.text)) &&
    !new RegExp(`\\b(?:for|compatible|fits|replacement)\\b(?:\\s+\\S+){0,4}?\\s+${normalize(ref.text).split(' ').find((w) => /\d/.test(w) && /[a-z]/.test(w)) ?? '(?!)'}`).test(titleNorm);

  // In product mode only the reference's name has to be in the listing (its feature list is marketing).
  const refName = ref.mode === 'product' ? tokens(namePart(ref.text)).filter((t) => !isSizeToken(t)) : rt;
  const need = ref.mode === 'product' ? new Set(refName) : undefined;

  // Recall: how much of the reference does the listing contain?
  let hit = 0;
  let total = 0;
  // Product mode: when the listing has the product's part number ("WH1000XM5"), the generic words of the
  // name ("Wireless Noise Cancelling Headphones") are just how each site describes it.
  // A word run into a size ("Strolly55", a 55 cm VIP trolley) is the line's name, not the product's own part number.
  const partFound = !!need && rt.some((t) => isPartNumber(t) && !/^[a-z]{6,}\d{2}$/.test(t) && (tp.set.has(t) || tp.joins.has(t)));
  const techName = ref.cats.includes('electronics') && !ref.cats.some((c) => c === 'fashion' || c === 'beauty' || c === 'grocery');
  // "2.5W" the listing doesn't state: a spec, not the name (a different wattage is a model clash above).
  const unitOf = (t: string) => t.match(/^\d+(?:\.\d+)?(w|mah)$/)?.[1];
  // Only once the listing has the model itself ("SRS-XB100", "Go 4"): for "Inalsa 500 W … Robot Inox 500" the watts are the model.
  const modelHit = rt.some((t) => /^(?:ii|iii|iv)$/.test(t) && tp.set.has(t)) || rt.some((t) => isModelToken(t) && !/^\d+(?:\.\d+)?(?:w|mah)$/.test(t) && !/^\d+$/.test(t) && hitIn(t, tp)) || rt.some((t, i) => /^\d{1,2}$/.test(t) && i > 0 && !GENERIC.has(rt[i - 1]) && tp.list.some((w, j) => w === t && tp.list[j - 1] === rt[i - 1]));
  const unstated = (t: string) => modelHit && !!unitOf(t) && !tp.list.some((w) => unitOf(w) === unitOf(t));
  // A long Amazon-style title lists a dozen features after the name: together they count like a few words.
  // Only when the name says more than the brand ("Optimum Nutrition (ON) …" needs its other words).
  const named = refName.filter((t) => t.length > 2 && !GENERIC.has(t) && !COLORS.has(t)).length;
  const extraWeight = need && named >= 3 ? 0.1 * Math.min(1, 6 / Math.max(1, rt.filter((t) => !need.has(t)).length)) : 0.1;
  rt.forEach((t, i) => {
    // Product mode: the name's type words ("Portable Bluetooth Speaker", "TWS Earbuds") are how each site
    // describes it; the brand, line and model are what make it this product.
    const w = weight(t, i) * ((need && !need.has(t)) || (need && unstated(t)) ? extraWeight : partFound && GENERIC.has(t) ? 0.2 : need && techName && GENERIC.has(t) && !/^(?:wireless|wired|smart)$/.test(t) ? 0.4 : 1);
    total += w;
    // Reliance drops Samsung's "Galaxy": "Samsung M36 5G", "Samsung S10 FE … Tablet".
    if (hitIn(t, tp, rt[i + 1]) || (i > 0 && tp.set.has(rt[i - 1] + t)) || (t === 'galaxy' && tp.set.has('samsung')) || makerDropped(t, titleNorm)) {
      hit += w;
      found.push(t);
    } else {
      missing.push(t);
      if (isModelToken(t) && (!need || need.has(t))) hit -= w; // "airdopes 141" must not match "airdopes 181"
    }
  });
  // A full part number ("HD9252", "SM-A556E") names the product: a listing may leave out the
  // words around it ("PHILIPS HD9252/90 with Touch Panel" for "philips air fryer hd9252").
  const partNumberOnly =
    ref.mode === 'query' &&
    missing.length > 0 &&
    found[0] === rt[0] &&
    found.some(isPartNumber) &&
    !COVER_SEARCH.test(ref.text) &&
    !new RegExp(ACCESSORY_RE.source).test(normalize(ref.text)) &&
    missing.every((t) => !isModelToken(t) && !isVariant(t, ref));
  if (partNumberOnly) total -= missing.reduce((a, t) => a + weight(t, rt.indexOf(t)), 0);
  let s = rt.length ? Math.max(0, hit / total) : 0;

  const refP = prepare(ref.text);
  if (ref.mode === 'product' && s) {
    // Product mode: precision over the listing's name, where the identifying words are
    // ("Dry Matte Fluid" vs "Tinted Matte Fluid").
    const head = tokens(namePart(title)).filter((t) => !isSizeToken(t));
    let pHit = 0;
    let pTotal = 0;
    const refUnits = new Set(refP.list.map(unitOf).filter(Boolean));
    head.forEach((t, i) => {
      if (GENERIC.has(t) || COLORS.has(t) || /^20[1-3]\d$/.test(t)) return;
      // Specs the reference doesn't state: "Emberton II 20W", "5 Star 1200mm 3 Blade … Ceiling Fan".
      const u = unitOf(t);
      if (u && !refUnits.has(u)) return;
      if (/^\d{1,2}$/.test(t) && /^(?:star|blades?)$/.test(head[i + 1] ?? '') && !refP.list.some((w, j) => w === t && refP.list[j + 1] === head[i + 1])) return;
      if (/^(?:star|blades?)$/.test(t) && /^\d{1,2}$/.test(head[i - 1] ?? '') && !refP.set.has(t)) return;
      const w = weight(t, i);
      pTotal += w;
      if (hitIn(t, refP, head[i + 1]) || (i > 0 && refP.set.has(head[i - 1] + t))) pHit += w;
    });
    const precision = pTotal ? pHit / pTotal : 1;
    s = precision ? (2 * s * precision) / (s + precision) : 0;
  }
  // Product mode: only the brand in common ("Crompton Brio Dry Iron" for a "Crompton 40 L Air Cooler") isn't a similar product.
  if (need) {
    const own = [...need].filter((t, i) => i > 0 && t !== rt[0] && t.length > 2 && !COLORS.has(t) && !isSizeToken(t) && !/^\d/.test(t));
    const shared = found.filter((t) => t !== rt[0] && (t.length > 2 || /\d/.test(t)) && !COLORS.has(t) && !isSizeToken(t) && !/^\d+(?:\.\d+)?$/.test(t) && !GUARD_NOISE.has(t));
    if (own.length >= 2 && !shared.length) s = Math.min(s, 0.45);
  }

  // Brand plus one common word ("Prestige … Cooker") isn't the product when the words that
  // say which one ("Popular Svachh Pressure") are all missing.
  if (ref.mode === 'query' && rt.length >= 3 && coverage(rt, titleNorm, 1) < 0.5) s = Math.min(s, 0.5);
  // The first word is usually the brand: another brand's serum isn't "similar" to this one.
  if (rt.length >= 2 && missing[0] === rt[0]) s = Math.min(s, 0.5);
  // The brand only in a shade or flavour name ("Matte Lipstick - Sugar Kisses" for "sugar matte lipstick").
  else if (ref.mode === 'query' && !BRANDLESS.test(ref.text) && !COVER_SEARCH.test(ref.text) && (rt.length >= 2 ? !titleNorm.includes(`${rt[0]} ${rt[1]}`) : !!ref.qty && detectCategories(rt[0]).includes('general')) && brandOutsideName(rt[0], title, rt.length >= 2) && !makerDropped(rt[0], titleNorm)) s = Math.min(s, 0.5);
  // One-word brand search ("boost", "rasna"): titles open with the brand, so the word deep inside
  // another brand's name ("MOIZ XL Hydro Boost Cream", "Jiva Ayurveda Rasna Saptak Kwath"), or only in
  // a longer word ("Immunity Booster"), is another product.
  else if (ref.mode === 'query' && rt.length <= 2 && WORD_BRANDS.test(rt[0]) && ![0, 1].includes(titleNorm.split(' ').indexOf(rt[0]))) s = Math.min(s, 0.5);
  // "Wall Charger … Compatible for Samsung": the brand is only who it fits.
  else if (rt.length >= 2 && !COVER_SEARCH.test(ref.text) && !/^(?:baby|babies|kids?|mens?|womens?|boys?|girls?|infants?|toddlers?|adults?)$/.test(rt[0]) && new RegExp(`\\b(?:for|compatible(?: with)?|fits)\\s+(?:all\\s+)?${rt[0]}\\b`).test(titleNorm) && !new RegExp(`^(?:\\S+\\s+){0,2}${rt[0]}`).test(titleNorm)) s = Math.min(s, 0.5); // "JioBharat B2 … Locked for Jio Network"
  // "25W Samsung Compatible Charger": a third-party part, not the brand's own.
  else if (rt.length >= 2 && !COVER_SEARCH.test(ref.text) && !/\bcompatible\b/.test(ref.text) && new RegExp(`\\b${rt[0]}\\s+compatible\\b`).test(titleNorm)) s = Math.min(s, 0.5);

  // The product's own part number in the listing outweighs how differently the site words the rest.
  if (partFound && s >= 0.6) s = Math.max(s, 0.9);
  if (otherType(ref.text, title)) s = Math.min(s, 0.5);
  // "Accu-Chek Active Glucose Monitor with 10 Strips" for "accu-chek active strips": the meter, not the refill.
  if (/\b(?:strips?|lancets?)\b/i.test(ref.text) && !/\b(?:glucometer|meter|monitor|kit)\b/i.test(ref.text) && /\b(?:glucometer|glucose (?:meter|monitor)|monitoring system)\b(?!\s+(?:test\s+)?strips?)/i.test(title)) s = Math.min(s, 0.5);

  const why: MatchWhy = { found, missing, size: sizeStatus(ref.qty, qty, title, OILY.test(ref.text)) };
  // An iron's "210ml" is its water tank, not a pack size: a listing that leaves it out is still the same iron.
  if (why.size === 'unknown' && ref.qty?.unit === 'ml' && /\b(?:steam|dry|spray)\s+iron\b|\bgarment steamer\b/i.test(ref.text)) why.size = 'none';
  // A search without a size or a pack wants one item: "Pack of 3", "3 x 141 g" is another size of it,
  // so its price isn't set against single items.
  if (why.size === 'none' && multipack(title, ref.text) && !PACK_SEARCH.test(ref.text)) why.size = 'different';
  // Phones: another RAM is another variant (and another price).
  const rr = ramOf(ref.text);
  const lr = ramOf(title);
  const extra = extraWords(ref, refP, title);
  // Phones put the variant anywhere ("Phone (2a) Plus"); groceries and clothes only in the head, before the
  // features ("Saffola Oats, 12g High Protein" is plain oats). BigBasket: "Atta/Godihittu - Multigrains".
  // "Compatible with iPhone 17, … iPhone SE": the devices it fits aren't its own name.
  const fitsCut = prepare(title.split(/\b(?:compatible|works with|suitable for)\b/i)[0]);
  fitsCut.list = fitsCut.list.filter((t) => !isSizeToken(t));
  const after = variantAfter(ref, refP, ref.cats.includes('electronics') ? fitsCut : prepare(title.split(/\s*[,(\[|:•]\s*/)[0]));
  const sub = subLineClash(ref, refP, tp, titleNorm);
  if (sub && !extra.includes(sub)) extra.push(sub);
  const clash = modelConflict(refP, tp) ?? (ref.qty?.unit !== 'inch' && qty?.unit !== 'inch' ? inchClash(ref.text, titleNorm) : undefined);
  if (clash && !extra.includes(clash)) extra.push(clash);
  const suffix = ref.cats.includes('electronics') ? letterSuffix(ref.text, refP, titleNorm) ?? hyphenLetter(ref.text, refP, title) : undefined;
  if (suffix && !extra.includes(suffix)) extra.push(suffix);
  const flavour = (!ref.cats.includes('electronics') || ref.cats.includes('health')) && !ref.cats.includes('fashion') && (ref.cats.includes('grocery') || ref.cats.includes('health') || /\bflavou?r/i.test(title) || PET_FOOD.test(ref.text)) ? otherFlavour(ref.text, title, ref.mode === 'product') : undefined;
  if (flavour && !extra.includes(flavour)) extra.push(flavour);
  const seg = BABY_ONLY.test(ref.text) || (ref.cats.includes('grocery') && !ref.cats.includes('electronics')) ? segmentExtra(refP, title) : undefined;
  if (seg && !extra.includes(seg)) extra.push(seg);
  // PharmEasy: "Vicks Vaporub | Xtra Strong | Relief From …": the second part names the variant.
  const pipe = title.split(/\s*\|\s*/);
  if (pipe.length > 2 && tokens(pipe[1]).length <= 3 && ref.cats.some((c) => c === 'health' || c === 'grocery' || c === 'beauty') && !ref.cats.includes('electronics')) {
    const v = normalize(pipe[1]).match(/\b(?:x?tra|extra|strong|forte|kids|junior|sugar ?free|zero|lite|max|plus)\b/);
    if (v && !new RegExp(`\\b${v[0]}\\b`).test(normalize(ref.text)) && !(v[0] === 'xtra' && /\bextra\b/.test(normalize(ref.text))) && !extra.includes(v[0])) extra.push(v[0]);
  }
  // "Air Purifier 4 Compact": a smaller model after the searched model number.
  for (const t of rt) if (isModelToken(t) && new RegExp(`\\b${t}\\s+compact\\b`).test(titleNorm) && !/\bcompact\b/.test(normalize(ref.text)) && !extra.includes('compact')) extra.push('compact');
  const form = formClash(ref, qty, title);
  if (form && !extra.includes(form)) extra.push(form);
  if (after && !extra.includes(after)) extra.push(after);
  // "Tune 760NC Active Noise Cancelling", "WF-C700N … ANC": the model already says noise cancelling.
  if (refP.list.some((t) => /\dn?c?$/.test(t) && /\d(nc|n)$/.test(t))) extra.splice(0, extra.length, ...extra.filter((w) => w !== 'anc'));
  // The listing has the product's own part number: its other plain words are just how this site names it
  // ("Vega Professional LitStyle L4 … (VHSD-04)").
  if (partFound) extra.splice(0, extra.length, ...extra.filter((w) => isVariant(w, ref) || isModelToken(w)));
  if (rr && lr && rr !== lr) extra.push(`${lr}gb ram`);
  // Medicines: a letter after the name is another formula ("Becosules Z", "Pan-D", "Neurobion Forte RF").
  if (ref.mode === 'query' && !ref.cats.includes('electronics') && (ref.cats.includes('health') || /\b(?:tablets?|capsules?|syrup|injection|suspension)\b/i.test(title)) && rt.length) {
    const lm = normalize(title.replace(/-/g, ' ')).match(new RegExp(`\\b${rt[rt.length - 1]}\\s+([a-z]{1,2})\\b`));
    if (lm && !/^(?:mg|ml|gm|g|kg|l|s|x|in|of|by|to|tablet|syrup|gel|oral)$/.test(lm[1]) && !hitIn(lm[1], refP) && !extra.includes(lm[1])) extra.push(lm[1]);
  }
  const gen = ref.mode === 'query' && ref.cats.includes('electronics') && !ref.cats.includes('fashion') ? generationAfter(rt, title) : undefined;
  if (gen && !extra.includes(gen)) extra.push(gen);
  // "R50 with RF-S 18-45mm and RF-S 55-210mm": the twin-lens kit, another (dearer) box than the one-lens kit.
  const lenses = (x: string) => (x.match(/\b\d{2,3}\s*-\s*\d{2,3}\s*mm\b/gi) ?? []).length + (/\b(?:twin|dual|double)[\s-]+(?:lens|zoom)\b/i.test(x) ? 2 : 0);
  if (lenses(title) >= 2 && lenses(ref.text) < 2 && !extra.includes('twin lens')) extra.push('twin lens');
  // Energy rating: "5 Step Convertible" doesn't make a "3 Star" AC the 5 star one.
  const stars = (x: string) => [...x.toLowerCase().matchAll(/\b(\d)\s*-?\s*star\b/g)].map((m) => m[1]);
  const myStars = stars(ref.text);
  const theirStars = stars(title);
  if (myStars.length && theirStars.length && !theirStars.some((x) => myStars.includes(x)) && !extra.includes(`${theirStars[0]} star`)) extra.push(`${theirStars[0]} star`);
  const kind = kindClash(ref.text, title);
  if (kind && !extra.includes(kind)) extra.push(kind);
  const sex = genderClash(ref.text, title);
  if (sex && !extra.includes(sex)) extra.push(sex);
  const fit = ref.cats.includes('fashion') ? fitClash(ref.text, title) ?? kurtaSetClash(ref.text, title) : undefined;
  if (fit && !extra.includes(fit)) extra.push(fit);
  const dash = ref.mode === 'product' && ref.cats.includes('fashion') ? dashModelClash(ref.text, title) : undefined;
  if (dash && !extra.includes(dash)) extra.push(dash);
  const letter = seriesLetterClash(ref.text, title);
  if (letter && !extra.includes(letter)) extra.push(letter);
  for (const c of [codeClash(ref.text, title), tvClash(ref.text, title), modelNameClash(ref, title), inOneClash(ref, title), formMissing(ref, title), careKindClash(ref, title), shadeClash(ref, title), romanClash(ref.text, title), countClash(ref.text, title), bodyClash(ref.text, title), caseClash(ref.text, title), resClash(ref.text, title), nonClash(ref.text, title), partKindClash(ref.text, title, ref.mode === 'product'), kitClash(ref.text, title)]) if (c && !extra.includes(c)) extra.push(c);
  // "FS-RAW318HIDO" for "RAW318HIDO": the same part number with the maker's prefix.
  extra.splice(0, extra.length, ...extra.filter((w) => !refP.list.some((r) => isPartNumber(r) && r !== w && w.endsWith(r) && /^[a-z]{1,3}$/.test(w.slice(0, -r.length)))));
  // "HP GT52 for GT5810/GT5820 … Cyan Ink Bottle": the printers an ink fits, not another ink.
  if (/\b(?:ink|toner|cartridges?|drum unit|ribbon)\b/i.test(ref.text)) {
    const [head, ...rest] = title.toLowerCase().split(/\b(?:for|compatible with|suitable for|fits)\b/);
    const fits = new Set(tokens(rest.join(' ')));
    const own = new Set(tokens(head));
    extra.splice(0, extra.length, ...extra.filter((w) => !(/\d/.test(w) && /[a-z]/.test(w) && fits.has(w) && !own.has(w))));
  }
  const sugar = sugarFreeClash(ref.text, title);
  if (sugar && !extra.includes(sugar)) extra.push(sugar);
  const line = !ref.cats.includes('electronics') && !ref.cats.includes('fashion') ? groceryLineClash(ref.text, title, ref.cats.includes('grocery') && !ref.cats.includes('beauty') && !ref.cats.includes('health')) : undefined;
  if (line && !extra.includes(line)) extra.push(line);
  const nappy = diaperClash(ref.text, title);
  if (nappy) extra.push(nappy);
  const pad = padClash(ref.text, title);
  if (pad) extra.push(pad);
  const meter = stripsClash(ref.text, title);
  if (meter && !extra.includes(meter)) extra.push(meter);
  // Refurbished / renewed units and combos or bundles are other offers than the product itself.
  if (USED.test(title) && !USED.test(ref.text)) why.offer = 'refurbished';
  else if (isCombo(ref.text, title)) why.offer = 'combo';
  if (BABY_ONLY.test(ref.text)) extra.splice(0, extra.length, ...extra.filter((w) => w !== 'baby'));
  // "HP LaserJet Pro MFP M126a" for "HP M126a": a word before the shared model code ("M126a") is the line's name,
  // not a variant; one after it ("Buds 3 Pro") still is.
  // "Casio … B640WMR-5ADF … D216": with a long model code shared, a short code beside it is the maker's other number.
  if (refP.list.some((t) => t.length >= 8 && /^[a-z]{1,6}\d/.test(t) && /\d[a-z0-9]*[a-z]/.test(t) && tp.set.has(t)))
    extra.splice(0, extra.length, ...extra.filter((w) => !/^[a-z]{1,2}\d{3,4}$/.test(w)));
  const codeAt = refP.list.filter((t) => /^[a-z]{1,4}\d{2,5}[a-z]{0,3}$/.test(t) && t.length >= 4 && !isSizeToken(t)).map((t) => tp.list.indexOf(t)).filter((i) => i > 0);
  if (codeAt.length) {
    const first = Math.min(...codeAt);
    extra.splice(0, extra.length, ...extra.filter((w) => !(VARIANT_WORDS.has(w) && tp.list.indexOf(w) >= 0 && tp.list.indexOf(w) < first && tp.list.lastIndexOf(w) < first)));
  }
  if (fullCode) extra.length = 0;
  if (extra.length) {
    why.extra = extra;
    why.variant = extra.find((w) => isVariant(w, ref)) ?? extra[0];
  }
  // A missing word that isn't just a description ("shampoo" for a conditioner) means another product.
  const important = partNumberOnly ? [] : missing.filter((t) => !partFound || isModelToken(t)).filter((t) => !unstated(t)).filter((t) => (!need || need.has(t)) && !DESCRIBE.has(t) && !(GENERIC.has(t) && found.some((f) => isModelToken(f) && f.length >= 2)));
  if (important.length && found.length >= 1) {
    if (ref.mode === 'query') {
      // Every word of a search counts ("shampoo" for a conditioner); a long search may have one the site writes differently.
      const variantOrModel = important.some((t) => isVariant(t, ref) || isModelToken(t));
      if (rt.length < 6 || important.length > 1 || variantOrModel) s = Math.min(s, 0.5);
      else s = Math.min(s, 0.9);
    } else if (important.some(isModelToken)) {
      s = Math.min(s, 0.5); // "Airdopes 131" for "Airdopes 141"
    } else if (important.some((t) => !GENERIC.has(t) && !COLORS.has(t))) {
      // Product mode: a word of the product's name is missing ("Galaxy S24 Ultra" → "Galaxy S24").
      s = Math.min(s, 0.8);
    }
  }
  // "NIVEA Fresh Pure Shower Gel": a short name whose line is made of plain words; with both of them missing it's another line.
  if (ref.mode === 'product' && refName.length <= 6 && ref.cats.includes('beauty') && !ref.cats.includes('health')) {
    const line = refName.slice(1, 4).filter((t) => GENERIC.has(t) && !COLORS.has(t) && !isSizeToken(t) && !/\d/.test(t));
    if (line.length >= 2 && line.every((t) => missing.includes(t))) s = Math.min(s, 0.8);
  }
  // Electronics shared from another site: brand, line and model ("JBL Tune 770NC", "Sony WF-C510") all there is the
  // product, however many feature words the two sites add ("Wireless Over Ear ANC … Google Fast Pair").
  if (need && s >= 0.6 && s < 0.86 && ref.cats.includes('electronics')) {
    const head = refName.slice(0, 6);
    const m = head.findIndex((t, i) => i > 0 && /\d/.test(t) && /[a-z]/.test(t) && !isSizeToken(t) && t.length >= 3 && !/^\d+(?:gb|tb|mah|w|hz|mp)$/.test(t));
    if (m > 0) {
      const id = refName.slice(0, m + 1).concat(VARIANT_WORDS.has(refName[m + 1]) ? [refName[m + 1]] : []);
      if (id.every((t) => found.includes(t))) s = 0.86;
    }
  }
  // "aquaguard filter": the replacement filter, not a "Water Purifier with … Filter Technology".
  if (ref.mode === 'query' && /\b(?:filters?|cartridges?|candles?|membranes?|spares?|replacement)\b/i.test(ref.text) && /\b(?:purifiers?|vacuum cleaners?|chimneys?|air conditioners?)\b/i.test(namePart(title)) && !/\b(?:purifiers?|vacuum|chimneys?|ac|air conditioners?)\b/i.test(ref.text)) s = Math.min(s, 0.5);
  // "Case for Galaxy S25 Ultra" against a cover "for Galaxy Z Flip7": made for another phone.
  const forDev = /\b(?:cases?|covers?|screen\s*(?:guard|protector)s?|tempered\s*glass|straps?|bands?|skins?|chargers?|adapters?|batter(?:y|ies)|toners?|cartridges?)\b.*?\bfor\s+(.+)$/i.exec(ref.text.split(/[,(|\[]/)[0]);
  if (forDev && ref.mode === 'product') {
    const models = tokens(forDev[1]).filter((t) => /\d/.test(t) && !isSizeToken(t) && !/^\d+g$/.test(t) && !/^(?:5g|4g)$/.test(t));
    if (models.length && !models.some((t) => hitIn(t, tp) || tp.joins.has(t))) s = Math.min(s, 0.5);
  }
  // "Dell KB216, MS116 Combo Set" against the KB216 keyboard alone: half the set.
  if (ref.mode === 'product' && /\b(?:combo|bundle|set)\b/i.test(ref.text) && !/\b(?:combo|bundle|set|kit|with|\+)\b|\+/i.test(namePart(title))) {
    const codes = [...new Set(tokens(ref.text).filter((t) => /\d/.test(t) && /[a-z]/.test(t) && t.length >= 4 && !isSizeToken(t)))];
    if (codes.length >= 2 && codes.some((t) => hitIn(t, tp)) && codes.some((t) => !hitIn(t, tp) && !tp.joins.has(t))) s = Math.min(s, 0.84);
  }
  // "Marvel's Wolverine" against "PlayStation Plus", "Feather Diaper Pants" against "Baby Bedding": only the brand in common.
  if (need) {
    // The brand can be two words ("Calvin Klein"): skip what the listing opens with too.
    const head = tp.list.slice(0, 3);
    let skip = 1;
    while (skip < 2 && refName[skip] && head.includes(refName[skip]) && head.includes(refName[0])) skip++;
    const rest = refName.slice(skip).filter((t) => (t.length > 2 || /\d/.test(t)) && !COLORS.has(t) && !/^(?:men|mens|women|womens|baby|babies|kids|boys|girls|unisex|adults?|infants?|new|pack|set|combo)$/.test(t));
    const distinct = rest.filter((t) => !GENERIC.has(t) && !/\d/.test(t));
    const near = (t: string) => hitIn(t, tp) || tp.joins.has(t) || tp.list.some((w) => w.length > 3 && (w.startsWith(t) || t.startsWith(w) || w.includes(t)));
    const shared = rt.slice(skip).some((t) => t.length >= 3 && !COLORS.has(t) && !/\d/.test(t) && !/^(?:baby|babies|kids|boys|girls|mens|womens|unisex|adults?|infants?|free|pack|combo)$/.test(t) && tp.set.has(t));
    if ((distinct.length >= 2 || (distinct.length && rest.length >= 3)) && !rest.some(near) && !shared) s = Math.min(s, 0.54);
  }
  // A shade the listing doesn't name ("Nail Lacquer - 162 Goddess" against "Nail Lacquer-Ink"): it can't be confirmed.
  if (need && MAKEUP.test(ref.text) && !ref.cats.includes('electronics')) {
    const sh = shadesOf(ref.text);
    if (sh.length && !shadesOf(title.split('|')[0]).some((n) => sh.includes(n))) s = Math.min(s, 0.84);
  }
  // "Rechargeable Toothbrush" against a manual one.
  if (/\btooth\s*brush/i.test(ref.text) && /\b(?:rechargeable|electric|battery|sonic|powered)\b/i.test(ref.text) && !/\b(?:rechargeable|electric|battery|sonic|power(?:ed)?)\b/i.test(title)) s = Math.min(s, 0.5);
  // Jewellery: a ring isn't the necklace.
  const jewel = (x: string) => new Set([...x.toLowerCase().matchAll(/\b(rings?|necklaces?|chains?|earrings?|studs?|bracelets?|bangles?|pendants?|anklets?|nose\s*pins?|mangalsutra)\b/g)].map((m) => m[1].replace(/s$/, '').replace(/\s+/g, '')));
  if (need) {
    const [jr, jt] = [jewel(namePart(ref.text)), jewel(namePart(title))];
    if (jr.size && jt.size && ![...jr].some((k) => jt.has(k))) s = Math.min(s, 0.5);
  }
  // "Band-Aid" is a brand: "Medigrip Kids Band Aid" is another maker's.
  if (/^\s*band[\s-]?aid\b/i.test(ref.text) && !/^\s*(?:johnson'?s?\s+(?:&\s+johnson'?s?\s+)?)?band[\s-]?aid\b/i.test(title)) s = Math.min(s, 0.6);
  // "Diaper Bag" for the diapers.
  if (/\b(?:diapers?|nappies|pants)\b/i.test(ref.text) && !/\bbags?\b/i.test(ref.text) && /\bdiaper\s+(?:bags?|backpacks?|caddy|changing)\b/i.test(title.split(/[,(|\[]/)[0])) s = Math.min(s, 0.5);
  // A full SKU code ("WD12FB8B94GBTL"; Reliance drops the region letters: "WD12FB8B94GB") is this exact product,
  // however differently the site words the rest.
  const sameSku = (t: string, w: string) => w === t || (Math.min(t.length, w.length) >= 10 && Math.abs(t.length - w.length) <= 3 && (t.startsWith(w) ? /^[a-z]+$/.test(t.slice(w.length)) : w.startsWith(t) && /^[a-z]+$/.test(w.slice(t.length))));
  if (ref.mode === 'product' && rt.some((t) => t.length >= 10 && /[a-z]/.test(t) && /\d\D*\d\D*\d/.test(t) && !isSizeToken(t) && [...tp.list, ...tp.joins].some((w) => sameSku(t, w)))) s = Math.max(s, 0.9);
  // A search by an accessory's own code ("anker a2636y21", "hp gt53xl"): the listing named by that code, before its
  // accessory word and with no device in between, is the searched item ("PHILIPS HL7756 Mixer Juicer Jar" stays a spare).
  const words = title.split(/\s+/);
  const at = codes.filter((c) => c.length >= 8).map((c) => words.findIndex((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '').includes(c))).find((i) => i >= 0);
  const ownCode = ref.mode === 'query' && rt.slice(1).every((t) => /\d/.test(t)) && at !== undefined &&
    !/\b(?:for|compatible|fits|replacement)\b/i.test(words.slice(0, at).join(' ')) &&
    !new RegExp(ACCESSORY_RE.source).test(normalize(words.slice(0, at).join(' '))) &&
    !/\b(?:mixer|grinder|juicer|blender|phones?|mobile|iphone|galaxy|tv|television|laptops?|macbook|washing|refrigerator|fridge|ac|printer|camera|watch|smartwatch|tablet|ipad|console|purifier|oven|microwave|chimney|cooler|geyser|vacuum)\b/i.test(words.slice(at + 1).join(' ').split(new RegExp(ACCESSORY_RE.source, 'i'))[0]);
  if (s >= 0.5 && !ownCode && isAccessory(ref, rt, title, titleNorm)) why.accessory = true;
  // "Mach 3 Shaving Razor Blades, 6 Cartridges": a refill pack, not the razor ("Razor with 2 Cartridges" is the razor).
  // "Mach3 Razor and 4 Blades" for "mach3 cartridges": the razor, not the refill pack.
  else if (s >= 0.5 && /\b(?:blades?|cartridges?|refills?)\b/i.test(ref.text.replace(/\bone\s*blade\b/gi, ' ')) && !/\brazors?\b(?!\s+(?:blades?|cartridges?|refills?))/i.test(ref.text) && /\brazors?\b(?!\s+(?:blades?|cartridges?|refills?))/i.test(namePart(title))) why.accessory = true;
  // "Mach 3 Shaving Razor, 1 Handle + 2 Extra Cartridges" vs "Mach 3 Shaving Blades Pack Of 6": the refills alone.
  else if (s >= 0.5 && /\b(?:razors?|handle)\b(?!\s+(?:blades?|cartridges?|refills?))/i.test(ref.text) && /\b(?:blades?|cartridges?|refills?)\b/i.test(title) && /\b(?:shav\w*|razors?|gillette)\b/i.test(title) && !/\b(?:razors?|handle)\b(?!\s*(?:blades?|cartridges?|refills?))/i.test(title)) why.accessory = true;
  else if (s >= 0.5 && !/\b(?:blades?|cartridges?|refills?)\b/.test(ref.text.toLowerCase()) && /\b\d+\s*(?:cartridges|blades)\b/i.test(title) && /\b(?:shav\w*|razors?)\b/i.test(title) && !/\brazor\b(?!\s+blades?)/i.test(title)) why.accessory = true;
  // "Accu-Chek Instant | 25 Test Strips" for "accu-chek instant glucometer": the meter's consumables.
  else if (s >= 0.5 && /\b(?:glucometer|glucose meter|bp monitor|nebuli[sz]er)\b/i.test(ref.text) && !/\b(?:strips?|lancets?|masks?|cuffs?)\b/i.test(ref.text) && /\b(?:test strips?|lancets?)\b/i.test(title) && !/(?:\bwith|\bincludes?|\+)\s+(?:free\s+)?\d*\s*(?:test strips?|lancets?)\b/i.test(title)) why.accessory = true;
  // "Seagate 512 GB Xbox Series X S Portable SSD", "DualSense Wireless Controller": made for a console.
  else if (s >= 0.5 && CONSOLE.test(ref.text) && !STORAGE.test(ref.text) && STORAGE.test(title) && !/\bconsole\b/i.test(title)) why.accessory = true;
  // "Super Mario Galaxy 2 Switch | … Nintendo Switch Game": a game for the console.
  else if (s >= 0.5 && CONSOLE.test(ref.text) && !/\bgames?\b/i.test(ref.text) && /\bgames?\b/i.test(title) && !/\bconsole\b/i.test(title)) why.accessory = true;
  // The search's last word naming what the listing is for: "Football Shoes" for "nivia football",
  // "Cycle Water Bottle" for "decathlon cycle".
  else if (s >= 0.5 && ref.mode === 'query' && rt.length >= 2) {
    const m = titleNorm.match(new RegExp(`\\b${rt[rt.length - 1]}\\s+(?:(?:water|sport|sports|training|practice|kit)\\s+)?(${FOR_NOUNS})\\b`));
    const after = titleNorm.slice((m?.index ?? 0) + (m?.[0].length ?? 0));
    const usedFor = /^(?:football|basketball|volleyball|cricket|badminton|tennis|hockey|kabaddi|rugby|golf|boxing|cycles?|bicycles?|bikes?|cycling|scooters?|skates?|skating|yoga|swimming|camping|hiking|trekking|fitness|car|cars|travel|pets?|dogs?|cats?|phones?|mobiles?|laptops?|tablets?|watch|watches|cameras?|guitars?|helmets?|belts?|shoes?|wallets?)$/.test(rt[rt.length - 1]);
    if (m && usedFor && !/^\s+(?:and|sync|blue|grey|gray|green|pink|purple|yellow|brown|orange|red|black|white)\b/.test(after) && !rt.includes(m[1]) && !rt.includes(m[1].replace(/s$/, '')) && !/^(?:boxer|cargo|board|running|gym|track|bermuda)$/.test(rt[rt.length - 1]) && !(/^bottles?$/.test(m[1]) && /^(?:ink|toner)$/.test(rt[rt.length - 1]))) why.accessory = true;
  }
  return { score: s, why };
}

/** 0..1 — how well a listing title matches the reference. */
export const score = (ref: Reference, title: string) => analyze(ref, title).score;

// Appliances come in one capacity per model: a 259 L fridge is another model than the 265 L one, not another size.
const APPLIANCE = /\b(?:refrigerators?|fridge|single door|double door|side by side|washing machines?|front load|top load|semi automatic|fully automatic|ac|air conditioners?|split|window ac|\d+(?:\.\d+)?\s*ton|microwave|otg|geysers?|water heater|air coolers?|cooler|water purifier|air fryer|airfryer|inverter battery|ups)\b/i;

export function label(ref: Reference, s: number, why: MatchWhy): MatchLabel {
  if (why.accessory || why.offer) return 'different';
  const exactThreshold = ref.mode === 'query' ? 0.99 : 0.85;
  const sameName = s >= exactThreshold && !why.variant;
  if (sameName) {
    if (why.size === 'different') return APPLIANCE.test(ref.text) ? 'similar' : 'size';
    // Can't confirm it's the same thing: the listing doesn't say its size.
    return why.size === 'unknown' ? 'similar' : 'exact';
  }
  if (s >= 0.55) return 'similar';
  return 'different';
}

export function scoreListings(ref: Reference, list: Listing[]): ScoredListing[] {
  return list.map((l) => {
    const qty = extractQuantity(l.title);
    const { score: s, why } = analyze(ref, l.title, qty);
    return { ...l, score: s, qty, why, match: label(ref, s, why), unitPrice: unitPrice(l.price, qty) };
  });
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Pick the listing to show for one site: the cheapest among the best matches.
 * Same-size items beat other sizes; different products are never picked;
 * in-stock items beat out-of-stock ones.
 */
export function pickBest(scored: ScoredListing[], ref?: Reference): ScoredListing | undefined {
  const rank: Record<MatchLabel, number> = { exact: 3, size: 2, similar: 1, different: 0 };
  const matching = scored.filter((s) => s.match !== 'different');
  if (!matching.length) return undefined;
  // The searched product out of stock beats a look-alike in stock: the card says "out of stock" rather than
  // showing another model. Within one label, a listing in stock wins.
  const topRank = Math.max(...matching.map((s) => rank[s.match]));
  const top = matching.filter((s) => rank[s.match] === topRank);
  const inStock = top.filter((s) => s.inStock !== false);
  let tier = inStock.length ? inStock : top;
  // Appliances: among look-alikes, the searched capacity beats another model's (a 28 L microwave, not a cheaper 21 L).
  const sized = tier.filter((s) => s.why?.size === 'same');
  if (topRank === rank.similar && sized.length && ref && APPLIANCE.test(ref.text)) tier = sized;
  const topScore = Math.max(...tier.map((s) => s.score));
  let close = tier.filter((s) => s.score >= topScore - 0.08);
  // One "same product" far cheaper than the rest is usually an accessory or a sample pack.
  if (close.length >= 3) {
    const mid = median(close.map((s) => s.price));
    const sane = close.filter((s) => s.price >= mid * 0.4);
    if (sane.length) close = sane;
  }
  // Same price: the closer title wins (the phone in the searched colour, not the first one listed).
  return close.sort((a, b) => a.price - b.price || b.score - a.score || (a.sponsored ? 1 : 0) - (b.sponsored ? 1 : 0))[0];
}

// Strong words decide the category on their own. Weak words ("gel", "cream", "watch") only
// count when nothing strong matched: "asics gel kayano shoes" is shoes, not skincare.
const CATEGORY_WORDS: { re: RegExp; cats: Category[]; weak?: true }[] = [
  {
    cats: ['electronics'],
    re: /\b(phones?|mobile|smartphone|iphone|galaxy|redmi|oneplus|realme|vivo|oppo|pixel|poco|iqoo|motorola|moto|nothing phone|laptop|notebook|tablet|ipad|macbook|earbuds?|airdopes|airpods|buds|headphones?|headset|earphones?|neckband|speaker|soundbar|smart ?watch|smartwatch|tv|television|monitor|camera|dslr|gopro|ssd|hdd|hard disk|pen ?drive|memory card|router|charger|power ?bank|trimmer|shaver|refrigerator|fridge|washing machine|ac|air conditioner|microwave|printer|keyboard|mouse|console|playstation|ps5|xbox|kindle|alexa|echo dot|fire tv|chromecast|boat|jbl|zebronics|portronics|boult|mivi|ptron|ambrane|sony|samsung|apple|xiaomi|lenovo|asus|acer|dell|hp|lg|noise|fire-?boltt|amazfit|canon|epson|nikon|logitech|sandisk|seagate|crucial|kingston|tp-?link|dyson|ifb|whirlpool|voltas|daikin|haier|panasonic|bosch|msi|pixma|ecotank|deskjet|\d+\s?gb)\b/i,
  },
  {
    cats: ['electronics', 'home'],
    re: /\b(mixer|grinder|juicer|kettle|induction|iron|fan|cooler|geyser|water heater|purifier|vacuum|air fryer|chimney|bajaj|havells|crompton|usha|philips|kent|aquaguard|eureka forbes|led bulb)\b/i,
  },
  {
    cats: ['home'],
    re: /\b(cooker|pressure cooker|kadai|kadhai|tawa|frying pan|cookware|casserole|lunch ?box|tiffin|flask|water bottle|dinner set|bedsheet|bed sheet|pillow|mattress|curtains?|towels?|blanket|quilt|comforter|sofa|lamp|storage box|container|bucket|mop|dustbin|gas stove|prestige|pigeon|hawkins|butterfly|milton|cello|borosil|wonderchef|wakefit|sleepyhead|duroflex|bombay dyeing)\b/i,
  },
  { cats: ['home'], re: /\b(pan|bottle|glass|mug|chair|table|bulb|decor)\b/i, weak: true },
  {
    cats: ['beauty'],
    re: /\b(sunscreen|sunblock|spf|serum|moisturi[sz]er|face ?wash|cleanser|toner|lipstick|lip ?balm|kajal|mascara|eyeliner|foundation|concealer|primer|blush|highlighter|hair oil|hair mask|body lotion|lotion|perfume|deo|deodorant|nail polish|makeup|kohl|face mask|sheet mask|scrub|lakme|maybelline|minimalist|mamaearth|nivea|loreal|plum|cetaphil|neutrogena|dot (and|&) key|derma ?co|biotique|wow|foxtale|cerave|ponds|garnier|olay|vaseline|swiss beauty|kay beauty|mcaffeine|bella vita|beardo)\b/i,
  },
  { cats: ['beauty', 'grocery'], re: /\b(shampoo|(?<!air\s+)conditioner|soap|body ?wash|toothpaste|handwash|hand wash|dove|himalaya|dabur|patanjali)\b/i },
  { cats: ['beauty'], re: /\b(cream|gel|lip|mask|wash)\b/i, weak: true },
  {
    cats: ['fashion'],
    re: /\b(shirts?|t-?shirts?|tshirts?|tee|jeans|trousers?|kurtas?|kurtis?|sarees?|saris?|lehenga|dress|jacket|hoodie|sweatshirt|sweater|shoes?|sneakers?|sandals?|slippers?|flip ?flops|heels|boots|handbag|backpack|wallet|belt|sunglasses|socks|bra|briefs|boxers|shorts|track ?pants|joggers|leggings|analog|jewellery|earrings|necklace|nike|adidas|puma|reebok|asics|skechers|bata|campus|red tape|woodland|crocs|levis|wrangler|pepe|us polo|allen solly|van heusen|peter england|louis philippe|raymond|roadster|hrx|h&m|zara|titan|fastrack|casio|fossil|timex|sonata|biba|libas|fabindia)\b/i,
  },
  { cats: ['fashion', 'electronics'], re: /\b(watch|watches)\b/i, weak: true },
  { cats: ['fashion'], re: /\b(top|cap|bag|ring)\b/i, weak: true },
  {
    cats: ['grocery'],
    re: /\b(atta|rice|basmati|dal|ghee|sugar|salt|tea|coffee|biscuits?|cookies|chocolates?|maggi|noodles|pasta|snacks?|chips|namkeen|masala|spices?|milk|butter|cheese|paneer|bread|juice|cold drink|honey|jam|ketchup|sauce|cornflakes|oats|muesli|dry fruits|almonds|cashews?|detergent|washing powder|dishwash|toilet cleaner|floor cleaner|cooking oil|sunflower oil|mustard oil|surf|tide|ariel|harpic|dettol|lizol|vim|colgate|pepsodent|aashirvaad|fortune|saffola|amul|britannia|parle|haldiram|kelloggs|nescafe|bru|tata tea|red label|horlicks|bournvita|complan|kissan|sunfeast|cadbury|lays|kurkure|india gate|daawat|mdh|everest|pringles|bingo|frooti|maaza|tang|rasna|nutella|pintola|veeba|funfoods|knorr|chings|yippee|unibic|mcvities|ferrero|kitkat|dairy milk|oreo|bikaji|epigamia|bisleri|kinley|thums up|sprite|coca cola|pepsi|red bull|paper boat|tropicana|catch|badshah|eastern|mother dairy|glucon-?d|electral|enerzal|dates|raisins?|kishmish|walnuts?|pistachios?|anjeer|makhana)\b/i,
  },
  { cats: ['grocery', 'beauty'], re: /\b(oil)\b/i, weak: true },
  {
    cats: ['sports'],
    re: /\b(yoga mat|gym mat|exercise mat|cricket (bat|ball|kit|helmet|gloves|pads)|kashmir willow|english willow|footballs?|basketballs?|volleyballs?|badminton|shuttlecocks?|racquets?|rackets?|table tennis|tt bat|carrom|chess board|skipping rope|dumbbells?|kettlebells?|barbell|weight plates?|resistance bands?|treadmill|exercise cycle|bicycles?|cycles?|cycling|helmet|tent|sleeping bag|trekking|hiking|camping|swimming (goggles|cap|costume)|goggles|skates?|skateboard|scooter|punching bag|boxing gloves|gym gloves|push ?up bar|pull ?up bar|ab roller|decathlon|domyos|quechua|kipsta|btwin|kalenji|kiprun|nabaiji|artengo|forclaz|tribord|wedze|rockrider|riverside|triban|inesis|perfly|corength|caperlan|oxelo|olaian|itiwit|kuikma|newfeel|nivia|cosco|yonex|li-ning|li ning|spartan|kookaburra|vector x|strauss|boldfit)\b/i,
  },
  {
    cats: ['health'],
    re: /\b(tablets?|capsules?|syrup|ointment|medicine|paracetamol|dolo|crocin|calpol|combiflam|disprin|saridon|vicks|digene|eno|ors|electral|volini|moov|iodex|betadine|savlon|liv ?52|chyawanprash|revital|ensure|pediasure|whey|protein powder|multivitamins?|vitamin [a-e]\d*|omega ?3|fish oil|biotin|ashwagandha|glucometer|oximeter|thermometer|bp monitor|nebuli[sz]er|pregnancy test|condoms?|durex|manforce|sanitary|band ?aid|muscleblaze|optimum nutrition|himalaya wellness|zandu|baidyanath|\d+\s?mg)\b/i,
  },
];

export function detectCategories(query: string): Category[] {
  const q = query.toLowerCase().replace(/['’]/g, '');
  const hits = CATEGORY_WORDS.filter((c) => c.re.test(q));
  const strong = hits.filter((c) => !c.weak);
  const cats = new Set((strong.length ? strong : hits).flatMap((c) => c.cats));
  return cats.size ? [...cats] : ['general'];
}

/**
 * Short search string from a long product title: the product's name without the words that only
 * describe it, plus its size. "boAt Airdopes 141 Bluetooth TWS Earbuds with 42H Playtime, …" → "boat airdopes 141 earbuds".
 * Sites that need every word to match (Croma, Reliance, JioMart) find nothing with long titles.
 */
export function condenseTitle(title: string): string {
  // "71 cm (2 ft) Kitchen Curtain": a size in brackets doesn't end the name here.
  const bare = title.replace(/\bwi\s*-?\s*fi\b/gi, 'wifi').replace(/\[.*?\]/g, ' ').replace(/\(\s*[\d.]+\s*(?:ft|feet|cm|inch|in|mm|m|l|ml|g|kg)\s*\)/gi, ' ');
  const name = tokens(namePart(bare)).filter((t) => !isSizeToken(t) && !/^[2-5]g$/.test(t));
  const words: string[] = [];
  let noun: string | undefined;
  for (const t of name) {
    if (/^(?:compatible|suitable)$/.test(t)) continue;
    if (GENERIC.has(t) || COLORS.has(t)) noun = words.length ? t : noun;
    else if (!words.includes(t) && !/^\d+\.\d+$/.test(t)) words.push(t); // "7.3 A" is a spec, not a name
  }
  // A product noun helps the site's search ("… shoes", "… sunscreen", "… charger").
  if (noun && !words.includes(noun)) words.splice(Math.min(words.length, 5), 0, noun);
  // Model words from the rest of the title: "Series 9", "SPF 50" when the name is short, a chip code ("M3") always.
  for (const t of tokens(title)) {
    if (words.length >= 6 || words.includes(t)) continue;
    const code = t.match(CODE);
    if ((code && !NOT_CODE.has(code[1])) || (words.length < 3 && isModelToken(t) && !/^\d+(\.\d+)?(w|mah|hz|mp|mm|pct)$/.test(t))) words.push(t);
  }
  const out = words.slice(0, 6);
  const q = extractQuantity(title);
  const size = q && q.unit !== 'pcs' && q.unit !== 'inch' ? sizeWord(q) : undefined;
  if (size && !out.includes(size)) out.push(size);
  return out.join(' ');
}

function sizeWord(q: Quantity): string {
  const v = (n: number) => String(Math.round(n * 100) / 100);
  if (q.unit === 'ml') return q.value >= 1000 && q.value % 100 === 0 ? `${v(q.value / 1000)}l` : `${v(q.value)}ml`;
  if (q.unit === 'g') return q.value >= 1000 && q.value % 100 === 0 ? `${v(q.value / 1000)}kg` : `${v(q.value)}g`;
  if (q.unit === 'gb') return q.value >= 1024 && q.value % 1024 === 0 ? `${v(q.value / 1024)}tb` : `${v(q.value)}gb`;
  return `${v(q.value)}${q.unit}`;
}

/**
 * A second, shorter search for when a site finds nothing matching: brand + model (+ size),
 * e.g. "samsung galaxy s24 ultra 256gb" → "samsung galaxy s24 ultra"; undefined when there's nothing shorter.
 */
export function fallbackQuery(ref: Reference, query: string): string | undefined {
  const qt = tokens(query);
  const content = qt.filter((t) => !isSizeToken(t) && !GENERIC.has(t) && !COLORS.has(t));
  let out: string[];
  const modelAt = content.findIndex(isModelToken);
  if (modelAt >= 0) {
    // Up to the model number, and a variant word right after it ("s24 ultra", "141 anc").
    out = content.slice(0, Math.min(modelAt + 1, 4));
    const next = content[modelAt + 1];
    if (next && isVariant(next, ref) && out.length < 4) out.push(next);
  } else out = content.slice(0, 3);
  const short = out.join(' ');
  return out.length >= 2 && short !== qt.join(' ') && short.length < query.trim().length ? short : undefined;
}
