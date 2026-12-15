import { describe, expect, it } from 'vitest';
import { condenseTitle, detectCategories, extractQuantity, label, makeReference, normalize, pickBest, score, scoreListings, unitPrice } from '../src/core/matcher.ts';
import type { Listing } from '../src/core/types.ts';

const match = (query: string, title: string, mode: 'query' | 'product' = 'query') => scoreListings(makeReference(query, mode), [{ site: 's', title, price: 100, url: 'u' }])[0];

describe('extractQuantity', () => {
  it.each([
    ['Lakme Sunscreen SPF 50, 50 ml', { value: 50, unit: 'ml', pack: 1 }],
    ['Dot & Key Sunscreen, 30 g', { value: 30, unit: 'g', pack: 1 }],
    ['Fortune Oil 1 L', { value: 1000, unit: 'ml', pack: 1 }],
    ['Aashirvaad Atta 5kg', { value: 5000, unit: 'g', pack: 1 }],
    ['Nivea Cream 100ml (Pack of 2)', { value: 100, unit: 'ml', pack: 2 }],
    ['iPhone 15 (Black, 128 GB) 6GB RAM', { value: 128, unit: 'gb', pack: 1 }],
    ['ON Gold Standard Whey 2 lb', { value: 907, unit: 'g', pack: 1 }],
    ['HIMALAYA Soft & Gentle Baby Wipes - 72 Wipes (Buy 3 Get 1 Free - 288 wipes), 4 Wipes', { value: 1, unit: 'pcs', pack: 288 }],
    ['HIMALAYA Soft & Gentle Baby Wipes - 72 Wipes (Pack of 4 - 288 wipes), 4 Wipes', { value: 1, unit: 'pcs', pack: 288 }],
    ['LIFEBUOY Lemon Fresh Soap 125 g (Buy 5 Get 2), 7 x 125 g', { value: 125, unit: 'g', pack: 7 }],
    ['Dove Soap 100 g Buy 1 Get 1', { value: 100, unit: 'g', pack: 2 }],
    ['himalaya gentle baby wipes 72', { value: 1, unit: 'pcs', pack: 72 }],
    ['Mother Sparsh 99% Pure Water (Unscented) Baby Wipes I 72 Pcs/Pack - Pack Of 3, 3 Wipes(s)', { value: 1, unit: 'pcs', pack: 216 }],
    ['Hk Vitals Glutathione | L-Glutathione Effervescent Tablet | Orange | 15N (Pack Of 2), 30 Effervescent Tablet(s)', { value: 1, unit: 'pcs', pack: 30 }],
  ])('%s', (title, q) => expect(extractQuantity(title)).toEqual(q));

  it('returns undefined when there is no size', () => {
    expect(extractQuantity('boAt Airdopes 141')).toBeUndefined();
  });
});

describe('unitPrice', () => {
  it('per 100ml', () => expect(unitPrice(217, { value: 50, unit: 'ml', pack: 1 })).toEqual({ value: 434, per: '100ml' }));
  it('accounts for packs', () => expect(unitPrice(400, { value: 100, unit: 'ml', pack: 2 })?.value).toBe(200));
  it('no unit price for phones', () => expect(unitPrice(70000, { value: 128, unit: 'gb', pack: 1 })).toBeUndefined());
});

describe('score', () => {
  const q = makeReference('boat airdopes 141', 'query');
  it('matches when all words are present', () => {
    expect(score(q, 'boAt Airdopes 141 TWS Earbuds with 42H Playtime')).toBe(1);
  });
  it('model numbers must match exactly', () => {
    expect(score(q, 'boAt Airdopes 181 Pro TWS')).toBeLessThan(0.55);
    expect(score(q, 'boAt Airdopes 1410')).toBeLessThan(0.55);
  });
  it('SPF 50 does not match SPF 25 ... 50 ml', () => {
    const r = makeReference('lakme sunscreen spf 50', 'query');
    expect(score(r, 'Lakme Sun Expert SPF 25 Sunscreen 50 ml')).toBeLessThan(0.99);
  });
  it('handles accents and spacing', () => {
    expect(score(makeReference('lakme sunscreen', 'query'), 'Lakmé Sun-Screen... Sunscreen')).toBe(1);
  });
  it('product mode separates variants', () => {
    const r = makeReference('Lakme Sun Expert Dry Matte Fluid SPF 50 PA++++ Sunscreen 50 ml', 'product');
    const same = match(r.text, 'Lakme Sun Expert Dry Matte Fluid SPF 50 PA++++ Sunscreen - 50 ml', 'product');
    const variant = match(r.text, 'Lakme Sun Expert Tinted Matte Fluid SPF 50 Sunscreen with 1% Ceramide', 'product');
    expect(same.match).toBe('exact');
    expect(variant.match).not.toBe('exact');
    expect(variant.why?.variant).toBe('tinted');
  });
});

describe('pickBest', () => {
  const ref = makeReference('Nivea Soft Cream 100 ml', 'product');
  const list = scoreListings(ref, [
    { site: 's', title: 'Nivea Soft Light Moisturising Cream 100 ml', price: 199, url: 'u1' },
    { site: 's', title: 'Nivea Soft Light Moisturising Cream 200 ml', price: 150, url: 'u2' },
    { site: 's', title: 'Nivea Soft Cream 100ml', price: 210, url: 'u3' },
    { site: 's', title: 'Pond\'s Light Cream 100 ml', price: 99, url: 'u4' },
  ]);
  it('prefers the right size over a cheaper other size, never a different product', () => {
    const b = pickBest(list)!;
    expect(b.url).not.toBe('u4');
    expect(b.url).not.toBe('u2');
  });
});

describe('detectCategories', () => {
  it.each([
    ['lakme sunscreen', 'beauty'],
    ['boat airdopes 141', 'electronics'],
    ['iphone 15 128gb', 'electronics'],
    ['nike running shoes', 'fashion'],
    ['aashirvaad atta 5kg', 'grocery'],
    ['yoga mat', 'sports'],
    ['sg cricket bat kashmir willow', 'sports'],
    ['btwin cycle', 'sports'],
  ])('%s → %s', (q, c) => expect(detectCategories(q)).toContain(c));
  it('grams and steel bottles are not sports', () => {
    expect(detectCategories('amul butter 500 gm')).not.toContain('sports');
    expect(detectCategories('ss water bottle')).not.toContain('sports');
  });
  it('unknown → general', () => expect(detectCategories('xyzzy')).toEqual(['general']));
});

describe('condenseTitle', () => {
  it('keeps brand, key words and size', () => {
    const c = condenseTitle('Lakme Sunscreen for Bright Skin, SPF 50 PA++++, Water Light, Niacinamide, in Vivo Tested, 50 ml');
    expect(c).toBe('lakme sunscreen spf50 50ml');
  });
  it('drops words that only describe the product, keeps the model and the storage', () => {
    expect(condenseTitle('boAt Airdopes 141 Bluetooth TWS Earbuds with 42H Playtime, Low Latency Mode (Bold Black)')).toBe('boat airdopes 141 earbuds');
    expect(condenseTitle('Samsung Galaxy S24 Ultra 5G AI Smartphone (Titanium Gray, 12GB, 256GB Storage)')).toBe('samsung galaxy s24 ultra smartphone 256gb');
    expect(condenseTitle('Apple MacBook Air 13" Laptop with M3 chip: 13.6-inch Liquid Retina Display, 8GB Unified Memory, 256GB SSD')).toBe('apple macbook air laptop m3 256gb');
  });
});

describe('normalize', () => {
  it('apostrophes do not split brands', () => {
    expect(normalize("Levi's Men's 511")).toBe('levis mens 511');
    expect(normalize('L’Oréal Paris')).toBe('loreal paris');
    expect(normalize('Logitech MX Master 3S')).toBe('logitech mx master 3s'); // a model, not 3 pieces
    expect(normalize('Redmi Note 10S')).toBe('redmi note 10s');
    expect(normalize("Neurobion Forte Tablet 30'S")).toBe('neurobion forte tablet 30pack');
  });
  it('one spelling for units', () => {
    expect(normalize('5 Litre')).toBe('5l');
    expect(normalize('5 L')).toBe('5l');
    expect(normalize('5Ltr')).toBe('5l');
    expect(normalize('500 gms')).toBe('500g');
    expect(normalize('1 Kg')).toBe('1kg');
    expect(normalize('55" TV')).toBe('55inch tv');
    expect(normalize('2 in 1')).toBe('2 in 1');
    expect(normalize("Dolo 650 Tablet 15's")).toBe('dolo 650 tablet 15pack');
    expect(normalize('Dolo 650 Mg Tablets')).toBe('dolo 650 tablets');
    expect(normalize('Combiflam 20 Tablets')).toBe('combiflam 20pack tablets');
  });
});

describe('extractQuantity (units)', () => {
  it('litres', () => expect(extractQuantity('Prestige Cooker 5 Litre')).toEqual({ value: 5000, unit: 'ml', pack: 1 }));
  it('"5G" on a phone is not 5 grams', () => expect(extractQuantity('Redmi 13 5G (6GB RAM, 128GB Storage)')).toEqual({ value: 128, unit: 'gb', pack: 1 }));
  it('5 g sample is grams', () => expect(extractQuantity('Lakme Kajal 5 g')).toEqual({ value: 5, unit: 'g', pack: 1 }));
});

describe('bugs found by live testing (2026-10-22)', () => {
  it('accessories are never the same product', () => {
    expect(match('iphone 15 128gb', 'Gripp 2In1 Focal Camera Lens Protector for Iphone 15 & Iphone 15 Plus').match).toBe('different');
    expect(match('iphone 15 128gb', 'Apple 100 cm (1 m) Type-C to Type-C Charging Cable, compatible with iPhone 15').match).toBe('different');
    expect(match('iphone 15 128gb', 'Spigen Ultra Hybrid iPhone 15 Case, Crystal Clear').match).toBe('different');
    expect(match('iphone 15 128gb', 'Apple iPhone 15 (128 GB) - Black').match).toBe('exact');
    expect(match('iphone 15 128gb', 'Apple iPhone 15 (128 GB) - Black').why?.accessory).toBeUndefined();
  });
  it('products whose names contain accessory words still match', () => {
    expect(match('apple watch series 9 45mm', 'APPLE Watch Series 9 GPS 45mm Midnight Aluminium Case with Midnight Sport Band - M/L').match).toBe('exact');
    expect(match('boat airdopes 141', 'boAt Airdopes 141 TWS Earbuds with 42H Playtime, Charging Case').match).toBe('exact');
    expect(match('samsung galaxy s24', 'Samsung Galaxy S24 5G (Onyx Black, 8GB, 256GB) without charger').match).toBe('exact');
    expect(match('iphone 15 case', 'Spigen Ultra Hybrid iPhone 15 Case').match).toBe('exact');
  });
  it("brands with apostrophes match (Levi's)", () => {
    expect(match('levis 511 jeans', "Levi's Men's 511 Slim Fit Mid Rise Jeans").match).toBe('exact');
    expect(match('ponds light moisturiser', "POND'S Light Moisturiser 75 ml").match).toBe('exact');
  });
  it('litre / L / Ltr are the same size', () => {
    const l = match('prestige popular svachh 5 litre pressure cooker', 'Prestige Popular Svachh 5 L Pressure Cooker with Outer Lid');
    expect(l.match).toBe('exact');
    expect(l.why?.size).toBe('same');
  });
  it('a listing that does not show its size is not "same product"', () => {
    const l = match('minimalist niacinamide 10 serum 30ml', 'Minimalist Niacinamide 10 Face Serum');
    expect(l.match).toBe('similar');
    expect(l.why?.size).toBe('unknown');
  });
  it('variants are not the same product', () => {
    expect(match('tata salt 1kg', 'TATA SALT Lite, 1 kg').match).toBe('similar');
    expect(match('tata salt 1kg', 'TATA SALT Lite, 1 kg').why?.variant).toBe('lite');
    expect(match('tata salt 1kg', 'Tata Salt Pink Salt 1 kg').match).toBe('similar');
    expect(match('tata salt 1kg', 'Tata TAT01 Himalayan Pink Salt Grinder, 1 kg').match).toBe('similar');
    expect(match('tata salt 1kg', 'Tata Salt, Vacuum Evaporated Iodised Salt, 1 kg').match).toBe('exact');
    expect(match('iphone 15 128gb', 'Apple iPhone 15 Plus (128 GB) - Blue').match).toBe('similar');
    expect(match('samsung galaxy s24', 'Samsung Galaxy S24 FE 5G AI Smartphone').match).toBe('similar');
  });
  it('brand + one common word is a different product', () => {
    expect(match('prestige popular svachh 5 litre pressure cooker', 'Prestige Delight PRWO 1.5 Litre Electric Rice Cooker').match).toBe('different');
    expect(match('lakme sunscreen spf 50', 'Lakme Sun Expert Ultra Matte SPF 50 Lotion').match).toBe('similar');
  });
  it('another brand is a different product', () => {
    expect(match('Minimalist Niacinamide 10% + Zinc Serum - 30 ml', 'BEETL SKIN 10% Niacinamide + Zinc Face Serum for Acne Marks, 30 ml', 'product').match).toBe('different');
  });
  it('home appliance variants', () => {
    expect(match('prestige popular svachh 5 litre pressure cooker', 'Prestige Popular Plus Svachh 5 L Pressure Cooker').why?.variant).toBe('plus');
  });
  it('explains the match', () => {
    const l = match('boat airdopes 141', 'boAt Airdopes 141 TWS Earbuds');
    expect(l.why).toMatchObject({ found: ['boat', 'airdopes', '141'], missing: [], size: 'none' });
  });
});

