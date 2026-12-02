"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function IntelligenceError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load market intelligence"
        message="There was a problem loading JobPulse's market intelligence snapshot. Please try again."
        reset={reset}
      />
    </main>
  );
}
