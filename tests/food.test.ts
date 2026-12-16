import { describe, expect, it } from 'vitest';
import { dishKey, parseSwiggyMenu, parseZomatoMenu, zomatoState } from '../src/core/food.ts';
import { findAny, fromBase64, protoFields, protoText } from '../src/core/protobuf.ts';
import { fixture } from './helpers.ts';

describe('Zomato restaurant page', () => {
  it('reads the restaurant and every dish with its price', () => {
    const m = parseZomatoMenu(fixture('food-zomato-open'))!;
    expect(m).toMatchObject({ site: 'zomato', id: '52003', name: 'Beijing Bites', locality: 'Koramangala 5th Block, Bangalore', open: true, rating: 4.4 });
    expect(m.dishes.length).toBeGreaterThan(250);
    expect(m.dishes[0]).toEqual({ name: 'Korean Bbq Chicken Wings (6 Pc)', price: 349, category: 'New Korean Delights', veg: false, available: true });
    expect(m.dishes.find((d) => d.name === 'Veg Chilli Garlic Rice Bowl')).toMatchObject({ price: 269, veg: true });
    expect(m.dishes.every((d) => d.price > 0 && d.name)).toBe(true);
  });
  it('a closed restaurant still has its menu', () => {
    const m = parseZomatoMenu(fixture('food-zomato-closed'))!;
    expect(m.name).toBe('Kappa Chakka Kandhari');
    expect(m.open).toBe(false);
    expect(m.dishes.find((d) => d.name === 'Kappa Vada')).toMatchObject({ price: 295, veg: true });
  });
  it('a page without the state (Swiggy shell, block page) reads as nothing', () => {
    expect(zomatoState(fixture('food-swiggy-shell'))).toBeUndefined();
    expect(parseZomatoMenu(fixture('food-swiggy-shell'))).toBeUndefined();
    expect(parseZomatoMenu('<html>Access denied</html>')).toBeUndefined();
  });
  it('a broken state literal reads as nothing, not an error', () => {
    expect(parseZomatoMenu('<script>window.__PRELOADED_STATE__ = JSON.parse("{\\"pages\\":')).toBeUndefined();
  });
});

describe('Swiggy menu (protobuf the restaurant page loads)', () => {
  const cap = JSON.parse(fixture('food-swiggy-menu')) as { title: string; url: string; body: string };
  it('reads every dish with its price, sizes included', () => {
    const m = parseSwiggyMenu(cap.body, cap.title, cap.url)!;
    expect(m).toMatchObject({ site: 'swiggy', id: '445274', name: 'Biryani Blues' });
    expect(m.dishes.length).toBeGreaterThan(60);
    // A dish with sizes: the default size's price.
    expect(m.dishes.find((d) => d.name === 'Lucknowi Chicken Biryani (Boneless)')).toEqual({ name: 'Lucknowi Chicken Biryani (Boneless)', price: 449, category: 'Deal Of The Day', veg: false, available: true });
    expect(m.dishes.find((d) => d.name === 'Paneer Biryani Handi')).toMatchObject({ price: 549, veg: true });
    expect(m.dishes.every((d) => d.price > 0 && d.price < 10000)).toBe(true);
    expect(new Set(m.dishes.map((d) => d.name)).size).toBe(m.dishes.length);
  });
  it('a body read as text (not bytes) or anything else reads as nothing', () => {
    expect(parseSwiggyMenu('{"statusCode":1}')).toBeUndefined();
    expect(parseSwiggyMenu('base64:!!!')).toBeUndefined();
    expect(parseSwiggyMenu('base64:')).toBeUndefined();
  });
});

describe('protobuf reader', () => {
  it('reads fields, nested messages and Any values', () => {
    // { 1: "type.googleapis.com/x.Dish", 2: { 1: "Dal", 8: 12000 } } inside { 3: … }
    const inner = [0x0a, 0x03, 0x44, 0x61, 0x6c, 0x40, 0xe0, 0x5d];
    const type = [...new TextEncoder().encode('type.googleapis.com/x.Dish')];
    const any = [0x0a, type.length, ...type, 0x12, inner.length, ...inner];
    const outer = new Uint8Array([0x1a, any.length, ...any]);
    const found = findAny(outer, 'x.Dish');
    expect(found).toHaveLength(1);
    expect(protoText(found[0][0].value)).toBe('Dal');
    expect(found[0][1]).toEqual({ no: 8, wire: 0, value: 12000 });
    expect(protoFields(new Uint8Array([0x0a, 0x05, 0x41]))).toBeUndefined(); // a length past the end
    expect(protoFields(fromBase64('FQBkL0c='))).toEqual([{ no: 2, wire: 5, value: 44900 }]);
  });
});

describe('dish names', () => {
  it('menus write the same dish differently', () => {
    expect(dishKey('Korean Bbq Chicken Wings (6 Pc)')).toBe(dishKey('Korean BBQ Chicken Wings - 6 Pieces'));
    expect(dishKey('Chicken Fried Rice (Full)')).toBe(dishKey('Chicken Fried Rice - Full'));
    expect(dishKey('Veg Fried Rice')).not.toBe(dishKey('Chicken Fried Rice'));
  });
});
