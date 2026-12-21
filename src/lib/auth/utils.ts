import { NextRequest, NextResponse } from "next/server";
import { jwtVerify, SignJWT } from "jose";

/** Name of the cookie that carries the login token. */
export const AUTH_COOKIE = "token";
const TOKEN_LIFETIME_SECONDS = 30 * 24 * 60 * 60; // 30 days

/**
 * Read the JWT signing secret.
 *
 * It is read lazily (when a token is signed or checked, not when the file
 * is imported) so that `next build` works without secrets. At runtime the
 * app refuses to start signing tokens with a missing or weak secret.
 */
function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "JWT_SECRET is missing or shorter than 32 characters. " +
        "Generate one with: openssl rand -hex 32"
    );
  }
  return new TextEncoder().encode(secret);
}

export interface JWTPayload {
  userId: string;
  role: string;
  [key: string]: string;
}

export const generateToken = async (payload: JWTPayload): Promise<string> => {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getJwtSecret());
};

export const verifyToken = async (token: string): Promise<JWTPayload | null> => {
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.userId || !payload.role) return null;

    return {
      userId: payload.userId as string,
      role: payload.role as string,
    };
  } catch {
    // Expired, tampered with, or signed with another secret.
    return null;
  }
};

/**
 * The token is read from the httpOnly cookie. The Authorization header is
 * still accepted so that the API can be tested with curl or Postman.
 */
export const getTokenFromRequest = (request: NextRequest): string | null => {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.substring(7).trim();
    if (token) return token;
  }
  return request.cookies.get(AUTH_COOKIE)?.value || null;
};

export const isAuthenticated = async (request: NextRequest) => {
  const token = getTokenFromRequest(request);
  return token ? verifyToken(token) : null;
};

export const requireAuth = async (request: NextRequest) => {
  const auth = await isAuthenticated(request);
  if (!auth) {
    throw new Error("Authentication required");
  }
  return auth;
};

export const requireRole = async (request: NextRequest, roles: string[]) => {
  const auth = await requireAuth(request);
  if (!roles.includes(auth.role)) {
    throw new Error("Insufficient permissions");
  }
  return auth;
};

/**
 * Should cookies get the `Secure` flag (HTTPS only)?
 *
 * Defaults to true in production. Set COOKIE_SECURE=false only when you
 * test the production build over plain HTTP (for example Docker Compose on
 * an EC2 public IP). Kubernetes is served over HTTPS, so keep it true there.
 */
function shouldUseSecureCookies(): boolean {
  if (process.env.COOKIE_SECURE !== undefined) {
    return process.env.COOKIE_SECURE === "true";
  }
  return process.env.NODE_ENV === "production";
}

/** Store the token in an httpOnly cookie that JavaScript cannot read. */
export function setAuthCookie(response: NextResponse, token: string) {
  response.cookies.set({
    name: AUTH_COOKIE,
    value: token,
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: TOKEN_LIFETIME_SECONDS,
  });
}

export function clearAuthCookie(response: NextResponse) {
  response.cookies.set({
    name: AUTH_COOKIE,
    value: "",
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
}
