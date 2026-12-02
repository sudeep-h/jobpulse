"use client";

import { useState } from "react";
import { PDF_MIME_TYPE, type ResumeVersionSummary } from "@/lib/resume-types";

interface ResumeVersionCardProps {
  resume: ResumeVersionSummary;
  onUpdated: (updated: ResumeVersionSummary) => void;
  onDeleted: (deletedId: string, promotedDefaultId: string | null) => void;
  onError: (message: string) => void;
}

const INITIAL_VISIBLE_SKILLS = 10;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUploadedDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function ResumeVersionCard({
  resume,
  onUpdated,
  onDeleted,
  onError,
}: ResumeVersionCardProps) {
  const [renaming, setRenaming] = useState(false);
  const [draftLabel, setDraftLabel] = useState(resume.label);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<
    "default" | "rename" | "download" | "delete" | null
  >(null);

  const fileFormatLabel = resume.mimeType === PDF_MIME_TYPE ? "PDF" : "DOCX";
  const visibleSkills = showAllSkills
    ? resume.extractedSkills
    : resume.extractedSkills.slice(0, INITIAL_VISIBLE_SKILLS);
  const hiddenSkillsCount = Math.max(
    0,
    resume.extractedSkills.length - visibleSkills.length,
  );

  const handleSetDefault = async () => {
    setBusyAction("default");
    try {
      const res = await fetch(`/api/resumes/${encodeURIComponent(resume.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      });
      const payload = (await res.json()) as
        | { resume?: ResumeVersionSummary }
        | { error?: { message?: string } };

      if (!res.ok || !("resume" in payload) || !payload.resume) {
        onError(
          ("error" in payload && payload.error?.message) ||
            "Unable to set default resume.",
        );
        return;
      }
      onUpdated(payload.resume);
    } catch {
      onError("Network error while updating default resume.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveRename = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draftLabel.trim();
    if (!trimmed) {
      onError("Resume label cannot be empty.");
      return;
    }

    setBusyAction("rename");
    try {
      const res = await fetch(`/api/resumes/${encodeURIComponent(resume.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: trimmed }),
      });
      const payload = (await res.json()) as
        | { resume?: ResumeVersionSummary }
        | { error?: { message?: string } };

      if (!res.ok || !("resume" in payload) || !payload.resume) {
        onError(
          ("error" in payload && payload.error?.message) ||
            "Unable to rename resume.",
        );
        return;
      }
      setRenaming(false);
      onUpdated(payload.resume);
    } catch {
      onError("Network error while renaming resume.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload = async () => {
    setBusyAction("download");
    try {
      const res = await fetch(
        `/api/resumes/${encodeURIComponent(resume.id)}/download`,
      );
      const payload = (await res.json()) as
        | { url?: string; fileName?: string }
        | { error?: { message?: string } };

      if (!res.ok || !("url" in payload) || !payload.url) {
        onError(
          ("error" in payload && payload.error?.message) ||
            "Unable to generate a signed download URL.",
        );
        return;
      }

      const anchor = document.createElement("a");
      anchor.href = payload.url;
      anchor.download = payload.fileName ?? resume.fileName;
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch {
      onError("Network error while requesting signed download URL.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    setBusyAction("delete");
    try {
      const res = await fetch(`/api/resumes/${encodeURIComponent(resume.id)}`, {
        method: "DELETE",
      });
      const payload = (await res.json()) as
        | { deletedId?: string; promotedDefaultId?: string | null }
        | { error?: { message?: string } };

      if (!res.ok || !("deletedId" in payload) || !payload.deletedId) {
        onError(
          ("error" in payload && payload.error?.message) ||
            "Unable to delete resume.",
        );
        return;
      }
      onDeleted(payload.deletedId, payload.promotedDefaultId ?? null);
    } catch {
      onError("Network error while deleting resume.");
    } finally {
      setBusyAction(null);
      setConfirmingDelete(false);
    }
  };

  return (
    <article
      className={`flex flex-col justify-between rounded-2xl border bg-white p-5 transition-colors ${
        resume.isDefault
          ? "border-[#AECBFA] hover:border-[#1A73E8]"
          : "border-[#DADCE0] hover:border-[#BDC1C6]"
      }`}
    >
      <div>
        {/* Header Row: Label + Filename | Default Pill */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {renaming ? (
              <form
                onSubmit={handleSaveRename}
                className="flex flex-wrap items-center gap-1.5"
              >
                <input
                  type="text"
                  maxLength={80}
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  aria-label="Resume version label"
                  className="min-w-[180px] flex-1 rounded-lg border border-[#1A73E8] bg-white px-2.5 py-1 text-xs font-medium text-[#202124] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "rename"}
                  className="inline-flex h-7 cursor-pointer items-center rounded-lg bg-[#1A73E8] px-2.5 text-xs font-medium text-white hover:bg-[#1557B0] disabled:opacity-60"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenaming(false);
                    setDraftLabel(resume.label);
                  }}
                  className="inline-flex h-7 cursor-pointer items-center rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <h3 className="truncate text-base font-semibold leading-snug text-[#202124]">
                {resume.label}
              </h3>
            )}

            <div className="mt-1 flex items-center gap-1.5 text-xs text-[#5F6368]">
              <svg
                className="h-3.5 w-3.5 shrink-0 text-[#80868B]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 3h7l5 5v13a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z"
                />
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 3v5h5" />
              </svg>
              <span className="truncate">{resume.fileName}</span>
            </div>
          </div>

          {resume.isDefault && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#E6F4EA] px-2.5 py-0.5 text-[11px] font-medium text-[#137333]">
              Default Resume
            </span>
          )}
        </div>

        {/* Metadata Pills Row: Format, Size, Experience, Detected Roles */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center rounded-md bg-[#E8F0FE] px-2 py-0.5 text-[11px] font-medium text-[#1967D2]">
            {fileFormatLabel}
          </span>
          <span className="inline-flex items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium text-[#3C4043]">
            {formatFileSize(resume.fileSizeBytes)}
          </span>
          <span
            className={`inline-flex items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium ${
              resume.estimatedYears !== null ? "text-[#137333]" : "text-[#5F6368]"
            }`}
          >
            {resume.estimatedYears !== null
              ? `~${resume.estimatedYears} yrs exp`
              : "Exp. not detected"}
          </span>
          {resume.detectedRoles.slice(0, 2).map((role) => (
            <span
              key={role}
              className="inline-flex items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium text-[#3C4043]"
            >
              {role}
            </span>
          ))}
        </div>

        {/* Extracted Skills Pills Row */}
        <div className="mt-3">
          {resume.extractedSkills.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleSkills.map((skill) => (
                <span
                  key={`${skill.name}-${skill.source}`}
                  title={`Detected in ${skill.source.replace("_", " ")}`}
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    skill.source === "experience"
                      ? "border-[#CEEAD6] bg-[#E6F4EA] text-[#137333]"
                      : "border-[#E8EAED] bg-[#F8F9FA] text-[#3C4043]"
                  }`}
                >
                  {skill.name}
                </span>
              ))}
              {hiddenSkillsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllSkills(true)}
                  className="inline-flex cursor-pointer items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
                >
                  +{hiddenSkillsCount} more
                </button>
              )}
              {showAllSkills &&
                resume.extractedSkills.length > INITIAL_VISIBLE_SKILLS && (
                  <button
                    type="button"
                    onClick={() => setShowAllSkills(false)}
                    className="inline-flex cursor-pointer items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium text-[#5F6368] hover:bg-[#E8EAED]"
                  >
                    Show less
                  </button>
                )}
            </div>
          ) : (
            <p className="text-[11px] text-[#5F6368]">
              No canonical IT skills matched in the extracted text.
            </p>
          )}
        </div>
      </div>

      {/* Footer Divider + Metadata & Action Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#F1F3F4] pt-3.5">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5F6368]">
          <span className="inline-flex items-center gap-1">
            <svg
              className="h-3.5 w-3.5 text-[#80868B]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
            </svg>
            <span>Uploaded {formatUploadedDate(resume.createdAt)}</span>
          </span>
          <span className="font-medium text-[#3C4043]">
            {resume.extractedSkills.length} skills
          </span>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {!resume.isDefault && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSetDefault}
              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-[#AECBFA] bg-[#E8F0FE] px-2.5 text-xs font-medium text-[#1967D2] transition-colors hover:bg-[#D2E3FC] disabled:opacity-60"
            >
              {busyAction === "default" ? "Updating..." : "Set Default"}
            </button>
          )}

          {!renaming && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                setDraftLabel(resume.label);
                setRenaming(true);
              }}
              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4] disabled:opacity-60"
            >
              Rename
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleDownload}
            className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE] disabled:opacity-60"
          >
            <span>{busyAction === "download" ? "Preparing..." : "Download"}</span>
          </button>

          {confirmingDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={busyAction === "delete"}
                onClick={handleDelete}
                className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg bg-[#C5221F] px-2.5 text-xs font-medium text-white hover:bg-[#A50E0E] disabled:opacity-60"
              >
                {busyAction === "delete" ? "Deleting..." : "Confirm"}
              </button>
              <button
                type="button"
                disabled={busyAction === "delete"}
                onClick={() => setConfirmingDelete(false)}
                className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-[#DADCE0] bg-white px-2.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete ${resume.label}`}
              title="Delete resume version"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#DADCE0] bg-white text-[#5F6368] transition-colors hover:border-[#F6AEA9] hover:bg-[#FCE8E6] hover:text-[#C5221F] disabled:opacity-60"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 001 1h8a1 1 0 001-1l1-13M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3"
                />
              </svg>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
