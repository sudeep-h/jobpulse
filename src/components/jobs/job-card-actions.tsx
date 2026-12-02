"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  APPLICATION_STAGE_META,
  type ApplicationStage,
  type JobApplicationStatusDto,
} from "@/lib/applications/types";

interface JobCardActionsProps {
  jobId: string;
  applyAction: { url: string; label: string } | null;
  initialStatus?: JobApplicationStatusDto;
  isSignedIn?: boolean;
}

const DEFAULT_STATUS: JobApplicationStatusDto = {
  tracked: false,
  applicationId: null,
  stage: null,
};

export function JobCardActions({
  jobId,
  applyAction,
  initialStatus = DEFAULT_STATUS,
  isSignedIn = false,
}: JobCardActionsProps) {
  const router = useRouter();
  const [status, setStatus] = useState<JobApplicationStatusDto>(initialStatus);
  const [busyAction, setBusyAction] = useState<"save" | "apply" | null>(null);

  const signInHref = `/signin?callbackUrl=${encodeURIComponent(`/jobs/${jobId}`)}`;

  const handleBookmarkClick = async () => {
    if (!isSignedIn) {
      router.push(signInHref);
      return;
    }

    if (status.tracked && status.stage && status.stage !== "SAVED") {
      router.push("/applications");
      return;
    }

    setBusyAction("save");
    try {
      if (status.tracked && status.applicationId) {
        const res = await fetch(
          `/api/applications/${encodeURIComponent(status.applicationId)}`,
          { method: "DELETE" },
        );
        if (res.ok) {
          setStatus({ tracked: false, applicationId: null, stage: null });
        }
      } else {
        const res = await fetch("/api/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId, stage: "SAVED" }),
        });
        const payload = (await res.json()) as {
          application?: { id: string; stage: ApplicationStage };
        };
        if (res.ok && payload.application) {
          setStatus({
            tracked: true,
            applicationId: payload.application.id,
            stage: payload.application.stage,
          });
        }
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkApplied = async () => {
    if (!isSignedIn) {
      router.push(signInHref);
      return;
    }

    if (status.tracked && status.stage && status.stage !== "SAVED") {
      router.push("/applications");
      return;
    }

    setBusyAction("apply");
    try {
      if (status.tracked && status.applicationId) {
        const res = await fetch(
          `/api/applications/${encodeURIComponent(status.applicationId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stage: "APPLIED" }),
          },
        );
        const payload = (await res.json()) as {
          application?: { id: string; stage: ApplicationStage };
        };
        if (res.ok && payload.application) {
          setStatus({
            tracked: true,
            applicationId: payload.application.id,
            stage: payload.application.stage,
          });
        }
      } else {
        const res = await fetch("/api/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId, stage: "APPLIED" }),
        });
        const payload = (await res.json()) as {
          application?: { id: string; stage: ApplicationStage };
        };
        if (res.ok && payload.application) {
          setStatus({
            tracked: true,
            applicationId: payload.application.id,
            stage: payload.application.stage,
          });
        }
      }
    } finally {
      setBusyAction(null);
    }
  };

  const isSavedOrTracked = status.tracked;
  const isBeyondSaved =
    status.tracked && status.stage !== null && status.stage !== "SAVED";
  const stageLabel = status.stage ? APPLICATION_STAGE_META[status.stage].label : null;

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={handleBookmarkClick}
        disabled={busyAction !== null}
        title={
          !isSignedIn
            ? "Sign in to save job"
            : isBeyondSaved
              ? `Tracked (${stageLabel}) — view in Applications`
              : isSavedOrTracked
                ? "Remove saved bookmark"
                : "Save job to tracker"
        }
        aria-label={
          isSavedOrTracked ? "Job saved in tracker" : "Save job to tracker"
        }
        className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors disabled:opacity-60 ${
          isSavedOrTracked
            ? "border-[#AECBFA] bg-[#E8F0FE] text-[#1A73E8]"
            : "border-[#DADCE0] bg-white text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]"
        }`}
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill={isSavedOrTracked ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth={1.8}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-4-7 4V5z"
          />
        </svg>
      </button>

      {isBeyondSaved && status.stage ? (
        <Link
          href="/applications"
          className={`inline-flex h-8 items-center justify-center rounded-lg border px-2.5 text-xs font-medium transition-colors ${
            status.stage === "APPLIED"
              ? "border-[#CEEAD6] bg-[#E6F4EA] text-[#137333]"
              : "border-[#AECBFA] bg-[#E8F0FE] text-[#1967D2]"
          }`}
        >
          {status.stage === "APPLIED" ? "Applied ✓" : stageLabel}
        </Link>
      ) : (
        <button
          type="button"
          onClick={handleMarkApplied}
          disabled={busyAction !== null}
          className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busyAction === "apply" ? "Saving..." : "Mark Applied"}
        </button>
      )}

      <Link
        href={`/jobs/${jobId}`}
        className="inline-flex h-8 items-center justify-center rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE]"
      >
        Details
      </Link>

      {applyAction && (
        <a
          href={applyAction.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-[#1A73E8] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1557B0]"
        >
          <span>{applyAction.label === "Apply" ? "Apply" : "Careers"}</span>
          <svg
            className="h-3.5 w-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M14 5h5m0 0v5m0-5L10 14M19 14v5a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h5"
            />
          </svg>
        </a>
      )}
    </div>
  );
}
