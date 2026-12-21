import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import Order from '@/lib/models/order';
import Cart from '@/lib/models/cart';
import Product from '@/lib/models/product';
import { requireAuth } from '@/lib/auth/utils';
import { parsePagination } from '@/lib/validation';
import { orderTotal, priceItems, PricingError } from '@/lib/pricing';

/** Replace each item's product id with a small product summary. */
async function populateItems(items: any[]) {
  const ids = items.map((item) => item.product);
  const products = await Product.find({ originalId: { $in: ids } });
  const byId = new Map(products.map((p: any) => [p.originalId, p]));

  return items.map((item) => {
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
  });
}

// Get the logged-in user's orders
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const { page, limit, skip } = parsePagination(
      searchParams.get('page'),
      searchParams.get('limit'),
      5
    );

    const orders = await Order.find({ user: auth.userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const populatedOrders = await Promise.all(
      orders.map(async (order) => ({
        ...order.toObject(),
        items: await populateItems(order.items),
      }))
    );

    return NextResponse.json({ orders: populatedOrders, page, limit });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: error.message === 'Authentication required' ? 401 : 500 }
    );
  }
}

// Create a new order
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    await dbConnect();

    // Note: any "price" or "total" sent by the browser is ignored.
    const { shippingAddress, billingAddress, paymentMethod, items } = await request.json();

    if (!shippingAddress || !billingAddress) {
      return NextResponse.json(
        { error: 'Shipping and billing addresses are required' },
        { status: 400 }
      );
    }

    if (!paymentMethod) {
      return NextResponse.json({ error: 'Payment method is required' }, { status: 400 });
    }

    // Load the real prices from the database
    const ids = Array.isArray(items) ? items.map((item: any) => String(item?.productId)) : [];
    const products = await Product.find({ originalId: { $in: ids } }, 'originalId price');
    const pricedItems = priceItems(items, products);

    const order = await Order.create({
      user: auth.userId,
      items: pricedItems,
      total: orderTotal(pricedItems),
      shippingAddress: {
        fullName: shippingAddress.title,
        address: shippingAddress.streetAddress,
        city: shippingAddress.city,
        postalCode: shippingAddress.zip,
        country: shippingAddress.country,
      },
      paymentMethod: String(paymentMethod),
      status: 'pending',
      paymentStatus: 'pending',
    });

    // The cart is emptied once the order exists
    await Cart.findOneAndDelete({ user: auth.userId });

    return NextResponse.json(
      {
        message: 'Order created successfully',
        order: { ...order.toObject(), items: await populateItems(order.items) },
      },
      { status: 201 }
    );
  } catch (error: any) {
    if (error instanceof PricingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error.message === 'Authentication required') {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    // Log the details on the server, but don't send internal errors
    // (database addresses, stack details) to the browser
    console.error('Error creating order:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
