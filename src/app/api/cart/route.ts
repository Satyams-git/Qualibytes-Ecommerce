import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import Cart from '@/lib/models/cart';
import Product from '@/lib/models/product';
import { requireAuth } from '@/lib/auth/utils';
import { isValidQuantity } from '@/lib/validation';

/** Replace each cart item's product id with a small product summary. */
async function populateCart(cart: any) {
  const ids = cart.items.map((item: any) => item.product);
  const products = await Product.find({ originalId: { $in: ids } });
  const byId = new Map(products.map((p: any) => [p.originalId, p]));

  return {
    ...cart.toObject(),
    items: cart.items.map((item: any) => {
      const itemObj = typeof item.toObject === 'function' ? item.toObject() : item;
      const product: any = byId.get(item.product);
      return {
        ...itemObj,
        product: product
          ? {
              _id: product._id,
              originalId: product.originalId,
              title: product.title,
              price: product.price,
              image: product.image,
            }
          : null,
      };
    }),
  };
}

function errorResponse(error: any) {
  if (error.message === 'Authentication required') {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  // Log the details on the server, but don't send internal errors to the browser
  console.error('Cart error:', error);
  return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
}

// Get the user's cart
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    await dbConnect();

    const cart = await Cart.findOne({ user: auth.userId });
    if (!cart) {
      return NextResponse.json({ items: [], total: 0 });
    }

    return NextResponse.json(await populateCart(cart));
  } catch (error: any) {
    return errorResponse(error);
  }
}

// Add an item, or change its quantity
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    await dbConnect();

    // Only productId and quantity are used. The price always comes from
    // the database, never from the browser.
    const { productId, quantity } = await request.json();

    if (!isValidQuantity(quantity)) {
      return NextResponse.json(
        { error: 'Quantity must be a whole number between 1 and 100' },
        { status: 400 }
      );
    }

    const product = await Product.findOne({ originalId: String(productId) });
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    let cart = await Cart.findOne({ user: auth.userId });
    if (!cart) {
      cart = new Cart({ user: auth.userId, items: [], total: 0 });
    }

    const existing = cart.items.find((item) => item.product === product.originalId);
    if (existing) {
      existing.quantity = quantity;
      existing.price = product.price;
    } else {
      cart.items.push({ product: product.originalId, quantity, price: product.price });
    }

    // The total is recalculated by the pre-save hook in the Cart model
    await cart.save();

    return NextResponse.json(await populateCart(cart));
  } catch (error: any) {
    return errorResponse(error);
  }
}

// Empty the cart
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    await dbConnect();

    await Cart.findOneAndDelete({ user: auth.userId });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return errorResponse(error);
  }
}
