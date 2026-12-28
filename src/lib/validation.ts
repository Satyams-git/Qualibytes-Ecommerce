/**
 * Small, dependency-free helpers for validating user input.
 *
 * They are kept as pure functions so that they can be unit-tested
 * without a database or a running Next.js server (see tests/).
 */

/** Upper bound for any "limit" query parameter, to stop huge DB reads. */
export const MAX_PAGE_SIZE = 50;

/**
 * Escape every character that has a special meaning in a regular expression.
 *
 * User input must never be passed straight into `new RegExp()`: a crafted
 * pattern such as `(a+)+$` can make MongoDB spend seconds on a single query
 * (a "ReDoS" attack).
 */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Turn the `page` and `limit` query parameters into safe numbers.
 * Invalid values fall back to the defaults, and `limit` is capped.
 */
export function parsePagination(
  pageParam: string | null,
  limitParam: string | null,
  defaultLimit = 10
): { page: number; limit: number; skip: number } {
  const page = Math.max(1, Number.parseInt(pageParam ?? "", 10) || 1);
  const requested = Number.parseInt(limitParam ?? "", 10) || defaultLimit;
  const limit = Math.min(Math.max(1, requested), MAX_PAGE_SIZE);
  return { page, limit, skip: (page - 1) * limit };
}

/**
 * Only allow redirects to a path on this same site.
 *
 * `?redirect=https://evil.example` or `?redirect=//evil.example` would
 * otherwise send a freshly logged-in user to an attacker's site
 * (an "open redirect").
 */
export function safeRedirectPath(target: string | null | undefined): string {
  if (!target) return "/";
  if (!target.startsWith("/")) return "/";
  if (target.startsWith("//") || target.startsWith("/\\")) return "/";
  return target;
}

/** A quantity must be a whole number between 1 and 100. */
export function isValidQuantity(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 100;
}

/**
 * Build the MongoDB price filter from the minPrice / maxPrice query values.
 *
 * Empty or invalid values are ignored. Returns null when there is nothing
 * to filter, so that `?minPrice=&maxPrice=` (sent by the shop pages when no
 * price is selected) shows all products instead of none.
 */
export function buildPriceFilter(
  minParam: string | null,
  maxParam: string | null
): { $gte?: number; $lte?: number } | null {
  const min = Number.parseFloat(minParam ?? "");
  const max = Number.parseFloat(maxParam ?? "");
  const filter: { $gte?: number; $lte?: number } = {};
  if (Number.isFinite(min)) filter.$gte = min;
  if (Number.isFinite(max)) filter.$lte = max;
  return Object.keys(filter).length > 0 ? filter : null;
}

/**
 * Read the sort order from the query string. Accepts both
 * `?sort=price:desc` and `?sort=price&order=desc` (sent by the sort menu).
 * Unknown fields fall back to newest first.
 */
export function parseSort(
  sortParam: string | null,
  orderParam: string | null,
  allowedFields: string[]
): Record<string, 1 | -1> {
  if (!sortParam) return { createdAt: -1 };
  const [field, inlineOrder] = sortParam.split(":");
  if (!allowedFields.includes(field)) return { createdAt: -1 };
  const order = inlineOrder || orderParam;
  return { [field]: order === "desc" ? -1 : 1 };
}
