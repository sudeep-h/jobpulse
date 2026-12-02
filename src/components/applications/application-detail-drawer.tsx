"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  APPLICATION_STAGE_META,
  APPLICATION_STAGES,
  type ApplicationDetailDto,
  type ApplicationStage,
} from "@/lib/applications/types";

interface ApplicationDetailDrawerProps {
  applicationId: string | null;
  onClose: () => void;
  onUpdated: (updated: ApplicationDetailDto) => void;
  onDeleted: (deletedId: string) => void;
  onOpenApplyKit: (app: {
    jobId: string;
    jobTitle: string;
    companyName: string;
    resumeVersionId: string | null;
  }) => void;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function formatEventTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function ApplicationDetailDrawer({
  applicationId,
  onClose,
  onUpdated,
  onDeleted,
  onOpenApplyKit,
}: ApplicationDetailDrawerProps) {
  if (!applicationId) return null;

  return (
    <ApplicationDetailDrawerContent
      key={applicationId}
      applicationId={applicationId}
      onClose={onClose}
      onUpdated={onUpdated}
      onDeleted={onDeleted}
      onOpenApplyKit={onOpenApplyKit}
    />
  );
}

function ApplicationDetailDrawerContent({
  applicationId,
  onClose,
  onUpdated,
  onDeleted,
  onOpenApplyKit,
}: Omit<ApplicationDetailDrawerProps, "applicationId"> & { applicationId: string }) {
  const [detail, setDetail] = useState<ApplicationDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [stage, setStage] = useState<ApplicationStage>("SAVED");
  const [eventNote, setEventNote] = useState("");
  const [resumeVersionId, setResumeVersionId] = useState<string>("");
  const [interviewAt, setInterviewAt] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    let cancelled = false;
    const loadDetail = async () => {
      try {
        const res = await fetch(
          `/api/applications/${encodeURIComponent(applicationId)}`,
        );
        const payload = (await res.json()) as {
          application?: ApplicationDetailDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !payload.application) {
          setErrorMessage(
            payload.error?.message || "Unable to load application details.",
          );
          return;
        }
        const app = payload.application;
        setDetail(app);
        setStage(app.stage);
        setResumeVersionId(app.resumeVersionId ?? "");
        setInterviewAt(toDatetimeLocalValue(app.interviewAt));
        setFollowUpAt(toDatetimeLocalValue(app.followUpAt));
        setNotes(app.notes ?? "");
      } catch {
        if (!cancelled) {
          setErrorMessage("Network error while loading application details.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [applicationId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;

    setErrorMessage(null);
    setSaving(true);

    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(detail.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stage,
            resumeVersionId: resumeVersionId ? resumeVersionId : null,
            interviewAt: interviewAt ? new Date(interviewAt).toISOString() : null,
            followUpAt: followUpAt ? new Date(followUpAt).toISOString() : null,
            notes: notes.trim() ? notes.trim() : null,
            eventNote: eventNote.trim() ? eventNote.trim() : undefined,
          }),
        },
      );
      const payload = (await res.json()) as {
        application?: ApplicationDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.application) {
        setErrorMessage(
          payload.error?.message || "Unable to save application updates.",
        );
        return;
      }

      setDetail(payload.application);
      setEventNote("");
      onUpdated(payload.application);
    } catch {
      setErrorMessage("Network error while saving application updates.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!detail) return;
    setErrorMessage(null);
    setDeleting(true);

    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(detail.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const payload = (await res.json()) as { error?: { message?: string } };
        setErrorMessage(
          payload.error?.message || "Unable to delete application.",
        );
        return;
      }
      onDeleted(detail.id);
      onClose();
    } catch {
      setErrorMessage("Network error while deleting application.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Application details and timeline"
      className="fixed inset-0 z-50 flex justify-end bg-[#202124]/40 backdrop-blur-[1px]"
    >
      <div className="h-full w-full max-w-xl overflow-y-auto border-l border-[#DADCE0] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#DADCE0] pb-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#1A73E8]">
              {detail?.job.companyName ?? "Application"}
            </p>
            <h2 className="mt-0.5 truncate text-lg font-semibold text-[#202124]">
              {detail?.job.title ?? "Loading..."}
            </h2>
            {detail && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Link
                  href={`/jobs/${detail.job.id}`}
                  className="text-xs font-medium text-[#1A73E8] hover:underline"
                >
                  Open Job Listing →
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    onOpenApplyKit({
                      jobId: detail.job.id,
                      jobTitle: detail.job.title,
                      companyName: detail.job.companyName,
                      resumeVersionId: detail.resumeVersionId,
                    })
                  }
                  className="cursor-pointer rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2] hover:bg-[#D2E3FC]"
                >
                  Open Apply-Ready Kit
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="cursor-pointer rounded-full border border-[#DADCE0] px-3 py-1 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
          >
            Close
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-3 text-xs text-[#C5221F]"
          >
            {errorMessage}
          </div>
        )}

        {loading || !detail ? (
          <div className="mt-6 space-y-4 animate-pulse">
            <div className="h-24 rounded-2xl bg-[#F8F9FA]" />
            <div className="h-40 rounded-2xl bg-[#F8F9FA]" />
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="drawer-stage"
                    className="text-xs font-medium text-[#5F6368]"
                  >
                    Pipeline Stage
                  </label>
                  <select
                    id="drawer-stage"
                    value={stage}
                    onChange={(e) => setStage(e.target.value as ApplicationStage)}
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs font-medium text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                  >
                    {APPLICATION_STAGES.map((item) => (
                      <option key={item} value={item}>
                        {APPLICATION_STAGE_META[item].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="drawer-resume"
                    className="text-xs font-medium text-[#5F6368]"
                  >
                    Linked Resume Version
                  </label>
                  <select
                    id="drawer-resume"
                    value={resumeVersionId}
                    onChange={(e) => setResumeVersionId(e.target.value)}
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs font-medium text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                  >
                    <option value="">None linked</option>
                    {detail.resumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                        {r.isDefault ? " (Default)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {stage !== detail.stage && (
                <div className="space-y-1">
                  <label
                    htmlFor="drawer-event-note"
                    className="text-xs font-medium text-[#5F6368]"
                  >
                    Stage Transition Note (Optional)
                  </label>
                  <input
                    id="drawer-event-note"
                    type="text"
                    value={eventNote}
                    onChange={(e) => setEventNote(e.target.value)}
                    placeholder="e.g., Recruiter screen scheduled with HR"
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="drawer-interview-at"
                    className="text-xs font-medium text-[#5F6368]"
                  >
                    Interview Date &amp; Time
                  </label>
                  <input
                    id="drawer-interview-at"
                    type="datetime-local"
                    value={interviewAt}
                    onChange={(e) => setInterviewAt(e.target.value)}
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="drawer-followup-at"
                    className="text-xs font-medium text-[#5F6368]"
                  >
                    Follow-up Reminder
                  </label>
                  <input
                    id="drawer-followup-at"
                    type="datetime-local"
                    value={followUpAt}
                    onChange={(e) => setFollowUpAt(e.target.value)}
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="drawer-notes"
                  className="text-xs font-medium text-[#5F6368]"
                >
                  Private Notes
                </label>
                <textarea
                  id="drawer-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Recruiter contact, compensation range, prep links, referral details..."
                  className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs leading-relaxed text-[#202124] focus:border-[#1A73E8] focus:outline-none focus:ring-2 focus:ring-[#E8F0FE]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={saving || deleting}
                  className="inline-flex cursor-pointer items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0] disabled:opacity-60"
                >
                  {saving ? "Saving Changes..." : "Save Changes"}
                </button>

                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDelete}
                      className="cursor-pointer rounded-full bg-[#C5221F] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#A51D1A] disabled:opacity-60"
                    >
                      {deleting ? "Deleting..." : "Confirm Delete"}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="cursor-pointer rounded-full border border-[#DADCE0] px-3 py-1.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium text-[#C5221F] hover:bg-[#FCE8E6]"
                  >
                    Remove from Tracker
                  </button>
                )}
              </div>
            </form>

            {/* Immutable Audit Status Timeline */}
            <div className="border-t border-[#DADCE0] pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
                  Immutable Status Timeline
                </h3>
                <span className="text-[11px] text-[#5F6368]">
                  {detail.events.length}{" "}
                  {detail.events.length === 1 ? "event" : "events"}
                </span>
              </div>

              <ol className="space-y-3">
                {detail.events.map((ev) => {
                  const toMeta = APPLICATION_STAGE_META[ev.toStage];
                  const fromMeta = ev.fromStage
                    ? APPLICATION_STAGE_META[ev.fromStage]
                    : null;
                  return (
                    <li
                      key={ev.id}
                      className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {fromMeta && (
                            <>
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${fromMeta.badgeClassName}`}
                              >
                                {fromMeta.label}
                              </span>
                              <span className="text-[#5F6368]">→</span>
                            </>
                          )}
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${toMeta.badgeClassName}`}
                          >
                            {toMeta.label}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#5F6368]">
                          {formatEventTimestamp(ev.createdAt)}
                        </span>
                      </div>
                      {ev.note && (
                        <p className="mt-1.5 text-xs text-[#3C4043]">{ev.note}</p>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
