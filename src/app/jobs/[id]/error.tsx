"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function JobDetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load job details"
        message={error.message || "An error occurred while loading this job posting."}
        reset={reset}
      />
    </main>
  );
}
