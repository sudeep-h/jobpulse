import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CompaniesSearchBar } from "@/components/companies/companies-search-bar";
import { CompaniesGridSkeleton } from "@/components/ui/m3-skeletons";
import {
  companiesQuerySchema,
  queryCompaniesDirectory,
} from "@/lib/companies-query";
import { formatProviderLabel } from "@/lib/format";

export const metadata: Metadata = {
  title: "Companies",
  description:
    "Explore verified tech companies hiring in India and remotely, with real active job counts and top demanded skills.",
};

type SearchParamsRecord = Record<string, string | string[] | undefined>;

async function CompaniesDirectoryContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<SearchParamsRecord>;
}) {
  await connection();
  const raw = await searchParamsPromise;
  const rawQ = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const { q } = companiesQuerySchema.parse({ q: rawQ });
  const companies = await queryCompaniesDirectory(q);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#202124]">
            Company Hiring Intelligence
          </h1>
          <p className="mt-1 text-sm text-[#5F6368]">
            {companies.length} verified companies with active ATS openings
          </p>
        </div>
      </div>

      <CompaniesSearchBar />

      {companies.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-[#202124]">No matching companies found</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#5F6368]">
            Try clearing your search query to view all verified companies with active ATS openings.
          </p>
          <Link
            href="/companies"
            className="mt-5 inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1557B0]"
          >
            View all companies
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {companies.map((company) => (
            <article
              key={company.id}
              className="flex flex-col justify-between rounded-2xl border border-[#DADCE0] bg-white p-6 transition-colors hover:border-[#BDC1C6]"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#202124]">
                      <Link
                        href={`/companies/${company.slug}`}
                        className="hover:text-[#1A73E8] transition-colors"
                      >
                        {company.name}
                      </Link>
                    </h2>
                    {company.industry && (
                      <p className="mt-0.5 text-xs text-[#5F6368]">{company.industry}</p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-semibold text-[#1967D2]">
                    {company.activeJobsCount} active
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {company.providers.map((provider) => (
                    <span
                      key={provider}
                      className="rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[11px] font-medium text-[#3C4043]"
                    >
                      {formatProviderLabel(provider)}
                    </span>
                  ))}
                  {company.hiringLocations.slice(0, 3).map((loc) => (
                    <span
                      key={loc.location}
                      className="rounded-full border border-[#DADCE0] bg-white px-2.5 py-0.5 text-[11px] text-[#5F6368]"
                    >
                      {loc.location} ({loc.count})
                    </span>
                  ))}
                </div>

                {company.topSkills.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#5F6368]">
                      Top Demanded Skills
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {company.topSkills.slice(0, 4).map((skill) => (
                        <span
                          key={skill.skill}
                          className="rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2]"
                        >
                          {skill.skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[#DADCE0] pt-4">
                <Link
                  href={`/companies/${company.slug}`}
                  className="text-xs font-medium text-[#1A73E8] hover:underline"
                >
                  View intelligence →
                </Link>
                {company.careersUrl && (
                  <a
                    href={company.careersUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[#5F6368] hover:text-[#202124]"
                  >
                    Careers ↗
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<CompaniesGridSkeleton />}>
        <CompaniesDirectoryContent searchParamsPromise={searchParams} />
      </Suspense>
    </main>
  );
}
