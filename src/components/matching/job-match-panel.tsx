"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MatchBadge, TIER_LABELS } from "@/components/matching/match-badge";
import type { AiFitVerdict, JobMatchResponse } from "@/lib/matching/types";

export interface ResumeVersionOption {
  id: string;
  label: string;
  isDefault: boolean;
}

export type JobMatchInitialState =
  | { status: "signed_out" }
  | { status: "no_resume" }
  | {
      status: "ready";
      resumes: ResumeVersionOption[];
      initialMatch: JobMatchResponse;
      existingRoadmapsByResume?: Record<string, string>;
    };

interface JobMatchPanelProps {
  jobId: string;
  state: JobMatchInitialState;
}

const VERDICT_STYLES: Record<AiFitVerdict, string> = {
  "Strong Fit": "bg-[#E6F4EA] text-[#137333]",
  "Good Fit": "bg-[#E8F0FE] text-[#1A73E8]",
  "Stretch Role": "bg-[#FEF7E0] text-[#B06000]",
  "Significant Gap": "bg-[#FCE8E6] text-[#C5221F]",
};

function barColorClass(score: number): string {
  if (score >= 75) return "bg-[#137333]";
  if (score >= 55) return "bg-[#1A73E8]";
  if (score >= 35) return "bg-[#F9AB00]";
  return "bg-[#80868B]";
}

