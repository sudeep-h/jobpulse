"use client";

import Link from "next/link";
import { useState } from "react";
import {
  APPLICATION_STAGE_META,
  APPLICATION_STAGES,
  type ApplicationStage,
  type JobApplicationStatusDto,
} from "@/lib/applications/types";

interface TrackJobButtonProps {
  jobId: string;
  initialStatus: JobApplicationStatusDto;
  isSignedIn: boolean;
}

export function TrackJobButton({
  jobId,
  initialStatus,
  isSignedIn,
}: TrackJobButtonProps) {
  const [status, setStatus] = useState<JobApplicationStatusDto>(initialStatus);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isSignedIn) {
    return (
      <Link
        href={`/signin?callbackUrl=${encodeURIComponent(`/jobs/${jobId}`)}`}
        className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-4 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
      >
        Save to Tracker
      </Link>
    );
  }

  const handleSave = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, stage: "SAVED" }),
      });

      const payload = (await res.json()) as {
        application?: { id: string; stage: ApplicationStage };
        error?: { message?: string };
      };

      if (!res.ok || !payload.application) {
        setErrorMessage(payload.error?.message || "Unable to save job to tracker.");
        return;
      }

      setStatus({
        tracked: true,
        applicationId: payload.application.id,
        stage: payload.application.stage,
      });
    } catch {
      setErrorMessage("Network error while saving job.");
    } finally {
      setBusy(false);
    }
  };

  const handleStageChange = async (nextStage: ApplicationStage) => {
    if (!status.applicationId || status.stage === nextStage) return;
    const prev = status;
    setErrorMessage(null);
    setStatus({ ...status, stage: nextStage });
    setBusy(true);

    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(status.applicationId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: nextStage }),
        },
      );
      const payload = (await res.json()) as {
        application?: { id: string; stage: ApplicationStage };
        error?: { message?: string };
      };

      if (!res.ok || !payload.application) {
        setStatus(prev);
        setErrorMessage(payload.error?.message || "Unable to update stage.");
        return;
      }

      setStatus({
        tracked: true,
        applicationId: payload.application.id,
        stage: payload.application.stage,
      });
    } catch {
      setStatus(prev);
      setErrorMessage("Network error while updating stage.");
    } finally {
      setBusy(false);
    }
  };

  const handleUntrack = async () => {
    if (!status.applicationId) return;
    setErrorMessage(null);
    setBusy(true);

    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(status.applicationId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const payload = (await res.json()) as { error?: { message?: string } };
        setErrorMessage(
          payload.error?.message || "Unable to remove job from tracker.",
        );
        return;
      }

      setStatus({
        tracked: false,
        applicationId: null,
        stage: null,
      });
      setConfirmRemove(false);
    } catch {
      setErrorMessage("Network error while removing job from tracker.");
    } finally {
      setBusy(false);
    }
  };

  if (!status.tracked || !status.stage) {
    return (
      <div className="flex flex-col items-start gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={handleSave}
          className="inline-flex cursor-pointer items-center justify-center rounded-full border border-[#1A73E8] bg-white px-4 py-2.5 text-sm font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "Saving..." : "Save to Tracker"}
        </button>
        {errorMessage && <span className="text-[11px] text-[#C5221F]">{errorMessage}</span>}
      </div>
    );
  }

  const stageMeta = APPLICATION_STAGE_META[status.stage];

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#DADCE0] bg-white py-1 pl-3 pr-2">
        <span className={`h-2 w-2 rounded-full ${stageMeta.dotClassName}`} />
        <select
          aria-label="Application pipeline stage"
          value={status.stage}
          disabled={busy}
          onChange={(e) => handleStageChange(e.target.value as ApplicationStage)}
          className="cursor-pointer bg-transparent text-xs font-medium text-[#202124] focus:outline-none"
        >
          {APPLICATION_STAGES.map((stage) => (
            <option key={stage} value={stage}>
              {APPLICATION_STAGE_META[stage].label}
            </option>
          ))}
        </select>
        <Link
          href="/applications"
          className="rounded-full bg-[#E8F0FE] px-2.5 py-1 text-[11px] font-medium text-[#1967D2] hover:bg-[#D2E3FC]"
        >
          Tracker →
        </Link>
        {confirmRemove ? (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleUntrack}
              className="cursor-pointer rounded-full bg-[#C5221F] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#A51D1A] disabled:opacity-60"
            >
              {busy ? "Removing..." : "Confirm"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmRemove(false)}
              className="cursor-pointer rounded-full px-2 py-1 text-[11px] font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmRemove(true)}
            title="Remove from application tracker"
            className="cursor-pointer rounded-full px-2 py-1 text-[11px] font-medium text-[#5F6368] transition-colors hover:bg-[#FCE8E6] hover:text-[#C5221F]"
          >
            Remove
          </button>
        )}
      </div>
      {errorMessage && <span className="text-[11px] text-[#C5221F]">{errorMessage}</span>}
    </div>
  );
}
