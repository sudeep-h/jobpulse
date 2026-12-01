import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { signInWithGoogleAction } from "@/app/actions/auth";
import { BrandLogo } from "@/components/ui/brand-logo";
import { getOptionalSession } from "@/lib/auth-guard";
import { isAuthConfigured } from "@/lib/env";
import { sanitizeCallbackUrl } from "@/lib/redirect";

export const metadata: Metadata = {
  title: "Sign In",
  description:
    "Sign in to JobPulse with Google OAuth to manage your profile, private resumes, deterministic job matches, and applications.",
};

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  AccessDenied:
    "Google sign-in was cancelled or denied. Please grant permission to continue.",
  OAuthSignin:
    "Unable to start Google sign-in. Please verify your connection and try again.",
  OAuthCallback:
    "Google sign-in could not be completed. Please try signing in again.",
  OAuthCallbackError:
    "Google sign-in could not be completed. Please try signing in again.",
  OAuthCreateAccount:
    "Unable to create your JobPulse account from this Google profile.",
  OAuthAccountNotLinked:
    "An account with this email already exists using a different sign-in method.",
  Configuration:
    "Google OAuth environment variables are not configured yet on this deployment.",
  SessionRequired:
    "Please sign in with Google to access your private JobPulse workspace.",
};

function getAuthErrorMessage(errorCode: string | undefined): string | null {
  if (!errorCode) return null;
  return (
    AUTH_ERROR_MESSAGES[errorCode] ??
    "Sign-in encountered an unexpected error. Please try again."
  );
}

function SignInSkeleton() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16 sm:px-6">
      <div className="h-96 animate-pulse rounded-2xl border border-[#DADCE0] bg-white p-8">
        <div className="h-6 w-36 rounded-full bg-[#E8F0FE]" />
        <div className="mt-5 h-7 w-56 rounded bg-[#F1F3F4]" />
        <div className="mt-3 h-4 w-full rounded bg-[#F1F3F4]" />
        <div className="mt-8 h-12 w-full rounded-full bg-[#E8F0FE]" />
      </div>
    </main>
  );
}

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  await connection();

  const resolvedParams = await searchParams;
  let safeCallbackUrl = sanitizeCallbackUrl(resolvedParams.callbackUrl, "/profile");
  if (safeCallbackUrl === "/signin" || safeCallbackUrl.startsWith("/signin?")) {
    safeCallbackUrl = "/profile";
  }

  const session = await getOptionalSession();
  if (session?.user?.id && !resolvedParams.error) {
    redirect(safeCallbackUrl);
  }

  const errorMessage = getAuthErrorMessage(resolvedParams.error);
  const authConfigured = isAuthConfigured();

  return (
    <main className="mx-auto max-w-lg px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-8 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            aria-label="JobPulse home"
            className="inline-flex items-center transition-opacity hover:opacity-90"
          >
            <BrandLogo size="md" />
          </Link>
          <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]">
            Google OAuth · Auth.js v5
          </span>
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-[#202124]">
          Sign in to JobPulse
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#5F6368]">
          Public ATS job discovery and company hiring intelligence remain open to everyone.
          Sign in with your Google account to unlock your private workspace:
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-3 text-sm text-[#C5221F]"
          >
            {errorMessage}
          </div>
        )}

        {!authConfigured && !errorMessage && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-[#FDD663] bg-[#FEF7E0] px-4 py-3 text-xs leading-relaxed text-[#B06000]"
          >
            Auth configuration is incomplete in this environment (`AUTH_SECRET`,{" "}
            `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`). Configure these variables to complete
            live Google OAuth login.
          </div>
        )}

        <ul className="mt-6 space-y-2.5 text-sm text-[#202124]">
          <li className="flex items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#1A73E8]" />
            Personalized target roles, hubs, and work-mode preferences
          </li>
          <li className="flex items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#1A73E8]" />
            Private resume uploads on Cloudflare R2 with signed URLs
          </li>
          <li className="flex items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#1A73E8]" />
            Deterministic resume matching, roadmaps, and pipeline tracker
          </li>
        </ul>

        <form action={signInWithGoogleAction} className="mt-7">
          <input type="hidden" name="callbackUrl" value={safeCallbackUrl} />
          <button
            type="submit"
            className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-full bg-[#1A73E8] px-5 py-3 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8]"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white">
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29a11.98 11.98 0 0 0 0 10.76l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            </span>
            Continue with Google
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-4 border-t border-[#DADCE0] pt-5 text-xs text-[#5F6368]">
          <Link href="/jobs" className="hover:text-[#1A73E8] hover:underline">
            Browse Live Jobs
          </Link>
          <span>·</span>
          <Link href="/companies" className="hover:text-[#1A73E8] hover:underline">
            Explore Companies
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  return (
    <Suspense fallback={<SignInSkeleton />}>
      <SignInContent searchParams={searchParams} />
    </Suspense>
  );
}
