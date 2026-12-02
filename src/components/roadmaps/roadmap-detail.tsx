"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  RoadmapDetailDto,
  RoadmapItemDto,
  RoadmapItemStatusDto,
  RoadmapPriority,
  RoadmapResourceType,
  UpdateRoadmapItemStatusResultDto,
} from "@/lib/roadmaps/types";

interface RoadmapDetailProps {
  initialRoadmap: RoadmapDetailDto;
}

const PRIORITY_BADGE_STYLES: Record<
  RoadmapPriority,
  { label: string; className: string }
> = {
  P0_REQUIRED: {
    label: "Must-Have",
    className: "bg-[#FCE8E6] text-[#C5221F]",
  },
  P1_TRANSFERABLE: {
    label: "Skill Bridge",
    className: "bg-[#E8F0FE] text-[#1967D2]",
  },
  P2_PREFERRED: {
    label: "Nice-to-Have",
    className: "bg-[#F1F3F4] text-[#5F6368]",
  },
};

const RESOURCE_TYPE_LABELS: Record<RoadmapResourceType, string> = {
  docs: "Docs",
  guide: "Guide",
  practice: "Practice",
};

const STATUS_OPTIONS: Array<{ value: RoadmapItemStatusDto; label: string }> = [
  { value: "NOT_STARTED", label: "Not Started" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Completed" },
];

export function RoadmapDetail({ initialRoadmap }: RoadmapDetailProps) {
  const [roadmap, setRoadmap] = useState<RoadmapDetailDto>(initialRoadmap);
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null);
  const [enriching, setEnriching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleStatusChange = async (
    item: RoadmapItemDto,
    nextStatus: RoadmapItemStatusDto,
  ) => {
    if (item.status === nextStatus) return;
    setErrorMessage(null);

    const previousRoadmap = roadmap;

    // Optimistic update
    const optimisticItems = roadmap.items.map((current) =>
      current.id === item.id
        ? {
            ...current,
            status: nextStatus,
            completedAt:
              nextStatus === "COMPLETED" ? new Date().toISOString() : null,
          }
        : current,
    );
    const completedCount = optimisticItems.filter((i) => i.status === "COMPLETED").length;
    const totalCount = optimisticItems.length;
    const optimisticCompletion =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const optimisticRemaining = optimisticItems
      .filter((i) => i.status !== "COMPLETED")
      .reduce((sum, i) => sum + i.estimatedHours, 0);

    setRoadmap({
      ...roadmap,
      items: optimisticItems,
      completedItems: completedCount,
      completionPercent: optimisticCompletion,
      remainingEstimatedHours: optimisticRemaining,
    });
    setUpdatingItemId(item.id);

    try {
      const res = await fetch(
        `/api/roadmaps/${encodeURIComponent(roadmap.id)}/items/${encodeURIComponent(
          item.id,
        )}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        },
      );

      const payload = (await res.json()) as
        | UpdateRoadmapItemStatusResultDto
        | { error?: { message?: string } };

      if (!res.ok || !("item" in payload)) {
        setRoadmap(previousRoadmap);
        setErrorMessage(
          ("error" in payload && payload.error?.message) ||
            "Unable to update module progress.",
        );
        return;
      }

      setRoadmap((current) => ({
        ...current,
        completionPercent: payload.completionPercent,
        completedItems: payload.completedItems,
        totalItems: payload.totalItems,
        remainingEstimatedHours: payload.remainingEstimatedHours,
        items: current.items.map((entry) =>
          entry.id === payload.item.id ? payload.item : entry,
        ),
      }));
    } catch {
      setRoadmap(previousRoadmap);
      setErrorMessage("Network error while updating module progress.");
    } finally {
      setUpdatingItemId(null);
    }
  };

  const handleEnrichWithAi = async () => {
    setErrorMessage(null);
    setEnriching(true);

    try {
      const res = await fetch(
        `/api/roadmaps/${encodeURIComponent(roadmap.id)}/enrich`,
        { method: "POST" },
      );

      const payload = (await res.json()) as {
        roadmap?: RoadmapDetailDto;
        error?: { message?: string };
      };

      if (!res.ok || !payload.roadmap) {
        setErrorMessage(
          payload.error?.message || "Unable to tailor this roadmap with AI right now.",
        );
        return;
      }

      setRoadmap(payload.roadmap);
    } catch {
      setErrorMessage("Network error while tailoring this roadmap with AI.");
    } finally {
      setEnriching(false);
    }
  };

  const isAlreadyEnriched = Boolean(roadmap.aiEnrichedAt);

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#5F6368]">
        <Link href="/roadmaps" className="hover:text-[#1A73E8]">
          Roadmaps
        </Link>
        <span>/</span>
        <span className="truncate text-[#202124]">{roadmap.title}</span>
      </nav>

      {/* Header Card */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-8 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {roadmap.job ? (
                <Link
                  href={`/jobs/${roadmap.job.id}`}
                  className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-0.5 text-xs font-medium text-[#1967D2] hover:underline"
                >
                  {roadmap.job.companyName} · {roadmap.job.title}
                </Link>
              ) : (
                <span className="inline-flex items-center rounded-full bg-[#FEF7E0] px-3 py-0.5 text-xs font-medium text-[#B06000]">
                  Skill Mastery Focus{roadmap.targetSkill ? `: ${roadmap.targetSkill}` : ""}
                </span>
              )}

              {roadmap.resumeLabel && (
                <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-3 py-0.5 text-xs font-medium text-[#5F6368]">
                  Resume: {roadmap.resumeLabel}
                </span>
              )}

              {isAlreadyEnriched && (
                <span className="inline-flex items-center rounded-full bg-[#E6F4EA] px-3 py-0.5 text-xs font-medium text-[#137333]">
                  AI Tailored
                </span>
              )}
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-[#202124]">
              {roadmap.title}
            </h1>
            {roadmap.summary && (
              <p className="max-w-3xl text-sm leading-relaxed text-[#5F6368]">
                {roadmap.summary}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {roadmap.job && (
              <Link
                href={`/jobs/${roadmap.job.id}`}
                className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-4 py-2 text-xs font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
              >
                View Job & Match →
              </Link>
            )}

            {!isAlreadyEnriched && (
              <button
                type="button"
                disabled={enriching || !roadmap.aiConfigured}
                title={
                  roadmap.aiConfigured
                    ? "Tailor descriptions and mini-projects to this role using Gemini"
                    : "Gemini AI is not configured in this environment"
                }
                onClick={handleEnrichWithAi}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#1A73E8] px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {enriching ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Tailoring Plan...
                  </>
                ) : (
                  "Tailor Plan with AI"
                )}
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2 rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#202124]">
              Overall Progress: {roadmap.completionPercent}% ({roadmap.completedItems} of{" "}
              {roadmap.totalItems} {roadmap.totalItems === 1 ? "module" : "modules"} completed)
            </span>
            <span className="font-medium text-[#5F6368]">
              {roadmap.remainingEstimatedHours}h remaining · {roadmap.totalEstimatedHours}h total
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E8EAED]">
            <div
              style={{ width: `${roadmap.completionPercent}%` }}
              className={`h-full rounded-full transition-all ${
                roadmap.completionPercent === 100 ? "bg-[#137333]" : "bg-[#1A73E8]"
              }`}
            />
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-3 text-xs text-[#C5221F]"
          >
            {errorMessage}
          </div>
        )}
      </section>

      {/* Ordered Roadmap Items */}
      <section aria-label="Roadmap modules" className="space-y-4">
        {roadmap.items.map((item, idx) => {
          const priorityMeta = PRIORITY_BADGE_STYLES[item.priority];
          const isCompleted = item.status === "COMPLETED";
          const isUpdating = updatingItemId === item.id;

          return (
            <article
              key={item.id}
              className={`rounded-2xl border bg-white p-6 transition-colors ${
                isCompleted ? "border-[#CEEAD6]" : "border-[#DADCE0]"
              }`}
            >
              <div className="flex flex-col gap-4 border-b border-[#F1F3F4] pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#5F6368]">
                      Step {idx + 1}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${priorityMeta.className}`}
                    >
                      {priorityMeta.label}
                    </span>
                    {item.bridgeFromSkill && (
                      <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2]">
                        {item.bridgeFromSkill} → {item.skillName}
                      </span>
                    )}
                    <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-xs font-medium text-[#3C4043]">
                      ~{item.estimatedHours}h
                    </span>
                  </div>

                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Mark ${item.title} as completed`}
                      checked={isCompleted}
                      disabled={isUpdating}
                      onChange={(e) =>
                        handleStatusChange(
                          item,
                          e.target.checked ? "COMPLETED" : "NOT_STARTED",
                        )
                      }
                      className="mt-1 h-4 w-4 cursor-pointer rounded border-[#DADCE0] text-[#1A73E8] focus:ring-[#1A73E8]"
                    />
                    <h2
                      className={`text-base font-semibold ${
                        isCompleted ? "text-[#5F6368] line-through" : "text-[#202124]"
                      }`}
                    >
                      {item.title}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label
                    htmlFor={`status-${item.id}`}
                    className="text-xs font-medium text-[#5F6368]"
                  >
                    Status:
                  </label>
                  <select
                    id={`status-${item.id}`}
                    value={item.status}
                    disabled={isUpdating}
                    onChange={(e) =>
                      handleStatusChange(item, e.target.value as RoadmapItemStatusDto)
                    }
                    className="rounded-xl border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-medium text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-4 space-y-4">
                {item.description && (
                  <p className="text-sm leading-relaxed text-[#3C4043]">
                    {item.description}
                  </p>
                )}

                {item.suggestedProject && (
                  <div className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-4 space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#5F6368]">
                      Suggested Hands-On Mini-Project
                    </p>
                    <p className="text-sm leading-relaxed text-[#202124]">
                      {item.suggestedProject}
                    </p>
                  </div>
                )}

                {item.resources.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#5F6368]">
                      Curated Free Resources
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {item.resources.map((res) => (
                        <a
                          key={res.url}
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#DADCE0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1A73E8] transition-colors hover:border-[#1A73E8] hover:bg-[#E8F0FE]"
                        >
                          <span className="rounded bg-[#F1F3F4] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#5F6368]">
                            {RESOURCE_TYPE_LABELS[res.type]}
                          </span>
                          <span>{res.title} ↗</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
