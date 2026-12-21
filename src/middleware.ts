import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthenticated } from "./lib/auth/utils";
import { safeRedirectPath } from "./lib/validation";

export async function middleware(request: NextRequest) {
  // Check the login token (null when missing, expired or invalid)
  const isAuth = await isAuthenticated(request);
  
  // Define protected and auth pages
  const isAuthPage = request.nextUrl.pathname.startsWith("/login") || 
                    request.nextUrl.pathname.startsWith("/register");
  const protectedRoutes = ["/checkout", "/profile", "/admin"];
  const isProtectedRoute = protectedRoutes.some(route => 
    request.nextUrl.pathname.startsWith(route)
  );

  // If trying to access protected routes without authentication
  if (isProtectedRoute && !isAuth) {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("redirect", request.nextUrl.pathname);
    return NextResponse.redirect(redirectUrl);
  }

  // If trying to access auth pages while logged in
  if (isAuthPage && isAuth) {
    // Only same-site paths are allowed, to prevent an open redirect
    const redirectTo = safeRedirectPath(request.nextUrl.searchParams.get("redirect"));
    return NextResponse.redirect(new URL(redirectTo, request.url));
  }

  // If trying to access admin pages without admin role
  if (request.nextUrl.pathname.startsWith("/admin") && isAuth?.role !== "admin") {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Add user info to headers if authenticated
  const requestHeaders = new Headers(request.headers);
  if (isAuth) {
    requestHeaders.set("x-user-id", isAuth.userId);
    requestHeaders.set("x-user-role", isAuth.role);
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    '/checkout/:path*',
    '/profile/:path*',
    '/admin/:path*',
    '/login',
    '/register'
  ]
};