describe('detectCategories (weak words)', () => {
  it.each([
    ['titan analog watch', ['fashion']],
    ['asics gel kayano 32 running shoes', ['fashion']],
    ['prestige pressure cooker 5 litre', ['home']],
    ['lakme gel', ['beauty']],
  ])('%s → %j', (q, c) => expect(detectCategories(q).sort()).toEqual([...c].sort()));
  it('a bare "watch" checks both fashion and electronics sites', () => {
    expect(detectCategories('watch for men').sort()).toEqual(['electronics', 'fashion']);
  });
  it('smartwatch is electronics', () => expect(detectCategories('noise smartwatch')).toEqual(['electronics']));
});

describe('pickBest (stock and sanity)', () => {
  const ref = makeReference('boat airdopes 141', 'query');
  const l = (price: number, extra: Partial<Listing> = {}): Listing => ({ site: 's', title: 'boAt Airdopes 141 TWS', price, url: `u${price}`, ...extra });
  it('in-stock beats a cheaper out-of-stock listing', () => {
    expect(pickBest(scoreListings(ref, [l(899, { inStock: false }), l(999)]))?.price).toBe(999);
  });
  it('shows an out-of-stock listing when nothing is in stock', () => {
    expect(pickBest(scoreListings(ref, [l(899, { inStock: false })]))?.inStock).toBe(false);
  });
  it('at the same price, the listing in the searched colour wins', () => {
    const r = makeReference('IQOO 15R 5G (Triumph Silver, 256 GB), 8 GB RAM', 'product');
    const t = (c: string): Listing => ({ site: 's', title: `IQOO 15R 5G 256 GB, 8 GB RAM, ${c}, Mobile Phone`, price: 53999, url: c });
    expect(pickBest(scoreListings(r, [t('Dark Knight'), t('Triumph Silver')]), r)?.url).toBe('Triumph Silver');
  });
  it('the searched product out of stock beats another model in stock', () => {
    const other = l(799, { title: 'boAt Airdopes 141 Pro TWS' });
    const best = pickBest(scoreListings(ref, [l(899, { inStock: false }), other]));
    expect(best?.title).toBe('boAt Airdopes 141 TWS');
    expect(best?.inStock).toBe(false);
  });
  it('ignores one "same product" far cheaper than the rest', () => {
    expect(pickBest(scoreListings(ref, [l(99), l(999), l(1049), l(1099)]))?.price).toBe(999);
  });
});

describe('condenseTitle: real Flipkart titles (Dec 2026)', () => {
  it('keeps the product noun and drops specs', () => {
    expect(condenseTitle('TechBlaze 80 W SuperVOOC 7.3 A Wall Charger for Mobile with Detachable Cable, White')).toBe('techblaze 80w supervooc wall charger');
    expect(condenseTitle('LINENWALAS 71 cm (2 ft) Kitchen Sink Polyester Blackout Curtain (Pack Of 2), Gold')).toBe('linenwalas kitchen sink polyester blackout curtain');
    // "Wi-fi" isn't a stray "fi"; "Compatible" isn't the product noun
    expect(condenseTitle('Cosmic Byte Blitz Wireless + Wired Controller Wi-fi Gamepad, Black, For PC, Android, iOS')).not.toMatch(/\bfi\b/);
    expect(condenseTitle('malani king mk220 128 GB Pen Drive Compatible with Audio Player, Desktop Computer')).not.toMatch(/compatible/);
    expect(condenseTitle('Gustora Tomato I Rich & Smooth I No Artificial Color Sauces & Ketchup, 1 kg')).toBe('gustora tomato 1kg');
  });
});

describe('appliances: another capacity is another model', () => {
  const ref = makeReference('samsung 28 l convection microwave', 'query');
  const l = (title: string, price: number): Listing => ({ site: 's', title, price, url: `u${price}` });
  it('labels a 21 L microwave similar, not "other size"', () => {
    expect(scoreListings(ref, [l('Samsung 21 L Convection Microwave Oven', 9990)])[0].match).toBe('similar');
  });
  it('among look-alikes, picks the searched capacity over a cheaper other one', () => {
    const list = scoreListings(ref, [l('Samsung 21 L Convection Microwave Oven', 9990), l('Samsung 28 L Curd Making Convection Microwave Oven', 13230)]);
    expect(pickBest(list, ref)?.price).toBe(13230);
  });
});

describe('lab run 10 mistakes', () => {
  const m = (q: string, title: string) => scoreListings(makeReference(q, 'query'), [{ site: 's', title, price: 1, url: 'u' }])[0].match;
  it.each([
    ['xbox series x', 'NINTENDO Switch OLED Gaming Console, White, Loved by Fans, of PlayStation PS5 PRO,PS4,Xbox Series,Steam Deck Oled', 'different'],
    ['philips hl7756 mixer grinder', 'PHILIPS HL7756 Mixer Juicer Jar', 'different'],
    ['xiaomi 43 inch fhd smart tv', 'Xiaomi 109.22 cm (43 inch) FHD Google TV, L43MB-AFIN', 'exact'],
    ['lenovo tab m11', 'Lenovo M11 27.94 cm (11 inch) Wi-Fi Tablet, 8 GB RAM, 128 GB, Seafoam Green, ZAD', 'exact'],
    ['honeywell air touch v1', 'Honeywell Touch V1 Air Purifier', 'exact'],
    // Run 14 shard 0 (Croma, Netmeds).
    ['lenovo ideapad slim 3 i5 13th gen', 'Lenovo IdeaPad Slim 3 15IRH10 Intel Core i5 13th Gen Thin & Light Laptop (8GB, 512GB SSD, Windows 11 Home)', 'exact'],
    ['sony wh-1000xm6', 'SONY 1000X Series WH-1000XM6 Bluetooth Headphone with Mic (Adaptive Noise Cancellation, Over Ear, Black)', 'exact'],
    ['gopro hero 13 black', 'GoPro Hero13 5.3K and 27MP 240 FPS Waterproof Action Camera with Voice Control (Black)', 'exact'],
    ['ifb 20 l convection microwave', 'IFB 20L Convection Microwave Oven with 71 Autocook Menus (20BC4, Black)', 'exact'],
    ['symphony diet 3d 30i cooler', 'Symphony Diet 3D 30i 30 Litres Personal Air Cooler with Magnetic Remote (SMPS Technology, Black)', 'exact'],
    ['fogg scent intensio', 'Fogg Scent Eau De Parfum - Intensio 100 ml', 'exact'],
    ['crucial p3 1tb nvme', 'Crucial CT1000P3SSD8 1000 GB Desktop, Laptop Black PCIe NVMe Internal Solid State Drive (SSD) (P3 PCIe 3.0 NVMe M.2 2280), Interface: PCIe NVMe, Form Factor: M.2', 'exact'],
    ['sennheiser momentum 4', 'SENNHEISER MOMENTUM True Wireless 4 700367 TWS Earbuds with Adaptive Noise Cancellation', 'similar'],
    ['faber castell colour pencils 24', 'Faber-Castell BLACK EDITION COLOUR PENCILS (ID) - 24', 'similar'],
    ['accu-chek instant glucometer', 'ACCU-CHEK Instant S Meter Glucometer, White', 'similar'],
    ['hp 680 ink cartridge', 'HP 680 X4E78AA Ink Cartridge, Black & Tri-color', 'different'],
    ['bajaj gx 1 mixer grinder', 'BAJAJ GX 1 500 W Juicer Mixer Grinder, GX 1 Black (410569) | 3 Jars | Black', 'exact'],
    ['canon eos r50', 'Canon EOS R50 V Mirrorless Camera Body with RF-S14-30mm Lens, Black', 'similar'],
    ['bblunt shampoo', 'BBLUNT 5 Minute Shampoo Hair Colour - 03 Chocolate Dark Brown', 'different'],
    // Run 16 (grocery with a location): marketing names, spellings and the lines that are other products.
    ['aashirvaad shudh chakki atta 5 kg', 'AASHIRVAAD Superior MP Atta, 5 kg', 'exact'],
    ['aashirvaad shudh chakki atta 5 kg', 'Aashirvaad Atta/Godihittu - Whole Wheat, 5 kg', 'exact'],
    ['aashirvaad shudh chakki atta 5 kg', 'Aashirvaad Chakki Khapli Atta, 5 kg', 'similar'],
    ['id fresh idli dosa batter 1 kg', 'iD Fresh Idly Dosa Batter 1 kg', 'exact'],
    ['amul dark chocolate 150 g', 'Amul Sugar Free Dark Chocolate Bar, 150 g', 'similar'],
    ['amul kool kesar 180 ml', 'Amul Kool Sugar Free Drink - Kesar Flavour, 180 ml', 'similar'],
    ['digene gel 200 ml', 'Digene | Acidity & Gas Relief | Mixed Fruit | Sugar Free | Antacid Gel 200 Ml, 200 ml Gel', 'exact'],
    ['dabur honey 500 g', 'Dabur Organic Honey| Convenient Pack | Ideal for Everyday Use, 500 ml', 'similar'],
    ['dabur honey 500 g', 'Dabur Honey - 100% Pure, 500 g', 'exact'],
    ['patanjali honey 1 kg', 'PATANJALI Pure Honey, No Sugar Added, Unprocessed and Organic Honey, Shahed, 1 kg', 'exact'],
    ['lion dates 500 g', 'LION Dry Dates, 1 x 500 g', 'similar'],
    ['society tea 1 kg', 'Society Masala Instant Tea Pouch, 1 kg', 'similar'],
    ['himalaya gentle baby wipes 72', 'HIMALAYA Soft & Gentle Baby Wipes - 72 Wipes (Buy 3 Get 1 Free - 288 wipes), 4 Wipes', 'size'],
    ['himalaya gentle baby wipes 72', 'Himalaya Soft & Gentle Baby Wipes, 72 pcs', 'exact'],
    // Words that only describe the plain product, and pet treats.
    ["chings schezwan chutney 250 g", "Ching's Secret Schezwan Chutney, 250 g", 'exact'],
    ['veeba eggless mayonnaise 250 g', 'Veeba Eggless Veg Mayonnaise, 250 g', 'exact'],
    ['amul masti dahi 400 g', 'Amul Masti Dahi Plain Curd, 400 g', 'exact'],
    ['amul taaza toned milk 1 l', 'Amul Taaza Homogenised Toned Milk, 1 L', 'exact'],
    ['bru gold coffee 100 g', 'BRU Gold Pure Coffee Freeze Dried, 100 g', 'exact'],
    ['knorr hot and sour soup 41 g', 'Knorr Hot & Sour Vegetable Soup Powder, 41 g', 'exact'],
    ['quaker oats 1 kg', 'Quaker Rolled Oats, 1 kg', 'similar'],
    ['nike air jordan 1 mid', 'Nike Men Air Jordan 1 Low Black Casual Sneaker', 'different'],
    ["Nike Women's Air Jordan 1 Mid Sneakers", "Nike Women's Air Jordan 1 Low White Sneaker", 'similar'],
    ['purepet dog food', 'Purepet Veg Biscuits For Dogs Dry Adult, New Born, Senior, Young Dog Food Vegetable 1 kg', 'similar'],
    ['drools adult dog food 3 kg', 'Drools (3kg with 300g bone) Adult Chicken, Egg 3.3 kg Dry Adult Dog Food', 'exact'],
    ['davidoff coffee', 'Davidoff Rich Aroma Strong Coffee Candy | Chewy Toffee Coffee Beans, 50 g', 'different'],
    ['biotique papaya scrub', 'BIOTIQUE PAPAYA SCRUB 50GM + COCONUT CREAM 50GM, 2 Items in the set', 'different'],
    ['pringles original', 'Pringles Potato Chips Pizza Flavor Pack of 4, 4 x 102 g', 'similar'],
    ['boost 500 g', 'Gytree Total Menopause Support Daily Nutrition Boost Protien Powder - Cafe Mocha, 500g', 'different'],
    ['boat airdopes 141', 'boAt Airdopes 141 Gen 2, 4 Mics ENx Tech,48H Battery', 'similar'],
    ['jiofi', 'JioFi BI-Jio2600 2600 mAh Rechargable Lithium-ion (Li-Ion) Router Battery Compatible with JMR-540', 'different'],
    ['jbl tune 520bt', 'JBL Tune 520 BT 57Hr Playtime, Pure Bass, Multi Connect Bluetooth Headset', 'exact'],
  ])('%s ← %s', (q, title, want) => expect(m(q, title)).toBe(want));
});

