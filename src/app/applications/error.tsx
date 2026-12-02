"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function ApplicationsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load your applications"
        message="There was a problem loading your JobPulse application pipeline. Please try again."
        reset={reset}
      />
    </main>
  );
}
