import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms of Service governing use of the JobPulse IT job-market intelligence and career tracking platform.",
};

const LAST_UPDATED = "December 1, 2026";

export default function TermsOfServicePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]">
            JobPulse Legal · Terms of Service
          </span>
          <span className="text-xs text-[#5F6368]">Last updated: {LAST_UPDATED}</span>
        </div>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#202124] sm:text-3xl">
          JobPulse Terms of Service
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5F6368]">
          By accessing or using JobPulse, you agree to these Terms of Service. Please review them
          carefully alongside our{" "}
          <Link href="/privacy" className="font-medium text-[#1A73E8] hover:underline">
            Privacy Policy
          </Link>
          .
        </p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-[#202124]">
          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              1. Platform Description
            </h2>
            <p className="mt-2 text-[#5F6368]">
              JobPulse provides India-first IT job-market intelligence, verified public ATS job
              discovery, company hiring analytics, and authenticated career workspace tools
              (profile management, deterministic resume matching, learning roadmaps, and
              application pipeline tracking).
            </p>
          </section>

          <section className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-5">
            <h2 className="text-base font-semibold text-[#202124]">
              2. External ATS Job Listings & Employer Links
            </h2>
            <p className="mt-2 text-[#5F6368]">
              Job openings displayed on JobPulse are aggregated from publicly accessible company
              Applicant Tracking System (ATS) feeds (such as Greenhouse, Lever, and Ashby). All job
              descriptions, trademarks, company names, and external application URLs belong solely to
              their respective employers. When you click{" "}
              <span className="font-medium text-[#202124]">Apply</span> or{" "}
              <span className="font-medium text-[#202124]">Company Careers Page</span>, you leave
              JobPulse and interact directly with the employer&rsquo;s external ATS portal under
              that employer&rsquo;s own terms and privacy practices.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              3. Data Accuracy & No Employment Guarantee
            </h2>
            <p className="mt-2 text-[#5F6368]">
              JobPulse displays observed ATS data, freshness timestamps, and deterministic match
              signals without fabricating job listings, compensation figures, or match scores.
              However, employers may close, edit, or fill roles between scheduled ATS syncs.
              JobPulse is provided on an &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo; basis
              and makes no guarantee of job availability, interview selection, or hiring outcomes.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              4. User Accounts & Acceptable Use
            </h2>
            <p className="mt-2 text-[#5F6368]">
              Authenticated workspace features require signing in via Google OAuth. You are
              responsible for maintaining control of your Google account and agree not to:
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-[#5F6368]">
              <li>
                Attempt unauthorized access to private APIs, other users&rsquo; profiles, resumes,
                or application records.
              </li>
              <li>
                Disrupt, overload, or bypass security controls on JobPulse infrastructure or
                connected ATS endpoints.
              </li>
              <li>
                Use automated scrapers against JobPulse in a manner that degrades service
                availability for other users.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-semibold text-[#202124]">
              5. Modifications & Contact
            </h2>
            <p className="mt-2 text-[#5F6368]">
              JobPulse may update these Terms of Service as new features launch. Continued use of
              the platform after updates constitutes acceptance of the revised terms. For questions
              regarding these terms, contact{" "}
              <a
                href="mailto:privacy@jobpulse.in"
                className="font-medium text-[#1A73E8] hover:underline"
              >
                privacy@jobpulse.in
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#DADCE0] pt-5 text-xs text-[#5F6368]">
          <Link href="/privacy" className="font-medium text-[#1A73E8] hover:underline">
            ← Read Privacy Policy
          </Link>
          <Link href="/jobs" className="hover:text-[#1A73E8] hover:underline">
            Back to Live Jobs
          </Link>
        </div>
      </div>
    </main>
  );
}
