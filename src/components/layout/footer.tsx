import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-[#DADCE0] bg-white mt-auto">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-xs text-[#5F6368] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          <span className="font-medium text-[#202124]">JobPulse</span> · Verified public ATS feeds
          (Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Rippling, Breezy HR,
          Pinpoint) · Zero fabricated listings
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/jobs" className="hover:text-[#1A73E8]">
            Browse Jobs
          </Link>
          <Link href="/companies" className="hover:text-[#1A73E8]">
            Companies
          </Link>
          <Link href="/privacy" className="hover:text-[#1A73E8]">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-[#1A73E8]">
            Terms of Service
          </Link>
          <Link href="/api/health" className="hover:text-[#1A73E8]">
            System Health
          </Link>
        </div>
      </div>
    </footer>
  );
}