describe('baby, stationery and bike oil wording', () => {
  const m = (q: string, title: string) => scoreListings(makeReference(q, 'query'), [{ site: 's', title, price: 1, url: 'u' }])[0].match;
  it.each([
    ['pampers baby dry pants medium 76', 'Pampers Baby Dry Pants Diapers, Medium (M), 76 Count', 'exact'],
    ['pampers baby dry pants medium 76', 'Pampers Baby Dry Pants Diapers, Large (L), 76 Count', 'similar'],
    ["Little's Comfy Baby Pant Diapers - L, 60 Pieces", "Little's Premium Comfy Baby Pants (M) 32's", 'different'],
    ['huggies wonder pants xl', 'Huggies Wonder Pants Extra Large (XL) Size Diapers, 56 count', 'exact'],
    ['reynolds 045 fine carbure pen pack of 10', 'Reynolds 045 FINE CARBURE Ball Pen (Pack of 10, Blue)', 'exact'],
    ['castrol power1 20w-40 1 l', 'Castrol POWER1 4T 20W-40 API SL Synthetic Engine Oil for Bikes (1L)', 'exact'],
    ['motul 7100 4t 10w50 1 l', 'Motul 7100 4T 20W-50 Fully Synthetic Engine Oil (1 L)', 'different'],
    ['casio fx-82ms calculator', 'Casio FX-82MS 2nd Gen Non-Programmable Scientific Calculator', 'exact'],
    ['neutrogena ultra sheer sunscreen', 'Neutrogena Ultra Sheer Mineral Sunscreen Lotion SPF 70', 'similar'],
    ['ariel matic front load 2 kg', 'Ariel Matic Liquid Detergent Front Load 2 L', 'similar'],
    ['ariel matic front load 2 kg', 'Ariel Matic Front Load Detergent Powder 2 kg', 'exact'],
    ['maggi masala noodles 12 pack', 'MAGGI 2-Minute Masala Instant Noodles, 70g (Pack of 12)', 'exact'],
    ['maggi masala noodles 12 pack', 'MAGGI 2-Minute Masala Instant Noodles, 70g (Pack of 4)', 'size'],
  ])('%s ← %s', (q, title, want) => expect(m(q, title)).toBe(want));
});

describe('kits and cases that are the product', () => {
  const m = (q: string, title: string) => scoreListings(makeReference(q, 'query'), [{ site: 's', title, price: 1, url: 'u' }])[0].match;
  it.each([
    ['bosch gsb 500 re', 'Bosch GSB 500 RE Professional Impact Drill Kit', 'similar'],
    ['lakme absolute foundation', 'Lakme Absolute Skin Care Kit Foundation + Primer', 'different'],
    ['play doh 10 pack', 'Play-Doh Modeling Compound 10-Pack Case of Colors', 'similar'],
    ['iphone 15', 'Spigen case of iPhone 15', 'different'],
    ['fevicol mr 50 g', 'Fevicol MR White Adhesive Glue 50g', 'exact'],
    ['hawkins contura 3 l', 'Hawkins Contura Pressure Cooker Safety Valve', 'different'],
    ['prestige induction cooktop pic 20', 'Prestige PIC 20.0 1200 W Induction Cooktop', 'exact'],
    ['atomberg renesa ceiling fan', 'atomberg Renesa 1200mm BLDC Ceiling Fan with Remote', 'exact'],
  ])('%s ← %s', (q, title, want) => expect(m(q, title)).toBe(want));
});

describe('baby products', () => {
  const m = (q: string, title: string) => scoreListings(makeReference(q, 'query'), [{ site: 's', title, price: 1, url: 'u' }])[0].match;
  it.each([
    ['pigeon feeding bottle 240 ml', 'Pigeon Feeding Bottle Nipple Pack of 2', 'different'],
    ['cerelac wheat apple 300 g', 'Nestle Cerelac Baby Cereal with Milk, Wheat Apple, From 6 Months, 300g', 'exact'],
    ['cerelac wheat apple 300 g', 'Nestle Cerelac Baby Cereal with Milk, Wheat Apple Cherry, 300g', 'similar'],
    ['nan pro 1 400 g', 'Nestle NAN PRO 1 Infant Formula Powder 400g', 'exact'],
    ['similac advance 1 400 g', 'Similac Advance Stage 2 Infant Formula 400 g', 'different'],
    ['mamypoko pants standard large 64', 'MamyPoko Pants Standard Diaper L 64 Pieces', 'exact'],
    ['mamypoko pants standard large 64', 'MamyPoko Pants Standard Diaper M 76 Pieces', 'different'],
    ['dabur lal tail 200 ml', 'Dabur Lal Tail Ayurvedic Baby Massage Oil 200 ml', 'exact'],
    ['johnsons shampoo', "Johnson's Baby Shampoo 200 ml", 'similar'],
  ])('%s ← %s', (q, title, want) => expect(m(q, title)).toBe(want));
});

