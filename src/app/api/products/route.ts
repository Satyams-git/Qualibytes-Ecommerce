import { NextResponse, NextRequest } from 'next/server';
import dbConnect from '@/lib/db';
import Product from '@/lib/models/product';
import { requireAuth } from '@/lib/auth/utils';
import { buildPriceFilter, escapeRegex, parsePagination, parseSort } from '@/lib/validation';

// Only these fields may be used for sorting
const SORTABLE_FIELDS = ['createdAt', 'price', 'rating', 'title', 'sales'];

export async function GET(request: NextRequest) {
  try {
    await dbConnect();
    
    const { searchParams } = new URL(request.url);
    const query: any = {};
    
    // Search by title or description
    // The search text is escaped so it is matched literally (prevents ReDoS)
    // The shop pages send the search text as "q"
    const search = (searchParams.get('search') ?? searchParams.get('q'))
      ?.trim()
      .slice(0, 100);
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), 'i');
      query.$or = [
        { title: searchRegex },
        { description: searchRegex }
      ];
    }
    
    // Filter by shop category
    if (searchParams.has('shop_category')) {
      query.shop_category = String(searchParams.get('shop_category'));
    }
    
    // Filter by categories
    if (searchParams.has('categories')) {
      const categories = searchParams.get('categories')?.split(',') || [];
      query.categories = { $in: categories };
    }

    // Filter by price range (empty values mean "no filter")
    const priceFilter = buildPriceFilter(
      searchParams.get('minPrice'),
      searchParams.get('maxPrice')
    );
    if (priceFilter) {
      query.price = priceFilter;
    }

    // Pagination
    const { page, limit, skip } = parsePagination(
      searchParams.get('page'),
      searchParams.get('limit')
    );

    // Sorting
    const sort = parseSort(
      searchParams.get('sort'),
      searchParams.get('order'),
      SORTABLE_FIELDS
    );

    const products = await Product.find(query)
      .sort(sort)
      .skip(skip)
      .limit(limit);

    const total = await Product.countDocuments(query);

    return NextResponse.json({
      products,
      // The shop pages read the total from here for the page numbers
      total,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Error fetching products:', error);
    return NextResponse.json(
      { error: 'Failed to fetch products' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    if (auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      );
    }

    await dbConnect();

    const body = await request.json();
    const product = await Product.create(body);

    return NextResponse.json(product, { status: 201 });
  } catch (error: any) {
    console.error('Error creating product:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: error.message === 'Authentication required' ? 401 : 500 }
    );
  }
}
