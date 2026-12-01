import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How JobPulse accesses, uses, stores, and protects Google OAuth user data and career profile information.",
};

const LAST_UPDATED = "December 1, 2026";

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]">
            JobPulse Legal · Privacy Policy
          </span>
          <span className="text-xs text-[#5F6368]">Last updated: {LAST_UPDATED}</span>
        </div>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#202124] sm:text-3xl">
          JobPulse Privacy Policy
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5F6368]">
          JobPulse (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;JobPulse&rdquo;) is an
          India-first IT job-market intelligence platform. This Privacy Policy explains how
          JobPulse accesses, uses, stores, and protects your information when you browse public job
          listings or sign in with Google OAuth.
        </p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-[#202124]">
          <section className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-5">
            <h2 className="text-base font-semibold text-[#202124]">
              1. Google OAuth Data We Access
            </h2>
            <p className="mt-2 text-[#5F6368]">
              Public ATS job discovery and company intelligence pages on JobPulse can be accessed
              without creating an account. If you choose to sign in using Google Sign-In (Auth.js
              v5), JobPulse requests only basic Google account profile scopes and receives:
            </p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[#202124]">
              <li>
                <span className="font-medium">Full Name</span> — displayed in your JobPulse
                navigation menu and profile header.
              </li>
              <li>
                <span className="font-medium">Email Address</span> — used as your unique account
                identifier for authentication and account communication.
              </li>
              <li>
                <span className="font-medium">Profile Avatar URL</span> — displayed alongside your
                account menu and profile page.
              </li>
            </ul>
            <p className="mt-3 text-xs text-[#5F6368]">
              JobPulse does not request access to your Gmail messages, Google Drive files, Google
              Contacts, or Google Calendar.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              2. How JobPulse Uses Your Data
            </h2>
            <p className="mt-2 text-[#5F6368]">
              JobPulse uses your Google OAuth account data and optional profile preferences solely
              to provide core platform functionality:
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-[#5F6368]">
              <li>Authenticate your session and keep your private workspace secure.</li>
              <li>
                Store your career preferences (headline, years of experience, preferred Indian/remote
                locations, work modes, and target roles) on your{" "}
                <Link href="/profile" className="font-medium text-[#1A73E8] hover:underline">
                  Profile
                </Link>
                .
              </li>
              <li>
                Isolate private user data (saved jobs, uploaded resumes, deterministic skill
                matches, learning roadmaps, and tracked applications) strictly under your user ID.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              3. Data Storage & Security Protections
            </h2>
            <p className="mt-2 text-[#5F6368]">
              Your account metadata, OAuth provider link, and career profile are stored securely in{" "}
              <span className="font-medium text-[#202124]">Neon PostgreSQL</span> over TLS, and
              uploaded resume files for upcoming resume-matching features are stored in private{" "}
              <span className="font-medium text-[#202124]">Cloudflare R2</span> object storage
              accessed only via short-lived signed URLs. JobPulse protects your session and private
              resources using:
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-[#5F6368]">
              <li>
                Encrypted, HTTP-only, <code className="text-xs text-[#202124]">SameSite=Lax</code>{" "}
                session cookies with <code className="text-xs text-[#202124]">Secure</code> enabled
                in production.
              </li>
              <li>
                Strict server-side authorization checks verifying{" "}
                <code className="text-xs text-[#202124]">session.user.id === resource.userId</code>{" "}
                before reading or modifying any private record.
              </li>
              <li>
                Validated internal callback redirects to prevent open-redirect vulnerabilities.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              4. Zero Third-Party Selling or Ad Sharing
            </h2>
            <p className="mt-2 text-[#5F6368]">
              JobPulse <span className="font-medium text-[#202124]">never sells, rents, or trades</span>{" "}
              your personal information or Google OAuth user data to third-party advertisers,
              recruiters, data brokers, or marketing networks. Data is processed only by core
              infrastructure providers required to operate JobPulse (PostgreSQL hosting on Neon,
              private object storage on Cloudflare R2, and application hosting on Vercel).
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              5. Your Rights & Account Deletion
            </h2>
            <p className="mt-2 text-[#5F6368]">
              You can view or update your career profile preferences at any time from your{" "}
              <Link href="/profile" className="font-medium text-[#1A73E8] hover:underline">
                JobPulse Profile
              </Link>
              , or revoke JobPulse&rsquo;s OAuth access directly from your Google Account permissions
              settings. To request permanent deletion of your JobPulse account and all associated
              database records (profile, OAuth links, sessions, saved items, resumes, and
              application records), email us using the contact address below.
            </p>
          </section>

          <section className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-5">
            <h2 className="text-base font-semibold text-[#202124]">6. Contact Us</h2>
            <p className="mt-2 text-[#5F6368]">
              If you have privacy questions or would like to request data export or account
              deletion for JobPulse, please contact:
            </p>
            <p className="mt-2.5">
              <a
                href="mailto:privacy@jobpulse.in"
                className="font-medium text-[#1A73E8] hover:underline"
              >
                privacy@jobpulse.in
              </a>
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#DADCE0] pt-5 text-xs text-[#5F6368]">
          <Link href="/terms" className="font-medium text-[#1A73E8] hover:underline">
            Read Terms of Service →
          </Link>
          <Link href="/jobs" className="hover:text-[#1A73E8] hover:underline">
            Back to Live Jobs
          </Link>
        </div>
      </div>
    </main>
  );
}