describe('run 10: brands, supplies and appliances', () => {
  const m = (q: string, title: string) => scoreListings(makeReference(q, 'query'), [{ site: 's', title, price: 1, url: 'u' }])[0].match;
  it.each([
    // run 19
    ['tata sampann toor dal 1 kg', 'Tata Sampann Organic Unpolished Toor/Arhar Dal, 1 kg', 'similar'],
    ['tata sampann toor dal 1 kg', 'Tata Sampann Unpolished Yellow Toor/Arhar Dal, 1 kg', 'exact'],
    ['amul cheese slices 200 g', 'Amul Processed Cheese Slices, 200 g, 10 Units', 'exact'],
    ['rajdhani besan 1 kg', 'Rajdhani Besan Gram Flour, 1 kg', 'exact'],
    ['tata sampann besan 500 g', 'Tata Sampann Gram Flour/Fine Besan, 500 g', 'exact'],
    ['tata salt lite 1 kg', 'Tata Salt Lite 15% Low Sodium Iodised Salt, 1 kg', 'exact'],
    ['tata salt lite 1 kg', 'Tata super lite low sodium iodized salt 1 kg/ Iodized Salt', 'similar'],
    ['kelloggs corn flakes 475 g', "Kellogg's Original Corn Flakes Power Breakfast With 7 Vitamins, 475 g", 'exact'],
    ['gits gulab jamun mix 200 g', 'Gits Dessert Mix - Gulab Jamun, 200 g', 'exact'],
    ['cadbury bournvita 500 g', 'Bournvita Chocolate Nutrition Drink, 500 g', 'exact'],
    // model-code searches
    // run 23
    ['electrolux ebe4302cs', 'Electrolux 425 L Frost Free Double Door Bottom Mount 1 Star Refrigerator, Stainless Steel, EBE4302C-S', 'exact'],
    ['philips bhh885', 'Philips Hair Straightening Brush, Naturally Straight in 5 Mins, 5X Less Frizz, Advance Ionic Keratin Tech, BHH885', 'exact'],
    ['lg mc2146bl', 'LG 21 L Convection Microwave Oven, MC2146BL.DBKQILN ( Black )', 'exact'],
    ['lg l257cpz3', 'LG 630 L Frost Free Side By Side Door Refrigerator, GL-L257CPZ3.DPZZEBN ( Shiny Steel )', 'exact'],
    ['haier s800qt', 'Haier 139 cm (55 inch) QLED Ultra HD (4K) Smart Google TV, 55S800QT', 'exact'],
    ['sony sa-sw3', 'Sony SA-SW3 Additional Wireless Subwoofer 200W ( Black )', 'exact'],
    ['philips hl7756', 'PHILIPS HL7756 Mixer Juicer Jar', 'different'],
    // run 24
    ['hp 150 wired mouse', 'HP 150 Wired Mouse and Keyboard Wired USB Standard Laptop Keyboard Compatible with Desktop, Laptop, Mac 1600 DPI Mouse', 'different'],
    ['manforce 3 in 1 condoms 10', 'MANFORCE Chocolate Condom, Set of 3, 10 Sheets', 'similar'],
    ['band aid pack of 100', 'Medigrip Kids Band Aid (Pack of 100 Plasters) Adhesive Band Aid, Set of 10', 'similar'],
    ['hawkins futura hard anodised pressure cooker 3 l', 'Hawkins Futura (FP30) 3 L Inner Lid Pressure Cooker, Hard Anodized', 'exact'],
    ['the derma co 1 percent hyaluronic sunscreen 50 g', 'The Derma Co Sunscreen - SPF 50 PA++++ 1% Hyaluronic Sunscreen Aqua Ultra Light Gel with SPF 50 PA++++, 50 g', 'exact'],
    ['neutrogena ultra sheer sunscreen spf 50 88 ml', 'Neutrogena Ultra Sheer Sunblock SPF 50, 88 ml', 'exact'],
    // run 27 (grocery, Mumbai)
    ['akshayakalpa organic milk 1 l', 'Akshayakalpa Organic Plain Butter Milk, 180 ml', 'different'],
    ['tata sampann raisins', 'Tata Sampann Pure Raisins Seedless, Kishmish, 200 g', 'exact'],
    ['storia coconut water', 'Storia Tender Coconut Water, 1 L', 'exact'],
    // run 25
    ['hp fd0664tu', 'HP 15 (i5 14th Gen) Intel Core 5 120U - (16 GB/512 GB SSD/Windows 11 Home) 15-FD0664TU / 15-Fd0640TU Thin and Light Laptop, 15.6 Inch, Natural Silver', 'exact'],
    ['hitachi g312pcdiss', 'Hitachi SXL 1 Ton 3 Star Inverter Split AC, RAS.G312PCDISS1', 'exact'],
    ['samsung u9000h', 'Samsung 248.92 cm (98 inches), Crystal UHD 4K Samsung Vision AI Smart TV, Graphite Black, UA98U9000HUXXL', 'exact'],
    ['sony sa-rs8', 'Sony 2 Channel Wireless Rear Speaker, SA-RS8, Black', 'exact'],
    ['acer a114-45', 'Acer Aspire One Intel Celeron Dual Core N4500 - (12 GB/500 GB SSD/Windows 11 Home) A114-45 Thin and Light Laptop, 14 Inch', 'similar'],
    // a search by an accessory's own code
    ['anker a2636y21', 'Anker Powerport A2636Y21 35W Dual Port Wall Charger (White)', 'exact'],
    ['optisafe swtgopglsaa17', 'OptiSafe SWTGOPGLSAA17 Tempered Glass for SAMSUNG A17 (9H Surface Hardness)', 'exact'],
    ['samsung wd12fb8b94gb', 'Samsung WD12FB8B94GB Washing Machine Cover, Waterproof', 'different'],
    ['samsung wd12fb8b94gb', 'Washing Machine Cover for Samsung WD12FB8B94GB Front Load', 'different'],
    ['samsung ua43f5600fuxxl', 'Samsung 109 cm (43 inch) FHD Smart TV, UA43F5600FUXXL', 'exact'],
    ['asus k3605vc-rp412ws', 'ASUS VivoBook 16X Intel Core i5 13th Gen Windows 11 Home Laptop, K3605VC-RP412WS ( Indie Black )', 'exact'],
    ['acer a514-54h', 'Acer A514-54H UN.370SI.002 Standard Laptop (Intel Core Ultra 5 processor 125H/16 GB/512 GB SSD)', 'similar'],
    ['apple mw1k3hn', 'Apple MacBook Air M4 Chip With 10 Core CPU and 10 Core GPU Mac OS Laptop, 15.3 inch MW1K3HN/A', 'exact'],
    ['hitachi y518pcaisl', 'Hitachi 2025 Model 1.5 Ton 5 Star Split Inverter with Wi-fi AC, RAS.Y518PCAISL, White', 'exact'],
    ['lg usnq18tnxe', 'LG 1.5 Ton 3 Star AI Convertible 6 in 1 DUAL Inverter Split AC USNQ18TNXE.AMLG ( 1.5 Ton,3 Star )', 'exact'],
    ['preethi mg-235', 'Preethi Zodiac 2.0 MG-235 750W Juicer Mixer Grinder ( 4 Jars,Black/Blue )', 'exact'],
    ['havells gs6668', 'Havells GS6668 10-in-1 Rechargeable Cordless Grooming Kit for Beard, Hair, Body, Nose & Ear', 'exact'],
    ['samsung ua43f5600fuxxl', 'Wall Mount Bracket Compatible with Samsung UA43F5600FUXXL TV', 'different'],
    ['sony wh1000xm5', 'Geekria Replacement Ear Pads for Sony WH1000XM5 Headphones', 'different'],
    ['brother dcp-l2541dw', 'GPS Colour Your Dreams Brother DCP-L2541DW HL-L2321D GPS TN2365 Compatible 2 Toner', 'similar'],
    ['funfoods eggless mayonnaise', 'FUNFOODS by Dr. Oetker Veg Original Mayonnaise, 100 g', 'exact'],
    ['veeba mayonnaise 250 g', 'Veeba Eggless Veg Mayonnaise, 250 g', 'exact'],
    ['cadbury 5 star 40 g', 'Cadbury Celebrations Chocolate Gift Pack 60g & 5 Star Chocolate Bar, 40gx2 pack', 'different'],
    ['tata sampann besan 500 g', 'Tata Sampann Chana Dal Fine Besan, 0.5 kg', 'exact'],
    ['tata sampann chana dal 1 kg', 'Tata Sampann Chana Dal Fine Besan, 1 kg', 'different'],
    ['catch black pepper powder', 'Catch Black Pepper/Kali Mirch Powder(100g X 1), 100 g', 'exact'],
    ['fortune mustard oil 1 l', 'FORTUNE Premium Kachi Ghani Pure Mustard Oil, 1 L', 'exact'],
    ['patanjali cow ghee 1 l', 'PATANJALI Pure Danedar Cow Ghee Box, 1 L', 'exact'],
    ['lays magic masala 52 g', "Lay's India's Magic Masala Chips, 52 g", 'exact'],
    ['cosmic byte keyboard', 'Cosmic Byte CB-GK-43 Phantom TKL RGB Gasket Mechanical Keyboard Black', 'similar'],
    ['boat type c cable', 'Boat A320 Braided Skin USB to Type C 150cm Data Cable ( Black )', 'similar'],
    ['logitech g102', 'Logitech G102 Light Sync Gaming Mouse with Customizable RGB Lighting', 'exact'],
    ['vega trimmer', 'VEGA TurboOne Rechargeable Cord and Cordless Dry Trimmer for Beard with 40 Length Settings for Men', 'exact'],
    ['casio g-shock', 'CASIO GM-2100BB-1ADR G-SHOCK Black Ip Dial Resin Strap Digital Watch - For Men', 'exact'],
    ['lipton green tea', 'Lipton Honey, Lemon Green Tea Bags Box, 100 Bags', 'similar'],
    ['titan karishma watch', 'TITAN Karishma Brass Strap Analogue Watch-NU1650YM08', 'similar'],
    ['green soul gaming chair', 'GREEN SOUL Blade Ergonomic Gaming Chair', 'similar'],
    ['pigeon non stick cookware set', 'Pigeon Mio Gift Set Non-Stick Coated Cookware Set, Aluminium, 8 - Piece', 'similar'],
    ['cello water bottle 1 l', 'cello Crysta Pro 1000 Stainless Steel Leakproof Water Bottle 1000ml White & Green 1000 ml Stainless Steel', 'similar'],
    ['decathlon cycle', 'Decathlon Btwin - Unisex Odour Control Cycle Water Bottle 750ml', 'different'],
    ['woodland belt', 'WOODLAND Black Skating Monk - By Olive Belt Bag', 'different'],
    ['gillette mach3 cartridges 4 pieces', 'Mach3 Gillette Manual Shaving Razor and 4 Blades (Cartridge) Combo, Men, Pack of 1', 'different'],
    ['philips one blade', 'PHILIPS QP1924/20 OneBlade Razor for Women, Intimate Underarm, Body & Bikini', 'exact'],
    ['mochi heels', 'Mochi Embellished Thong-Strap Kitten Heels', 'exact'],
    ['baby car seat', 'BAYBEE Black Convertible Infant Car Seat for Baby with 3 Position Recline', 'exact'],
    ['alexa echo dot 5th gen', 'amazon Echo Dot (5th Gen) with Built-in Alexa Smart Wi-Fi Speaker (Ambient Sound)', 'exact'],
    ['nikon z50', 'NIKON Z50 II Mirrorless Camera Body with 16-50 Lens, Black', 'similar'],
    ['canon r6 mark ii', 'Canon EOS R6 Mark II Mirrorless Camera Body', 'exact'],
    ['fogg marco deodorant', 'FOGG Marco Deodorant with II Long Lasting Perfume Body Spray - For Men, 175 ml', 'exact'],
    ['pc jeweller', 'PC Chandra Jewellers Gemini Horoscope Pendant 14kt Yellow Gold Pendant', 'different'],
    ['pc jeweller', 'Pc Jeweller Cailin Tri-Toned Diamond & Pearl Pendant', 'exact'],
    ['boost 500 g', 'MOIZ XL HYDRO BOOST Cream 500gm', 'different'],
    ['boost 500 g', 'Baidyanath Asli Ayurved Chyawanprash Special Pack 500 Gm | Immunity Booster, 500g', 'different'],
    ['boost 500 g', 'Boost Nutrition Drink, 500 g', 'exact'],
    ['rasna', 'Jiva Ayurveda Rasna Saptak Kwath 150 gm', 'different'],
    ['accu-chek instant glucometer', 'Accu-Chek Instant | 25 Test Strips, 25 Glucometer Test Strips(s)', 'different'],
    ['accu-chek instant glucometer', 'Accu-Chek Instant Glucometer with Free 10 Test Strips', 'exact'],
    ['canon pg 47 cartridge', 'Canon PG-47 Ink Cartridge, Black', 'exact'],
    ['dyson v8', 'Dyson V8 Absolute Cord-Free Vacuum Cleaner, Yellow/Nickel', 'exact'],
    ['atomberg renesa ceiling fan', 'atomberg Renesa 5 Star 1200mm 3 Blade BLDC Motor Smart Ceiling Fan with Remote', 'exact'],
    ['hp smart tank 580', 'HP Smart Tank 580 AIO Wi-Fi Colour Wireless Solid Ink Printers with 1 Extra Black Ink Bottle', 'exact'],
    ['playstation 5 digital edition', 'SONY PlayStation 5 825GB SSD Digital Edition Slim Gaming Console (White)', 'similar'],
    ['gillette mach3 razor', 'GILLETTE Mach 3 Manual Shaving Razor Blades Cartridge', 'different'],
    ['oneplus pad go', 'ONEPLUS Pad Go 2 Wi-Fi Android Tablet (12.1 Inch, 8GB RAM)', 'similar'],
    ['whirlpool 7 kg top load', 'Whirlpool 7 kg Top Load, 6th Sense technology, 8 Wash Program', 'exact'],
    ['carrier 1.5 ton ac', 'Carrier 1.5 Ton 3 Star Inverter Split Air Conditioner, Xcel Edge GXI', 'exact'],
    ['dr morepen bp monitor', "Dr. Morepen Blood Pressure Monitor Fully Automatic (BP-14) 1's", 'exact'],
    ['apple airpods pro 2nd generation', 'Apple AirPods Pro 2nd Gen With MagSafe USB-C Charging Case ( White )', 'exact'],
    ['jio bharat b2', 'JioBharat B2 4G Keypad Phone with 6 Months FREE Recharge, Black, Locked for Jio Network', 'exact'],
    ['evofox elite x', 'EVOFOX Elite S Wired with Hall Effects Magnetic Joysticks', 'different'],
    ['xbox series x', 'Microsoft Xbox Series S 512 GB Console', 'different'],
    ['xbox series x', 'Microsoft Xbox Series X 1TB Console (Black)', 'exact'],
    ['dettol soap 3 x 125 g', 'Dettol Original Soap 3 x 125 g', 'exact'],
    ['ambrane wireless charger', 'Ambrane 10000 mAh 22.5 W Wireless With MagSafe Compact Pocket Size Power Bank', 'different'],
    ['accu-chek active strips', 'ACCU-CHEK Active Glucose Monitor with 10 Strips Glucometer, Black', 'different'],
    ['milo', 'De Maison Decor Milo Coffee Mug Green', 'different'],
    ['action shoes', 'Puma X-Cell Action Unisex Grey Sports Shoes (UK 3.5)', 'different'],
    ['action shoes', "Action Men's Black Derby Shoes", 'exact'],
    ['mac lipstick', 'GFSU - GO FOR SOMETHING UNIQUE Professional Lightweight Lipstick for Women (Mac Red), 4.8 g', 'different'],
    ['mac lipstick', 'M.A.C MACximal Matte Lipstick', 'exact'],
    ['mi robot vacuum mop 2', 'Mi Robot Vacuum-Mop P (STYTJ02YM) Robotic Floor Cleaner with 2 in 1 Mopping and Vacuum', 'different'],
    ['lloyd 2 ton ac', 'Lloyd 2 Ton 3 Star 6 in 1 Convertible Inverter Split AC GLS24I3GSCSC', 'exact'],
    ['mortein refill', 'Mortein Advanced Anti-Mosquito Racquet & Smart Machine + 45ml Refill Mosquito Vaporiser', 'different'],
    ['philips hl7756', 'PHILIPS HL7756 Dry Mixer Juicer Jar, 1 L', 'different'],
    ['spaces bedsheet', 'Urban Space Cotton King Fitted (Elastic) 200 TC Floral 1 Bedsheet with 2 Pillow Covers', 'different'],
    ['realme c63', 'realme C63 5G Charger in the Box (Forest Green, 128 GB), 4 GB RAM', 'exact'],
    ['woodland jacket', 'WOODLAND Full Sleeve Solid Men Jacket', 'exact'],
    ['crocs bayaband', 'Crocs Unisex Bayaband Black & White Back Strap Clogs', 'exact'],
    ['samsung s24 ultra tempered glass', '6D Tempered Glass Screen Protector For Samsung Galaxy S24 Ultra 5G ( Black )', 'exact'],
    ['oneplus nord ce4 lite', 'OnePlus Nord CE 4 Lite 5G Back Cover - Soft Silicon Protective Case - Blue', 'different'],
    ['tp-link tl-wn823n', 'TP-Link TL-WN823N 300Mbps Wireless N USB Adapter, Black', 'exact'],
    ['jockey boxer', 'JOCKEY Printed Men Blue Boxer Shorts', 'exact'],
    ['us polo assn shirt', 'U.S. POLO ASSN. Yellow Solid Polo T-Shirt', 'different'],
    ['us polo t shirt', 'U.S. POLO ASSN. Yellow Solid Polo T-Shirt', 'exact'],
    ['allen solly formal shirt', 'Allen Solly Men Solid Formal Yellow Shirt', 'exact'],
    ['spigen iphone 15 case', 'Spigen Liquid Air Apple iPhone 15 Back Cover, Blue, Thermoplastic Polyurethane', 'similar'],
    ['wrangler regular fit jeans', 'Wrangler Regular Men Black Jeans', 'exact'],
    ['puma hoodie', 'PUMA Men Full Sleeve Printed Hooded Sweatshirt', 'exact'],
    ['nike hoodie', 'Nike Sportswear Womens Hooded Jacket', 'different'],
    ['mdh kasuri methi', 'MDH Kasoori Methi, 50Gm, 50 g', 'exact'],
    ['sparx slippers', 'Sparx Men Flip Flops, Navy, White , 9', 'exact'],
    ['dolo 650', "Dolo 650 Tablet 15's", 'exact'],
    ['evion 400', "Evion 400 Capsule 20's", 'exact'],
    ['liv 52 tablets', "Himalaya Liv 52 Tablet 100's", 'exact'],
    ['liv 52 tablets', "Himalaya Liv 52 VET Tablet 60's", 'similar'],
    ['combiflam 20 tablets', 'Combiflam Strip Of 20 Tablets', 'exact'],
    ['becosules', "Becosules Z Capsule 20's", 'similar'],
    ['becosules', "Becosules Capsule 20's", 'exact'],
    ['aquaguard filter', 'Aquaguard Sure Delight 6L RO + UV Water Purifier with NanoPore 2X Filter Technology', 'different'],
    ['aquaguard filter', 'Aquaguard Filter Kit for RO Water Purifier', 'exact'],
    ['redmi note 15 pro 5g 8gb 256gb', 'REDMI Note 15 Pro + 5G (Carbon Black, 256 GB), 8 GB RAM', 'similar'],
    ['nintendo switch 2', 'Super Mario Galaxy + Super Mario Galaxy 2 Switch | Classic Adventure Collection | Best Value Nintendo Switch Games', 'different'],
    ['nintendo switch 2', 'NINTENDO Switch 2 Gaming Console| The Ultimate 3-in-1 Gaming Powerhouse| Next Version', 'exact'],
    ['sebamed baby wash 400 ml', 'SEBAMED Set of 2 Baby Lotion (400 ml) and Baby Wash Extra Soft (200 ml) Combo', 'different'],
    // Descriptions, not variants: "Travel Adapter", "Rust-Proof", "Multi-function … Ink Tank", "Air Cooler" is the cooler.
    ['samsung 25w adapter', 'Samsung 25W Travel Adapter ( White )', 'exact'],
    ['tp-link archer c6 router', 'TP-Link Archer C6 MU-MIMO Gigabit Wireless Router 2.4 GHz, 5 GHz 1200 Mbps Wifi Router', 'exact'],
    ['epson l3250 printer', 'Epson L3250 Multi-function WiFi Color Ink Tank Printer (Color Page Cost: 0.33 Rs', 'exact'],
    ['v-guard victo 15 l geyser', 'V-Guard Victo 15 L Storage Water Geyser Rust-Proof ABS Body | High Energy Efficiency', 'exact'],
    ['dyson purifier cool tp07', 'Dyson TP07 Cool Air Purifier ( Black Nickel )', 'exact'],
    ['prestige omega deluxe frying pan 24 cm', 'Prestige Omega Deluxe Fry Pan 24 cm diameter 1.7 L capacity, Aluminium, Non-stick', 'exact'],
    ['bajaj pmh 25 cooler', 'BAJAJ 24 L Room/Personal Air Cooler, White, PMH 25 DLX (480126)', 'exact'],
    ['lg 242 l refrigerator', 'LG 242 Litres 1 Star Frost Free Double Door Refrigerator with Multi Air Flow (GL-N292DDSY)', 'exact'],
    ['kent air purifier', 'Kent Water Purifier RO', 'different'],
    ['omron bp monitor arm', 'Omron HEM 6161 Wrist Blood Pressure Monitor', 'different'],
    ['samsung 25w adapter', 'Samsung 25 W Quick Charge 3 A Wall Charger for Mobile, Black', 'similar'], // a charger, not a phone accessory; 'wall' tells fans apart,
    ['coway airmega 150', 'Coway Airmega 150 (AP-1019C) 303 cmph CADR Covers 355 Sq Ft, Green True HEPA & Urethane Carbon Filter Air Purifier', 'exact'],
    ['coway airmega 150', 'Coway AP-1019C Replacement Filter for Airmega 150 Air Purifier', 'different'],
    ['canon eos r50 kit', 'Canon EOS R50 Mirrorless Camera Body with RF - S 18 - 45 mm f/4.5 - 6.3 IS STM, Black', 'exact'],
    ['canon eos r50 kit', 'Canon EOS R50 Mirrorless Camera Body Only, Black', 'different'],
    ['ps5 slim', 'Sony PlayStation 5 Slim Digital Edition Console', 'similar'],
    ['ps5 slim digital edition', 'Sony PlayStation 5 Slim Console (Disc Edition)', 'different'],
    ['samsung 1.5 ton 5 star inverter ac', 'Samsung 1.5 Ton 3 Star Bespoke AI Inverter Smart Split AC (2026 Model, WiFi, 5 Step Convertible, AR50H18D13H)', 'similar'],
    ['oppo reno 14 5g 12gb 256gb', 'Oppo Reno 14 5G 256 GB, 8 GB RAM, Forest Green, Mobile Phone', 'similar'],
    ['oppo reno 14 5g 12gb 256gb', 'Oppo Reno 14 5G 256 GB, 12 GB RAM, Forest Green, Mobile Phone', 'exact'],
    ['jio airfiber', 'Jio AX6000 Mesh WiFi 6 Device, Works with JioAirFiber Only, Jio True AI Mesh, Dual Band', 'different'],
    ['r for rabbit stroller', 'R for Rabbit Chocolate Ride Stroller Rainbow Pram', 'similar'],
    ['vicks vaporub 25 ml', 'Vicks Vaporub | Xtra Strong | Relief From Cold Cough | Headache & Body Pain 25 Ml', 'similar'],
    ['vicks vaporub 25 ml', 'Vicks Vaporub | Relief From Cold Cough | Headache & Body Pain 25 Ml', 'exact'],
    ['mi smart air purifier 4', 'Mijia by Xiaomi Air Purifier 4 Compact for Home & Bedroom, 230 m3/hr CADR', 'different'],
    ['qubo dash cam pro', 'Qubo Smart Dashcam Pro 4K| UHD+| ADAS| NightPulse Vision|GPS |2.8inch Display|1 Camera', 'exact'],
    ['cmf phone 2 pro 8gb 256gb', 'CMF by Nothing Phone 2 Pro (Orange, 256 GB), 8 GB RAM', 'exact'],
    ['infinix gt 30 pro 8gb 256gb', 'Infinix GT 30 Pro 5G+ (Dark Flare, 256 GB), 8 GB RAM', 'exact'],
    ['redmi note 15 pro', 'Redmi Note 15 Pro+ 5G', 'similar'],
    ['cerave hydrating cleanser 236 ml', 'CeraVe Hydrating Cleanser Non-Foaming Face Wash for Dry Skin (236 ml)', 'exact'],
    ['canon eos r50 kit', 'Canon EOS R50 Mirrorless Camera with RF-S 18-45mm IS STM and RF-S 55-210mm IS STM Kit', 'similar'],
    ['nikon z50 twin lens kit', 'Nikon Z50 Mirrorless Camera with 16-50mm and 50-250mm Lens', 'exact'],
    ['yonex nanoray badminton racket', 'YONEX Nanoray Light 18 I Black Strung Badminton Racquet Pack of: 1, 77 g', 'exact'],
    ['van heusen innerwear trunk', 'VAN HEUSEN Colour Fresh And Solid Solid Men Trunk', 'exact'],
    ['van heusen innerwear', 'Van Heusen Men Slim Fit Formal Shirt', 'different'],
    ['iphone 15 cover', 'Spigen Cover for iPhone 15', 'exact'],
    ['kent ro water purifier grand plus', 'KENT Grand Plus-Black RO Water Purifier 111099B 20 L RO + In-Tank UV + UF + TDS', 'exact'],
    ['protinex original 250 g', 'Protinex Powder - Rich Chocolate Flavour 200 gm (Refill Pack)', 'similar'],
    ['lego classic', 'LEGO Classic Creative Space Planets Kit 11037 ( 450 Pieces), Multicolor', 'exact'],
    ['neurobion forte', 'Neurobion Forte RF Injection 2ml', 'similar'],
    ['redmi pad 2', 'Redmi Pad 2 Wi-Fi+4G Android Tablet (11 Inch, 4GB RAM, 128GB ROM, Sky Blue)', 'exact'],
    ['havells ceiling fan 1200 mm', 'Reo by Havells Vaayu with 2 Year Warranty Energy Saving 1200 mm Ceiling Fan, 1 Star', 'exact'],
    ['racold geyser 15 l', 'Racold BUONO NXG 15V 2KW WH 15 L Storage Water Geyser | 5 Star BEE Energy Rating', 'exact'],
    ['orient electric fan', 'Orient Electric Orient Glint Fan Heater 2000 W', 'different'],
    ['philips one blade', 'PHILIPS OneBlade Intimate Trimmer for Woman', 'similar'],
    ['amul ghee 1 l', 'Amul Cow Ghee 1 L', 'similar'],
    ['goldmedal extension cord', 'Goldmedal Twister 16A 3-Pin Universal Socket 3.5-Meter Cable Extension Cord 3  Socket Extension Board', 'exact'],
    ['ambrane 10000mah power bank', 'ambrane Neos 11 10000 mAh 12.5W Fast Charging Power Bank (1 Type C & 1 Micro USB Ports)', 'exact'],
    ['syska led bulb 9 w', 'Syska 9 W Basic Standard B22 LED Bulb, White, Pack of 20', 'size'],
    ['faber castell connector pens 25', 'FABER-CASTELL 25 Connector Pens, Set of 25, Asssorted', 'exact'],
    ['car vacuum cleaner', 'Velixo 7 PCS Car Cleaning Kit with Mini Vacuum 7PCS cck Vehicle Interior Cleaner', 'similar'],
    ['logitech g29', 'logitech G29 Driving Force Wired Controller for Playstation 4, Playstation 5, Windows, Mac', 'exact'],
    ['ps5', 'Sony DualSense Wireless Controller for PS5', 'different'],
    ['listerine cool mint', 'Listerine Coolmint Mouthwash 250 ml', 'exact'],
    ['dabur chyawanprash 500 g', 'Dabur Chyawanprash Awaleha 500 gm', 'exact'],
  ])('%s ← %s', (q, title, want) => expect(m(q, title)).toBe(want));
});

