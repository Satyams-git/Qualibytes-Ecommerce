/**
 * Server-side pricing.
 *
 * The browser only tells us WHICH products and HOW MANY. Prices and totals
 * are always taken from the database, because anything sent by the client
 * can be edited by the user (for example with the browser dev tools).
 */
import { isValidQuantity } from "./validation";

/** Flat shipping fee shown on the checkout page. */
export const SHIPPING_FEE = 20;

export interface RequestedItem {
  productId: string;
  quantity: number;
}

export interface PricedItem {
  product: string;
  quantity: number;
  price: number;
}

/** Minimal shape of a product that pricing needs. */
export interface PriceSource {
  originalId: string;
  price: number;
}

export class PricingError extends Error {}

/**
 * Validate the requested items and attach the real price of each product.
 *
 * @param requested items as sent by the client
 * @param products  products loaded from the database
 */
export function priceItems(requested: unknown, products: PriceSource[]): PricedItem[] {
  if (!Array.isArray(requested) || requested.length === 0) {
    throw new PricingError("Invalid order items");
  }

  const priceById = new Map(products.map((p) => [p.originalId, p.price]));

  return requested.map((item: any) => {
    const productId = String(item?.productId ?? "");
    const price = priceById.get(productId);

    if (price === undefined) {
      throw new PricingError(`Product not found: ${productId}`);
    }
    if (!isValidQuantity(item?.quantity)) {
      throw new PricingError(`Invalid quantity for product ${productId}`);
    }

    return { product: productId, quantity: item.quantity, price };
  });
}

/** Sum of price x quantity, rounded to 2 decimal places. */
export function itemsSubtotal(items: PricedItem[]): number {
  const sum = items.reduce((total, item) => total + item.price * item.quantity, 0);
  return Math.round(sum * 100) / 100;
}

/** Order total = items + shipping. */
export function orderTotal(items: PricedItem[]): number {
  return Math.round((itemsSubtotal(items) + SHIPPING_FEE) * 100) / 100;
}
