"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SkillRoiReportDto } from "@/lib/matching/skill-roi";

interface SkillRoiCardProps {
  initialReport: SkillRoiReportDto;
}

export function SkillRoiCard({ initialReport }: SkillRoiCardProps) {
  const router = useRouter();
  const [report, setReport] = useState<SkillRoiReportDto>(initialReport);
  const [selectedResumeId, setSelectedResumeId] = useState<string>(
    initialReport.resume?.id ?? "",
  );
  const [loadingResume, setLoadingResume] = useState(false);
  const [buildingSkill, setBuildingSkill] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!report.hasResume) {
    return (
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-0.5 text-xs font-medium text-[#1967D2]">
              Personal Skill ROI Calculator
            </span>
            <h2 className="mt-2 text-lg font-semibold text-[#202124]">
              Upload a Resume to Simulate High-ROI Skills
            </h2>
            <p className="mt-1 text-sm text-[#5F6368]">
              Once you upload a PDF or DOCX resume, JobPulse evaluates up to 250 active roles in
              memory to show which single skills unlock the most 75%+ strong matches.
            </p>
          </div>
          <Link
            href="/resumes"
            className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
          >
            Upload Resume →
          </Link>
        </div>
      </section>
    );
  }

  const handleResumeChange = async (nextResumeId: string) => {
    setSelectedResumeId(nextResumeId);
    setErrorMessage(null);
    setLoadingResume(true);

    try {
      const res = await fetch(
        `/api/matches/skill-roi?resumeVersionId=${encodeURIComponent(nextResumeId)}`,
      );
      const payload = (await res.json()) as
        | SkillRoiReportDto
        | { error?: { message?: string } };

      if (!res.ok || !("hasResume" in payload)) {
        setErrorMessage(
          ("error" in payload && payload.error?.message) ||
            "Unable to recalculate Skill ROI for this resume.",
        );
        return;
      }

      setReport(payload);
    } catch {
      setErrorMessage("Network error while updating Skill ROI calculations.");
    } finally {
      setLoadingResume(false);
    }
  };

  const handleBuildStudyPlan = async (targetSkill: string) => {
    setErrorMessage(null);
    setBuildingSkill(targetSkill);

    try {
      const res = await fetch("/api/roadmaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "skill",
          targetSkill,
          resumeVersionId: selectedResumeId || undefined,
        }),
      });

      const payload = (await res.json()) as {
        roadmap?: { id: string };
        error?: { message?: string };
      };

      if (!res.ok || !payload.roadmap?.id) {
        setErrorMessage(
          payload.error?.message || `Unable to create study plan for ${targetSkill}.`,
        );
        return;
      }

      router.push(`/roadmaps/${payload.roadmap.id}`);
    } catch {
      setErrorMessage("Network error while creating your study plan.");
    } finally {
      setBuildingSkill(null);
    }
  };

  return (
    <section
      aria-label="Personal Skill ROI Calculator"
      className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-7 space-y-5"
    >
      <div className="flex flex-col gap-4 border-b border-[#DADCE0] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-[#202124]">
              Personal Skill ROI Calculator
            </h2>
            <span className="inline-flex items-center rounded-full bg-[#E6F4EA] px-2.5 py-0.5 text-xs font-medium text-[#137333]">
              Deterministic · Zero LLM Cost
            </span>
          </div>
          <p className="text-sm text-[#5F6368]">
            Baseline:{" "}
            <span className="font-semibold text-[#202124]">
              {report.currentStrongMatches} strong{" "}
              {report.currentStrongMatches === 1 ? "match" : "matches"}
            </span>{" "}
            across{" "}
            <span className="font-semibold text-[#202124]">
              {report.evaluatedJobsCount} live{" "}
              {report.evaluatedJobsCount === 1 ? "role" : "roles"}
            </span>
            {report.nearMissJobsCount > 0 && (
              <span>
                {" "}
                · {report.nearMissJobsCount} near-miss{" "}
                {report.nearMissJobsCount === 1 ? "role" : "roles"} (40–74%) analyzed
              </span>
            )}
          </p>
        </div>

        {report.resumes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="roi-resume-select" className="text-xs font-medium text-[#5F6368]">
              Resume Version:
            </label>
            <select
              id="roi-resume-select"
              value={selectedResumeId}
              disabled={loadingResume || buildingSkill !== null}
              onChange={(e) => handleResumeChange(e.target.value)}
              className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs font-medium text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
            >
              {report.resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                  {r.isDefault ? " (Default)" : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-3 text-xs text-[#C5221F]"
        >
          {errorMessage}
        </div>
      )}

      {report.topCombo && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#D2E3FC] bg-[#E8F0FE] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#1967D2]">
              Highest-Leverage 2-Skill Combo
            </p>
            <p className="text-sm font-medium text-[#202124]">
              Add{" "}
              <span className="font-semibold">
                {report.topCombo.skills[0]} + {report.topCombo.skills[1]}
              </span>{" "}
              to unlock{" "}
              <span className="font-semibold text-[#137333]">
                +{report.topCombo.unlockedStrongRoles}{" "}
                {report.topCombo.unlockedStrongRoles === 1 ? "role" : "roles"}
              </span>{" "}
              (~{report.topCombo.combinedHours}h estimated study)
            </p>
          </div>
          <button
            type="button"
            disabled={buildingSkill !== null || loadingResume}
            onClick={() => handleBuildStudyPlan(report.topCombo!.skills[0])}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1A73E8] px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Start with {report.topCombo.skills[0]}
          </button>
        </div>
      )}

      {loadingResume ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 animate-pulse">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-36 rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-4"
            />
          ))}
        </div>
      ) : report.candidates.length === 0 ? (
        <div className="rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-5 text-sm text-[#5F6368]">
          {report.evaluatedJobsCount === 0
            ? "No active ingested jobs are available yet to run Skill ROI simulations."
            : "No near-miss skill gaps (40–74% match) were detected for this resume across active roles."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {report.candidates.map((candidate, index) => {
            const isBuilding = buildingSkill === candidate.skill;
            return (
              <div
                key={candidate.skill}
                className="flex flex-col justify-between rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-5 transition-colors hover:border-[#AECBFA]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wide text-[#5F6368]">
                        Rank #{index + 1}
                      </span>
                      <h3 className="text-base font-semibold text-[#202124]">
                        {candidate.skill}
                      </h3>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full bg-[#E6F4EA] px-2.5 py-0.5 text-xs font-semibold text-[#137333]">
                      +{candidate.unlockedStrongRoles}{" "}
                      {candidate.unlockedStrongRoles === 1 ? "role" : "roles"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="inline-flex items-center rounded-full border border-[#DADCE0] bg-white px-2.5 py-0.5 font-medium text-[#3C4043]">
                      +{candidate.avgScoreLift} pts avg lift
                    </span>
                    <span className="inline-flex items-center rounded-full border border-[#DADCE0] bg-white px-2.5 py-0.5 font-medium text-[#3C4043]">
                      ~{candidate.estimatedHours}h study
                    </span>
                    <span className="inline-flex items-center rounded-full border border-[#DADCE0] bg-white px-2.5 py-0.5 text-[#5F6368]">
                      {candidate.affectedJobsCount} open{" "}
                      {candidate.affectedJobsCount === 1 ? "role" : "roles"}
                    </span>
                  </div>

                  {candidate.bridgeFromSkill && (
                    <div>
                      <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2]">
                        Bridge from {candidate.bridgeFromSkill}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={buildingSkill !== null}
                  onClick={() => handleBuildStudyPlan(candidate.skill)}
                  className="mt-4 inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-[#1A73E8] bg-white px-4 py-2 text-xs font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isBuilding ? "Building Study Plan..." : "Build Study Plan"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
