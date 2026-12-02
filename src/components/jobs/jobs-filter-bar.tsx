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

const SELECT_CLASS =
  "rounded-lg border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-medium text-[#202124] focus:border-[#1A73E8] focus:outline-none hover:bg-[#F8F9FA]";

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
      className="rounded-2xl border border-[#DADCE0] bg-white p-4 space-y-3"
    >
      {/* Primary Dropdown Strip + Right-Aligned Sort */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by location"
            value={searchParams.get("location") ?? ""}
            onChange={(e) => updateParam("location", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">All Locations</option>
            {facets.locations.map((loc) => (
              <option key={loc.value} value={loc.value}>
                {loc.value} ({loc.count})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by work mode"
            value={searchParams.get("workMode") ?? ""}
            onChange={(e) => updateParam("workMode", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">All Work Modes</option>
            <option value="REMOTE">Remote</option>
            <option value="HYBRID">Hybrid</option>
            <option value="ONSITE">Onsite</option>
          </select>

          <select
            aria-label="Filter by experience"
            value={searchParams.get("experience") ?? ""}
            onChange={(e) => updateParam("experience", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">All Experience</option>
            <option value="0-2">0–2 years</option>
            <option value="2-5">2–5 years</option>
            <option value="5-8">5–8 years</option>
            <option value="8+">8+ years</option>
          </select>

          <select
            aria-label="Filter by ATS source"
            value={searchParams.get("provider") ?? ""}
            onChange={(e) => updateParam("provider", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">All ATS Sources</option>
            <option value="GREENHOUSE">Greenhouse</option>
            <option value="LEVER">Lever</option>
            <option value="ASHBY">Ashby</option>
          </select>

          <select
            aria-label="Filter by region"
            value={searchParams.get("country") ?? ""}
            onChange={(e) => updateParam("country", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">All Regions</option>
            <option value="India">India Only</option>
            <option value="United States">United States</option>
            <option value="Global">Global / Remote</option>
          </select>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs font-medium text-[#5F6368]">Sort by:</span>
          <select
            aria-label="Sort jobs"
            value={searchParams.get("sort") ?? "newest"}
            onChange={(e) => updateParam("sort", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="newest">Newest</option>
            <option value="match">Best Resume Match</option>
            <option value="verified">Recently Verified</option>
            <option value="company">Company A–Z</option>
          </select>
        </div>
      </div>

      {/* Secondary Search, Company/Skill Facets & ATS Pulse Toggles */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F3F4] pt-3">
        <div className="relative min-w-[220px] flex-1">
          <svg
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5F6368]"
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
            placeholder="Search roles, skills (React, Go), or companies..."
            aria-label="Search jobs"
            className="w-full rounded-lg border border-[#DADCE0] bg-[#F8F9FA] py-1.5 pl-8 pr-3 text-xs text-[#202124] placeholder:text-[#5F6368] focus:border-[#1A73E8] focus:bg-white focus:outline-none"
          />
        </div>

        {!hideCompanyFilter && (
          <select
            aria-label="Filter by company"
            value={searchParams.get("company") ?? ""}
            onChange={(e) => updateParam("company", e.target.value)}
            className={SELECT_CLASS}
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
          className={SELECT_CLASS}
        >
          <option value="">All Skills</option>
          {facets.skills.map((s) => (
            <option key={s.value} value={s.value}>
              {s.value} ({s.count})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by posted date"
          value={searchParams.get("datePosted") ?? ""}
          onChange={(e) => updateParam("datePosted", e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">Any Date</option>
          <option value="24h">Last 24h</option>
          <option value="7d">Last 7d</option>
          <option value="30d">Last 30d</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DADCE0] bg-[#F8F9FA] px-2.5 py-1.5 text-xs font-medium text-[#3C4043] hover:bg-[#F1F3F4]">
          <input
            type="checkbox"
            checked={searchParams.get("hasSalary") === "true"}
            onChange={(e) => updateParam("hasSalary", e.target.checked)}
            className="h-3.5 w-3.5 rounded border-[#DADCE0] accent-[#1A73E8]"
          />
          <span>Disclosed salary</span>
        </label>

        <button
          type="button"
          onClick={() =>
            updateParam(
              "freshness",
              searchParams.get("freshness") === "6h" ? null : "6h",
            )
          }
          className={`inline-flex cursor-pointer items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            searchParams.get("freshness") === "6h"
              ? "border-[#CEEAD6] bg-[#E6F4EA] text-[#137333]"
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
          className={`inline-flex cursor-pointer items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            searchParams.get("hideGhostRisk") === "true"
              ? "border-[#AECBFA] bg-[#E8F0FE] text-[#1967D2]"
              : "border-[#DADCE0] bg-white text-[#3C4043] hover:bg-[#F1F3F4]"
          }`}
        >
          Hide Likely Ghost
        </button>
      </div>

      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
