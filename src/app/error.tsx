"use client";

import { ErrorStateCard } from "@/components/ui/error-state-card";

export default function HomeError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <ErrorStateCard
        title="Unable to load JobPulse dashboard"
        message={error.message || "Please verify database connectivity and try again."}
        reset={reset}
      />
    </main>
  );
}
