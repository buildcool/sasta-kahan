import type { Category } from '../../core/types.ts';
import type { ArtName } from '../parts/art.ts';

export type CategoryId = 'phones' | 'audio' | 'beauty' | 'grocery' | 'home' | 'fashion' | 'health' | 'sports';

/** Starting points on the home screen. The searches were all tried on the shops (lab/queries). */
export const CATEGORIES: { id: CategoryId; art: ArtName; cat: Category; items: string[] }[] = [
  { id: 'phones', art: 'phone', cat: 'electronics', items: ['iPhone 16 128GB', 'Samsung Galaxy S25 256GB', 'OnePlus Nord CE 5', 'Nothing Phone 3a', 'Redmi Note 14 5G', 'vivo T4 5G'] },
  { id: 'audio', art: 'headphone', cat: 'electronics', items: ['boAt Airdopes 311 Pro', 'JBL Tune 520BT', 'Sony WH-CH520', 'OnePlus Nord Buds 3 Pro', 'JBL Go 4', 'Nothing Ear 3'] },
  { id: 'grocery', art: 'basket', cat: 'grocery', items: ['Amul Butter 500 g', 'Tata Tea Premium 1 kg', 'Aashirvaad Atta 5 kg', 'Fortune Sunflower Oil 1 L', 'Bournvita 1 kg', 'Tata Salt 1 kg'] },
  { id: 'beauty', art: 'lipstick', cat: 'beauty', items: ['Lakme Sun Expert SPF 50', 'Cetaphil Gentle Skin Cleanser 125 ml', 'Minimalist Niacinamide 10%', 'Nivea Soft Cream 200 ml', 'Minimalist Sunscreen SPF 50', 'Lakme Eyeconic Kajal'] },
  { id: 'home', art: 'cooking', cat: 'home', items: ['Philips HD9200 Air Fryer', 'Prestige PIC 20 Induction Cooktop', 'Milton Thermosteel 1 L', 'Prestige Iris 750 W Mixer Grinder', 'Havells Instanio 3 L Geyser', 'Prestige 5 L Pressure Cooker'] },
  { id: 'fashion', art: 'sneaker', cat: 'fashion', items: ['Levis 511 Jeans', 'Puma Softride Shoes', 'Crocs Classic Clog', 'Fastrack Watch Men', 'Puma T Shirt', 'Levis 501 Jeans'] },
  { id: 'health', art: 'pill', cat: 'health', items: ['Dolo 650', 'Dettol Antiseptic Liquid 1 L', 'Accu-Chek Active Strips', 'Himalaya Liv 52 Tablets 100', 'Horlicks 1 kg', 'Omron HEM 7120'] },
  { id: 'sports', art: 'cricket', cat: 'sports', items: ['Nivia Storm Football', 'Yonex Mavis 350 Shuttlecock', 'SG Cricket Bat Kashmir Willow', 'Yoga Mat', 'Cosco Football', 'Boldfit Skipping Rope'] },
];

/** Logos on the home screen, best known first. */
export const FRONT_SHOPS = ['amazon', 'flipkart', 'zepto', 'blinkit', 'myntra', 'instamart', 'nykaa', 'meesho', 'bigbasket', 'jiomart', 'ajio', 'croma', 'tatacliq', 'reliance', 'decathlon', 'dmart', 'netmeds', 'pharmeasy', 'vijaysales', 'poorvika', 'purplle'];
