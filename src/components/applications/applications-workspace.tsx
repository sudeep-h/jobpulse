"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ApplicationDetailDrawer } from "@/components/applications/application-detail-drawer";
import { ApplicationStats } from "@/components/applications/application-stats";
import { ApplyKitPanel } from "@/components/matching/apply-kit-panel";
import { MatchBadge } from "@/components/matching/match-badge";
import {
  APPLICATION_STAGE_META,
  APPLICATION_STAGES,
  type ApplicationDetailDto,
  type ApplicationStage,
  type ApplicationStatsDto,
  type ApplicationSummaryDto,
  type ApplicationsWorkspaceDto,
} from "@/lib/applications/types";
import { resolveApplyAction } from "@/lib/format";

interface ApplicationsWorkspaceProps {
  initialWorkspace: ApplicationsWorkspaceDto;
}

type ViewMode = "list" | "board";

function formatShortDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function ApplicationsWorkspace({ initialWorkspace }: ApplicationsWorkspaceProps) {
  const [applications, setApplications] = useState<ApplicationSummaryDto[]>(
    initialWorkspace.applications,
  );
  const [stats, setStats] = useState<ApplicationStatsDto>(initialWorkspace.stats);
  const [stageFilter, setStageFilter] = useState<ApplicationStage | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeDetailId, setActiveDetailId] = useState<string | null>(null);
  const [applyKitTarget, setApplyKitTarget] = useState<{
    jobId: string;
    jobTitle: string;
    companyName: string;
    resumeVersionId: string | null;
  } | null>(null);

  const refreshWorkspace = async () => {
    try {
      const res = await fetch("/api/applications");
      if (!res.ok) return;
      const payload = (await res.json()) as ApplicationsWorkspaceDto;
      if (Array.isArray(payload.applications) && payload.stats) {
        setApplications(payload.applications);
        setStats(payload.stats);
      }
    } catch {
      // Silent background refresh fallback
    }
  };

  const handleStageChange = async (
    app: ApplicationSummaryDto,
    nextStage: ApplicationStage,
  ) => {
    if (app.stage === nextStage) return;
    const prevApps = applications;
    setErrorMessage(null);
    setUpdatingId(app.id);
    setApplications((current) =>
      current.map((entry) =>
        entry.id === app.id ? { ...entry, stage: nextStage } : entry,
      ),
    );

    try {
      const res = await fetch(`/api/applications/${encodeURIComponent(app.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: nextStage }),
      });
      const payload = (await res.json()) as {
        application?: ApplicationDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.application) {
        setApplications(prevApps);
        setErrorMessage(
          payload.error?.message || "Unable to update application stage.",
        );
        return;
      }

      await refreshWorkspace();
    } catch {
      setApplications(prevApps);
      setErrorMessage("Network error while updating application stage.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteApplication = async (applicationId: string) => {
    setErrorMessage(null);
    setDeletingId(applicationId);

    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const payload = (await res.json()) as { error?: { message?: string } };
        setErrorMessage(
          payload.error?.message || "Unable to remove application from tracker.",
        );
        return;
      }

      setApplications((prev) => prev.filter((a) => a.id !== applicationId));
      setConfirmDeleteId(null);
      await refreshWorkspace();
    } catch {
      setErrorMessage("Network error while removing application from tracker.");
    } finally {
      setDeletingId(null);
    }
  };

  const filteredApplications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      if (stageFilter !== "ALL" && app.stage !== stageFilter) return false;
      if (query) {
        const matchTitle = app.job.title.toLowerCase().includes(query);
        const matchCompany = app.job.companyName.toLowerCase().includes(query);
        const matchLoc = app.job.locationRaw.toLowerCase().includes(query);
        if (!matchTitle && !matchCompany && !matchLoc) return false;
      }
      return true;
    });
  }, [applications, searchQuery, stageFilter]);

  const renderApplicationCard = (app: ApplicationSummaryDto, compact = false) => {
    const stageMeta = APPLICATION_STAGE_META[app.stage];
    const applyAction = resolveApplyAction({
      applyUrl: app.job.applyUrl,
      jobUrl: app.job.jobUrl,
      companyCareersUrl: app.job.companyCareersUrl,
    });

    return (
      <article
        key={app.id}
        className="flex flex-col justify-between rounded-2xl border border-[#DADCE0] bg-white p-5 transition-shadow hover:shadow-xs"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/companies/${app.job.companySlug}`}
                  className="text-xs font-semibold text-[#1A73E8] hover:underline"
                >
                  {app.job.companyName}
                </Link>
                {app.matchScore !== null && app.matchTier && (
                  <MatchBadge score={app.matchScore} tier={app.matchTier} />
                )}
                {app.resumeLabel && (
                  <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[11px] text-[#5F6368]">
                    {app.resumeLabel}
                  </span>
                )}
              </div>

              <Link
                href={`/jobs/${app.job.id}`}
                className="block text-base font-semibold text-[#202124] hover:text-[#1A73E8]"
              >
                {app.job.title}
              </Link>
              <p className="text-xs text-[#5F6368]">{app.job.locationRaw}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${stageMeta.badgeClassName}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${stageMeta.dotClassName}`} />
                {stageMeta.label}
              </span>
            </div>
          </div>

          {(app.interviewAt || app.followUpAt) && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              {app.interviewAt && (
                <span className="inline-flex items-center rounded-full bg-[#F3E8FD] px-2.5 py-0.5 font-medium text-[#7627BB]">
                  Interview: {formatShortDate(app.interviewAt)}
                </span>
              )}
              {app.followUpAt && (
                <span className="inline-flex items-center rounded-full bg-[#FEF7E0] px-2.5 py-0.5 font-medium text-[#B06000]">
                  Follow-up: {formatShortDate(app.followUpAt)}
                </span>
              )}
            </div>
          )}

          {!compact && app.notes && (
            <p className="line-clamp-2 text-xs leading-relaxed text-[#5F6368]">
              {app.notes}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F3F4] pt-3">
          <div className="flex items-center gap-2">
            <label htmlFor={`stage-${app.id}`} className="sr-only">
              Change stage for {app.job.title}
            </label>
            <select
              id={`stage-${app.id}`}
              value={app.stage}
              disabled={updatingId === app.id}
              onChange={(e) =>
                handleStageChange(app, e.target.value as ApplicationStage)
              }
              className="rounded-xl border border-[#DADCE0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
            >
              {APPLICATION_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {APPLICATION_STAGE_META[stage].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveDetailId(app.id)}
              className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-medium text-[#202124] hover:bg-[#F1F3F4]"
            >
              Details &amp; Timeline
            </button>
            <button
              type="button"
              onClick={() =>
                setApplyKitTarget({
                  jobId: app.job.id,
                  jobTitle: app.job.title,
                  companyName: app.job.companyName,
                  resumeVersionId: app.resumeVersionId,
                })
              }
              className="cursor-pointer rounded-full bg-[#E8F0FE] px-3 py-1.5 text-xs font-medium text-[#1967D2] hover:bg-[#D2E3FC]"
            >
              Apply-Ready Kit
            </button>
            {applyAction && (
              <a
                href={applyAction.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-[#1A73E8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1557B0]"
              >
                Apply ↗
              </a>
            )}
            {confirmDeleteId === app.id ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={deletingId === app.id}
                  onClick={() => handleDeleteApplication(app.id)}
                  className="cursor-pointer rounded-full bg-[#C5221F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A51D1A] disabled:opacity-60"
                >
                  {deletingId === app.id ? "Removing..." : "Confirm Remove"}
                </button>
                <button
                  type="button"
                  disabled={deletingId === app.id}
                  onClick={() => setConfirmDeleteId(null)}
                  className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(app.id)}
                className="cursor-pointer rounded-full px-2.5 py-1.5 text-xs font-medium text-[#5F6368] transition-colors hover:bg-[#FCE8E6] hover:text-[#C5221F]"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <ApplicationStats stats={stats} />

      {/* Search, Stage Filters & View Toggle */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by role, company, or city..."
            aria-label="Search tracked applications"
            className="w-full rounded-xl border border-[#DADCE0] bg-[#F8F9FA] px-3.5 py-2 text-sm text-[#202124] placeholder:text-[#80868B] focus:border-[#1A73E8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E8F0FE] sm:max-w-sm"
          />

          <div className="inline-flex rounded-full border border-[#DADCE0] bg-[#F8F9FA] p-1 self-start">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "list"
                  ? "bg-white text-[#1A73E8] shadow-xs"
                  : "text-[#5F6368] hover:text-[#202124]"
              }`}
            >
              List View
            </button>
            <button
              type="button"
              onClick={() => setViewMode("board")}
              className={`cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "board"
                  ? "bg-white text-[#1A73E8] shadow-xs"
                  : "text-[#5F6368] hover:text-[#202124]"
              }`}
            >
              Pipeline Board
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStageFilter("ALL")}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              stageFilter === "ALL"
                ? "bg-[#E8F0FE] text-[#1967D2]"
                : "bg-[#F1F3F4] text-[#5F6368] hover:text-[#202124]"
            }`}
          >
            All ({stats.total})
          </button>
          {APPLICATION_STAGES.map((stage) => {
            const meta = APPLICATION_STAGE_META[stage];
            const active = stageFilter === stage;
            return (
              <button
                key={stage}
                type="button"
                onClick={() => setStageFilter(stage)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#E8F0FE] text-[#1967D2]"
                    : "bg-[#F1F3F4] text-[#5F6368] hover:text-[#202124]"
                }`}
              >
                {meta.label} ({stats.byStage[stage]})
              </button>
            );
          })}
        </div>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-3 text-xs text-[#C5221F]"
        >
          {errorMessage}
        </div>
      )}

      {filteredApplications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-[#202124]">
            {applications.length === 0
              ? "No tracked applications yet"
              : "No applications match your current filters"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-[#5F6368]">
            {applications.length === 0
              ? "Open any job listing and click Save to Tracker to manage your 7-stage pipeline, interview reminders, and Apply-Ready Kit."
              : "Try clearing your search query or selecting All stages."}
          </p>
          {applications.length === 0 && (
            <Link
              href="/jobs"
              className="mt-4 inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-xs font-medium text-white hover:bg-[#1557B0]"
            >
              Discover Active Jobs →
            </Link>
          )}
        </div>
      ) : viewMode === "list" ? (
        <div className="grid grid-cols-1 gap-4">
          {filteredApplications.map((app) => renderApplicationCard(app, false))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {APPLICATION_STAGES.filter(
            (stage) => stageFilter === "ALL" || stageFilter === stage,
          ).map((stage) => {
            const stageApps = filteredApplications.filter((a) => a.stage === stage);
            const meta = APPLICATION_STAGE_META[stage];
            return (
              <section
                key={stage}
                aria-label={`${meta.label} stage column`}
                className="flex flex-col gap-3 rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-3.5"
              >
                <div className="flex items-center justify-between px-1">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClassName}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClassName}`} />
                    {meta.label}
                  </span>
                  <span className="text-xs font-medium text-[#5F6368]">
                    {stageApps.length}
                  </span>
                </div>

                {stageApps.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#DADCE0] bg-white/60 p-4 text-center text-xs text-[#5F6368]">
                    Empty
                  </p>
                ) : (
                  <div className="space-y-3">
                    {stageApps.map((app) => renderApplicationCard(app, true))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Detail & Timeline Drawer */}
      <ApplicationDetailDrawer
        applicationId={activeDetailId}
        onClose={() => setActiveDetailId(null)}
        onUpdated={() => {
          void refreshWorkspace();
        }}
        onDeleted={(deletedId) => {
          setApplications((prev) => prev.filter((a) => a.id !== deletedId));
          void refreshWorkspace();
        }}
        onOpenApplyKit={(target) => {
          setActiveDetailId(null);
          setApplyKitTarget(target);
        }}
      />

      {/* Apply-Ready Kit Modal */}
      {applyKitTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Apply-Ready Kit Modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202124]/40 p-4 backdrop-blur-[1px]"
        >
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#DADCE0] bg-[#F8F9FA] p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#202124]">
                {applyKitTarget.companyName} — {applyKitTarget.jobTitle}
              </p>
              <button
                type="button"
                onClick={() => setApplyKitTarget(null)}
                className="cursor-pointer rounded-full border border-[#DADCE0] bg-white px-3 py-1 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
              >
                Close
              </button>
            </div>

            <ApplyKitPanel
              jobId={applyKitTarget.jobId}
              jobTitle={applyKitTarget.jobTitle}
              companyName={applyKitTarget.companyName}
              resumeVersionId={applyKitTarget.resumeVersionId}
              isSignedIn={true}
              hasResume={true}
            />
          </div>
        </div>
      )}
    </div>
  );
}
