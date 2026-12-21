import {
  escapeRegex,
  isValidQuantity,
  MAX_PAGE_SIZE,
  parsePagination,
  safeRedirectPath,
} from '@/lib/validation';

describe('escapeRegex', () => {
  it('leaves normal text unchanged', () => {
    expect(escapeRegex('red shoes')).toBe('red shoes');
  });

  it('escapes regex special characters', () => {
    expect(escapeRegex('(a+)+$')).toBe('\\(a\\+\\)\\+\\$');
  });

  it('produces a pattern that matches the text literally', () => {
    const pattern = new RegExp(escapeRegex('c++ book'), 'i');
    expect(pattern.test('C++ Book for beginners')).toBe(true);
    expect(pattern.test('cc book')).toBe(false);
  });
});

describe('parsePagination', () => {
  it('uses defaults when parameters are missing', () => {
    expect(parsePagination(null, null)).toEqual({ page: 1, limit: 10, skip: 0 });
  });

  it('calculates skip from page and limit', () => {
    expect(parsePagination('3', '5')).toEqual({ page: 3, limit: 5, skip: 10 });
  });

  it('caps very large limits', () => {
    expect(parsePagination('1', '100000').limit).toBe(MAX_PAGE_SIZE);
  });

  it('ignores invalid and negative values', () => {
    expect(parsePagination('-4', 'abc')).toEqual({ page: 1, limit: 10, skip: 0 });
  });
});

describe('safeRedirectPath', () => {
  it('allows paths on this site', () => {
    expect(safeRedirectPath('/checkout')).toBe('/checkout');
    expect(safeRedirectPath('/profile/orders?page=2')).toBe('/profile/orders?page=2');
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '',
    null,
  ])('blocks %p', (target) => {
    expect(safeRedirectPath(target)).toBe('/');
  });
});

describe('isValidQuantity', () => {
  it.each([1, 5, 100])('accepts %p', (q) => expect(isValidQuantity(q)).toBe(true));
  it.each([0, -1, 1.5, 101, '2', null])('rejects %p', (q) => expect(isValidQuantity(q)).toBe(false));
});
