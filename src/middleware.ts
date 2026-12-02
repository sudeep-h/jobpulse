import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { sanitizeCallbackUrl } from "@/lib/redirect";

const { auth } = NextAuth(authConfig);

const PROTECTED_PREFIXES = ["/profile", "/resumes", "/roadmaps", "/applications", "/workspace"];

function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export default auth((req) => {
  const { pathname, search } = req.nextUrl;

  if (isProtectedRoute(pathname) && !req.auth?.user) {
    const signInUrl = new URL("/signin", req.url);
    const requestedPath = sanitizeCallbackUrl(`${pathname}${search}`, "/profile");
    signInUrl.searchParams.set("callbackUrl", requestedPath);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/profile/:path*",
    "/resumes/:path*",
    "/roadmaps/:path*",
    "/applications/:path*",
    "/workspace/:path*",
  ],
};
