"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function RoadmapDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load this roadmap"
        message="There was a problem loading your learning roadmap modules. Please try again."
        reset={reset}
      />
    </main>
  );
}
