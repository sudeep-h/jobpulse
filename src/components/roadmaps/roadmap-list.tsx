"use client";

import Link from "next/link";
import { useState } from "react";
import type { RoadmapSummaryDto } from "@/lib/roadmaps/types";

interface RoadmapListProps {
  initialRoadmaps: RoadmapSummaryDto[];
}

export function RoadmapList({ initialRoadmaps }: RoadmapListProps) {
  const [roadmaps, setRoadmaps] = useState<RoadmapSummaryDto[]>(initialRoadmaps);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleDelete = async (roadmapId: string) => {
    setErrorMessage(null);
    setDeletingId(roadmapId);

    try {
      const res = await fetch(`/api/roadmaps/${encodeURIComponent(roadmapId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const payload = (await res.json()) as { error?: { message?: string } };
        setErrorMessage(payload.error?.message || "Unable to delete roadmap.");
        return;
      }

      setRoadmaps((prev) => prev.filter((r) => r.id !== roadmapId));
      setConfirmDeleteId(null);
    } catch {
      setErrorMessage("Network error while deleting roadmap.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section aria-label="Active Learning Roadmaps" className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#202124]">
            Your Learning Roadmaps ({roadmaps.length})
          </h2>
          <p className="text-sm text-[#5F6368]">
            Track module progress across job-targeted study plans and high-ROI skill roadmaps.
          </p>
        </div>
        <Link
          href="/jobs"
          className="text-xs font-medium text-[#1A73E8] hover:underline"
        >
          Browse Jobs to Generate Role Roadmaps →
        </Link>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-3 text-xs text-[#C5221F]"
        >
          {errorMessage}
        </div>
      )}

      {roadmaps.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-8 text-center">
          <h3 className="text-base font-semibold text-[#202124]">No learning roadmaps yet</h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-[#5F6368]">
            Click <span className="font-medium text-[#202124]">Build Study Plan</span> on any
            high-ROI skill above, or open any job listing and generate a personalized roadmap from
            its match breakdown.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {roadmaps.map((roadmap) => {
            const isConfirming = confirmDeleteId === roadmap.id;
            const isDeleting = deletingId === roadmap.id;
            return (
              <article
                key={roadmap.id}
                className="flex flex-col justify-between rounded-2xl border border-[#DADCE0] bg-white p-6 transition-shadow hover:shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {roadmap.job ? (
                      <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2]">
                        {roadmap.job.companyName}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-[#FEF7E0] px-2.5 py-0.5 text-xs font-medium text-[#B06000]">
                        Skill Focus{roadmap.targetSkill ? `: ${roadmap.targetSkill}` : ""}
                      </span>
                    )}

                    {roadmap.resumeLabel && (
                      <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-xs text-[#5F6368]">
                        {roadmap.resumeLabel}
                      </span>
                    )}

                    {roadmap.aiEnrichedAt && (
                      <span className="inline-flex items-center rounded-full bg-[#E6F4EA] px-2.5 py-0.5 text-xs font-medium text-[#137333]">
                        AI Tailored
                      </span>
                    )}
                  </div>

                  <div>
                    <Link
                      href={`/roadmaps/${roadmap.id}`}
                      className="text-base font-semibold text-[#202124] hover:text-[#1A73E8]"
                    >
                      {roadmap.title}
                    </Link>
                    {roadmap.summary && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#5F6368]">
                        {roadmap.summary}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#202124]">
                        {roadmap.completionPercent}% complete ({roadmap.completedItems}/
                        {roadmap.totalItems}{" "}
                        {roadmap.totalItems === 1 ? "task" : "tasks"})
                      </span>
                      <span className="text-[#5F6368]">
                        {roadmap.remainingEstimatedHours}h remaining
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F3F4]">
                      <div
                        style={{ width: `${roadmap.completionPercent}%` }}
                        className={`h-full rounded-full transition-all ${
                          roadmap.completionPercent === 100 ? "bg-[#137333]" : "bg-[#1A73E8]"
                        }`}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F3F4] pt-4">
                  <Link
                    href={`/roadmaps/${roadmap.id}`}
                    className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1557B0]"
                  >
                    Open Roadmap →
                  </Link>

                  {isConfirming ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDelete(roadmap.id)}
                        className="cursor-pointer rounded-full bg-[#C5221F] px-3 py-1 text-xs font-medium text-white hover:bg-[#A51D1A] disabled:opacity-60"
                      >
                        {isDeleting ? "Deleting..." : "Confirm Delete"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3 py-1 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(roadmap.id)}
                      className="cursor-pointer rounded-full px-3 py-1 text-xs font-medium text-[#5F6368] transition-colors hover:bg-[#FCE8E6] hover:text-[#C5221F]"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
