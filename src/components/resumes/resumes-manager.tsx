"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ResumeUploadCard } from "@/components/resumes/resume-upload-card";
import { ResumeVersionCard } from "@/components/resumes/resume-version-card";
import {
  MAX_RESUMES_PER_USER,
  type ResumeVersionSummary,
} from "@/lib/resume-types";

interface ResumesManagerProps {
  initialResumes: ResumeVersionSummary[];
  r2Configured: boolean;
}

function sortResumes(items: ResumeVersionSummary[]): ResumeVersionSummary[] {
  return [...items].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function ResumesManager({ initialResumes, r2Configured }: ResumesManagerProps) {
  const router = useRouter();
  const [resumes, setResumes] = useState<ResumeVersionSummary[]>(() =>
    sortResumes(initialResumes),
  );
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const defaultResume = resumes.find((item) => item.isDefault) ?? null;

  const handleUploaded = (created: ResumeVersionSummary) => {
    setResumes((prev) => {
      const cleared = created.isDefault
        ? prev.map((item) => ({ ...item, isDefault: false }))
        : prev;
      return sortResumes([created, ...cleared]);
    });
    setBanner({
      type: "success",
      message: `Uploaded "${created.label}" and extracted ${created.extractedSkills.length} skills.`,
    });
    router.refresh();
  };

  const handleUpdated = (updated: ResumeVersionSummary) => {
    setResumes((prev) =>
      sortResumes(
        prev.map((item) => {
          if (item.id === updated.id) return updated;
          if (updated.isDefault) return { ...item, isDefault: false };
          return item;
        }),
      ),
    );
    setBanner({
      type: "success",
      message: updated.isDefault
        ? `"${updated.label}" is now your default resume.`
        : `Renamed resume version to "${updated.label}".`,
    });
    router.refresh();
  };

  const handleDeleted = (deletedId: string, promotedDefaultId: string | null) => {
    setResumes((prev) =>
      sortResumes(
        prev
          .filter((item) => item.id !== deletedId)
          .map((item) =>
            promotedDefaultId && item.id === promotedDefaultId
              ? { ...item, isDefault: true }
              : item,
          ),
      ),
    );
    setBanner({
      type: "success",
      message: "Resume version removed from private storage.",
    });
    router.refresh();
  };

  return (
    <div className="space-y-5">
      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === "success"
              ? "border-[#A8DAB5] bg-[#E6F4EA] text-[#137333]"
              : "border-[#F6AEA9] bg-[#FCE8E6] text-[#C5221F]"
          }`}
        >
          {banner.message}
        </div>
      )}

      <ResumeUploadCard
        resumeCount={resumes.length}
        r2Configured={r2Configured}
        onUploaded={handleUploaded}
      />

      {/* Summary Bar Matching Jobs Discovery Strip */}
      <div className="flex flex-col gap-1.5 px-0.5 text-xs text-[#5F6368] sm:flex-row sm:items-center sm:justify-between">
        <p>
          Showing{" "}
          <span className="font-semibold text-[#202124]">{resumes.length}</span> of{" "}
          {MAX_RESUMES_PER_USER} saved resume versions · Experience skills highlighted
          in green
        </p>

        {defaultResume ? (
          <span>
            Active for job matching:{" "}
            <Link
              href="/jobs?sort=match"
              className="font-medium text-[#1A73E8] hover:underline"
            >
              {defaultResume.label} →
            </Link>
          </span>
        ) : (
          <span>Signed downloads expire in 5 minutes</span>
        )}
      </div>

      {resumes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-10 text-center">
          <p className="text-base font-semibold text-[#202124]">
            No resumes uploaded yet
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[#5F6368]">
            Upload your first PDF or DOCX resume above to extract canonical IT skills and
            unlock deterministic match scoring across verified jobs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {resumes.map((resume) => (
            <ResumeVersionCard
              key={resume.id}
              resume={resume}
              onUpdated={handleUpdated}
              onDeleted={handleDeleted}
              onError={(message) => setBanner({ type: "error", message })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
