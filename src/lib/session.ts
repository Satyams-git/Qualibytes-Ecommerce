/*
 * Browser-side helpers for the login session.
 *
 * They call the regular API routes instead of Next.js Server Actions.
 * The app does not need Server Actions at all, and not using them removes
 * a whole class of known Next.js 14 vulnerabilities from the attack surface.
 */

/** Ask the server whether the httpOnly login cookie is still valid. */
export async function checkSession(): Promise<boolean> {
  const response = await fetch("/api/auth/check", { credentials: "include" });
  return response.ok;
}

/** Ask the server to delete the httpOnly login cookie. */
export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
}
