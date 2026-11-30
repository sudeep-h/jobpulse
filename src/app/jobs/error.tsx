"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function JobsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load job listings"
        message={error.message || "An unexpected error occurred while querying job listings."}
        reset={reset}
      />
    </main>
  );
}
