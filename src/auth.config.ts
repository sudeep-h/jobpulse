import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { sanitizeCallbackUrl } from "@/lib/redirect";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Edge-safe Auth.js v5 configuration (no Prisma or Node-only imports).
 * Shared between Edge middleware (`src/middleware.ts`) and full server auth (`src/auth.ts`).
 */
export const authConfig = {
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID ?? "",
      clientSecret: process.env.AUTH_GOOGLE_SECRET ?? "",
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  pages: {
    signIn: "/signin",
    error: "/signin",
  },
  cookies: {
    sessionToken: {
      name: isProduction ? "__Secure-authjs.session-token" : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
    callbackUrl: {
      name: isProduction ? "__Secure-authjs.callback-url" : "authjs.callback-url",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
    csrfToken: {
      name: isProduction ? "__Host-authjs.csrf-token" : "authjs.csrf-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
    pkceCodeVerifier: {
      name: isProduction ? "__Secure-authjs.pkce.code_verifier" : "authjs.pkce.code_verifier",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
        maxAge: 60 * 15,
      },
    },
    state: {
      name: isProduction ? "__Secure-authjs.state" : "authjs.state",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
        maxAge: 60 * 15,
      },
    },
  },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        if (user.id) {
          token.userId = user.id;
        }
        token.role = user.role ?? "USER";
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        const userId =
          typeof token.userId === "string"
            ? token.userId
            : typeof token.sub === "string"
              ? token.sub
              : undefined;
        if (userId) {
          session.user.id = userId;
        }
        if (typeof token.role === "string") {
          session.user.role = token.role;
        }
      }
      return session;
    },
    redirect({ url, baseUrl }) {
      if (url.startsWith("/")) {
        const safePath = sanitizeCallbackUrl(url, "/");
        return `${baseUrl}${safePath}`;
      }
      try {
        const target = new URL(url);
        if (target.origin === baseUrl) {
          return target.toString();
        }
      } catch {
        // Fall through to baseUrl for malformed URLs
      }
      return baseUrl;
    },
  },
  trustHost: true,
} satisfies NextAuthConfig;
