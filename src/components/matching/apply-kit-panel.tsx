"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ApplyKitResponseDto } from "@/lib/matching/types";

interface ApplyKitPanelProps {
  jobId: string;
  jobTitle: string;
  companyName: string;
  resumeVersionId?: string | null;
  initialData?: ApplyKitResponseDto | null;
  hasResume?: boolean;
  isSignedIn?: boolean;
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

export function ApplyKitPanel({
  jobId,
  jobTitle,
  companyName,
  resumeVersionId,
  initialData = null,
  hasResume = true,
  isSignedIn = true,
}: ApplyKitPanelProps) {
  const [data, setData] = useState<ApplyKitResponseDto | null>(initialData);
  const [loadingInitial, setLoadingInitial] = useState(!initialData && isSignedIn && hasResume);
  const [generating, setGenerating] = useState(false);
  const [noticePeriod, setNoticePeriod] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialData || !isSignedIn || !hasResume) return;

    let cancelled = false;
    const load = async () => {
      setLoadingInitial(true);
      setErrorMessage(null);
      try {
        const query = resumeVersionId
          ? `?resumeVersionId=${encodeURIComponent(resumeVersionId)}`
          : "";
        const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/apply-kit${query}`);
        const payload = (await res.json()) as
          | ApplyKitResponseDto
          | { error?: { message?: string } };
        if (cancelled) return;
        if (!res.ok || !("fallbackChecklist" in payload)) {
          setErrorMessage(
            ("error" in payload && payload.error?.message) ||
              "Unable to load Apply-Ready Kit right now.",
          );
          return;
        }
        setData(payload);
      } catch {
        if (!cancelled) {
          setErrorMessage("Network error while loading Apply-Ready Kit.");
        }
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [initialData, isSignedIn, hasResume, jobId, resumeVersionId]);

  if (!isSignedIn) {
    return null;
  }

  if (!hasResume) {
    return (
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#202124]">Apply-Ready Kit</h2>
            <p className="mt-1 text-sm text-[#5F6368]">
              Upload a resume to generate evidence-grounded bullet diffs, a referral DM, and an
              ATS cover note for {companyName}.
            </p>
          </div>
          <Link
            href="/resumes"
            className="inline-flex shrink-0 items-center justify-center rounded-full border border-[#1A73E8] px-4 py-2 text-xs font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
          >
            Upload Resume →
          </Link>
        </div>
      </section>
    );
  }

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setErrorMessage("Clipboard copy failed. Please select and copy the text manually.");
    }
  };

  const handleGenerate = async (regenerate = false) => {
    setErrorMessage(null);
    setGenerating(true);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/apply-kit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeVersionId: resumeVersionId || data?.resume.id || undefined,
          noticePeriod: noticePeriod.trim() || undefined,
          regenerate,
        }),
      });
      const payload = (await res.json()) as
        | ApplyKitResponseDto
        | { error?: { message?: string } };

      if (!res.ok || !("fallbackChecklist" in payload)) {
        setErrorMessage(
          ("error" in payload && payload.error?.message) ||
            "Unable to generate Apply-Ready Kit right now.",
        );
        return;
      }

      setData(payload);
    } catch {
      setErrorMessage("Network error while generating Apply-Ready Kit.");
    } finally {
      setGenerating(false);
    }
  };

  if (loadingInitial) {
    return (
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 animate-pulse space-y-4">
        <div className="h-5 w-48 rounded bg-[#E8F0FE]" />
        <div className="h-24 rounded-xl bg-[#F8F9FA]" />
      </section>
    );
  }

  const kit = data?.kit ?? null;
  const checklist = kit?.checklist ?? data?.fallbackChecklist ?? [];
  const quota = data?.aiQuota;
  const aiConfigured = data?.aiConfigured ?? false;

  return (
    <section
      aria-label="Apply-Ready Kit"
      className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-7 space-y-5"
    >
      <div className="flex flex-col gap-4 border-b border-[#DADCE0] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-[#202124]">Apply-Ready Kit</h2>
            <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2]">
              Evidence-Grounded
            </span>
            {data?.resume && (
              <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-xs text-[#5F6368]">
                Resume: {data.resume.label}
              </span>
            )}
          </div>
          <p className="text-xs text-[#5F6368]">
            {data?.generatedAt
              ? `Cached kit generated ${formatShortTimestamp(data.generatedAt)} for ${jobTitle} at ${companyName}${
                  quota ? ` (${quota.remaining}/${quota.limit} daily AI credits remaining)` : ""
                }`
              : `Honest resume bullet reframing, referral cold-DM, and ATS cover note${
                  quota ? ` (${quota.remaining}/${quota.limit} daily AI credits remaining)` : ""
                }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!kit && (
            <input
              type="text"
              value={noticePeriod}
              onChange={(e) => setNoticePeriod(e.target.value)}
              placeholder="Notice period (e.g. Immediate, 30 days)"
              aria-label="Optional notice period"
              className="w-60 rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs text-[#202124] placeholder:text-[#80868B] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
            />
          )}

          {!kit ? (
            <button
              type="button"
              disabled={generating || !aiConfigured || (quota ? quota.remaining <= 0 : false)}
              title={
                !aiConfigured
                  ? "Gemini AI is not configured in this environment"
                  : quota && quota.remaining <= 0
                    ? "Daily AI generation quota reached"
                    : "Generate Apply-Ready Kit"
              }
              onClick={() => handleGenerate(false)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#1A73E8] px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {generating ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Generating Kit...
                </>
              ) : (
                "Generate Apply-Ready Kit"
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={generating || !aiConfigured || (quota ? quota.remaining <= 0 : false)}
              onClick={() => handleGenerate(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#DADCE0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#202124] hover:bg-[#F1F3F4] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {generating ? "Regenerating..." : "Regenerate"}
            </button>
          )}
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

      {data?.notice && (
        <div className="rounded-xl border border-[#FDE293] bg-[#FEF7E0] px-4 py-3 text-xs text-[#B06000]">
          {data.notice}
        </div>
      )}

      {kit && (
        <div className="space-y-5">
          {/* Honest Resume Bullet Diffs */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
              Honest Resume Bullet Diffs
            </h3>
            <div className="space-y-3">
              {kit.bulletDiffs.map((diff, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2]">
                      Target: {diff.targetSkill}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(`bullet-${idx}`, diff.suggestedBullet)}
                      className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3 py-1 text-[11px] font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
                    >
                      {copiedKey === `bullet-${idx}` ? "Copied ✓" : "Copy Suggested"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-[#F6AEA9] bg-white p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#C5221F]">
                        Original (From Resume)
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#3C4043]">
                        {diff.originalBullet}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#CEEAD6] bg-white p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#137333]">
                        Suggested Reframing
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#202124]">
                        {diff.suggestedBullet}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-[#5F6368]">{diff.rationale}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Cold DM + Recruiter Pitch */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
                  Referral / Hiring Manager Cold-DM
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      "referral-dm",
                      `Subject: ${kit.referralDm.subject}\n\n${kit.referralDm.message}`,
                    )
                  }
                  className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3 py-1 text-[11px] font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
                >
                  {copiedKey === "referral-dm" ? "Copied ✓" : "Copy"}
                </button>
              </div>
              <p className="text-xs font-semibold text-[#202124]">
                Subject: {kit.referralDm.subject}
              </p>
              <p className="whitespace-pre-line text-xs leading-relaxed text-[#3C4043]">
                {kit.referralDm.message}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
                  ATS Cover Note / Recruiter Pitch
                </h3>
                <button
                  type="button"
                  onClick={() => handleCopy("recruiter-pitch", kit.recruiterPitch)}
                  className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3 py-1 text-[11px] font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
                >
                  {copiedKey === "recruiter-pitch" ? "Copied ✓" : "Copy"}
                </button>
              </div>
              <p className="text-xs leading-relaxed text-[#3C4043]">
                {kit.recruiterPitch}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Submit Checklist (AI-tailored or deterministic fallback) */}
      {checklist.length > 0 && (
        <div className="rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
            Pre-Submit Checklist
          </h3>
          <ul className="space-y-1.5 text-xs text-[#3C4043]">
            {checklist.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#137333]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
