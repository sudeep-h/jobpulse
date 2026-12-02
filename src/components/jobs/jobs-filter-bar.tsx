"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import type { JobFacetCounts } from "@/lib/jobs-query";

interface JobsFilterBarProps {
  facets: JobFacetCounts;
  basePath?: string;
  hideCompanyFilter?: boolean;
}

const FILTER_LABELS: Record<string, string> = {
  q: "Search",
  country: "Region",
  location: "Location",
  workMode: "Work Mode",
  company: "Company",
  skill: "Skill",
  experience: "Experience",
  datePosted: "Posted",
  freshness: "ATS Pulse",
  hideGhostRisk: "Ghost Filter",
  hasSalary: "Salary",
  provider: "ATS",
};

export function JobsFilterBar({
  facets,
  basePath,
  hideCompanyFilter = false,
}: JobsFilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const targetPath = basePath ?? pathname;

  const urlQuery = searchParams.get("q") ?? "";
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync DOM input value when URL changes externally (back/forward or chip removal)
  useEffect(() => {
    if (inputRef.current && document.activeElement !== inputRef.current) {
      inputRef.current.value = urlQuery;
    }
  }, [urlQuery]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleSearchChange = (value: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      const trimmed = value.trim();
      const next = new URLSearchParams(searchParams.toString());
      if (trimmed) {
        next.set("q", trimmed);
      } else {
        next.delete("q");
      }
      next.delete("page");
      const qs = next.toString();
      router.replace(qs ? `${targetPath}?${qs}` : targetPath, { scroll: false });
    }, 300);
  };

  const updateParam = (key: string, value: string | boolean | null) => {
    if (key === "q" && value === null && inputRef.current) {
      inputRef.current.value = "";
    }
    const next = new URLSearchParams(searchParams.toString());
    if (value === null || value === "" || value === false) {
      next.delete(key);
    } else if (value === true) {
      next.set(key, "true");
    } else {
      next.set(key, value);
    }
    // Always reset pagination to page 1 when any filter or sort changes
    next.delete("page");
    const qs = next.toString();
    router.replace(qs ? `${targetPath}?${qs}` : targetPath, { scroll: false });
  };

  const clearAll = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    router.replace(targetPath, { scroll: false });
  };

  const activeChips: Array<{ key: string; label: string; value: string }> = [];
  for (const [key, value] of searchParams.entries()) {
    if (key === "page" || key === "sort" || key === "pageSize" || !value) continue;
    activeChips.push({
      key,
      label: FILTER_LABELS[key] ?? key,
      value:
        key === "hasSalary"
          ? "Disclosed only"
          : key === "hideGhostRisk"
            ? "Hide likely ghost"
            : key === "freshness" && value === "6h"
              ? "Just Opened (< 6h)"
              : value,
    });
  }

  return (
    <section
      aria-label="Search and filter jobs"
      className="rounded-2xl border border-[#DADCE0] bg-white p-5 space-y-4"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F6368]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z"
            />
          </svg>
          <input
            ref={inputRef}
            type="search"
            defaultValue={urlQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search title, company, location, or skill..."
            aria-label="Search jobs"
            className="w-full rounded-full border border-[#DADCE0] bg-[#F8F9FA] py-2.5 pl-10 pr-4 text-sm text-[#202124] placeholder:text-[#5F6368] focus:border-[#1A73E8] focus:bg-white focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by region"
          value={searchParams.get("country") ?? ""}
          onChange={(e) => updateParam("country", e.target.value)}
          className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none md:col-span-2"
        >
          <option value="">All Regions</option>
          <option value="India">India Only</option>
          <option value="United States">United States</option>
          <option value="Global">Global / Remote</option>
        </select>

        <select
          aria-label="Filter by location"
          value={searchParams.get("location") ?? ""}
          onChange={(e) => updateParam("location", e.target.value)}
          className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none md:col-span-3"
        >
          <option value="">All Cities</option>
          {facets.locations.map((loc) => (
            <option key={loc.value} value={loc.value}>
              {loc.value} ({loc.count})
            </option>
          ))}
        </select>

        <select
          aria-label="Sort jobs"
          value={searchParams.get("sort") ?? "newest"}
          onChange={(e) => updateParam("sort", e.target.value)}
          className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none md:col-span-2"
        >
          <option value="newest">Sort: Newest</option>
          <option value="verified">Sort: Recently Verified</option>
          <option value="company">Sort: Company A–Z</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <select
          aria-label="Filter by work mode"
          value={searchParams.get("workMode") ?? ""}
          onChange={(e) => updateParam("workMode", e.target.value)}
          className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none"
        >
          <option value="">Any Work Mode</option>
          <option value="REMOTE">Remote</option>
          <option value="HYBRID">Hybrid</option>
          <option value="ONSITE">Onsite</option>
        </select>

        {!hideCompanyFilter && (
          <select
            aria-label="Filter by company"
            value={searchParams.get("company") ?? ""}
            onChange={(e) => updateParam("company", e.target.value)}
            className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none"
          >
            <option value="">All Companies</option>
            {facets.companies.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name} ({c.count})
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filter by skill"
          value={searchParams.get("skill") ?? ""}
          onChange={(e) => updateParam("skill", e.target.value)}
          className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none"
        >
          <option value="">All Skills</option>
          {facets.skills.map((s) => (
            <option key={s.value} value={s.value}>
              {s.value} ({s.count})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by experience"
          value={searchParams.get("experience") ?? ""}
          onChange={(e) => updateParam("experience", e.target.value)}
          className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none"
        >
          <option value="">Any Experience</option>
          <option value="0-2">0–2 years</option>
          <option value="2-5">2–5 years</option>
          <option value="5-8">5–8 years</option>
          <option value="8+">8+ years</option>
        </select>

        <select
          aria-label="Filter by posted date"
          value={searchParams.get("datePosted") ?? ""}
          onChange={(e) => updateParam("datePosted", e.target.value)}
          className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124] focus:border-[#1A73E8] focus:outline-none"
        >
          <option value="">Any Date</option>
          <option value="24h">Last 24 hours</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#DADCE0] bg-[#F8F9FA] px-3 py-2 text-sm text-[#202124] hover:bg-[#F1F3F4]">
          <input
            type="checkbox"
            checked={searchParams.get("hasSalary") === "true"}
            onChange={(e) => updateParam("hasSalary", e.target.checked)}
            className="h-4 w-4 rounded border-[#DADCE0] accent-[#1A73E8]"
          />
          <span>Disclosed salary</span>
        </label>
      </div>

      {/* ATS Pulse Quick Filter Toggles */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[#5F6368]">ATS Pulse:</span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              "freshness",
              searchParams.get("freshness") === "6h" ? null : "6h",
            )
          }
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            searchParams.get("freshness") === "6h"
              ? "border-[#137333] bg-[#E6F4EA] text-[#137333]"
              : "border-[#DADCE0] bg-white text-[#3C4043] hover:bg-[#F1F3F4]"
          }`}
        >
          Just Opened (&lt; 6h)
        </button>

        <button
          type="button"
          onClick={() =>
            updateParam(
              "hideGhostRisk",
              searchParams.get("hideGhostRisk") !== "true",
            )
          }
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            searchParams.get("hideGhostRisk") === "true"
              ? "border-[#1A73E8] bg-[#E8F0FE] text-[#1967D2]"
              : "border-[#DADCE0] bg-white text-[#3C4043] hover:bg-[#F1F3F4]"
          }`}
        >
          Hide Likely Ghost
        </button>
      </div>

      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {activeChips.map((chip) => (
            <button
              key={`${chip.key}-${chip.value}`}
              type="button"
              onClick={() => updateParam(chip.key, null)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2] transition-colors hover:bg-[#D2E3FC]"
            >
              <span>
                {chip.label}: {chip.value}
              </span>
              <span aria-hidden="true" className="text-sm leading-none">
                ×
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={clearAll}
            className="rounded-full px-3 py-1 text-xs font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
          >
            Clear all filters
          </button>
        </div>
      )}
    </section>
  );
}
