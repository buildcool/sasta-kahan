import { describe, expect, it } from 'vitest';
import { dishKey, parseZomatoMenu, zomatoState } from '../src/core/food.ts';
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

describe('dish names', () => {
  it('menus write the same dish differently', () => {
    expect(dishKey('Korean Bbq Chicken Wings (6 Pc)')).toBe(dishKey('Korean BBQ Chicken Wings - 6 Pieces'));
    expect(dishKey('Chicken Fried Rice (Full)')).toBe(dishKey('Chicken Fried Rice - Full'));
    expect(dishKey('Veg Fried Rice')).not.toBe(dishKey('Chicken Fried Rice'));
  });
});
