import {
  itemsSubtotal,
  orderTotal,
  priceItems,
  PricingError,
  SHIPPING_FEE,
} from '@/lib/pricing';

const products = [
  { originalId: '0000000001', price: 100 },
  { originalId: '0000000002', price: 25.5 },
];

describe('priceItems', () => {
  it('uses the database price, not the price sent by the client', () => {
    const items = priceItems(
      [{ productId: '0000000001', quantity: 2, price: 1 }],
      products
    );
    expect(items).toEqual([{ product: '0000000001', quantity: 2, price: 100 }]);
  });

  it('rejects an empty or missing item list', () => {
    expect(() => priceItems([], products)).toThrow(PricingError);
    expect(() => priceItems(undefined, products)).toThrow(PricingError);
  });

  it('rejects unknown products', () => {
    expect(() => priceItems([{ productId: 'nope', quantity: 1 }], products)).toThrow(
      'Product not found: nope'
    );
  });

  it('rejects invalid quantities', () => {
    expect(() => priceItems([{ productId: '0000000001', quantity: 0 }], products)).toThrow(
      PricingError
    );
    expect(() => priceItems([{ productId: '0000000001', quantity: -3 }], products)).toThrow(
      PricingError
    );
  });
});

describe('totals', () => {
  const items = priceItems(
    [
      { productId: '0000000001', quantity: 2 },
      { productId: '0000000002', quantity: 3 },
    ],
    products
  );

  it('adds up price x quantity', () => {
    expect(itemsSubtotal(items)).toBe(276.5);
  });

  it('adds the shipping fee to the order total', () => {
    expect(orderTotal(items)).toBe(276.5 + SHIPPING_FEE);
  });
});
