"use client";

import { useRef, useState } from "react";
import {
  DOCX_MIME_TYPE,
  MAX_RESUME_FILE_SIZE_BYTES,
  MAX_RESUMES_PER_USER,
  PDF_MIME_TYPE,
  type ResumeVersionSummary,
} from "@/lib/resume-types";

interface ResumeUploadCardProps {
  resumeCount: number;
  r2Configured: boolean;
  onUploaded: (resume: ResumeVersionSummary) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateClientFile(file: File): string | null {
  if (file.size === 0) {
    return "Selected file is empty.";
  }
  if (file.size > MAX_RESUME_FILE_SIZE_BYTES) {
    return "File exceeds the 4 MB maximum size limit.";
  }

  const lowerName = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  const isPdf = mime === PDF_MIME_TYPE || (!mime && lowerName.endsWith(".pdf"));
  const isDocx = mime === DOCX_MIME_TYPE || (!mime && lowerName.endsWith(".docx"));

  if (!isPdf && !isDocx) {
    return "Unsupported format. Please choose a PDF (.pdf) or Word (.docx) file.";
  }
  return null;
}

export function ResumeUploadCard({
  resumeCount,
  r2Configured,
  onUploaded,
}: ResumeUploadCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [setAsDefault, setSetAsDefault] = useState(resumeCount === 0);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const atLimit = resumeCount >= MAX_RESUMES_PER_USER;

  const handleFileSelection = (file: File | null) => {
    setErrorMessage(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const validationError = validateClientFile(file);
    if (validationError) {
      setSelectedFile(null);
      setErrorMessage(validationError);
      return;
    }

    setSelectedFile(file);
    if (!label.trim()) {
      setLabel(file.name.replace(/\.(pdf|docx)$/i, "").slice(0, 80));
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    if (atLimit || uploading || !r2Configured) return;

    const droppedFile = event.dataTransfer.files?.[0] ?? null;
    handleFileSelection(droppedFile);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!r2Configured) {
      setErrorMessage("Cloudflare R2 storage is not configured in this environment.");
      return;
    }
    if (atLimit) {
      setErrorMessage(
        `You have reached the maximum of ${MAX_RESUMES_PER_USER} resume versions. Delete one first.`,
      );
      return;
    }
    if (!selectedFile) {
      setErrorMessage("Please select a PDF or DOCX resume to upload.");
      return;
    }

    const validationError = validateClientFile(selectedFile);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    const trimmedLabel = label.trim();
    if (trimmedLabel.length > 80) {
      setErrorMessage("Version label must be 80 characters or fewer.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (trimmedLabel) {
        formData.append("label", trimmedLabel);
      }
      formData.append("setAsDefault", String(setAsDefault || resumeCount === 0));

      const response = await fetch("/api/resumes", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as
        | { resume?: ResumeVersionSummary }
        | { error?: { message?: string } };

      if (!response.ok || !("resume" in payload) || !payload.resume) {
        const message =
          "error" in payload && payload.error?.message
            ? payload.error.message
            : "Unable to upload and parse your resume. Please try again.";
        setErrorMessage(message);
        return;
      }

      onUploaded(payload.resume);
      setSelectedFile(null);
      setLabel("");
      setSetAsDefault(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    } catch {
      setErrorMessage("Network error while uploading your resume. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#DADCE0] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#202124]">
            Upload Resume Version
          </h2>
          <p className="mt-0.5 text-xs text-[#5F6368]">
            Private PDF or DOCX storage with deterministic skill and experience
            extraction (max 4 MB).
          </p>
        </div>
        <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[11px] font-medium text-[#5F6368]">
          {resumeCount} / {MAX_RESUMES_PER_USER} versions
        </span>
      </div>

      {!r2Configured && (
        <div
          role="status"
          className="rounded-xl border border-[#FDD663] bg-[#FEF7E0] px-4 py-2.5 text-xs leading-relaxed text-[#B06000]"
        >
          Cloudflare R2 environment variables (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
          R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) are not configured in this environment.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-2.5 text-xs font-medium text-[#C5221F]"
        >
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!atLimit && !uploading && r2Configured) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-5 py-5 text-center transition-colors lg:col-span-7 ${
            dragActive
              ? "border-[#1A73E8] bg-[#E8F0FE]/60"
              : "border-[#DADCE0] bg-[#F8F9FA] hover:border-[#1A73E8]/60"
          } ${atLimit || !r2Configured ? "opacity-60" : ""}`}
        >
          <input
            ref={inputRef}
            id="resume-file-input"
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            disabled={atLimit || uploading || !r2Configured}
            onChange={(e) => handleFileSelection(e.target.files?.[0] ?? null)}
            className="sr-only"
          />

          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E8F0FE] text-[#1A73E8]">
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                />
              </svg>
            </div>

            <div className="text-left">
              <p className="text-xs font-medium text-[#202124]">
                Drag &amp; drop a PDF or DOCX resume here
              </p>
              <p className="text-[11px] text-[#5F6368]">
                Accepted: PDF, DOCX · Max size: 4 MB
              </p>
            </div>

            <label
              htmlFor="resume-file-input"
              className={`inline-flex h-8 items-center justify-center rounded-lg border border-[#DADCE0] bg-white px-3 text-xs font-medium text-[#1A73E8] transition-colors ${
                atLimit || uploading || !r2Configured
                  ? "cursor-not-allowed opacity-60"
                  : "cursor-pointer hover:bg-[#E8F0FE]"
              }`}
            >
              Choose File
            </label>
          </div>

          {selectedFile && (
            <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg border border-[#AECBFA] bg-white px-3 py-1 text-xs text-[#202124]">
              <span className="truncate font-medium">{selectedFile.name}</span>
              <span className="shrink-0 text-[#5F6368]">
                ({formatBytes(selectedFile.size)})
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
                aria-label="Clear selected file"
                className="cursor-pointer rounded px-1 text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]"
              >
                ×
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E8EAED] bg-[#F8F9FA] p-4 lg:col-span-5">
          <div>
            <label
              htmlFor="resume-label-input"
              className="block text-xs font-medium text-[#202124]"
            >
              Version Label{" "}
              <span className="font-normal text-[#5F6368]">(optional)</span>
            </label>
            <input
              id="resume-label-input"
              type="text"
              maxLength={80}
              disabled={atLimit || uploading || !r2Configured}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Full-Stack Developer — Node & React"
              className="mt-1.5 w-full rounded-lg border border-[#DADCE0] bg-white px-3 py-1.5 text-xs text-[#202124] placeholder:text-[#80868B] focus:border-[#1A73E8] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#3C4043]">
              <input
                type="checkbox"
                checked={setAsDefault || resumeCount === 0}
                disabled={resumeCount === 0 || uploading || atLimit || !r2Configured}
                onChange={(e) => setSetAsDefault(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#DADCE0] accent-[#1A73E8]"
              />
              Set as default resume
            </label>

            <button
              type="submit"
              disabled={!selectedFile || uploading || atLimit || !r2Configured}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploading ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Uploading...
                </>
              ) : (
                "Upload Resume"
              )}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
