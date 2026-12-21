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
