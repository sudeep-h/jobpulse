"use client";

import { useState } from "react";
import { PDF_MIME_TYPE, type ResumeVersionSummary } from "@/lib/resume-types";

interface ResumeVersionCardProps {
  resume: ResumeVersionSummary;
  onUpdated: (updated: ResumeVersionSummary) => void;
  onDeleted: (deletedId: string, promotedDefaultId: string | null) => void;
  onError: (message: string) => void;
}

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
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<"default" | "rename" | "download" | "delete" | null>(
    null,
  );

  const fileFormatLabel = resume.mimeType === PDF_MIME_TYPE ? "PDF" : "DOCX";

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
          ("error" in payload && payload.error?.message) || "Unable to set default resume.",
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
          ("error" in payload && payload.error?.message) || "Unable to rename resume.",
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
      const res = await fetch(`/api/resumes/${encodeURIComponent(resume.id)}/download`);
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
          ("error" in payload && payload.error?.message) || "Unable to delete resume.",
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
      className={`rounded-2xl border bg-white p-6 shadow-xs transition-colors ${
        resume.isDefault ? "border-[#1A73E8]/60" : "border-[#DADCE0]"
      }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            {renaming ? (
              <form onSubmit={handleSaveRename} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  maxLength={80}
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  aria-label="Resume version label"
                  className="rounded-xl border border-[#1A73E8] bg-white px-3 py-1.5 text-sm font-medium text-[#202124] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                />
                <button
                  type="submit"
                  disabled={busyAction === "rename"}
                  className="cursor-pointer rounded-full bg-[#1A73E8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1557B0] disabled:opacity-60"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenaming(false);
                    setDraftLabel(resume.label);
                  }}
                  className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <h3 className="truncate text-lg font-semibold text-[#202124]">{resume.label}</h3>
            )}

            {resume.isDefault && (
              <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2]">
                Default
              </span>
            )}
            <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-xs font-medium text-[#5F6368]">
              {fileFormatLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5F6368]">
            <span className="truncate font-medium text-[#202124]">{resume.fileName}</span>
            <span>·</span>
            <span>{formatFileSize(resume.fileSizeBytes)}</span>
            <span>·</span>
            <span>Uploaded {formatUploadedDate(resume.createdAt)}</span>
            {resume.estimatedYears !== null && (
              <>
                <span>·</span>
                <span className="font-medium text-[#137333]">
                  ~{resume.estimatedYears} yrs experience
                </span>
              </>
            )}
          </div>

          {resume.detectedRoles.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs font-medium text-[#5F6368]">Detected roles:</span>
              {resume.detectedRoles.map((role) => (
                <span
                  key={role}
                  className="rounded-full border border-[#DADCE0] bg-[#F8F9FA] px-2.5 py-0.5 text-xs text-[#202124]"
                >
                  {role}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!resume.isDefault && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSetDefault}
              className="cursor-pointer rounded-full border border-[#1A73E8] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE] disabled:opacity-60"
            >
              {busyAction === "default" ? "Updating..." : "Set as Default"}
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
              className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4] disabled:opacity-60"
            >
              Rename
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleDownload}
            className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4] disabled:opacity-60"
          >
            {busyAction === "download" ? "Preparing..." : "Download"}
          </button>

          {confirmingDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyAction === "delete"}
                onClick={handleDelete}
                className="cursor-pointer rounded-full bg-[#C5221F] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#A50E0E] disabled:opacity-60"
              >
                {busyAction === "delete" ? "Deleting..." : "Confirm Delete"}
              </button>
              <button
                type="button"
                disabled={busyAction === "delete"}
                onClick={() => setConfirmingDelete(false)}
                className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmingDelete(true)}
              className="cursor-pointer rounded-full border border-[#F6AEA9] bg-white px-3.5 py-1.5 text-xs font-medium text-[#C5221F] transition-colors hover:bg-[#FCE8E6] disabled:opacity-60"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-[#DADCE0] pt-4">
        <p className="text-xs font-medium text-[#5F6368]">
          Extracted Canonical Skills ({resume.extractedSkills.length})
        </p>
        {resume.extractedSkills.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {resume.extractedSkills.map((skill) => (
              <span
                key={`${skill.name}-${skill.source}`}
                title={`Detected in ${skill.source.replace("_", " ")}`}
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                  skill.source === "experience"
                    ? "bg-[#E8F0FE] text-[#1967D2]"
                    : "bg-[#F1F3F4] text-[#202124]"
                }`}
              >
                {skill.name}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-[#5F6368]">
            No canonical IT skills matched in the extracted text.
          </p>
        )}
      </div>
    </article>
  );
}
