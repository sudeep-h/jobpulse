import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to JobPulse for saved jobs, private resumes, deterministic matching, and roadmaps.",
};

export default function SignInPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16 sm:px-6">
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-8 shadow-xs">
        <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]">
          Google OAuth · Coming in Auth Milestone
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#202124]">
          Sign in to JobPulse
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#5F6368]">
          Public ATS job discovery, company hiring intelligence, and market trends are open without
          an account. Google OAuth sign-in will unlock private features:
        </p>

        <ul className="mt-5 space-y-2.5 text-sm text-[#202124]">
          <li className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-[#1A73E8]" />
            Private resume uploads on Cloudflare R2 with signed URLs
          </li>
          <li className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-[#1A73E8]" />
            Deterministic resume-to-job match breakdowns
          </li>
          <li className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-[#1A73E8]" />
            Skill-gap learning roadmaps and private application tracker
          </li>
        </ul>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/jobs"
            className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1557B0]"
          >
            Explore Live Jobs
          </Link>
          <Link
            href="/companies"
            className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-5 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
          >
            Browse Companies
          </Link>
        </div>
      </div>
    </main>
  );
}
