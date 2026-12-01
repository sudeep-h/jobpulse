"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function ResumesError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load your resumes"
        message="There was a problem loading your JobPulse resume library. Please try again."
        reset={reset}
      />
    </main>
  );
}