describe('run 13: shared products', () => {
  const lab = (ref: string, title: string) => {
    const r = makeReference(ref, 'product');
    const s = match(ref, title, 'product');
    return label(r, s.score, s.why!);
  };
  it.each([
    ['Skechers Women Go Walk 6 Walking Shoes', "Skechers Men's GO WALK 6 - AVALO 2. Grey Running Shoes", 'similar'],
    // run 26
    ['HP GT52 Original Ink Bottle, Cyan', 'HP GT52 for HP 315, 316, 319, 416,500, 515, 525, 516, 530, 580, 585 Yellow Ink Bottle', 'similar'],
    ['Sebamed Baby Wash Extra Soft', 'Sebamed Baby Cream Extra Soft|pH 5.5|Ideal for very Dry Skin, 200 ml', 'similar'],
    ['LISTERINE Mouthwash - Coolmint, 500 ml', 'Listerine Original Mouthwash, 500ml', 'similar'],
    ['LISTERINE Mouthwash - Coolmint, 500 ml', 'Listerine Coolmint Mouthwash 500 ml', 'exact'],
    ['Crompton High Speed Torpedo 400 mm Table Fan ( Black )', 'Crompton ?Torpedo | High Speed | Economy with 2 Year Warranty Ultra High Speed 400 mm Pedestal Fan, 1 Star | Black | Pack of 1', 'similar'],
    ['Mother Sparsh 99 % Pure Water Unscented Baby Wipes 72 Pcs', 'Mother Sparsh 99% Pure Water (Unscented) Baby Wipes I 72 Pcs/Pack - Pack Of 3, 3 Wipes(s)', 'size'],
    ['HP GT52 Original Ink Bottle, Cyan', 'HP GT52 for GT5810/GT5820/Ink Tank-310, 410 Series Cyan Ink Bottle', 'exact'],
    ['PARK AVENUE Good Morning | Grooming Kit for Men|, 7 Items in the set', 'Park Avenue Good Morning Body Spray 150 ml', 'similar'],
    ['PARK AVENUE Good Morning | Grooming Kit for Men|, 7 Items in the set', 'Park Avenue Good Morning Grooming Kit for Men (7 Items)', 'exact'],
    ['Muscleblaze Chocolate Peanut Butter | Creamy | High Protein | No Trans Fat | Energy Booster', 'MuscleBlaze Chocolate Peanut Butter - Crunchy 750 gm', 'similar'],
    ['Accu-Chek Instant | 50 Test Strips', "Accu-Chek Instant Blood Glucose Test Strips 100's", 'size'],
    // run 29
    ['HIMALAYA Gentle Baby Powder, 200 g', 'Himalaya Gentle Baby Wash - Paraben Free, No Tears Formula, 400 ml', 'similar'],
    ['Aptamil Premium | 1 Infant Formula | From Birth To 6 Months | Tin 400 Gm, 400g Oral Powder', 'Aptamil Premium Infant Formula  for Babies - Stage 2 (6-12 Months) 400 g (Refill Pack)', 'similar'],
    ['Aptamil Premium | 1 Infant Formula | From Birth To 6 Months | Tin 400 Gm, 400g Oral Powder', 'Aptamil Premium Infant Formula Stage 1 (0-6 Months) 400 g', 'exact'],
    ['Stayfree Secure Extra Large Sanitary Pads with Cottony Soft Cover - XL - Pack of 40, 40 Pcs', "Stayfree Secure Dry Cover with Wings Sanitary Pads (XL) 6's", 'similar'],
    ["Haldiram's Namkeen - Navratan Mix, 200 g", "Haldiram's All In One Namkeen, 3 x 200 g", 'similar'],
    ['Tata Sampann Pure Raisins Seedless, Kishmish, 200 g', 'Tata Sampann Seedless Black Raisins 200g | Naturally Sweet Kishmish', 'similar'],
    ['Tata Sampann Pure Raisins Seedless, Kishmish, 200 g', 'Tata Sampann Premium Kishmish / Raisins, 1 x 200 g', 'exact'],
    ['Nua Complete Comfort Sanitary Pads |Essentials Pack| Heavy Flow XL+, 30 pcs', 'Nua Complete Comfort Pads (3XL+,5XL,4L)With Disposal Covers| Zero Irritation Promise Sanitary Pad, Pack of 30', 'similar'],
    ['Whisper Choice Ultra Sanitary Pads - XL, For Heavy Flow, 40 pcs', 'Whisper Choice ultra xl Sanitary Pad, Pack of 40', 'exact'],
    ['Gillette Mach 3, Shaving Razor For Men, 1 Handle + 2 Extra Cartridges', 'Gillette Mach 3 Shaving Blades Pack Of 6, 6 Razor Blades(s)', 'different'],
    ['Gillette Mach 3, Shaving Razor For Men, 1 Handle + 2 Extra Cartridges', 'Gillette Mach3 Razor with 2 Cartridges', 'exact'],
    ['Optimum Nutrition Gold Standard 100% Whey Protein Powder - 2 lbs, with Micronised Creatine Whey Protein, 1.032 kg, Double Rich Chocolate', 'Optimum Nutrition (On) Gold Standard 100% Whey Protein Double Rich Chocolate Flavour 907Gm Powder, 907g Oral Powder', 'similar'],
    ['Optimum Nutrition Gold Standard 100% Whey Protein Powder - 2 lbs, with Micronised Creatine Whey Protein, 1.032 kg, Double Rich Chocolate', 'Optimum Nutrition Gold Standard 100% Whey Protein Powder with Micronised Creatine, 1.032 kg, Double Rich Chocolate', 'exact'],
    ['Samsung Kindsuit Case For Galaxy S25 Plus 5G ( Camel )', 'Samsung Galaxy S25 Kindsuit Mobile Case, Light Blue', 'similar'],
    ['Samsung Kindsuit Case For Galaxy S25 Ultra 5G ( Camel )', 'Samsung Galaxy S25 Ultra Kindsuit Mobile Case, Grey', 'exact'],
    ['BAJAJ MX40C 2000 Watts 210ml Steam Iron (Variable Steam Output, Blue)', 'BAJAJ MX40C 2000 W Steam Iron, Blue', 'exact'],
    ['VIP Fiesta Strolly55 360JBK Polypropylene Trolley Bag (4 Wheels, FIESIS55JBK, Black)', 'VIP ZORRO STROLLY 55 360° JBK Cabin Suitcase 4 Wheels - 22 inch', 'similar'],
    ['Titan Workwear Watch with Black Dial & Leather Strap', 'Titan Workwear With Date Silver Dial Silver Stainless Steel Strap Analog Watch  - For Women', 'similar'],
    ["Dabur Shilajit Double Gold Capsules 10's", 'Dabur Shilajit Gold | Premium Vitality | Ayurvedic Supplement for Men | 10 Capsules', 'similar'],
    ['PentaSure HP - High Protein for Lean Muscle Building - Whey Protein Whey Protein, 400 g, Chocolate', 'PentaSure Hp with Whey, Milk & Soy Protein, Flavour Powder Banana Vanilla - 400 gm', 'similar'],
    ["Sirona Disposable Period Panties (L - XL) 5's", 'Sirona Disposable Period Panties (XL-XXL) | 360° Leakproof & Rash-Free Protection for Heavy Flow, 5 pcs', 'similar'],
    ["L'Occitane Almond Supple Skin Oil Refill", "L'Occitane Almond Supple Skin Oil, 100 ml", 'similar'],
    ["L'Occitane Almond Supple Skin Oil Refill", "L'Occitane Almond Supple Skin Oil Refill, 100ml", 'exact'],
    ['hk vitals Glutathione Effervescent, Orange | L-Glutathione with Vitamin C, E, 15 Tablets', 'Hk Vitals Glutathione (Watermelon | 15 Effervescent Tablets) | L-Glutathione Tablets, 15 Effervescent Tablet(s)', 'similar'],
    ['JBL Partybox Encore Essential 100W Bluetooth Speaker ( Black )', 'JBL Partybox Encore Essential 2,AI Sound Boost, 15Hrs Playtime,Guitar & Mic Inputs 100 W Bluetooth Home Audio Speaker, Black', 'similar'],
    // run 22
    ['DELL Dell KB216, MS116 Combo Set Combo Set, Black', 'DELL KB216 Wired Keyboard with Multimedia Keys (Spill Resistant, Black)', 'similar'],
    ['Fast&Up Reload Instant Hydration And Energy Drink - 80 Effervescent Tablets -Orange Flavour, 80 Effervescent Tablet(s)', "Fast&Up Reload Hydration and Energy Effervescent Tablet - Orange Flavour 20's", 'size'],
    ['HITACHI Kaze Plus 1.5 Ton 3 Star Fixed Speed Window AC (Copper Condenser, RAW318HIDO)', 'Hitachi KAZE+ 1.5 Ton 3 Star Window AC (FS-RAW318HIDO)', 'exact'],
    ['Amazon Fire TV Stick HD', 'amazon Fire TV Stick HD Streaming Device with Alexa Voice Search (Dolby Atmos, Wi-Fi 6, Black)', 'exact'],
    // a full SKU code, with or without the region letters; "12/7 kg" is a 12 kg washer dryer
    ['SAMSUNG 12/7 kg 5 Star Wi-Fi Inverter Fully Automatic Front Load Washer Dryer (8 Series, WD12FB8B94GBTL, AI Control Display, Black)', 'Samsung 12 kg/7 kg Fully Automatic Front Loading Washing Machine, WD12FB8B94GB, Black', 'exact'],
    ['Samsung Bespoke AI 1.5 Ton 3 Star 5 in 1 Convertible Wifi Inverter Split AC AR50H18D13HNNA 2026 ( 1.5 Ton, 3 Star )', 'Samsung 1.5 Ton 3 Star Bespoke AI Inverter Smart Split AC (2026 Model, WiFi, Energy Saving, Voice Control, Powerful Cooling, Copper, Digital Inverter, 4 Way swing, 5 Step Convertible, AR50H18D13H)', 'exact'],
    ['Samsung Bespoke AI 1.5 Ton 3 Star 5 in 1 Convertible Wifi Inverter Split AC AR50H18D13HNNA 2026 ( 1.5 Ton, 3 Star )', 'Samsung 1.5 Ton 3 Star Bespoke AI Inverter Smart Split AC (2026 Model, WiFi, Energy Saving, Voice Control, Powerful Cooling, Copper, 4 Way swing, 5 Step Convertible, AR50H19D1XH)', 'different'],
    ['Apple Watch SE 3 GPS+Cellular with Navy Blue Sport Band - S/M (40mm Retina LTPO OLED Display, Midnight Aluminium Case)', 'Apple Watch SE 3 GPS+Cellular 44mm Aluminium Case with Navy Blue Sport Band - M/L, Navy Blue Strap, Medium/Large', 'similar'],
    ['Apple Watch SE 3 GPS+Cellular with Navy Blue Sport Band - S/M (40mm Retina LTPO OLED Display, Midnight Aluminium Case)', 'Apple Watch SE 3 2026 GPS + Cellular Aluminium Case with Navy Blue Sport Band S/M ( Midnight, 40 mm )', 'exact'],
    ['Calvin Klein Jeans Blue Cotton Slim Fit Jeans', 'Calvin Klein Jeans Men Slim Fit Shirt with Logo Embroidery', 'similar'],
    ['Calvin Klein Jeans Blue Cotton Slim Fit Jeans', 'Calvin Klein Jeans Men Slim Mid Rise Light Blue Jeans', 'exact'],
    ['Saregama Carvaan Premium Hindi - Portable Music Player with 5000 Preloaded Songs', 'SAREGAMA Carvaan Hindi - Portable Music Player with 5000 Preloaded Songs, FM/BT/AUX', 'similar'],
    ['Morphy Richards 60 Litre Oven Toaster Grill, 60 RCSS, Silver', 'Morphy Richards 60-Litre Oven Toaster Grill OTG 60RCSS LuxeChef, SILVER', 'similar'],
    ['V Guard Neo Crystal Stabilizer', 'V-Guard Neo Crystal Voltage Stabilizer ( Black )', 'exact'],
    ['COLORBAR Vegan Nail Lacquer - 162 Goddess', 'Colorbar Vegan Nail Lacquer-Ink - 8 ml', 'similar'],
    ['COLORBAR Vegan Nail Lacquer - 162 Goddess', 'Colorbar Vegan Nail Lacquer - 162 Goddess, 8 ml', 'exact'],
    ["Oral B Kids Extra Soft Rechargeable Toothbrush - Frozen (3+ Years) 1's", 'Oral-B Kids Toothbrush - Extra Soft (Pack of 3)', 'different'],
    ['Amazon Fire TV Stick HD', 'Amazon Fire TV Stick 4K with all-new Alexa Voice Remote (TV and app controls), Dolby Vision, Black', 'similar'],
    ['Amazon Fire TV Stick HD', 'Amazon Fire TV Stick HD with Alexa Voice Remote', 'exact'],
    ['Calvin Klein Jeans Blue Cotton Slim Fit Jeans', 'Calvin Klein CK One For Women & Men Eau De Toilette', 'different'],
    ['Zavya 925 Sterling Silver Pink Bloom Symphony Necklace for Women', 'Zavya 925 Sterling Silver ring', 'different'],
    // run 20
    ['MUSCLEBLAZE Biozyme Performance Whey Protein Powder, 25g Protein Per Scoop Whey Protein, 2 kg, Rich Chocolate', 'Muscleblaze Biozyme Performance Whey 25G Protein | 36G Sachet | Single Pack | Rich Chocolate, 36g Powder', 'size'],
    ['NIKON Z50 II Mirrorless Camera Body with 18-140mm, Black', 'Nikon Z50II Mirrorless Camera, Body Only', 'similar'],
    ['R for Rabbit Feather Diaper Pants for Baby, XSmall - Pack of 1 x 44, 44 Diapers Pant Diaper', 'R for Rabbit Caramello Diaper Bag - Black Grey', 'different'],
    ['R for Rabbit Feather Diaper Pants for Baby, XSmall - Pack of 1 x 44, 44 Diapers Pant Diaper', 'R for Rabbit First Feed Feeding Spoon - Red', 'different'],
    ["Sony Marvel's Wolverine For PS5", 'SONY PlayStation Plus: 90 Days Membership', 'different'],
    ['R for Rabbit Feather Diaper Pants for Baby, XSmall - Pack of 1 x 44, 44 Diapers Pant Diaper', 'R for Rabbit Snuggy Safari Baby Bedding - Pink', 'different'],
    ['Volini Joint Xpert | Gel | 20 Gm, Fast Relief', 'Volini Pain Relief Gel 20 g', 'similar'],
    ['Samsung Kindsuit Case For Galaxy S25 Ultra 5G ( Camel )', 'SAMSUNG Polycarbonate Back Cover for SAMSUNG Galaxy Z Flip7 (Kindsuit, Camel)', 'different'],
    ['Samsung Kindsuit Case For Galaxy S25 Ultra 5G ( Camel )', 'Samsung Kindsuit Case for Galaxy S25 Ultra, Camel', 'exact'],
    ['Decathlon Domyos - Home Kettlebell 4 Kg - Grey', 'Decathlon Domyos - Unisex Modularity Gym Resistant Bands', 'different'],
    ['Jack & Jones Light Blue Cotton Slim Fit Jeans', 'JACK & JONES Regular Men Dark Blue Jeans', 'similar'],
    ["Levi's Men's 511 Dark-Blue Slim Fit Mid Rise Jeans", "Levi's Men's 511 Dark-Blue Slim Fit Mid Rise Jeans", 'exact'],
    ['SleepyCat Orthopaedic Memory Foam Pillow for Better Shoulder and Neck Support, 1 Piece (Standard Size, 25x16 inches, White, Bamboo Fabric)', 'SleepyCat Memory Foam Orthopaedic Pillow Pack of 2 Solid Bamboo Fabric Standard Size (25x16 inches), White and Grey', 'size'],
    ['Butterfly Pestle 750W Mixer Grinder ( 4 Jars,Ink Blue )', 'Butterfly Pestle 750 W Mixer Grinder, Pestle 3 Jar 750WT | 3 Jars | Multicolor', 'similar'],
    ['WD My Passport 1 TB External Solid State Drive (SSD), Silver, Black', 'WD My Passport 1 TB Portable External Hard Drive (Black) (WDBYVG0010BBK-WESN)', 'similar'],
    ['WONDERCHEF Cube 1000 W Juicer Mixer Grinder, Cube | 4 Jars | Blue', 'Wonderchef Cube 1000W Mixer Grinder With 4 Jars', 'exact'],
    // run 18
    ['Simple Refreshing Facial Wash, 100% Soap-Free, Perfect for Sensitive Skin', 'Simple Kind To Skin Refreshing Facial Wash - 150 ml', 'exact'],
    ['Simple Refreshing Facial Wash, 100% Soap-Free, Perfect for Sensitive Skin', 'Simple Kind to Skin Refreshing Facial Wash, 150ml & Kind to Skin Moisturising Facial Wash Facewash, 150ml', 'different'],
    ['NEUTROGENA Hydroboost Hydrating Fluid SPF 50', 'Neutrogena Hydroboost Hydrating Fluid SPF 50 (50g) & Hydroboost Water Gel (15 g)', 'different'],
    ['CASIO B640WMR-5ADF Vintage Dial Rose Gold Stainless Steel Mesh Band Digital Watch', 'Casio Unisex-Adults Vintage B640WMR-5ADF Rose Gold Digital Dial Rose Gold Stainless Steel Mesh Band D216', 'exact'],
    ["L'Oréal Paris Collagen Lifter Shampoo 1000 ml", "L'Oréal Paris Collagen Lifter Volumizing Shampoo with Collagen Peptides, 1000ml", 'exact'],
    ['L\'Occitane Shea Butter Cream Hand Wash', 'L\'Occitane Shea Butter Hand Cream: Nourishes Very Dry Hands', 'similar'],
    ['Maybelline New York Colossal Kajal - Black', 'Maybelline New York Colossal Kajal, Eyeliner, and Mascara Set - Black (0.35g, 3g, 10.7ml)', 'different'],
    ['Pond\'s Bright Beauty Spot Less Glow Face Wash', 'Bright Beauty Spot-less Glow Face Wash With Vitamins, All Skin Types, 100g & Pond\'s Natural Glow Face Powder, BB Glow - 30G', 'different'],
    ['boAt Rockerz 550 Bluetooth Headset', 'boAt Rockerz 550 Bluetooth Headset with 50mm Drivers & boAt Signature Sound', 'exact'],
    ['L\'Oréal Paris Infallible Matte Resistance Liquid Lipstick, Lazy Sunday 150, 5 ml', 'L\'Oreal Paris Infallible Matte Resistance Liquid Lipstick - Nude 635, 5ml', 'similar'],
    ['Faces Canada Ultime Pro HD Intense Matte Lips + Primer - Tea Rose 10, 9HR Long Stay, 1.4g', 'FACES CANADA Ultime Pro HD Intense Matte Lips + Primer - Bloodmoon 20, 1.4g | 9HR Long Stay', 'similar'],
    ['L\'Oréal Paris Infallible 24H Tinted Foundation (4-5 Medium), 30 ml', 'L\'Oreal Paris Infallible 24H Tinted Serum Foundation, Dewy & Radiant Finish, 0.5-2 Very Light - 30ml', 'similar'],
    ['OAKLEY Men Polarized Grey Lens Round Sunglasses - 0OO944094400956', 'Oakley Men Polarized Lens Round Sunglasses - 0OO928', 'similar'],
    ['The Souled Store TSS Originals: Hear My Meow Women Oversized T-Shirt', 'The Souled Store Women TSS Originals: The Wanderer Oversized T-Shirt', 'similar'],
    ['Nike Men Free Metcon 7 Grey Training Shoes', 'Nike Men Free Metcon 7 Grey Training & Gym Shoes', 'exact'],
    ['Maybelline Colossal Bold Eyeliner', 'Maybelline NY Colossal Bold Eyeliner', 'exact'],
    ['SUGAR Stroke Of Genius Kohl', 'Sugar Cosmetics Stroke Of Genius Kohl', 'exact'],
    ['Mamaearth Onion Shampoo for Anti Hair Fall & Hair Growth with Onion Oil & Plant Keratin 250ml', 'MAMAEARTH Onion Hair Oil for Hair Regrowth & Hair Fall Control - 250 ml', 'similar'],
    ['CETAPHIL Moisturising Cream', 'Cetaphil Moisturising Lotion For 48-Hour Hydration Restores Moisture Barrier In 1 Week', 'similar'],
    ['Bella Vita Oud White Deo Parfum', 'BELLAVITA White Oud, Long Lasting , Unisex Eau de Parfum  -  20 ml, For Men & Women', 'similar'],
    ['AJMAL Wisal Dhahab Parfum Deodorant - 200 ml', 'Ajmal Wisal Dhahab Parfum Deo for Men - 200 ml', 'exact'],
    ['Clovia Women Full Coverage Non Padded Bra, Pink', 'Clovia Padded Non-Wired Full Coverage Bra', 'similar'],
    ['Clovia Women Full Coverage Non Padded Bra, Pink', 'Clovia Cotton Non-Padded Non-Wired Full Coverage Bra', 'exact'],
    ['OAKLEY Men Polarized Grey Lens Round Sunglasses - 0OO944094400956', 'Oakley Men Polarized Grey Lens Round Sunglasses - 0OO924292420552', 'similar'],
    ['AVAASA SET Women Floral Print Straight Kurta with Palazzos', 'Avaasa Floral Print, Embroidered Cotton Rayon Straight Kurta for Women Blue', 'similar'],
    ['Diwas by Manyavar Men Regular Fit Kurta with Mandarin Collar', 'Diwas By Manyavar Beige Regular Fit Kurta Set With Jacket', 'similar'],
    ['Jack & Jones Mid Blue Skinny Fit Jeans', 'JACK & JONES Regular Men Blue Jeans', 'similar'],
    ['Cetaphil Gentle Skin Cleanser Face Wash, 236 ml', 'Cetaphil Gentle Skin Cleanser For Normal, Dry Skin Hydrates And Softens, 236ml', 'exact'],
    // run 17
    ['Godrej Marvel 184 Litres 2 Star Direct Cool Single Door Refrigerator with Advanced Capillary Technology (52141501SD03859, Fossil Steel) (2026 Model)', 'Godrej 184 L Direct Cool Single Door 2 Star Refrigerator, Fossil Steel, RD EMARVEL 207B', 'exact'],
    ['HP M126a Laser Multi-function Monochrome USB Printer', 'HP LaserJet Pro MFP M126a All-in-One Mono Printer ( Black )', 'exact'],
    ['VEGA VHSH-38 VHSH-38 Hair Straightener, Green', 'Vega Diva-Glam Hair Straightener with Duo Care of Keratin & Argan Oil Ceramic Coated Plate, (VHSH-38)', 'exact'],
    ['Sony New Launch Ult Field 5 Bluetooth Wireless Speaker With Massive Bass (Black)', 'SONY ULT FIELD 5 Portable Bluetooth Speaker (IP66, IP67 Water Resistant, Party Connect, 2.0 Channel, Black)', 'exact'],
    ['Prestige Endura Pro 1000 W Juicer Mixer Grinder, Pro with Ball Bearing-Multi Functional food processing attachments Watts | 6 Jars | Black, Silver', 'Prestige Endura Pro 1000 Watt Food Processor with 7 Blades (Black)', 'similar'],
    ['2 Year - resQ Care Plan (RCP) Extended Warranty - Water Purifier (without Filter), from Rs.5000 to Rs.10000', '2 Year Extended Warranty for Smartwatch (Rs 1 - Rs 5000) Email Delivery', 'similar'],
    ['zebronics zeb transformer', 'Zebronics Transformer-M Wired Gaming Mouse, Black', 'similar'],
    ['LG 12 kg Front Loading Fully Automatic Washing Machine, FHD1207STB, Platinum Black', 'LG 12.0Kg Fully Automatic Front Load Washing Machine,  FX1412N5O ANBQEIL ( Onyx Black )', 'similar'],
    ['Samsung 138 cm (55 Inch) 4K QLED Smart LED TV (55Q7F)', 'Samsung OLED 4K Ultra HD Smart TV 2026, QA55S85HAELXL ( 55 inch )', 'similar'],
    ['Samsung 138 cm (55 Inch) 4K QLED Smart LED TV (55Q7F)', 'Samsung 138 cm (55 inch) QLED Ultra HD (4K) Smart Tizen TV QA55Q7FAAULXL', 'exact'],
    ['Samsung 138 cm (55 Inch) 4K QLED Smart LED TV (55Q7F)', 'Samsung 108 cm (43 inch) QLED Ultra HD (4K) Smart Tizen TV QA43Q7FAAULXL', 'size'],
    ['LG 109.22 cm (43 inch) 4K UHD Smart LED WebOS TV, Black, 43UA82006LA', 'LG 108 cm (43 inch) Ultra HD (4K) LED Smart WebOS TV with 4K Super Upscaling, 43UA83006LA', 'similar'],
    ['Hisense 139 cm (55 inch) 4K QLED TV (55Q6S)', 'Hisense 108 cm (43 inch) QLED Full HD Smart Google TV, 43E5S', 'similar'],
    ['Panasonic 1.5 Ton 3 Star Fixed Speed Window Air Conditioner, CW-LN183CM (2-Way Swing, Powerful Mode, 48 C Operation, PM0.1 Filter, 195-265V)', 'Panasonic 2026 Model 1.5 Ton 3 Star Window Fixed Speed AC, CW-LN183CM, White', 'exact'],
    ['Carrier 1.5 Ton 3 Star Inverter Split Air Conditioner, Xcel Edge GXI, CAI18CE3R36F0', 'CARRIER 2025 Model 1.5 Ton 3 Star Split Inverter AC, XCEL LUMO Gxi (19k) 1.5 Ton', 'similar'],
    ['LG 32L Convection Microwave Oven with Diet Fry (MC3286BLU, Black)', 'LG 32 L Convection Microwave Oven with Motorized Rotisserie, MC3286BLU', 'exact'],
    ['Zebronics Zeb-Sound Feast 400 Bluetooth Speaker ( Black )', 'ZEBRONICS Sound Feast 400, BTv5.0, 11h backup, TWS mode, AUX, mSD 60 W Bluetooth Speaker, Black, Mono Channel', 'exact'],
    ['ADIDAS Men Ultraboost 5 Running Shoes', 'adidas Women White ULTRABOOST 5 Running Shoes', 'similar'],
    ['Skechers ARCH FIT - TAKAR Sneakers For Men, Black , 7', 'SKECHERS Arch Fit - Brightest Day Sandals', 'different'],
    ['Axe Dark Temptation 3 In 1 Body, Face & Hair Wash For Men', "AXE Dark Temptation Men's Deodorant, 150ml", 'different'],
    ['Pigeon 1.5 Litres Electric Hot Kettle', 'Pigeon Kettle+Water Bottle Electric Kettle with Bottle, 1.5 L, Silver', 'different'],
    ['Pigeon 1.5 Litres Electric Hot Kettle', 'Pigeon Favourite Electric Kettle, 1.5 L, Silver, Black', 'similar'],
    // Run 13 shard 3: AC part numbers, flavours, a glucometer's strips, talc vs soap, newborn vs size S.
    ['DAIKIN 1.5 Ton 5 Star Inverter Split AC (Copper Condenser, Anti Microbial Filter, FTKM50TV)', 'Daikin Premium 1.5 Ton 5 Star Inverter Split AC (Copper Condenser, ATKM50XV, White)', 'similar'],
    ['Blue Star 1.5 Ton 5 Star Wifi Inverter Split AC, IE518QNURS ( 1.5 Ton, 5 Star )', 'Bluestar 1.5 Ton 5 Star Inverter Split Air Conditioner, IA518NXUS, White', 'similar'],
    ['Daikin 1 Ton 3 Star Inverter Split AC, FTKC35XV16WAA 2026 ( 1 Ton, 3 Star )', 'Daikin 2026 Model 1 Ton 3 Star Split Inverter AC, FTKC35XV16WAA, White', 'exact'],
    ["Digene Acidity & Gas Relief Tablets - Mint Flavour 15's", 'Digene Orange Flavour Strip Of 15 Tablets, 15 Tablet(s)', 'similar'],
    ['Optimum Nutrition (ON) Gold Standard 100% Whey Protein Powder - Double Rich Chocolate', 'Optimum Nutrition (On) Gold Standard 100% Whey Protein Vanilla Ice Cream Flavour Jar Of 907Gm Powder, 907g Oral Powder', 'similar'],
    ['Accu-Chek Instant Glucometer with Free 10 Test Strips', 'Accu-Chek Instant | 25 Test Strips, 25 Glucometer Test Strips(s)', 'different'],
    ['Dr. Morepen | Gluco One | Bg-03 | Blood Glucose 25 Test Strips, 25 Glucometer Test Strips(s)', 'Dr. Morepen BG-03 with 25 strips Glucometer, Black, Grey', 'similar'],
    ['NIVEA Fresh Pure Shower Gel', 'NIVEA MEN Body Wash, Cool Kick with Refreshing Icy MENthol, Shower Gel for Body, Face & Hair, 250 ml', 'similar'],
    ['NIVEA Fresh Pure Shower Gel', 'NIVEA Shower Gel, Fresh Pure, Body Wash, 250 ml', 'exact'],
    // Run 15 shards 0 and 3 (Croma, Netmeds, Reliance, PharmEasy): model names and codes, flavours, extra strong.
    ['Nothing Phone (3) (Black, 256 GB), 12 GB RAM', 'Nothing Phone (4a) Pro 5G 256 GB, 12 GB RAM, Silver, Mobile Phone', 'similar'],
    ['LG 4K Ultra HD Smart OLED evo TV, C5 ( 55 inch )', 'LG 139 cm (55 inches), OLED evo AI TV (G6) with alpha 11 Gen3 AI Processor 4K, VRR 165Hz', 'similar'],
    ['LG 32 L Convection Microwave, MJEN326SFW.DBKQILN ( Black )', 'LG 32 L Convection Microwave Oven with Motorized Rotisserie, MC3286BLU', 'similar'],
    ['LG 1.5 Ton 3 Star Split AC, US-Q18DNXE (Dual Inverter Compressor, Cools at 52 Degree C)', 'LG 6 in 1 Convertible 1.5 Ton 3 Star Inverter Split AC (2026 Model, Copper Condenser, AS-Q19XNXE.AMLG)', 'similar'],
    ['Haier 190 L 3 Star Single Door Refrigerator (HRD-2103BNSA-P, Nickel Steel)', 'Haier 190 Litres 3 Star Direct Cool Single Door Refrigerator (HRD-2103CBS-P, Brushline Silver)', 'exact'], // same model, another finish
    ['IFB 7.0Kg Fully Automatic Front Load Washing Machine, SERENA SXN 7012 CMS ( Rich Silver )', 'IFB 7 kg Fully Automatic Front Loading Washing Machine, Mocha, SERENA MBN 7012K', 'similar'],
    ['IFB 7.0Kg Fully Automatic Front Load Washing Machine, SERENA SXN 7012 CMS ( Rich Silver )', 'IFB 7 kg 5 Star with Steam Refresh program, 9 Swirl Wash, Eco Inverter, Powered by AI with Wifi Fully Automatic Front Load Washing Machine with In-built Heater Silver, SERENA SXN 7012/SERENA SXN 7012 CMS', 'exact'],
    ['IFB 8.0Kg Fully Automatic Front Load Washing Machine, Senator SXN 8012K ( Silver )', 'IFB 8 kg Fully Automatic Front Load Washing Machine Brown, MBN 8014K CMS', 'similar'],
    ['Glucon-D Instant Energy Powder - Nimbu Pani (Refill) 1 kg', 'Glucon-D Regular With 3 Benefits Of Energy | Recovery | And Immunity | Refill 1 Kg, 1kg Oral Powder', 'similar'],
    ['Vicks Vaporub | Xtra Strong |Relief From Cold Cough | Headache & Body Pain 50 Ml, 50ml Balm', 'Vicks Vaporub 50 ml', 'similar'],
    ['Vicks Vaporub | Xtra Strong | Relief From Cold Cough | Headache & Body Pain 25 Ml, 25ml Balm', 'Vicks Vaporub Xtra Strong 25 ml', 'exact'],
    ['Pedigree Adult Dry Dog Food | Chicken | Egg & Rice | 10 Kg | Contains 37 Essential Nutrients, 10kg Dry Pet Food', 'PEDIGREE Pedigree Adult Chicken and Vegetable 10kg Chicken, Vegetable 10 kg Dry Adult Dog Food', 'similar'],
    ["Johnson's Baby Powder 50 gm", "Johnson's Baby Soap - 50G, 50g Soap", 'different'],
    ['Pampers Premium Care with Wetness Indicator Pant Diapers - S, 70 Pieces', 'Pampers Premium Care New Baby Diapers - 70 Count, 70 Diaper(s)', 'similar'],
    ['Gillette Fusion 5, Shaving Razor for Men, With Back Blade for Beard Shaping, Men', 'Gillette Fusion 5 Manual Razor, 1 Razor Blades(s)', 'exact'],
    ['Dyson V8 Absolute Cordless Vacuum Cleaner, Yellow', 'Dyson V8 Absolute Cord-Free Vacuum Cleaner, Yellow/Nickel', 'exact'],
    ['SONY SRS-XB100 2.5W Portable Bluetooth Speaker (IP67 Waterproof, 1.0 Channel, Black)', 'Sony Bluetooth Speaker SRS-XB100/HZIN, Grey', 'exact'],
    ['Marshall Emberton II 20W Portable Bluetooth Speaker', 'Marshall Emberton II Bluetooth Speaker, Black and Steel', 'exact'],
    ['JBL Partybox Encore 2 with Mic, Wireless Bluetooth Party Speaker, AI Sound Boost, Dynamic Light Show, Upto 15Hrs Playtime, Replaceable Battery, Multi-Speaker Connection by Auracast, PartyBox App-Black', 'JBL PartyBox Encore 2 Wireless 100W Party Speaker ( Black )', 'exact'],
    ['HP Smart Tank 580 All in One Wi-Fi Inkjet Printer with Auto On-Off Technology (Low-on-Ink Sensors, Light Basalt)', 'HP Smart Tank 580 All-in-One Printer ( White Grey )', 'exact'],
    ['Philips OneBlade Trimmer QP1424/10 ( Black )', 'PHILIPS QP 1424/10 OneBlade GenZ Groomer & Styler | Suitable on Acne Prone Skin Fully Waterproof Trimmer, Black', 'exact'],
    ['BAJAJ Majesty DX 6 1000 Watts Dry Iron (German Coating Technology, White)', 'BAJAJ by Bajaj Electricals Majesty DX 6 1000 W Dry Iron, White', 'exact'],
    // Only a brand before the bracket: the rest still has to match.
    ['Optimum Nutrition (ON) 100% Whey Gold Standard Powder - Vanilla Ice Cream 2 lb', 'Optimum Nutrition (ON) L-Glutamine Powder - Unflavoured, 250 g', 'different'],
    ['Optimum Nutrition (ON) 100% Whey Gold Standard Powder - Vanilla Ice Cream 2 lb', 'Optimum Nutrition (ON) Gold Standard 100% Whey Protein Powder - Vanilla Ice Cream, 907 g', 'exact'],
    ['Optimum Nutrition (ON) 100% Whey Gold Standard Powder - Vanilla Ice Cream 2 lb', 'Optimum Nutrition Gold Standard 100% Whey Protein Powder Whey Protein, 907 g, Unflavoured', 'similar'],
    ['Optimum Nutrition (On) Gold Standard 100% Whey Protein Vanilla Ice Cream Flavour Jar Of 907Gm Powder', 'Optimum Nutrition Gold Standard - Primary Source Isolate 100% Whey Protein 2.27 kg, Vanilla Ice Cream', 'similar'],
    ['Inalsa 500 W Black/Silver Hand Blender, Robot Inox 500', 'Inalsa Black & Silver Stainless Steel Robot Inox Hand Blender Mixer', 'different'],
    ['Apple 20W ,USB-C Power Charging Adapter for iPhone, iPad & AirPods White', 'Apple 20 W Adapter, Type-C, Fast & Efficient Charging, Compatible with iPhone 17, iPhone 16, iPhone SE (2nd generation) & USB-C enabled devices, White', 'exact'],
    ['SONY ULT Field 1 Portable Bluetooth Speaker (IP67 Waterproof, Massive Bass, Black)', 'Sony ULT Field 1 Wireless Ultra Portable Bluetooth Compact Speaker with 12 hrs of Battery Life, IP67 Waterproof (SRS-ULT10) - Grey', 'exact'],
    ['Bose QuietComfort Earbuds Bluetooth, White Smoke, True Wireless', 'Bose New Quietcomfort Wireless Noise Cancelling Headphones| Bluetooth Over Ear Headphones', 'different'],
    ['Whirlpool 7 kg 5 Star Fully Automatic Top Load Washing Machine', 'Whirlpool 7 kg 5 Star with Ace Wash Station Semi Automatic Top Load Washing Machine', 'similar'],
    ['Hawkins Futura 22cm Tava (AT22), Black (AT22)', 'Hawkins Futura Tava (CIT22) Tawa 22 cm diameter, Cast Iron', 'similar'],
    // Run 13 shard 0: part numbers of the same shape, Wi-Fi vs SIM, a brand before the first "|", counts of condoms.
    ['Samsung 1.5 Ton 3 Star Inverter Split AC, AR60F19D13W (WindFree Cooling, 5 step Convertible Mode)', 'SAMSUNG 5 in 1 Convertible 1.5 Ton 3 Star Inverter Split Smart AC with Bespoke AI (Copper Condenser, AR50F19D1XH)', 'similar'],
    ['BLUESTAR Blue Star 1 Ton 3 Star 5 in 1 Convertible Inverter Split AC, IA311ZXU (AI Pro, 4 Way Swing, 100% Copper, 2026 Launch)', 'Blue Star N Series Convertible 1 Ton 3 Star Inverter Split AC with AI Pro (2025 Model, Copper Condenser, ID312NNU)', 'similar'],
    ['Samsung Galaxy Tab S10 FE 5G ( Gray, 8GB-128GB )', 'SAMSUNG Galaxy Tab S10 FE Wi-Fi Android Tablet with S Pen (10.9 Inch, 8GB RAM, 128GB ROM, Gray)', 'similar'],
    ['Samsung Galaxy Tab S10 FE 5G ( Gray, 8GB-128GB )', 'SAMSUNG Galaxy Tab S10 FE Wi-Fi+5G Android Tablet with S Pen (10.9 Inch, 8GB RAM, 128GB ROM, Gray)', 'exact'],
    ['Samsung Galaxy Watch7 LTE ( Silver,44 mm )', 'SAMSUNG Galaxy Watch7 Wi-Fi+Bluetooth Wear OS Smartwatch (37.3mm Super AMOLED Display, Silver Strap)', 'similar'],
    ['Durex | Air Ultra Thin | Box | 10 Condoms', 'Durex Condoms - Extra Time 10\'s', 'similar'],
    ['Durex | Air Ultra Thin | Box | 10 Condoms', 'Durex Condoms - Air 3\'s', 'size'],
    ['Durex | Air Ultra Thin | Box | 10 Condoms', 'Durex Condoms - Air 10\'s', 'exact'],
    // Specs the reference doesn't state, "Truly Wireless" = TWS, "Digital Inverter" is a feature; codes that differ early.
    ['Marshall Emberton II Bluetooth Speaker, Black and Steel', 'Marshall Emberton II 20W Portable Bluetooth Speaker (IP67 Water Proof, True Stereophonic 360Degree Sound, Stereo, Black and Steel)', 'exact'],
    ['Atomberg Renesa Smart BLDC Motor with Remote 1200 mm Ceiling Fan ( Misty Teal )', 'atomberg Renesa Smart 5 Star 1200mm 3 Blade BLDC Motor Smart Ceiling Fan with Remote (Boost Mode, Misty Teal)', 'exact'],
    ['boAt Airdopes 91 Truly Wireless in-Ear Earbuds with 45 hrs Playtime, Beast Mode with 50 ms Low Latency', 'boAt Airdopes 91 TWS Earbuds with Environmental Noise Cancellation (IPX5 Water Resistant, ASAP Charge, Starry Blue)', 'exact'],
    ['Samsung 7 kg Fully Automatic Front Load Washing Machine Black, WW70FG4S02ABTL', 'Samsung 7 kg 5 Star Fully Automatic Front Load Washing Machine (WW70FG4S02ABTL, Digital Inverter Technology, Black)', 'exact'],
    ['Samsung 236 L 2 Star Frost Free Double Door Refrigerator, RT40H28W2PNL, Elegant Inox', 'Samsung 236 Litres 2 Star Frost Free Double Door Convertible Refrigerator with Digital Inverter Compressor (RT40H28U2PHL, Elegant Inox) (2026 Model)', 'similar'],
    ['Samsung 236 L 2 Star Frost Free Double Door Refrigerator, RT40H28W2PNL, Elegant Inox', 'Samsung 236 L Frost Free Double Door 2 Star Refrigerator  with Digital Inverter, 2026 Model, GRAY SILVER, RT40H28W2QHL', 'exact'],
    // Only the brand in common.
    ['Crompton 40 L Room/Personal Air Cooler, White, Maroon, Marvel 40 Liter Personal Cooler', 'Crompton Brio 1000 W Dry Iron ( Blue )', 'different'],
    ['Samsung 653 L 3 Star Side by Side Refrigerator, RS76CG8103S9HL, RefiInox', 'Samsung Galaxy Buds 3 ( White )', 'different'],
    ['MOTOROLA Edge 60 Fusion 5G (PANTONE Amazonite, 256 GB), 12 GB RAM', 'Motorola Pad 60 Neo 27.94 cm (11 Inch) WiFi Tablet with Pen, 6 GB RAM, 128 GB ROM, Pantone Bronze Green', 'different'],
    // Brand and the kind of product in common is a similar product.
    ['TRESemme Keratin Smooth Conditioner 340 ml', 'Tresemme Hydra Matrix Professional Conditioner - 190 ml', 'similar'],
    ['Adidas Men Sports Track Pant M 3S SJ PT Grey', "ADIDAS Men's Grey M 3S SJ TO PT Trackpants", 'similar'],
    // Samsung and Lenovo drop "Galaxy" and "Tab" on Reliance.
    ['Samsung Galaxy M36 5G (Black, 8GB RAM, 128GB Storage)', 'Samsung M36 5G 128 GB, 8 GB RAM, Black, Mobile Phone', 'exact'],
    ['Samsung Galaxy Tab S10 FE 5G (Gray, 8GB RAM, 128GB)', 'Samsung S10 FE 27.7 cm (10.9 inch) Wi-Fi + 5G Tablet with Pen, 128 GB, 8 GB RAM, Gray', 'exact'],
    // Run 15: other fits, sub-models, flavours, codes and forms.
    ['Jack & Jones Black Cotton Slim Fit Jeans', 'JACK & JONES Straight Fit Men Black Jeans', 'similar'],
    ['FLYING MACHINE Relaxed Fit Men Blue Jeans', 'Flying Machine Light Blue Cotton Regular Fit Mid Rise Jeans', 'similar'],
    ['Skechers Go Walk 7 - Daley 2 Walking Shoes', "Skechers Men's GO WALK 7 - EASY ON 2 Charcoal & Blue Walking Shoes", 'similar'],
    ['Skechers Go Walk 7 - Daley 2 Walking Shoes', 'Skechers GO WALK 7 Walking Shoes For Men, Black , 10', 'similar'],
    ['Whiskas Adult (1+ Years) Dry Cat Food | Ocean Fish Flavour | 7 Kg, 7000g Dry Pet Food', 'Whiskas (1+ Years) Tuna 7 kg Dry Adult Cat Food', 'similar'],
    ['Zandu Kesari Jivan Sugar Free 450 gm', 'ZANDU Kesari Jivan | Saffron and Pearl Enriched Revitalizer, 450 g', 'similar'],
    ['Xiaomi 139.7 cm (55 inch) QLED TV, F Pro ELA6584IN', 'Xiaomi X Pro QLED Series 2025 Smart TV 4K Ultra HD ( 55 inch )', 'similar'],
    ['Haier 8.0Kg Fully Automatic Top Load Washing Machine, HWM80-310BK ( Black )', 'Haier 8 kg Fully Automatic Top Load Washing Machine Silver, HWM80-316BK', 'similar'],
    ['LG 7 kg 5 Star Inverter Fully Automatic Top Load Washing Machine (T70VBMB4ZD.ABMQEIL, Smart Diagnosis, Middle Black)', 'LG 7 kg 5 Star, Smart Inverter Technology, TurboDrum, Smart Diagnosis with Soft Closing Door Fully Automatic Top Load Washing Machine Black, T70VBMB1Z', 'similar'],
    ['BLUESTAR Blue Star 1.5 Ton 3 Star 5 in 1 Convertible Inverter Split AC, IC318ZXU (AI Pro, 4 Way Swing, 100% Copper, 2026 Launch)', 'Blue Star 1.5 Ton 3 Star Inverter Split AC, IC318GXU 2026 ( 1.5 Ton, 3 Star )', 'similar'],
    ['Deconstruct 2 In 1 Moisturizer & Sunscreen - SPF 50 Pa++++, 50g', 'Deconstruct Sunscreen - SPF 50 PA++++ | Lightweight Gel Sunscreen |In-Vivo Tested | Non Greasy | For Men & Women |, 50 g', 'similar'],
    ['GARNIER Bright Complete Vitamin C Serum Cream UV', 'GARNIER Bright Complete Vitamin C Serum, 45 g', 'similar'],
    ['Centrum Women Multivitamin Tablets, 30 tablets', "Centrum Men & Women|Supports Overall Health (Veg) | World's No.1 Multivitamin, 2 x 30 Tablets", 'size'],
    ['Accu-Chek Active | Box | 10 Test Strips, 10 Glucometer Test Strips(s)', 'ACCU-CHEK Strips Active Test Strips - 50 Glucometer, White', 'size'],
    // Same product, other words.
    ['JBL Tune 770NC Wireless Over Ear ANC Headphones with Upto 70 Hrs Playtime, Google Fast Pair (Blue)', 'JBL Tune 770NC Bluetooth Headset ( Blue )', 'exact'],
    ['SONY WF-C510 Earbuds Comfortable Lightweight TWS Bluetooth, Black, True Wireless', 'Sony WF-C510 True Wireless ( Black )', 'exact'],
    ['Haier 190 L 3 Star Single Door Refrigerator (HRD-2103BNSA-P, Nickel Steel)', 'Haier 190 L Direct Cool Single Door 3 Star Refrigerator, Brushline Silver, HRD-2103BNSA-P', 'exact'],
    ['Nivea Soft Light Moisturising Cream, 100 ml', 'NIVEA Soft Light Moisturizer for Face, Hand & Body, 100ml', 'exact'],
    ['Daikin 1 Ton 3 Star Inverter Split AC FTKC35UV16W ( 1 Ton,3 Star )', 'Daikin 2025 Model 1 Ton 3 Star Split Inverter AC, FTKC35UV16W, White', 'exact'],
  ])('%s ← %s', (ref, title, want) => expect(lab(ref, title)).toBe(want));
});