function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function JobMatchPanel({ jobId, state }: JobMatchPanelProps) {
  if (state.status === "signed_out") {
    return (
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#202124]">
              Personalized Resume Match
            </h2>
            <p className="mt-1 text-sm text-[#5F6368]">
              Sign in and upload a resume to see your deterministic match score, skill gaps, and
              optional AI deep analysis.
            </p>
          </div>
          <Link
            href={`/signin?callbackUrl=${encodeURIComponent(`/jobs/${jobId}`)}`}
            className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
          >
            Sign in to Match
          </Link>
        </div>
      </section>
    );
  }

  if (state.status === "no_resume") {
    return (
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#202124]">
              Upload a Resume to Unlock Match Scoring
            </h2>
            <p className="mt-1 text-sm text-[#5F6368]">
              You are signed in, but you haven&apos;t uploaded a PDF or DOCX resume yet. Add one to
              calculate your transparent skill and experience fit for this role.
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

  return (
    <ReadyJobMatchPanel
      jobId={jobId}
      resumes={state.resumes}
      initialMatch={state.initialMatch}
      existingRoadmapsByResume={state.existingRoadmapsByResume ?? {}}
    />
  );
}

function ReadyJobMatchPanel({
  jobId,
  resumes,
  initialMatch,
  existingRoadmapsByResume,
}: {
  jobId: string;
  resumes: ResumeVersionOption[];
  initialMatch: JobMatchResponse;
  existingRoadmapsByResume: Record<string, string>;
}) {
  const router = useRouter();
  const [selectedResumeId, setSelectedResumeId] = useState(initialMatch.resume.id);
  const [matchData, setMatchData] = useState<JobMatchResponse>(initialMatch);
  const [roadmapsByResume, setRoadmapsByResume] = useState<Record<string, string>>(
    existingRoadmapsByResume,
  );
  const [switchingResume, setSwitchingResume] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [generatingRoadmap, setGeneratingRoadmap] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  const handleResumeChange = async (nextResumeId: string) => {
    setSelectedResumeId(nextResumeId);
    setPanelError(null);
    setSwitchingResume(true);

    try {
      const res = await fetch(
        `/api/jobs/${encodeURIComponent(jobId)}/match?resumeVersionId=${encodeURIComponent(
          nextResumeId,
        )}`,
      );
      const payload = (await res.json()) as
        | JobMatchResponse
        | { error?: { message?: string } };

      if (!res.ok || !("match" in payload)) {
        setPanelError(
          ("error" in payload && payload.error?.message) ||
            "Unable to compute match score for the selected resume.",
        );
        return;
      }

      setMatchData(payload);
    } catch {
      setPanelError("Network error while switching resume versions.");
    } finally {
      setSwitchingResume(false);
    }
  };

  const handleRunAiAnalysis = async () => {
    setPanelError(null);
    setRunningAi(true);

    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/match/ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeVersionId: selectedResumeId }),
      });

      const payload = (await res.json()) as
        | JobMatchResponse
        | { error?: { message?: string } };

      if (!res.ok || !("match" in payload)) {
        setPanelError(
          ("error" in payload && payload.error?.message) ||
            "AI deep analysis could not be completed right now.",
        );
        return;
      }

      setMatchData(payload);
    } catch {
      setPanelError("Network error while running AI deep analysis.");
    } finally {
      setRunningAi(false);
    }
  };

  const handleGenerateRoadmap = async () => {
    setPanelError(null);
    setGeneratingRoadmap(true);

    try {
      const res = await fetch("/api/roadmaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "job",
          jobId,
          resumeVersionId: selectedResumeId,
        }),
      });

      const payload = (await res.json()) as {
        roadmap?: { id: string };
        error?: { message?: string };
      };

      if (!res.ok || !payload.roadmap?.id) {
        setPanelError(
          payload.error?.message || "Unable to generate a learning roadmap right now.",
        );
        return;
      }

      const roadmapId = payload.roadmap.id;
      setRoadmapsByResume((prev) => ({ ...prev, [selectedResumeId]: roadmapId }));
      router.push(`/roadmaps/${roadmapId}`);
    } catch {
      setPanelError("Network error while generating your learning roadmap.");
    } finally {
      setGeneratingRoadmap(false);
    }
  };

  const { match, aiAnalysis, aiGeneratedAt, aiQuota, aiConfigured } = matchData;
  const existingRoadmapId = roadmapsByResume[selectedResumeId];

  const categories = [
    {
      label: `Required Skills (${match.requiredSkillsWeight}%)`,
      score: match.categoryScores.requiredSkills,
    },
    ...(match.preferredSkillsWeight > 0
      ? [
          {
            label: `Preferred Skills (${match.preferredSkillsWeight}%)`,
            score: match.categoryScores.preferredSkills,
          },
        ]
      : []),
    { label: "Experience Fit (15%)", score: match.categoryScores.experience },
    { label: "Role Alignment (10%)", score: match.categoryScores.role },
    { label: "Location & Work Mode (10%)", score: match.categoryScores.location },
  ];

  const aiDisabled =
    runningAi || switchingResume || (!aiAnalysis && (!aiConfigured || aiQuota.remaining <= 0));

  return (
    <section
      aria-label="Resume match breakdown"
      className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-7 space-y-6"
    >
      {/* Top Bar: Score Overview & Resume Switcher */}
      <div className="flex flex-col gap-4 border-b border-[#DADCE0] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border border-[#DADCE0] bg-[#F8F9FA]">
            <span className="text-xl font-bold leading-none text-[#202124]">
              {match.overallScore}%
            </span>
            <span className="mt-1 text-[10px] font-medium uppercase tracking-wide text-[#5F6368]">
              Score
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-[#202124]">Resume Match Breakdown</h2>
              <MatchBadge score={match.overallScore} tier={match.tier} />
              <span className="text-xs font-medium text-[#5F6368]">
                ({TIER_LABELS[match.tier]})
              </span>
            </div>
            <div className="h-2 w-56 max-w-full overflow-hidden rounded-full bg-[#F1F3F4]">
              <div
                style={{ width: `${match.overallScore}%` }}
                className={`h-full rounded-full transition-all ${barColorClass(match.overallScore)}`}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="resume-version-select" className="text-xs font-medium text-[#5F6368]">
            Resume Version:
          </label>
          <select
            id="resume-version-select"
            value={selectedResumeId}
            disabled={switchingResume || runningAi}
            onChange={(e) => handleResumeChange(e.target.value)}
            className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs font-medium text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
          >
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
                {r.isDefault ? " (Default)" : ""}
              </option>
            ))}
          </select>
          <Link
            href="/resumes"
            className="rounded-full border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
          >
            Manage
          </Link>
          {existingRoadmapId ? (
            <Link
              href={`/roadmaps/${existingRoadmapId}`}
              className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-4 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
            >
              View Roadmap →
            </Link>
          ) : (
            <button
              type="button"
              disabled={generatingRoadmap || switchingResume}
              onClick={handleGenerateRoadmap}
              className="inline-flex cursor-pointer items-center justify-center rounded-full bg-[#1A73E8] px-4 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {generatingRoadmap ? "Generating Roadmap..." : "Generate Learning Roadmap"}
            </button>
          )}
        </div>
      </div>

      {panelError && (
        <div
          role="alert"
          className="rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-3 text-xs text-[#C5221F]"
        >
          {panelError}
        </div>
      )}

      {/* Category Progress Bars + Plain-English Reasons */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
            Deterministic Category Breakdown
          </h3>
          <div className="space-y-2.5">
            {categories.map((cat) => (
              <div key={cat.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#202124]">{cat.label}</span>
                  <span className="font-semibold text-[#202124]">{cat.score}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F3F4]">
                  <div
                    style={{ width: `${cat.score}%` }}
                    className={`h-full rounded-full transition-all ${barColorClass(cat.score)}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
            Score Explanation
          </h3>
          <ul className="space-y-2 text-xs leading-relaxed text-[#3C4043]">
            {match.reasons.map((reason, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1A73E8]" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Color-Coded Skill Chips */}
      <div className="grid grid-cols-1 gap-4 border-t border-[#DADCE0] pt-5 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#137333]">
            Matched Skills ({match.matchedSkills.length})
          </p>
          {match.matchedSkills.length === 0 ? (
            <p className="text-xs text-[#5F6368]">No direct canonical matches yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {match.matchedSkills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center rounded-full bg-[#E6F4EA] px-2.5 py-1 text-xs font-medium text-[#137333]"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#1967D2]">
            Partial / Transferable Skills ({match.partialSkills.length})
          </p>
          {match.partialSkills.length === 0 ? (
            <p className="text-xs text-[#5F6368]">No adjacent skill transfers needed.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {match.partialSkills.map((pair) => (
                <span
                  key={`${pair.jobSkill}-${pair.resumeSkill}`}
                  className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-1 text-xs font-medium text-[#1967D2]"
                >
                  {pair.resumeSkill} → {pair.jobSkill}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#C5221F]">
            Missing Required Skills ({match.missingRequiredSkills.length})
          </p>
          {match.missingRequiredSkills.length === 0 ? (
            <p className="text-xs text-[#5F6368]">None — all required skills covered.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {match.missingRequiredSkills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center rounded-full bg-[#FCE8E6] px-2.5 py-1 text-xs font-medium text-[#C5221F]"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#B06000]">
            Missing Preferred Skills ({match.missingPreferredSkills.length})
          </p>
          {match.missingPreferredSkills.length === 0 ? (
            <p className="text-xs text-[#5F6368]">No missing preferred skills.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {match.missingPreferredSkills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center rounded-full bg-[#FEF7E0] px-2.5 py-1 text-xs font-medium text-[#B06000]"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Optional Cached AI Deep Analysis */}
      <div className="rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#202124]">AI Deep Analysis</h3>
              {aiAnalysis && (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    VERDICT_STYLES[aiAnalysis.fitVerdict]
                  }`}
                >
                  {aiAnalysis.fitVerdict}
                </span>
              )}
              {aiAnalysis && aiAnalysis.contextualAdjustment !== 0 && (
                <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-[#5F6368] border border-[#DADCE0]">
                  Context note: {aiAnalysis.contextualAdjustment > 0 ? "+" : ""}
                  {aiAnalysis.contextualAdjustment} pts
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#5F6368]">
              {aiGeneratedAt
                ? `Cached analysis generated ${formatShortTimestamp(aiGeneratedAt)} (${aiQuota.remaining}/${aiQuota.limit} daily analyses remaining)`
                : !aiConfigured
                  ? "Optional Gemini AI analysis is not configured in this environment — deterministic matching remains active."
                  : `Evidence-grounded strengths, implicit gaps, and tailoring tips (${aiQuota.remaining}/${aiQuota.limit} daily analyses remaining)`}
            </p>
          </div>

          {!aiAnalysis && (
            <button
              type="button"
              disabled={aiDisabled}
              onClick={handleRunAiAnalysis}
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#1A73E8] px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {runningAi ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Analyzing Resume...
                </>
              ) : (
                "Run AI Deep Analysis"
              )}
            </button>
          )}
        </div>

        {aiAnalysis && (
          <div className="grid grid-cols-1 gap-4 pt-1 lg:grid-cols-2">
            <div className="rounded-xl border border-[#DADCE0] bg-white p-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-[#137333]">Verified Strengths</h4>
              {aiAnalysis.verifiedStrengths.length === 0 ? (
                <p className="text-xs text-[#5F6368]">No additional strengths cited.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {aiAnalysis.verifiedStrengths.map((item, idx) => (
                    <li key={idx} className="space-y-0.5">
                      <p className="font-medium text-[#202124]">{item.point}</p>
                      <p className="text-[#5F6368]">Evidence: “{item.resumeEvidence}”</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#DADCE0] bg-white p-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-[#B06000]">Implicit Gaps</h4>
              {aiAnalysis.implicitGaps.length === 0 ? (
                <p className="text-xs text-[#5F6368]">No implicit gaps flagged.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {aiAnalysis.implicitGaps.map((item, idx) => (
                    <li key={idx} className="space-y-0.5">
                      <p className="font-medium text-[#202124]">{item.gap}</p>
                      <p className="text-[#5F6368]">Requirement: {item.jobRequirement}</p>
                      <p className="text-[#1967D2]">Suggestion: {item.suggestion}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {aiAnalysis.resumeTailoringTips.length > 0 && (
              <div className="rounded-xl border border-[#DADCE0] bg-white p-4 space-y-2 lg:col-span-2">
                <h4 className="text-xs font-semibold text-[#202124]">
                  Resume Bullet Tailoring Tips
                </h4>
                <ul className="list-disc space-y-1 pl-4 text-xs text-[#3C4043]">
                  {aiAnalysis.resumeTailoringTips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
